package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.*;
import cn.between.common.Views;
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
class ProfileCoverIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  AppUserMapper users;

  @Autowired
  MediaAssetMapper assets;

  @Autowired
  MediaService media;

  @Autowired
  CircleService circles;

  @Autowired
  AccessPolicy access;

  @Autowired
  BlockService blocks;

  @Autowired
  ObjectMapper json;

  private AppUser owner, friend, stranger;
  private Long circleId;
  private final List<String> files = new ArrayList<>();

  @BeforeEach
  void setup() {
    owner = account("owner");
    friend = account("friend");
    stranger = account("other");
    circleId = circles.create(owner.id, "个人封面权限", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  @AfterEach
  void cleanupFiles() throws Exception {
    for (var file : files) media.storage().delete(file);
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
      new BufferedImage(8, 4, BufferedImage.TYPE_INT_RGB),
      "png",
      bytes
    );
    var result = media.upload(
      u.id,
      new MockMultipartFile(
        "file",
        "cover.png",
        "image/png",
        bytes.toByteArray()
      )
    );
    files.add(assets.selectById(result.id()).storageKey);
    return result.id();
  }

  private org.springframework.test.web.servlet.ResultActions cover(
    String id,
    int position
  ) throws Exception {
    var cover = new HashMap<String, Object>();
    cover.put("mediaId", id);
    cover.put("position", position);
    return mvc.perform(
      patch("/api/profile")
        .with(user(principal(owner)))
        .with(csrf())
        .contentType("application/json")
        .content(
          json.writeValueAsString(
            Map.of(
              "displayName",
              owner.displayName,
              "bio",
              "",
              "avatarColor",
              "sage",
              "cover",
              cover
            )
          )
        )
    );
  }

  @Test
  void coverSavesPositionAndOnlyAuthorizedUsersRead() throws Exception {
    var id = upload(owner);
    cover(id, 77)
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.profileCoverUrl").value("/api/media/" + id))
      .andExpect(jsonPath("$.profileCoverPosition").value(77));
    assertThat(assets.ownerUsage(owner.id).pending()).isZero();
    mvc
      .perform(get("/api/media/" + id).with(user(principal(owner))))
      .andExpect(status().isOk());
    mvc
      .perform(get("/api/media/" + id).with(user(principal(friend))))
      .andExpect(status().isOk());
    mvc
      .perform(get("/api/media/" + id).with(user(principal(stranger))))
      .andExpect(status().isNotFound());
    mvc.perform(get("/api/media/" + id)).andExpect(status().isUnauthorized());
    assertThat(
      access
        .userView(users.selectById(owner.id), friend.id)
        .profileCoverMediaId()
    ).isEqualTo(id);
    assertThat(
      access
        .userView(users.selectById(owner.id), stranger.id)
        .profileCoverMediaId()
    ).isNull();
    assertThat(
      Views.user(users.selectById(owner.id)).profileCoverMediaId()
    ).isNull();
  }

  @Test
  void leavingCircleOrBlockingRemovesDirectAccess() throws Exception {
    var id = upload(owner);
    cover(id, 50).andExpect(status().isOk());
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    mvc
      .perform(get("/api/media/" + id).with(user(principal(friend))))
      .andExpect(status().isNotFound());
    circles.addMember(circleId, friend.id, "MEMBER");
    blocks.add(friend.id, owner.id);
    mvc
      .perform(get("/api/media/" + id).with(user(principal(friend))))
      .andExpect(status().isNotFound());
  }

  @Test
  void replacementRestoreAndSameImageSaveKeepReferencesConsistent()
    throws Exception {
    var first = upload(owner);
    cover(first, 50).andExpect(status().isOk());
    cover(first, 23).andExpect(status().isOk());
    var second = upload(owner);
    cover(second, 70).andExpect(status().isOk());
    assertThat(assets.selectById(first)).isNull();
    mvc
      .perform(get("/api/media/" + first).with(user(principal(owner))))
      .andExpect(status().isNotFound());
    cover(null, 50)
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.profileCoverUrl").doesNotExist());
    assertThat(users.selectById(owner.id).profileCoverMediaId).isNull();
    assertThat(assets.selectById(second)).isNull();
  }

  @Test
  void cannotStealPhotoReuseAvatarOrAttachCoverToPost() throws Exception {
    var stolen = upload(stranger);
    cover(stolen, 50).andExpect(status().isBadRequest());
    var own = upload(owner);
    media.setAvatar(owner.id, null, own);
    cover(own, 50).andExpect(status().isBadRequest());
    var cover = upload(owner);
    cover(cover, 50).andExpect(status().isOk());
    assertThatThrownBy(() ->
      media.attach(owner.id, 1L, null, List.of(cover))
    ).isInstanceOf(cn.between.common.ApiException.class);
  }

  @Test
  void outOfRangePositionRejectedAndOmittedCoverPreservesPhoto()
    throws Exception {
    var id = upload(owner);
    cover(id, 50).andExpect(status().isOk());
    cover(id, 101).andExpect(status().isBadRequest());
    mvc
      .perform(
        patch("/api/profile")
          .with(user(principal(owner)))
          .with(csrf())
          .contentType("application/json")
          .content(
            json.writeValueAsString(
              Map.of("displayName", "新昵称", "bio", "", "avatarColor", "sage")
            )
          )
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.profileCoverMediaId").value(id));
  }
}
