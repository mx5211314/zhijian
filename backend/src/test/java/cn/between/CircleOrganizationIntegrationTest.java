package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.*;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class CircleOrganizationIntegrationTest {
  @Autowired CircleService circles;
  @Autowired CircleOrganizationService organization;
  @Autowired CircleOrganizationMapper metadata;
  @Autowired CircleMapper circleMapper;
  @Autowired CircleMemberMapper members;
  @Autowired AppUserMapper users;
  @Autowired PostMapper postMapper;
  @Autowired ContributionMapper contributions;
  @Autowired MediaAssetMapper media;
  @Autowired PostPublicationMapper publications;
  @Autowired UserBlockMapper blocks;
  @Autowired PostService posts;
  @Autowired PasswordEncoder passwords;
  @Autowired MockMvc mvc;
  AppUser owner, member, outsider;
  Long first, second;

  AppUser account() {
    var u = new AppUser(); u.username = "org_" + UUID.randomUUID().toString().substring(0, 12);
    u.displayName = "整理测试"; u.passwordHash = passwords.encode("Testing2026!");
    u.bio = ""; u.avatarColor = "sage"; u.authVersion = 0L; u.createdAt = now();
    users.insert(u); return u;
  }
  LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
  MemberPrincipal principal(AppUser u) { return new MemberPrincipal(u.id, u.username, "", u.authVersion); }
  Long record(Long circleId, AppUser author) {
    return posts.create(author.id, new PostInput("MEMORY", "CIRCLE", circleId, "往日", "那一天", null, "", "", "", List.of())).id();
  }
  @BeforeEach void setup() {
    owner = account(); member = account(); outsider = account();
    first = circles.create(owner.id, "先来的圈子", "", "forest").id();
    second = circles.create(owner.id, "后来的圈子", "", "coast").id();
    circles.addMember(first, member.id, "MEMBER"); circles.addMember(second, member.id, "MEMBER");
  }

  @Test void orderAndPinsArePersistentAndPersonal() throws Exception {
    mvc.perform(put("/api/circles/organization").with(user(principal(member))).with(csrf()).contentType("application/json")
      .content("{\"circleIds\":[" + second + "," + first + "],\"pinnedCircleIds\":[" + second + "]}"))
      .andExpect(status().isOk()).andExpect(jsonPath("$[0].id").value(second))
      .andExpect(jsonPath("$[0].pinned").value(true));
    assertThat(circles.list(member.id)).extracting(c -> c.id()).containsExactly(second, first);
    assertThat(circles.list(owner.id)).extracting(c -> c.id()).containsExactly(first, second);
    assertThat(circles.detail(second, owner.id).pinned()).isFalse();
    assertThat(circles.detail(second, member.id).sortOrder()).isEqualTo(1);
    var third = circles.create(member.id, "新圈子排最后", "", "forest").id();
    assertThat(circles.list(member.id)).extracting(c -> c.id()).containsExactly(second, first, third);
  }

  @Test void invalidSnapshotsAndForeignPinsFailWithoutPartialWrites() throws Exception {
    organization.save(owner.id, List.of(second, first), List.of(first));
    for (var body : List.of(
        "{\"circleIds\":[" + first + "],\"pinnedCircleIds\":[]}",
        "{\"circleIds\":[" + first + "," + first + "],\"pinnedCircleIds\":[]}",
        "{\"circleIds\":[" + first + "," + second + "],\"pinnedCircleIds\":[999999]}",
        "{\"circleIds\":[null],\"pinnedCircleIds\":[]}")) {
      mvc.perform(put("/api/circles/organization").with(user(principal(owner))).with(csrf())
        .contentType("application/json").content(body)).andExpect(status().isBadRequest());
    }
    assertThat(circles.detail(first, owner.id).pinned()).isTrue();
    assertThat(circles.detail(second, owner.id).sortOrder()).isEqualTo(1);
    mvc.perform(put("/api/circles/organization").with(user(principal(outsider))).with(csrf())
      .contentType("application/json").content("{\"circleIds\":[" + first + "],\"pinnedCircleIds\":[]}"))
      .andExpect(status().isBadRequest());
    mvc.perform(put("/api/circles/organization").with(user(principal(owner)))
      .contentType("application/json").content("{\"circleIds\":[],\"pinnedCircleIds\":[]}"))
      .andExpect(status().isForbidden());
  }

  @Test void personalizedPaginationDoesNotLoseLowerNumberedCircles() {
    var ids = new ArrayList<Long>(List.of(first, second));
    for (int index = 0; index < 13; index++) ids.add(circles.create(owner.id, "圈子" + index, "", "forest").id());
    Collections.reverse(ids); organization.save(owner.id, ids, List.of(ids.getFirst()));
    var page1 = circles.page(owner.id, null, false);
    var page2 = circles.page(owner.id, page1.nextCursor(), false);
    var result = new ArrayList<Long>(); page1.items().forEach(c -> result.add(c.id())); page2.items().forEach(c -> result.add(c.id()));
    assertThat(result).containsExactlyElementsOf(ids); assertThat(page2.nextCursor()).isNull();
    assertThatThrownBy(() -> circles.page(outsider.id, first.toString(), false)).isInstanceOf(ApiException.class);
  }

  @Test void archiveImpactCountsRevocationsAndDoesNotMutateAnything() throws Exception {
    Long postId = record(first, owner);
    var picture = new MediaAsset(); picture.id = UUID.randomUUID().toString(); picture.ownerId = owner.id;
    picture.postId = postId; picture.storageKey = "organization-test.jpg"; picture.contentType = "image/jpeg";
    picture.fileSize = 1L; picture.width = 1; picture.height = 1; picture.createdAt = now(); media.insert(picture);
    var pub = new PostPublication(); pub.postId = postId; pub.token = UUID.randomUUID().toString(); pub.revision = 0L;
    pub.includeTime = false; pub.includeLocation = false; pub.includeLink = false; pub.publishedAt = now(); publications.insert(pub);
    var invite = circles.invite(first, owner.id); circles.request(invite.token(), outsider.id, "一起记录");
    // 申请会消耗单次邀请，再保留一条尚未使用的有效邀请用于预览计数。
    circles.invite(first, owner.id);
    mvc.perform(get("/api/circles/" + first + "/archive-impact").with(user(principal(owner))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.memberCount").value(2))
      .andExpect(jsonPath("$.postCount").value(1)).andExpect(jsonPath("$.photoCount").value(1))
      .andExpect(jsonPath("$.activeInviteCount").value(1)).andExpect(jsonPath("$.pendingRequestCount").value(1))
      .andExpect(jsonPath("$.publicLinkCount").value(1));
    assertThat(circles.detail(first, member.id).status()).isEqualTo("ACTIVE");
    circles.archive(first, owner.id);
    assertThat(publications.selectById(postId)).isNull();
    assertThat(metadata.pendingRequestCount(first)).isZero();
    assertThat(metadata.activeInviteCount(first, now())).isZero();
    assertThat(posts.detail(postId, member.id).post().canEdit()).isFalse();
  }

  @Test void impactAndSnoozeNeverGrantMembershipOrManagementRights() throws Exception {
    for (var u : List.of(member, outsider)) {
      mvc.perform(get("/api/circles/" + first + "/archive-impact").with(user(principal(u))))
        .andExpect(status().is(u.id.equals(member.id) ? 403 : 404));
    }
    mvc.perform(post("/api/circles/" + first + "/organization/snooze").with(user(principal(outsider))).with(csrf()))
      .andExpect(status().isNotFound());
    circles.setMemberRole(first, member.id, "ADMIN", owner.id, "管理维护");
    mvc.perform(get("/api/circles/" + first + "/archive-impact").with(user(principal(member))))
      .andExpect(status().isForbidden());
  }

  @Test void allCurrentMembersCanFindArchivedCirclesButFormerMembersCannot() throws Exception {
    organization.save(member.id, List.of(second, first), List.of(first));
    circles.archive(first, owner.id);
    assertThat(circles.list(member.id)).extracting(c -> c.id()).containsExactly(second);
    mvc.perform(get("/api/circles/archived/page").with(user(principal(member))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.items[0].id").value(first));
    assertThat(circles.archivedByOwner(outsider.id)).isEmpty();
    circles.removeMember(first, member.id, member.id, "本人主动退出");
    assertThat(circles.archivedByOwner(member.id)).isEmpty();
    mvc.perform(get("/api/circles/" + first).with(user(principal(member)))).andExpect(status().isNotFound());
  }

  @Test void archiveBlocksManagementAndContentWritesButRestoreKeepsPersonalPins() throws Exception {
    Long postId = record(first, owner);
    organization.save(member.id, List.of(first, second), List.of(first));
    circles.archive(first, owner.id);
    assertThatThrownBy(() -> circles.update(first, owner.id, new CircleService.UpdateCircle("改动", "", "forest"))).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> circles.announcement(first, owner.id, "新公告")).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> circles.setMemberRole(first, member.id, "ADMIN", owner.id, "归档越权测试")).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> circles.transferOwner(first, member.id, owner.id, "归档越权测试")).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> circles.removeMember(first, member.id, owner.id, "归档越权测试")).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> organization.snooze(first, member.id)).isInstanceOf(ApiException.class);
    mvc.perform(post("/api/posts/" + postId + "/comments").with(user(principal(member))).with(csrf())
      .contentType("application/json").content("{\"body\":\"不能评论\"}")).andExpect(status().isBadRequest());
    mvc.perform(post("/api/circles/" + first + "/restore").with(user(principal(member))).with(csrf())).andExpect(status().isForbidden());
    circles.restore(first, owner.id);
    assertThat(circles.list(member.id).getFirst().id()).isEqualTo(first);
    assertThat(circles.detail(first, member.id).pinned()).isTrue();
  }

  @Test void quietCircleHintIsGentlePersonalAndSnoozable() throws Exception {
    circleMapper.update(null, new UpdateWrapper<Circle>().eq("id", first).set("created_at", now().minusDays(91)));
    assertThat(circles.detail(first, owner.id).inactivityHint()).isTrue();
    assertThat(circles.detail(first, member.id).inactivityHint()).isTrue();
    mvc.perform(post("/api/circles/" + first + "/organization/snooze").with(user(principal(member))).with(csrf()))
      .andExpect(status().isOk()).andExpect(jsonPath("$.inactivityHint").value(false));
    assertThat(circles.detail(first, owner.id).inactivityHint()).isTrue();
    assertThat(circles.detail(first, owner.id).status()).isEqualTo("ACTIVE");
    members.update(null, new UpdateWrapper<CircleMember>().eq("circle_id", first).eq("user_id", member.id)
      .set("inactivity_snoozed_until", now().minusMinutes(1)));
    assertThat(circles.detail(first, member.id).inactivityHint()).isTrue();
    record(first, owner);
    assertThat(circles.detail(first, member.id).inactivityHint()).isFalse();
    assertThat(circles.detail(first, member.id).lastContentAt()).isNotNull();
  }

  @Test void hiddenAndDeletedContentCannotLeakThroughMetadataAndNewContributionsResetHint() {
    circleMapper.update(null, new UpdateWrapper<Circle>().eq("id", first).set("created_at", now().minusDays(100)));
    Long old = record(first, owner);
    postMapper.update(null, new UpdateWrapper<Post>().eq("id", old).set("created_at", now().minusDays(95)));
    Long hidden = record(first, owner);
    postMapper.update(null, new UpdateWrapper<Post>().eq("id", hidden).set("moderation_hidden", true));
    Long deleted = record(first, owner); postMapper.deleteById(deleted);
    assertThat(circles.detail(first, member.id).inactivityHint()).isTrue();
    assertThat(organization.impact(first, owner.id).postCount()).isEqualTo(1);
    var c = new Contribution(); c.postId = old; c.authorId = member.id; c.body = "我也记得";
    c.createdAt = now(); c.updatedAt = now(); c.revision = 0L; c.moderationHidden = false; c.deleted = false;
    contributions.insert(c);
    assertThat(circles.detail(first, owner.id).inactivityHint()).isFalse();
    circles.archive(first, owner.id); assertThat(circles.detail(first, owner.id).inactivityHint()).isFalse();
  }

  @Test void blockedAuthorsCannotChangeViewersLastContentOrImpactCounts() {
    circleMapper.update(null, new UpdateWrapper<Circle>().eq("id", first).set("created_at", now().minusDays(100)));
    record(first, member);
    var block = new UserBlock(); block.userId = owner.id; block.blockedUserId = member.id; block.createdAt = now();
    blocks.insert(block);
    assertThat(circles.detail(first, owner.id).lastContentAt()).isNull();
    assertThat(circles.detail(first, owner.id).inactivityHint()).isTrue();
    assertThat(organization.impact(first, owner.id).postCount()).isZero();
  }
}
