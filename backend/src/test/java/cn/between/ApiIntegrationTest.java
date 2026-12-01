package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.LocalDateTime;
import java.util.*;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class ApiIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  ObjectMapper json;

  @Autowired
  AppUserMapper users;

  @Autowired
  PasswordEncoder passwords;

  @Autowired
  CircleService circles;
  @Autowired
  cn.between.circle.JoinRequestService joinRequests;

  @Autowired
  PostService posts;

  @Autowired
  CircleInviteMapper invites;

  @Autowired
  MediaAssetMapper media;

  private AppUser owner, member, outsider;
  private Long circleId, otherCircleId, postId, selfPostId;

  @BeforeEach
  void setup() {
    owner = account("owner");
    member = account("member");
    outsider = account("outsider");
    circleId = circles
      .create(owner.id, "周末朋友", "自定义圈子", "mountain")
      .id();
    circles.addMember(circleId, member.id, "MEMBER");
    otherCircleId = circles
      .create(outsider.id, "另一个圈子", "不应该互相看见", "city")
      .id();
    postId = posts
      .create(
        owner.id,
        input("CIRCLE", circleId, "MEMORY", "秘密回忆", List.of())
      )
      .id();
    selfPostId = posts
      .create(owner.id, input("SELF", null, "NOTE", "私密日记", List.of()))
      .id();
  }

  private AppUser account(String name) {
    var u = new AppUser();
    u.username = name;
    u.displayName = name;
    u.passwordHash = passwords.encode("Testing2026!");
    u.bio = "";
    u.avatarColor = "sage";
    u.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    users.insert(u);
    return u;
  }

  private MemberPrincipal principal(AppUser u) {
    return new MemberPrincipal(u.id, u.username, u.passwordHash);
  }

  private PostInput input(
    String visibility,
    Long circle,
    String kind,
    String title,
    List<String> imageIds
  ) {
    return new PostInput(
      kind,
      visibility,
      circle,
      title,
      "一起经历的一件事",
      null,
      "某个夏天",
      "",
      "",
      imageIds
    );
  }

  private String body(Object value) throws Exception {
    return json.writeValueAsString(value);
  }

  @Test
  void unauthenticatedUsersCannotReadPrivateContent() throws Exception {
    mvc.perform(get("/api/posts")).andExpect(status().isUnauthorized());
    mvc
      .perform(get("/api/posts/" + postId))
      .andExpect(status().isUnauthorized());
  }

  @Test
  void csrfIsRequiredForWrites() throws Exception {
    mvc
      .perform(
        post("/api/circles")
          .with(user(principal(owner)))
          .contentType("application/json")
          .content(
            body(
              Map.of("name", "测试", "description", "", "coverKey", "forest")
            )
          )
      )
      .andExpect(status().isForbidden());
  }

  @Test
  void csrfSessionLoginAndLogoutWork() throws Exception {
    var response = mvc
      .perform(get("/api/auth/csrf"))
      .andExpect(status().isOk())
      .andReturn();
    var session = (MockHttpSession) response.getRequest().getSession();
    var token = json
      .readTree(response.getResponse().getContentAsString())
      .get("token")
      .asText();
    mvc
      .perform(
        post("/api/auth/login")
          .session(session)
          .header("X-CSRF-TOKEN", token)
          .contentType("application/json")
          .content(
            body(Map.of("username", "owner", "password", "Testing2026!"))
          )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.displayName").value("owner"))
      .andExpect(jsonPath("$.passwordHash").doesNotExist());
    mvc
      .perform(get("/api/auth/me").session(session))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.id").value(owner.id));
    mvc
      .perform(post("/api/auth/logout").session(session).with(csrf()))
      .andExpect(status().isNoContent());
    assertThat(session.isInvalid()).isTrue();
  }

  @Test
  void wrongPasswordDoesNotCreateAuthenticatedSession() throws Exception {
    mvc
      .perform(
        post("/api/auth/login")
          .with(csrf())
          .contentType("application/json")
          .content(body(Map.of("username", "owner", "password", "incorrect!")))
      )
      .andExpect(status().isUnauthorized());
  }

  @Test
  void demoCredentialsNeverAppearInTestOrProductionConfig() throws Exception {
    mvc
      .perform(get("/api/auth/config"))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.demo").value(false))
      .andExpect(jsonPath("$.password").doesNotExist());
  }

  @Test
  void circleIsolationCoversReadWriteAndMembers() throws Exception {
    mvc
      .perform(get("/api/posts/" + postId).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
    mvc
      .perform(
        get("/api/circles/" + circleId + "/members").with(
          user(principal(outsider))
        )
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(
        post("/api/posts")
          .with(user(principal(outsider)))
          .with(csrf())
          .contentType("application/json")
          .content(
            body(input("CIRCLE", circleId, "NOTE", "越权写入", List.of()))
          )
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(
        get("/api/posts")
          .param("circleId", circleId.toString())
          .with(user(principal(outsider)))
      )
      .andExpect(status().isNotFound());
  }

  @Test
  void privateDiaryIsInvisibleEvenToSameCircleMembers() throws Exception {
    mvc
      .perform(get("/api/posts/" + selfPostId).with(user(principal(member))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/posts").with(user(principal(member))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(1))
      .andExpect(jsonPath("$.items[0].id").value(postId));
  }

  @Test
  void arbitraryPublicVisibilityIsRejected() throws Exception {
    mvc
      .perform(
        post("/api/posts")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            body(input("PUBLIC", circleId, "NOTE", "不能意外公开", List.of()))
          )
      )
      .andExpect(status().isBadRequest());
  }

  @Test
  void memberContributionsAndCommentsPersistAndNotifyAuthor() throws Exception {
    mvc
      .perform(
        post("/api/posts/" + postId + "/contributions")
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(
            body(Map.of("body", "我记得另一个细节", "mediaIds", List.of()))
          )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.contributions[0].author.id").value(member.id))
      .andExpect(jsonPath("$.post.contributionCount").value(1));
    mvc
      .perform(
        post("/api/posts/" + postId + "/comments")
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(body(Map.of("body", "下次继续")))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.comments.length()").value(1));
    mvc
      .perform(get("/api/notifications").with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.length()").value(2));
  }

  @Test
  void removingMemberRevokesBookmarksMediaAndNotificationVisibility()
    throws Exception {
    posts.bookmark(postId, member.id, true);
    var memberPost = posts.create(
      member.id,
      input("CIRCLE", circleId, "MEMORY", "成员发起", List.of())
    );
    posts.comment(memberPost.id(), owner.id, "一条通知");
    var asset = new MediaAsset();
    asset.id = "access-test";
    asset.ownerId = owner.id;
    asset.postId = postId;
    asset.storageKey = "access-test.jpg";
    asset.contentType = "image/jpeg";
    asset.fileSize = 1L;
    asset.width = 1;
    asset.height = 1;
    asset.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    media.insert(asset);
    circles.removeMember(circleId, member.id, owner.id, "测试操作原因");
    mvc
      .perform(
        get("/api/posts")
          .param("scope", "saved")
          .with(user(principal(member)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(0));
    mvc
      .perform(get("/api/media/access-test").with(user(principal(member))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/notifications").with(user(principal(member))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.length()").value(0));
    mvc
      .perform(
        get("/api/posts/" + memberPost.id()).with(user(principal(member)))
      )
      .andExpect(status().isNotFound());
  }

  @Test
  void onlyOwnerCanInviteAndRemoveOthers() throws Exception {
    mvc
      .perform(
        post("/api/circles/" + circleId + "/invites")
          .with(user(principal(member)))
          .with(csrf())
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        delete("/api/circles/" + circleId + "/members/" + owner.id)
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(body(Map.of("reason", "验证普通成员不能移除圈主")))
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        delete("/api/circles/" + circleId + "/members/" + owner.id)
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(body(Map.of("reason", "验证圈主必须先交接再退出")))
      )
      .andExpect(status().isBadRequest());
  }

  @Test
  void validInvitationJoinsOnceAndNeverExposesMembers() throws Exception {
    var invite = circles.invite(circleId, owner.id);
    mvc
      .perform(get("/api/invitations/" + invite.token()))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.circleName").value("周末朋友"))
      .andExpect(jsonPath("$.members").doesNotExist());
    circles.accept(invite.token(), outsider.id);
    circles.accept(invite.token(), outsider.id);
    assertThat(invites.selectById(invite.id()).useCount).isEqualTo(1);
    mvc.perform(get("/api/posts/" + postId).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
    var request = joinRequests.mine(outsider.id, null).items().getFirst();
    joinRequests.decision(circleId, request.id(), owner.id, "APPROVE", "");
    mvc
      .perform(get("/api/posts/" + postId).with(user(principal(outsider))))
      .andExpect(status().isOk());
  }

  @Test
  void expiredAndRevokedInvitesCannotBeUsed() throws Exception {
    var invite = circles.invite(circleId, owner.id);
    invites.update(
      null,
      new UpdateWrapper<CircleInvite>()
        .eq("id", invite.id())
        .set(
          "expires_at",
          LocalDateTime.now(java.time.Clock.systemUTC()).minusDays(1)
        )
    );
    mvc
      .perform(
        post("/api/invitations/" + invite.token() + "/accept")
          .with(user(principal(outsider)))
          .with(csrf())
      )
      .andExpect(status().isGone());
    var other = circles.invite(circleId, owner.id);
    circles.revoke(circleId, other.id(), owner.id);
    mvc
      .perform(get("/api/invitations/" + other.token()))
      .andExpect(status().isGone());
  }

  @Test
  void invitedRegistrationCreatesHashedUserAndMembership() throws Exception {
    var invite = circles.invite(circleId, owner.id);
    mvc
      .perform(
        post("/api/auth/register")
          .with(csrf())
          .contentType("application/json")
          .content(
            body(
              Map.of(
                "username",
                "newfriend",
                "password",
                "NewFriend2026!",
                "confirmPassword",
                "NewFriend2026!",
                "displayName",
                "新朋友",
                "invitation",
                invite.token()
              )
            )
          )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.user.displayName").value("新朋友"))
      .andExpect(jsonPath("$.circleId").doesNotExist())
      .andExpect(jsonPath("$.joinRequestId").isNumber())
      .andExpect(jsonPath("$.user.passwordHash").doesNotExist());
    var created = users.selectOne(
      new QueryWrapper<AppUser>().eq("username", "newfriend")
    );
    assertThat(
      passwords.matches("NewFriend2026!", created.passwordHash)
    ).isTrue();
    assertThat(circles.list(created.id)).isEmpty();
    var request = joinRequests.mine(created.id, null).items().getFirst();
    joinRequests.decision(circleId, request.id(), owner.id, "APPROVE", "");
    assertThat(circles.list(created.id)).hasSize(1);
    assertThat(invites.selectById(invite.id()).useCount).isEqualTo(1);
  }

  @Test
  void cannotAttachAnotherPersonsImageOrReuseAnImage() throws Exception {
    var asset = new MediaAsset();
    asset.id = "unowned";
    asset.ownerId = member.id;
    asset.storageKey = "unowned.jpg";
    asset.contentType = "image/jpeg";
    asset.fileSize = 10L;
    asset.width = 1;
    asset.height = 1;
    asset.createdAt = LocalDateTime.now(java.time.Clock.systemUTC());
    media.insert(asset);
    mvc
      .perform(
        post("/api/posts")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            body(
              input("CIRCLE", circleId, "NOTE", "偷用图片", List.of("unowned"))
            )
          )
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(get("/api/media/unowned").with(user(principal(owner))))
      .andExpect(status().isNotFound());
  }

  @Test
  void rejectsNonImageAndReencodesValidUpload() throws Exception {
    var bad = new MockMultipartFile(
      "file",
      "evil.png",
      "image/png",
      "<script>alert(1)</script>".getBytes()
    );
    mvc
      .perform(
        multipart("/api/media")
          .file(bad)
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isBadRequest());
    var buffer = new ByteArrayOutputStream();
    ImageIO.write(
      new BufferedImage(3, 2, BufferedImage.TYPE_INT_RGB),
      "png",
      buffer
    );
    var good = new MockMultipartFile(
      "file",
      "sample.png",
      "image/png",
      buffer.toByteArray()
    );
    var result = mvc
      .perform(
        multipart("/api/media")
          .file(good)
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.width").value(3))
      .andReturn();
    var imageId = json
      .readTree(result.getResponse().getContentAsString())
      .get("id")
      .asText();
    mvc
      .perform(get("/api/media/" + imageId).with(user(principal(owner))))
      .andExpect(status().isOk())
      .andExpect(header().string("Cache-Control", "no-store"));
  }

  @Test
  void duplicateReactionIsIdempotentAndDeleteIsAuthorized() throws Exception {
    posts.reaction(postId, member.id, true);
    posts.reaction(postId, member.id, true);
    mvc
      .perform(get("/api/posts/" + postId).with(user(principal(member))))
      .andExpect(jsonPath("$.post.reactionCount").value(1));
    mvc
      .perform(
        delete("/api/posts/" + postId)
          .with(user(principal(member)))
          .with(csrf())
      )
      .andExpect(status().isForbidden());
    mvc
      .perform(
        delete("/api/posts/" + postId)
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isOk());
  }

  @Test
  void scriptUrlsAndUnsupportedCoverKeysAreRejected() throws Exception {
    var input = new PostInput(
      "NOTE",
      "CIRCLE",
      circleId,
      "",
      "内容",
      null,
      "",
      "",
      "javascript:alert(1)",
      List.of()
    );
    mvc
      .perform(
        post("/api/posts")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(body(input))
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        post("/api/circles")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            body(
              Map.of(
                "name",
                "自定义",
                "description",
                "",
                "coverKey",
                "../../secret"
              )
            )
          )
      )
      .andExpect(status().isBadRequest());
  }

  @Test
  void unschemedUrlsAreValidationErrorsNotServerErrors() throws Exception {
    var input = new PostInput(
      "NOTE",
      "CIRCLE",
      circleId,
      "",
      "内容",
      null,
      "",
      "",
      "example.com/video",
      List.of()
    );
    mvc
      .perform(
        post("/api/posts")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(body(input))
      )
      .andExpect(status().isBadRequest());
  }

  @Test
  void completingTheLastInviteSlotIsIdempotent() {
    var invite = circles.invite(circleId, owner.id);
    invites.update(
      null,
      new UpdateWrapper<CircleInvite>().eq("id", invite.id()).set("max_uses", 1)
    );
    assertThat(circles.accept(invite.token(), outsider.id)).isEqualTo(circleId);
    assertThat(circles.accept(invite.token(), outsider.id)).isEqualTo(circleId);
    assertThat(invites.selectById(invite.id()).useCount).isEqualTo(1);
  }
}
