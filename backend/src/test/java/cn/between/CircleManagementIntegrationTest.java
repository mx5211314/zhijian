package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.List;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class CircleManagementIntegrationTest {

  @Autowired
  PostService posts;

  @Autowired
  MockMvc mvc;

  @Autowired
  CircleService circles;

  @Autowired
  AppUserMapper users;

  @Autowired
  CircleMemberMapper members;

  @Autowired
  PasswordEncoder passwords;

  private AppUser owner, admin, member, outsider;
  private Long circleId;

  @BeforeEach
  void setup() {
    owner = account("circle_owner");
    admin = account("circle_admin");
    member = account("circle_member");
    outsider = account("circle_outsider");
    circleId = circles.create(owner.id, "管理测试", "原介绍", "mountain").id();
    circles.addMember(circleId, admin.id, "ADMIN");
    circles.addMember(circleId, member.id, "MEMBER");
  }

  private AppUser account(String username) {
    var u = new AppUser();
    u.username = username + System.nanoTime();
    u.displayName = username;
    u.passwordHash = passwords.encode("Testing2026!");
    u.bio = "";
    u.avatarColor = "sage";
    u.authVersion = 0L;
    u.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(u);
    return u;
  }

  private MemberPrincipal principal(AppUser u) {
    return new MemberPrincipal(u.id, u.username, "", u.authVersion);
  }

  @Test
  void ownerCanEditTransferArchiveAndRestoreButMemberCannot() throws Exception {
    mvc
      .perform(
        patch("/api/circles/" + circleId)
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(
            "{\"name\":\"越权\",\"description\":\"x\",\"coverKey\":\"forest\"}"
          )
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        patch("/api/circles/" + circleId)
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            "{\"name\":\"新名字\",\"description\":\"新介绍\",\"coverKey\":\"forest\"}"
          )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.name").value("新名字"));
    mvc
      .perform(
        patch("/api/circles/" + circleId + "/members/" + member.id + "/role")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"role\":\"ADMIN\",\"reason\":\"承担日常管理\"}")
      )
      .andExpect(status().isOk());
    mvc
      .perform(
        post("/api/circles/" + circleId + "/transfer-owner")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content("{\"memberId\":" + admin.id + ",\"reason\":\"交接管理职责\"}")
      )
      .andExpect(status().isOk());
    mvc
      .perform(
        post("/api/circles/" + circleId + "/archive")
          .with(
            user(
              new MemberPrincipal(
                owner.id,
                owner.username,
                "",
                owner.authVersion
              )
            )
          )
          .with(csrf())
      )
      .andExpect(status().isForbidden());
    var current = users.selectById(admin.id);
    mvc
      .perform(
        post("/api/circles/" + circleId + "/archive")
          .with(
            user(
              new MemberPrincipal(
                current.id,
                current.username,
                "",
                current.authVersion
              )
            )
          )
          .with(csrf())
      )
      .andExpect(status().isOk());
    var archived = circles.detail(circleId, member.id);
    assertThat(archived.status()).isEqualTo("ARCHIVED");
    mvc
      .perform(
        post("/api/posts")
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(
            "{\"kind\":\"NOTE\",\"visibility\":\"CIRCLE\",\"circleId\":" +
              circleId +
              ",\"title\":\"\",\"body\":\"不能写\",\"timeLabel\":\"\",\"location\":\"\",\"linkUrl\":\"\",\"mediaIds\":[]}"
          )
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        post("/api/circles/" + circleId + "/restore")
          .with(
            user(
              new MemberPrincipal(
                current.id,
                current.username,
                "",
                current.authVersion
              )
            )
          )
          .with(csrf())
      )
      .andExpect(status().isOk());
  }

  @Test
  void archivedCircleCanStillBeReadAndManagerCannotInvite() {
    circles.archive(circleId, owner.id);
    assertThat(circles.detail(circleId, member.id).status()).isEqualTo(
      "ARCHIVED"
    );
    assertThatThrownBy(() -> circles.invite(circleId, admin.id)).isInstanceOf(
      RuntimeException.class
    );
    circles.restore(circleId, owner.id);
    assertThat(circles.detail(circleId, member.id).status()).isEqualTo(
      "ACTIVE"
    );
  }

  @Test
  void ownerTransferChangesRolesAtomically() {
    circles.transferOwner(circleId, admin.id, owner.id, "职责交接");
    var old = members.selectOne(
      new QueryWrapper<CircleMember>()
        .eq("circle_id", circleId)
        .eq("user_id", owner.id)
    );
    var next = members.selectOne(
      new QueryWrapper<CircleMember>()
        .eq("circle_id", circleId)
        .eq("user_id", admin.id)
    );
    assertThat(old.role).isEqualTo("ADMIN");
    assertThat(next.role).isEqualTo("OWNER");
    assertThat(circles.detail(circleId, admin.id).ownerId()).isEqualTo(
      admin.id
    );
  }

  @Test
  void adminsManageOrdinaryMembersButCannotPromoteThemselvesOrRemoveOwner() {
    circles.removeMember(circleId, member.id, admin.id, "违反圈规");
    assertThat(circles.members(circleId, owner.id))
      .extracting(view -> view.user().id())
      .doesNotContain(member.id);
    assertThatThrownBy(() ->
      circles.removeMember(circleId, owner.id, admin.id, "非法移除测试")
    ).isInstanceOf(ApiException.class);
    assertThatThrownBy(() ->
      circles.setMemberRole(circleId, admin.id, "OWNER", admin.id, "非法提权测试")
    ).isInstanceOf(ApiException.class);
  }

  @Test
  void onlyManagersCanReadInvitationMetadataAndMaintainAnnouncement() {
    circles.announcement(circleId, admin.id, "周末集合地点见群聊");
    assertThat(circles.detail(circleId, member.id).announcement()).isEqualTo(
      "周末集合地点见群聊"
    );
    var invite = circles.invite(circleId, admin.id);
    assertThat(circles.invitations(circleId, owner.id)).hasSize(1);
    assertThat(
      circles.invitations(circleId, owner.id).getFirst().id()
    ).isEqualTo(invite.id());
    assertThatThrownBy(() ->
      circles.invitations(circleId, member.id)
    ).isInstanceOf(ApiException.class);
    assertThatThrownBy(() ->
      circles.announcement(circleId, member.id, "越权改公告")
    ).isInstanceOf(ApiException.class);
    assertThatThrownBy(() ->
      circles.detail(circleId, outsider.id)
    ).isInstanceOf(ApiException.class);
  }

  @Test
  void archiveRevokesOldInvitesAndRestorationClearsArchiveTimeWithoutRevivingThem() {
    var invite = circles.invite(circleId, owner.id);
    circles.archive(circleId, owner.id);
    assertThat(circles.detail(circleId, member.id).archivedAt()).isNotNull();
    assertThatThrownBy(() -> circles.preview(invite.token())).isInstanceOf(
      ApiException.class
    );
    assertThat(circles.archivedByOwner(owner.id)).hasSize(1);
    assertThat(circles.archivedByOwner(member.id)).hasSize(1);
    circles.restore(circleId, owner.id);
    assertThat(circles.detail(circleId, member.id).archivedAt()).isNull();
    assertThat(circles.detail(circleId, member.id).status()).isEqualTo(
      "ACTIVE"
    );
    assertThatThrownBy(() ->
      circles.accept(invite.token(), outsider.id)
    ).isInstanceOf(ApiException.class);
  }

  @Test
  void archivedContentRemainsReadableAndCanBeDeletedByItsAuthor() {
    var post = posts.create(
      member.id,
      new PostInput(
        "NOTE",
        "CIRCLE",
        circleId,
        "",
        "保留原作者删除权限",
        null,
        "",
        "",
        "",
        List.of()
      )
    );
    circles.archive(circleId, owner.id);
    assertThat(posts.detail(post.id(), member.id).post().canEdit()).isFalse();
    posts.delete(post.id(), member.id);
    assertThatThrownBy(() -> posts.detail(post.id(), owner.id)).isInstanceOf(
      ApiException.class
    );
  }
}
