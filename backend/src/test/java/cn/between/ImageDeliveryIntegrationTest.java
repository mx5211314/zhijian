package cn.between;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.AppUser;
import cn.between.media.MediaService;
import cn.between.persistence.AppUserMapper;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
class ImageDeliveryIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired MediaService media;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  AppUser owner, friend, outsider;
  Long circleId;

  @BeforeEach
  void setup() {
    owner = account(); friend = account(); outsider = account();
    circleId = circles.create(owner.id, "照片尺寸测试", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  @Test
  void generatesEveryAllowedSizePreservingAspectAndPrivateHeaders() throws Exception {
    String id = upload(1600, 1000, false);
    publish(id);
    for (int width : new int[] {160, 320, 640, 960, 1280}) {
      var response = mvc.perform(get("/api/media/" + id).param("width", "" + width)
          .with(user(principal(friend))))
        .andExpect(status().isOk()).andExpect(content().contentType("image/jpeg"))
        .andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(header().string("X-Content-Type-Options", "nosniff"))
        .andReturn().getResponse();
      var decoded = ImageIO.read(new ByteArrayInputStream(response.getContentAsByteArray()));
      assertThat(decoded.getWidth()).isEqualTo(width);
      assertThat(decoded.getHeight()).isEqualTo((int) Math.round(width * 1000.0 / 1600));
    }
  }

  @Test
  void keepsOriginalEndpointAndDoesNotEnlargeSmallImages() throws Exception {
    String id = upload(60, 100, false);
    for (String suffix : new String[] {"", "?width=1280"}) {
      var response = mvc.perform(get("/api/media/" + id + suffix).with(user(principal(owner))))
        .andExpect(status().isOk()).andReturn().getResponse();
      var decoded = ImageIO.read(new ByteArrayInputStream(response.getContentAsByteArray()));
      assertThat(decoded.getWidth()).isEqualTo(60);
      assertThat(decoded.getHeight()).isEqualTo(100);
    }
  }

  @Test
  void preservesTransparentPng() throws Exception {
    String id = upload(800, 400, true);
    var bytes = mvc.perform(get("/api/media/" + id).param("width", "320")
        .with(user(principal(owner))))
      .andExpect(status().isOk()).andExpect(content().contentType("image/png"))
      .andReturn().getResponse().getContentAsByteArray();
    var decoded = ImageIO.read(new ByteArrayInputStream(bytes));
    assertThat(decoded.getWidth()).isEqualTo(320);
    assertThat(decoded.getHeight()).isEqualTo(160);
    assertThat(decoded.getColorModel().hasAlpha()).isTrue();
    assertThat(decoded.getRGB(319, 159) >>> 24).isZero();
  }

  @Test
  void rejectsArbitrarySizesWithoutGeneratingVariants() throws Exception {
    String id = upload(800, 400, false);
    for (String width : List.of("0", "-1", "500", "999999999", "hello"))
      mvc.perform(get("/api/media/" + id).param("width", width).with(user(principal(owner))))
        .andExpect(status().isBadRequest());
  }

  @Test
  void outsiderAndPendingPhotosCannotBypassAccessWithSize() throws Exception {
    String pending = upload(800, 400, false);
    mvc.perform(get("/api/media/" + pending).param("width", "320")
      .with(user(principal(friend)))).andExpect(status().isNotFound());
    publish(pending);
    mvc.perform(get("/api/media/" + pending).param("width", "320")
      .with(user(principal(outsider)))).andExpect(status().isNotFound());
    mvc.perform(get("/api/media/" + pending).param("width", "320"))
      .andExpect(status().isUnauthorized());
  }

  @Test
  void cacheHitStillChecksMembership() throws Exception {
    String id = upload(800, 400, false);
    publish(id);
    mvc.perform(get("/api/media/" + id).param("width", "320")
      .with(user(principal(friend)))).andExpect(status().isOk());
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    mvc.perform(get("/api/media/" + id).param("width", "320")
      .with(user(principal(friend)))).andExpect(status().isNotFound());
  }

  @Test
  void cachedThumbnailDoesNotOutliveMissingOriginal() throws Exception {
    String id = upload(800, 400, false);
    mvc.perform(get("/api/media/" + id).param("width", "320")
      .with(user(principal(owner)))).andExpect(status().isOk());
    var asset = media.readable(id, owner.id);
    media.storage().delete(asset.storageKey);
    mvc.perform(get("/api/media/" + id).param("width", "320")
      .with(user(principal(owner)))).andExpect(status().isNotFound());
  }

  private void publish(String id) {
    posts.create(owner.id, new PostInput("MEMORY", "CIRCLE", circleId, "海边",
      "一起拍的照片", null, "", "", "", List.of(id)));
  }

  private String upload(int width, int height, boolean transparent) throws Exception {
    var image = new BufferedImage(width, height, transparent ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
    var graphics = image.createGraphics();
    graphics.setColor(Color.GREEN); graphics.fillRect(0, 0, width / 2, height); graphics.dispose();
    var bytes = new ByteArrayOutputStream();
    String format = transparent ? "png" : "jpg";
    ImageIO.write(image, format, bytes); image.flush();
    return media.upload(owner.id, new MockMultipartFile("file", "photo." + format,
      transparent ? "image/png" : "image/jpeg", bytes.toByteArray())).id();
  }

  private AppUser account() {
    var account = new AppUser();
    account.username = "img_" + UUID.randomUUID().toString().substring(0, 12);
    account.passwordHash = "unused"; account.displayName = "图片测试";
    account.bio = ""; account.avatarColor = "sage";
    account.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(account); return account;
  }
  private MemberPrincipal principal(AppUser account) {
    return new MemberPrincipal(account.id, account.username, "", 0L);
  }
}
