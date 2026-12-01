package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.*;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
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
class CircleAppearanceIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  CircleService circles;

  @Autowired
  AppUserMapper users;

  @Autowired
  MediaAssetMapper assets;

  @Autowired
  PostDraftMapper drafts;

  @Autowired
  DraftMediaMapper draftMedia;

  @Autowired
  MediaService media;

  @Autowired
  BlockService blockService;

  @Autowired
  ObjectMapper json;

  private AppUser owner, admin, member, outsider;
  private Long circleId;
  private final List<String> files = new ArrayList<>();

  @BeforeEach
  void setup() {
    owner = account("owner");
    admin = account("admin");
    member = account("member");
    outsider = account("outsider");
    circleId = circles.create(owner.id, "我们的地方", "介绍", "mountain").id();
    circles.addMember(circleId, admin.id, "ADMIN");
    circles.addMember(circleId, member.id, "MEMBER");
  }

  @AfterEach
  void cleanup() throws Exception {
    for (var key : files) media.storage().delete(key);
  }

  private AppUser account(String name) {
    var user = new AppUser();
    user.username = name + System.nanoTime();
    user.displayName = name;
    user.passwordHash = "test-hash";
    user.bio = "";
    user.avatarColor = "sage";
    user.authVersion = 0L;
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }

  private MemberPrincipal principal(AppUser user) {
    return new MemberPrincipal(user.id, user.username, "", 0L);
  }

  private String upload(AppUser user) throws Exception {
    var out = new ByteArrayOutputStream();
    ImageIO.write(
      new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB),
      "png",
      out
    );
    var uploaded = media.upload(
      user.id,
      new MockMultipartFile("file", "cover.png", "image/png", out.toByteArray())
    );
    files.add(assets.selectById(uploaded.id()).storageKey);
    return uploaded.id();
  }

  private CircleController.Appearance look(String id) {
    return new CircleController.Appearance(id, 72, "sea");
  }

  private CircleService.UpdateCircle input() {
    return new CircleService.UpdateCircle("我们的地方", "介绍", "mountain");
  }

  private String body(String id) throws Exception {
    var appearance = new LinkedHashMap<String, Object>();
    appearance.put("mediaId", id);
    appearance.put("position", 72);
    appearance.put("theme", "sea");
    return json.writeValueAsString(
      Map.of(
        "name",
        "我们的地方",
        "description",
        "介绍",
        "coverKey",
        "mountain",
        "appearance",
        appearance
      )
    );
  }

  @Test
  void customCoverOnlyCurrentMembersCanReadAndInviteDoesNotDiscloseIt()
    throws Exception {
    var id = upload(owner);
    circles.update(circleId, owner.id, input(), look(id));
    var detail = circles.detail(circleId, member.id);
    assertThat(detail.coverMediaId()).isEqualTo(id);
    assertThat(detail.coverPosition()).isEqualTo(72);
    assertThat(detail.theme()).isEqualTo("sea");
    mvc
      .perform(get("/api/media/" + id).with(user(principal(member))))
      .andExpect(status().isOk());
    mvc
      .perform(get("/api/media/" + id).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
    mvc.perform(get("/api/media/" + id)).andExpect(status().isUnauthorized());
    var invite = circles.invite(circleId, owner.id);
    var preview = circles.preview(invite.token());
    assertThat(preview).doesNotContainKeys("coverMediaId", "mediaId");
    assertThat(preview.toString()).doesNotContain(id);
    assertThat(assets.ownerUsage(owner.id).pending()).isZero();
  }

  @Test
  void creationAndManagerCanRetainOtherUploadersCover() throws Exception {
    var id = upload(owner);
    var created = circles.create(
      owner.id,
      "新空间",
      "介绍",
      "forest",
      look(id)
    );
    assertThat(created.coverMediaId()).isEqualTo(id);
    circles.addMember(created.id(), admin.id, "ADMIN");
    var result = circles.update(
      created.id(),
      admin.id,
      input(),
      new CircleController.Appearance(id, 25, "dusk")
    );
    assertThat(result.coverMediaId()).isEqualTo(id);
    assertThat(result.coverPosition()).isEqualTo(25);
  }

  @Test
  void coverUploaderLosesDirectAccessAfterLeavingCircle() throws Exception {
    var id = upload(admin);
    circles.update(circleId, admin.id, input(), look(id));
    circles.removeMember(circleId, admin.id, owner.id, "测试操作原因");
    mvc
      .perform(get("/api/media/" + id).with(user(principal(admin))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/media/" + id).with(user(principal(owner))))
      .andExpect(status().isOk());
  }

  @Test
  void existingMutualBlockStillProtectsPrivateCircleCover() throws Exception {
    var id = upload(admin);
    circles.update(circleId, admin.id, input(), look(id));
    blockService.add(owner.id, admin.id);
    mvc
      .perform(get("/api/media/" + id).with(user(principal(owner))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/media/" + id).with(user(principal(member))))
      .andExpect(status().isOk());
  }

  @Test
  void replacementAndDefaultCoverRevokeOldMediaAndPersistNull()
    throws Exception {
    var first = upload(owner);
    circles.update(circleId, owner.id, input(), look(first));
    var second = upload(admin);
    circles.update(circleId, admin.id, input(), look(second));
    assertThat(assets.selectById(first)).isNull();
    mvc
      .perform(get("/api/media/" + first).with(user(principal(owner))))
      .andExpect(status().isNotFound());
    circles.update(
      circleId,
      owner.id,
      input(),
      new CircleController.Appearance(null, 50, "sunset")
    );
    assertThat(circles.detail(circleId, owner.id).coverMediaId()).isNull();
    assertThat(assets.selectById(second)).isNull();
  }

  @Test
  void rejectsNonManagerForeignAndAlreadyBoundMedia() throws Exception {
    var id = upload(owner);
    mvc
      .perform(
        patch("/api/circles/" + circleId)
          .with(user(principal(member)))
          .with(csrf())
          .contentType("application/json")
          .content(body(id))
      )
      .andExpect(status().isForbidden());
    var foreign = upload(outsider);
    assertThatThrownBy(() ->
      circles.update(circleId, owner.id, input(), look(foreign))
    ).isInstanceOf(cn.between.common.ApiException.class);
    circles.update(circleId, owner.id, input(), look(id));
    assertThatThrownBy(() ->
      media.attach(owner.id, 9999L, null, List.of(id))
    ).isInstanceOf(cn.between.common.ApiException.class);
    assertThatThrownBy(() ->
      circles.create(owner.id, "其他圈子", "介绍", "forest", look(id))
    ).isInstanceOf(cn.between.common.ApiException.class);
  }

  @Test
  void draftImagesCannotBecomeCircleCoversAndInvalidAppearanceIsAtomic()
    throws Exception {
    var id = upload(owner);
    var draft = new PostDraft();
    draft.authorId = owner.id;
    draft.kind = "NOTE";
    draft.visibility = "SELF";
    draft.title = "草稿";
    draft.body = "正文";
    draft.timeLabel = "";
    draft.location = "";
    draft.linkUrl = "";
    draft.revision = 0L;
    draft.createdAt = LocalDateTime.now(Clock.systemUTC());
    draft.updatedAt = draft.createdAt;
    drafts.insert(draft);
    var link = new DraftMedia();
    link.draftId = draft.id;
    link.mediaId = id;
    link.createdAt = draft.createdAt;
    draftMedia.insert(link);
    mvc
      .perform(
        patch("/api/circles/" + circleId)
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(body(id))
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        patch("/api/circles/" + circleId)
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(body(null).replace("72", "101"))
      )
      .andExpect(status().isBadRequest());
    assertThat(circles.detail(circleId, owner.id).coverMediaId()).isNull();
    assertThat(assets.selectById(id).coverCircleId).isNull();
  }
}
