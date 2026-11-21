package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.domain.AppUser;
import cn.between.media.*;
import cn.between.persistence.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.*;
import java.util.*;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.*;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
@ExtendWith(OutputCaptureExtension.class)
class RuntimeReadinessIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  AppUserMapper users;

  @Autowired
  PasswordEncoder passwords;

  @Autowired
  MediaService media;

  @Autowired
  MediaAssetMapper assets;

  @Autowired
  UploadLimits limits;

  @Autowired
  UploadGuard guard;

  @Autowired
  UploadDayUsageMapper usage;

  private AppUser owner;
  private long ownerBytes;
  private int daily, pending;
  private final List<String> files = new ArrayList<>();

  @BeforeEach
  void setup() {
    ownerBytes = limits.getMaxOwnerBytes();
    daily = limits.getMaxDailyImages();
    pending = limits.getMaxPendingImages();
    owner = new AppUser();
    owner.username = "runtime-owner";
    owner.displayName = "测试作者";
    owner.passwordHash = passwords.encode("Testing2026!");
    owner.bio = "";
    owner.avatarColor = "sage";
    owner.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(owner);
  }

  @AfterEach
  void cleanup() throws Exception {
    limits.setMaxOwnerBytes(ownerBytes);
    limits.setMaxDailyImages(daily);
    limits.setMaxPendingImages(pending);
    for (var key : files) media.storage().delete(key);
  }

  private MockMultipartFile image() throws Exception {
    var data = new ByteArrayOutputStream();
    ImageIO.write(
      new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB),
      "png",
      data
    );
    return new MockMultipartFile(
      "file",
      "private-original-name.png",
      "image/png",
      data.toByteArray()
    );
  }

  private MemberPrincipal principal() {
    return new MemberPrincipal(owner.id, owner.username, owner.passwordHash);
  }

  private String upload() throws Exception {
    var result = media.upload(owner.id, image());
    files.add(assets.selectById(result.id()).storageKey);
    return result.id();
  }

  @Test
  void probesAreAnonymousMinimalAndDoNotCreateSessions() throws Exception {
    for (var endpoint : List.of("/api/health/live", "/api/health/ready")) {
      mvc
        .perform(get(endpoint))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("UP"))
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(header().doesNotExist("Set-Cookie"));
    }
  }

  @Test
  void unknownRoutesDoNotBecomeServerErrorsOrLogRawPaths(CapturedOutput output) throws Exception {
    mvc.perform(get("/api/unknown/never-log-this-path").with(user(principal())))
      .andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
    assertThat(output.getOut()).doesNotContain("never-log-this-path");
  }

  @Test
  void requestNumberIsServerGeneratedAndAlsoAppearsInErrorBody(
    CapturedOutput output
  ) throws Exception {
    var result = mvc
      .perform(get("/api/posts").header("X-Request-ID", "client-forged"))
      .andExpect(status().isUnauthorized())
      .andExpect(jsonPath("$.requestId").isString())
      .andReturn();
    var id = result.getResponse().getHeader("X-Request-ID");
    assertThat(id).matches("[0-9a-f-]{36}").isNotEqualTo("client-forged");
    assertThat(result.getResponse().getContentAsString()).contains(id);
    String token = UUID.randomUUID().toString();
    mvc
      .perform(
        get("/api/public/posts/" + token).queryParam(
          "secret",
          "private-query-value"
        )
      )
      .andExpect(status().isNotFound());
    assertThat(output.getOut())
      .contains("route=/api/public/posts/{token}")
      .doesNotContain(token, "private-query-value", "client-forged");
  }

  @Test
  void busyUploadReturnsRetryAndPermitIsReleasedAfterBadImage()
    throws Exception {
    guard.acquire();
    try {
      mvc
        .perform(
          multipart("/api/media")
            .file(image())
            .with(user(principal()))
            .with(csrf())
        )
        .andExpect(status().isTooManyRequests())
        .andExpect(jsonPath("$.code").value("UPLOAD_BUSY"))
        .andExpect(header().string("Retry-After", "2"));
    } finally {
      guard.release();
    }
    assertThatThrownBy(() ->
      media.upload(owner.id, new MockMultipartFile("file", new byte[] { 1, 2 }))
    ).isInstanceOf(cn.between.common.ApiException.class);
    assertThat(upload()).isNotBlank();
  }

  @Test
  void pendingQuotaIsAccountSpecific() throws Exception {
    limits.setMaxPendingImages(1);
    upload();
    mvc
      .perform(
        multipart("/api/media")
          .file(image())
          .with(user(principal()))
          .with(csrf())
      )
      .andExpect(status().isTooManyRequests())
      .andExpect(jsonPath("$.code").value("UPLOAD_QUOTA"));
    assertThat(
      usage.count(owner.id, LocalDate.now(Clock.systemUTC()))
    ).isEqualTo(1);
  }

  @Test
  void deletingMetadataDoesNotResetDailyQuota() throws Exception {
    limits.setMaxDailyImages(1);
    var id = upload();
    assets.deleteById(id);
    mvc
      .perform(
        multipart("/api/media")
          .file(image())
          .with(user(principal()))
          .with(csrf())
      )
      .andExpect(status().isTooManyRequests())
      .andExpect(jsonPath("$.code").value("UPLOAD_QUOTA"));
    assertThat(
      usage.count(owner.id, LocalDate.now(Clock.systemUTC()))
    ).isEqualTo(1);
  }

  @Test
  void byteQuotaRejectsBeforeWritingAndDoesNotConsumeDayQuota()
    throws Exception {
    limits.setMaxOwnerBytes(1);
    mvc
      .perform(
        multipart("/api/media")
          .file(image())
          .with(user(principal()))
          .with(csrf())
      )
      .andExpect(status().isPayloadTooLarge())
      .andExpect(jsonPath("$.code").value("STORAGE_QUOTA"));
    assertThat(
      usage.count(owner.id, LocalDate.now(Clock.systemUTC()))
    ).isZero();
  }
}
