package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.*;
import cn.between.common.*;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import cn.between.publication.PublicationService;
import cn.between.safety.BlockService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.*;
import java.util.*;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class AvatarIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  CircleService circles;

  @Autowired
  AccessPolicy access;

  @Autowired
  AppUserMapper users;

  @Autowired
  MediaAssetMapper assets;

  @Autowired
  PostMapper posts;

  @Autowired
  PostDraftMapper drafts;

  @Autowired
  DraftMediaMapper draftMedia;

  @Autowired
  MediaService media;

  @Autowired
  BlockService blocks;

  @Autowired
  PublicationService publications;

  @Autowired
  ObjectMapper json;

  private AppUser owner, friend, stranger;
  private Long circleId;
  private final List<String> files = new ArrayList<>();

  @BeforeEach
  void setup() {
    owner = account("owner");
    friend = account("friend");
    stranger = account("stranger");
    circleId = circles.create(owner.id, "头像权限", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  @AfterEach
  void cleanup() throws Exception {
    for (var key : files) media.storage().delete(key);
  }

  private AppUser account(String name) {
    var u = new AppUser();
    u.username = name + System.nanoTime();
    u.displayName = name;
    u.bio = "";
    u.passwordHash = "test-hash";
    u.avatarColor = "sage";
    u.authVersion = 0L;
    u.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(u);
    return u;
  }

  private MemberPrincipal principal(AppUser u) {
    return new MemberPrincipal(u.id, u.username, "", 0L);
  }

  private String upload(AppUser u) throws Exception {
    var bytes = new ByteArrayOutputStream();
    ImageIO.write(
      new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB),
      "png",
      bytes
    );
    var result = media.upload(
      u.id,
      new MockMultipartFile(
        "file",
        "avatar.png",
        "image/png",
        bytes.toByteArray()
      )
    );
    files.add(assets.selectById(result.id()).storageKey);
    return result.id();
  }

  private String body(String id) throws Exception {
    var avatar = new HashMap<String, Object>();
    avatar.put("mediaId", id);
    return json.writeValueAsString(
      Map.of(
        "displayName",
        "新昵称",
        "bio",
        "简介",
        "avatarColor",
        "blue",
        "avatar",
        avatar
      )
    );
  }

  private void save(AppUser u, String id) throws Exception {
    mvc
      .perform(
        patch("/api/profile")
          .with(user(principal(u)))
          .with(csrf())
          .contentType("application/json")
          .content(body(id))
      )
      .andExpect(status().isOk());
  }

  private Post post(String visibility) {
    var p = new Post();
    p.authorId = owner.id;
    p.circleId = "SELF".equals(visibility) ? null : circleId;
    p.kind = "NOTE";
    p.visibility = visibility;
    p.title = "正文";
    p.body = "记录";
    p.timeLabel = "";
    p.location = "";
    p.linkUrl = "";
    p.createdAt = LocalDateTime.now(Clock.systemUTC());
    p.updatedAt = p.createdAt;
    p.revision = 0L;
    p.moderationHidden = false;
    posts.insert(p);
    return p;
  }

  @Test
  void ownerAndCurrentFriendsCanReadButAnonymousAndStrangersCannot()
    throws Exception {
    var id = upload(owner);
    save(owner, id);
    mvc
      .perform(get("/api/auth/me").with(user(principal(owner))))
      .andExpect(jsonPath("$.avatarMediaId").value(id))
      .andExpect(jsonPath("$.avatarUrl").value("/api/media/" + id));
    for (var u : List.of(owner, friend))
      mvc
        .perform(get("/api/media/" + id).with(user(principal(u))))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"));
    mvc
      .perform(get("/api/media/" + id).with(user(principal(stranger))))
      .andExpect(status().isNotFound());
    mvc.perform(get("/api/media/" + id)).andExpect(status().isUnauthorized());
    assertThat(
      access.userView(users.selectById(owner.id), friend.id).avatarMediaId()
    ).isEqualTo(id);
    assertThat(
      access.userView(users.selectById(owner.id), stranger.id).avatarMediaId()
    ).isNull();
    assertThat(Views.user(users.selectById(owner.id)).avatarUrl()).isNull();
  }

  @Test
  void leavingAndMutualBlocksRevokeDirectReadAndProjection() throws Exception {
    var id = upload(friend);
    save(friend, id);
    blocks.add(owner.id, friend.id);
    mvc
      .perform(get("/api/media/" + id).with(user(principal(owner))))
      .andExpect(status().isNotFound());
    assertThat(
      access.userView(users.selectById(friend.id), owner.id).avatarUrl()
    ).isNull();
    blocks.remove(owner.id, friend.id);
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    mvc
      .perform(get("/api/media/" + id).with(user(principal(owner))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/media/" + id).with(user(principal(friend))))
      .andExpect(status().isOk());
    assertThat(
      access.userView(users.selectById(friend.id), owner.id).avatarUrl()
    ).isNull();
  }

  @Test
  void replacingRestoringAndDuplicateSaveAreAtomicAndRetainSecurityFields()
    throws Exception {
    var first = upload(owner);
    save(owner, first);
    save(owner, first);
    assertThat(assets.ownerUsage(owner.id).pending()).isZero();
    assertThat(users.selectById(owner.id).passwordHash).isEqualTo("test-hash");
    assertThat(users.selectById(owner.id).authVersion).isZero();
    var next = upload(owner);
    save(owner, next);
    assertThat(assets.selectById(first)).isNull();
    mvc
      .perform(get("/api/media/" + first).with(user(principal(owner))))
      .andExpect(status().isNotFound());
    save(owner, null);
    save(owner, null);
    assertThat(users.selectById(owner.id).avatarMediaId).isNull();
    assertThat(assets.selectById(next)).isNull();
  }

  @Test
  void missingAvatarInputPreservesSavedPhotoAndCsrfIsRequired()
    throws Exception {
    var id = upload(owner);
    save(owner, id);
    var input =
      "{\"displayName\":\"文字\",\"bio\":\"\",\"avatarColor\":\"sage\"}";
    mvc
      .perform(
        patch("/api/profile")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(input)
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.avatarMediaId").value(id));
    mvc
      .perform(
        patch("/api/profile")
          .with(user(principal(owner)))
          .contentType("application/json")
          .content(body(null))
      )
      .andExpect(status().isForbidden());
  }

  @Test
  void foreignPostedAndCoverPhotosCannotReplaceAvatar() throws Exception {
    var current = upload(owner);
    save(owner, current);
    var foreign = upload(stranger);
    var posted = upload(owner);
    media.attach(owner.id, post("SELF").id, null, List.of(posted));
    var cover = upload(owner);
    circles.update(
      circleId,
      owner.id,
      new CircleService.UpdateCircle("头像权限", "", "forest"),
      new CircleController.Appearance(cover, 50, "forest")
    );
    for (var id : List.of(
      foreign,
      posted,
      cover,
      UUID.randomUUID().toString()
    )) {
      mvc
        .perform(
          patch("/api/profile")
            .with(user(principal(owner)))
            .with(csrf())
            .contentType("application/json")
            .content(body(id))
        )
        .andExpect(status().isBadRequest());
      assertThat(users.selectById(owner.id).avatarMediaId).isEqualTo(current);
      assertThat(assets.selectById(current)).isNotNull();
    }
  }

  @Test
  void draftPhotosCannotBecomeAvatarsAndAvatarsCannotBindContentOrCovers()
    throws Exception {
    var id = upload(owner);
    var d = new PostDraft();
    d.authorId = owner.id;
    d.kind = "NOTE";
    d.visibility = "SELF";
    d.title = "";
    d.body = "";
    d.timeLabel = "";
    d.location = "";
    d.linkUrl = "";
    d.revision = 0L;
    d.createdAt = LocalDateTime.now(Clock.systemUTC());
    d.updatedAt = d.createdAt;
    drafts.insert(d);
    media.replaceDraft(d.id, owner.id, List.of(id));
    mvc
      .perform(
        patch("/api/profile")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(body(id))
      )
      .andExpect(status().isBadRequest());
    var avatar = upload(owner);
    save(owner, avatar);
    assertThatThrownBy(() ->
      media.attach(owner.id, post("CIRCLE").id, null, List.of(avatar))
    ).isInstanceOf(ApiException.class);
    assertThatThrownBy(() ->
      media.replaceDraft(d.id, owner.id, List.of(avatar))
    ).isInstanceOf(ApiException.class);
    assertThatThrownBy(() ->
      media.setCircleCover(circleId, owner.id, null, avatar)
    ).isInstanceOf(ApiException.class);
    assertThat(draftMedia.imageIds(d.id)).containsExactly(id);
  }

  @Test
  void publicSharingNeverIncludesOrAuthorizesPrivateAvatar() throws Exception {
    var id = upload(owner);
    save(owner, id);
    var p = post("CIRCLE");
    var status = publications.publish(
      p.id,
      owner.id,
      p.revision,
      true,
      new PublicationService.Options(false, false, false)
    );
    var token = status.path().substring(status.path().lastIndexOf('/') + 1);
    var result = json.writeValueAsString(publications.read(token, stranger.id));
    assertThat(result).doesNotContain(
      id,
      "avatarMediaId",
      "avatarUrl",
      owner.username
    );
    assertThatThrownBy(() ->
      publications.readableMedia(token, id, stranger.id)
    ).isInstanceOf(ApiException.class);
    assertThat(assets.ownerUsage(owner.id).bytes()).isEqualTo(
      assets.selectById(id).fileSize
    );
  }
}
