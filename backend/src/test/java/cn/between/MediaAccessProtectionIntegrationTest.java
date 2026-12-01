package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.media.*;
import cn.between.persistence.*;
import cn.between.publication.PublicationService;
import cn.between.shareditem.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class MediaAccessProtectionIntegrationTest {

  @Autowired
  MockMvc mvc;

  @Autowired
  ObjectMapper json;

  @Autowired
  MediaService media;

  @Autowired
  MediaAssetMapper assets;

  @Autowired
  AppUserMapper users;

  @Autowired
  CircleMapper circleRows;

  @Autowired
  CircleService circles;

  @Autowired
  PostService posts;

  @Autowired
  PublicationService publications;

  @Autowired
  UploadLimits limits;

  @Autowired
  UploadDayUsageMapper usage;

  @Autowired
  SharedItemService items;

  @Autowired
  SharedItemPhotos itemPhotos;

  @Autowired
  SharedItemPhotoMapper photoRows;

  AppUser owner, friend, stranger;
  Long circleId;
  int previousDaily;

  @BeforeEach
  void setup() {
    previousDaily = limits.getMaxDailyImages();
    owner = account();
    friend = account();
    stranger = account();
    circleId = circles.create(owner.id, "媒体保护验证", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  @AfterEach
  void restoreLimits() {
    limits.setMaxDailyImages(previousDaily);
  }

  @ParameterizedTest
  @ValueSource(strings = { "jpg", "png" })
  void uploadHidesFilenameAndStripsMetadataFromOriginalAndThumbnail(
    String format
  ) throws Exception {
    var response = mvc
      .perform(
        multipart("/api/media")
          .file(
            new MockMultipartFile(
              "file",
              "private-trip-name." + format,
              "application/octet-stream",
              MediaProtectionFixtures.privateImage(format)
            )
          )
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.storageKey").doesNotExist())
      .andExpect(jsonPath("$.filename").doesNotExist())
      .andReturn()
      .getResponse()
      .getContentAsString();
    String id = json.readTree(response).get("id").asText();
    var asset = assets.selectById(id);
    assertThat(id).matches("[0-9a-f-]{36}");
    assertThat(asset.storageKey).isEqualTo(id + "." + format);
    assertThat(response).doesNotContain(
      "private-trip-name",
      asset.storageKey,
      MediaProtectionFixtures.SECRET
    );
    for (String suffix : List.of("", "?width=320")) {
      var read = mvc
        .perform(get("/api/media/" + id + suffix).with(user(principal(owner))))
        .andExpect(status().isOk())
        .andExpect(header().string("Cache-Control", "no-store"))
        .andExpect(
          header().string(
            "Content-Disposition",
            "inline; filename=\"image." + format + "\""
          )
        )
        .andExpect(header().string("X-Content-Type-Options", "nosniff"))
        .andReturn()
        .getResponse();
      assertThat(
        new String(read.getContentAsByteArray(), StandardCharsets.ISO_8859_1)
      ).doesNotContain(
        MediaProtectionFixtures.SECRET,
        "Exif",
        "eXIf",
        "tEXt",
        "adobe.com"
      );
      assertThat(
        read.getHeaderNames().stream().map(read::getHeader).toList().toString()
      ).doesNotContain(asset.storageKey, "private-trip-name");
    }
    mvc
      .perform(
        get("/api/media/" + asset.storageKey).with(user(principal(owner)))
      )
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/uploads/" + asset.storageKey).with(user(principal(owner))))
      .andExpect(status().isForbidden());
  }

  @Test
  void deletedMetadataDeniesOldUrlsEvenWithFileAndCachedThumbnail()
    throws Exception {
    String id = upload(owner);
    var asset = assets.selectById(id);
    warm(id, owner);
    assets.deleteById(id);
    assertThat(media.storage().read(asset.storageKey).exists()).isTrue();
    denied(id, owner);
  }

  @Test
  void deletedPostDeniesOwnerAndMemberWithCachedThumbnail() throws Exception {
    String id = upload(owner);
    var post = publish(id);
    warm(id, friend);
    posts.delete(post, owner.id);
    denied(id, owner);
    denied(id, friend);
  }

  @Test
  void removedPhotoCannotBeReadUsingOriginalOrThumbnailUrl() throws Exception {
    String id = upload(owner);
    Long post = publish(id);
    warm(id, friend);
    posts.edit(
      post,
      owner.id,
      new EditPostInput(0L, "删除照片", "保留文字", null, "", "", "", List.of())
    );
    assertThat(assets.selectById(id)).isNull();
    denied(id, owner);
    denied(id, friend);
  }

  @Test
  void removedMemberAndOutsiderCannotUseCachedImages() throws Exception {
    String id = upload(owner);
    publish(id);
    warm(id, friend);
    denied(id, stranger);
    circles.removeMember(circleId, friend.id, owner.id, "图片权限回归：移出成员");
    denied(id, friend);
    mvc.perform(get("/api/media/" + id)).andExpect(status().isUnauthorized());
  }

  @Test
  void staleCircleCoverReferenceDoesNotGrantAccess() throws Exception {
    String id = upload(owner);
    assets.update(
      null,
      new UpdateWrapper<MediaAsset>()
        .eq("id", id)
        .set("cover_circle_id", circleId)
    );
    circleRows.update(
      null,
      new UpdateWrapper<Circle>().eq("id", circleId).set("cover_media_id", id)
    );
    warm(id, friend);
    circleRows.update(
      null,
      new UpdateWrapper<Circle>().eq("id", circleId).set("cover_media_id", null)
    );
    denied(id, owner);
    denied(id, friend);
  }

  @Test
  void publicImageLinkExpiresOnRevokeAndDeletion() throws Exception {
    String id = upload(owner);
    Long post = publish(id);
    var sharing = publications.publish(
      post,
      owner.id,
      0L,
      true,
      new PublicationService.Options(false, false, false)
    );
    String path =
      "/api/public/posts/" +
      sharing.path().substring("/share/".length()) +
      "/media/" +
      id;
    mvc
      .perform(get(path))
      .andExpect(status().isOk())
      .andExpect(header().string("Cache-Control", "no-store"))
      .andExpect(
        header().string("Content-Disposition", "inline; filename=\"image.png\"")
      );
    // 公开分享不能成为私有原图接口的登录凭据。
    mvc.perform(get("/api/media/" + id)).andExpect(status().isUnauthorized());
    publications.revoke(post, owner.id);
    mvc.perform(get(path)).andExpect(status().isNotFound());
    sharing = publications.publish(
      post,
      owner.id,
      0L,
      true,
      new PublicationService.Options(false, false, false)
    );
    path =
      "/api/public/posts/" +
      sharing.path().substring("/share/".length()) +
      "/media/" +
      id;
    mvc.perform(get(path)).andExpect(status().isOk());
    posts.delete(post, owner.id);
    mvc.perform(get(path)).andExpect(status().isNotFound());
  }

  @Test
  void sharedItemPhotosHavePrivateHeadersAndFailAfterDeletionOrRemoval()
    throws Exception {
    var item = createItem();
    String path = item.photos().getFirst().url();
    mvc
      .perform(get(path).with(user(principal(friend))))
      .andExpect(status().isOk())
      .andExpect(header().string("Cache-Control", "private, no-store"))
      .andExpect(
        header().string("Content-Disposition", "inline; filename=\"image.png\"")
      );
    mvc
      .perform(get(path).with(user(principal(stranger))))
      .andExpect(status().isNotFound());
    circles.removeMember(circleId, friend.id, owner.id, "图片权限回归：移出成员");
    mvc
      .perform(get(path).with(user(principal(friend))))
      .andExpect(status().isNotFound());
    items.delete(circleId, item.id(), owner.id, item.revision());
    mvc
      .perform(get(path).with(user(principal(owner))))
      .andExpect(status().isNotFound());
  }

  @Test
  void sharedItemMissingFileReturnsNotFound() throws Exception {
    var item = createItem();
    var photo = photoRows.selectById(item.photos().getFirst().id());
    var resource = itemPhotos.read(photo.storageKey);
    java.nio.file.Files.delete(resource.getFile().toPath());
    mvc
      .perform(get(item.photos().getFirst().url()).with(user(principal(owner))))
      .andExpect(status().isNotFound());
  }

  @Test
  void sharedItemDirectUploadsAlsoStripPrivateMetadata() throws Exception {
    var item = items.create(
      circleId,
      owner.id,
      registration(),
      List.of(
        new MockMultipartFile(
          "photos",
          "secret.png",
          "image/png",
          MediaProtectionFixtures.privateImage("png")
        )
      )
    );
    var bytes = mvc
      .perform(get(item.photos().getFirst().url()).with(user(principal(owner))))
      .andExpect(status().isOk())
      .andReturn()
      .getResponse()
      .getContentAsByteArray();
    assertThat(new String(bytes, StandardCharsets.ISO_8859_1)).doesNotContain(
      MediaProtectionFixtures.SECRET,
      "eXIf",
      "tEXt"
    );
  }

  @Test
  void dailyQuotaIsAccountSpecificAndDeletingOrPublishingDoesNotRefund()
    throws Exception {
    limits.setMaxDailyImages(2);
    String first = upload(owner);
    publish(first);
    String second = upload(owner);
    assets.deleteById(second);
    assertThatThrownBy(() -> upload(owner)).isInstanceOfSatisfying(
      ApiException.class,
      e -> {
        assertThat(e.status).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(e.code).isEqualTo("UPLOAD_QUOTA");
        assertThat(e.getMessage()).contains("今天");
      }
    );
    assertThat(upload(friend)).isNotBlank();
    assertThat(usage.count(owner.id, today())).isEqualTo(2);
    assertThat(usage.count(friend.id, today())).isEqualTo(1);
  }

  @Test
  void previousDayUsageDoesNotConsumeCurrentDay() throws Exception {
    limits.setMaxDailyImages(1);
    usage.increment(owner.id, today().minusDays(1), 10);
    assertThat(upload(owner)).isNotBlank();
    assertThat(usage.count(owner.id, today())).isEqualTo(1);
    assertThat(usage.count(owner.id, today().minusDays(1))).isEqualTo(1);
  }

  @Test
  void sharedItemsAndOrdinaryImagesShareOneDailyQuotaInBothDirections()
    throws Exception {
    limits.setMaxDailyImages(1);
    upload(owner);
    assertThatThrownBy(this::createItem).isInstanceOfSatisfying(
      ApiException.class,
      e -> assertThat(e.code).isEqualTo("UPLOAD_QUOTA")
    );
    items.create(
      circleId,
      friend.id,
      new SharedItemContracts.Registration(
        "相机",
        "",
        friend.id,
        UUID.randomUUID().toString()
      ),
      List.of(MediaProtectionFixtures.file("png"))
    );
    assertThatThrownBy(() -> upload(friend)).isInstanceOfSatisfying(
      ApiException.class,
      e -> assertThat(e.code).isEqualTo("UPLOAD_QUOTA")
    );
    assertThat(usage.count(owner.id, today())).isEqualTo(1);
    assertThat(usage.count(friend.id, today())).isEqualTo(1);
  }

  @Test
  void batchCannotPartiallyConsumeRemainingQuota() throws Exception {
    limits.setMaxDailyImages(2);
    upload(owner);
    var prepared = itemPhotos.prepare(
      List.of(
        MediaProtectionFixtures.file("png"),
        MediaProtectionFixtures.file("png")
      )
    );
    long before = photoRows.selectCount(
      new QueryWrapper<SharedItemPhoto>().eq("uploader_id", owner.id)
    );
    assertThatThrownBy(() ->
      itemPhotos.save(1L, null, owner.id, prepared)
    ).isInstanceOfSatisfying(ApiException.class, e ->
      assertThat(e.code).isEqualTo("UPLOAD_QUOTA")
    );
    assertThat(usage.count(owner.id, today())).isEqualTo(1);
    assertThat(
      photoRows.selectCount(
        new QueryWrapper<SharedItemPhoto>().eq("uploader_id", owner.id)
      )
    ).isEqualTo(before);
  }

  @Test
  void badImagesReturn400WithoutConsumingQuotaAndPermit() throws Exception {
    byte[] truncated = Arrays.copyOf(MediaProtectionFixtures.image("png"), 40);
    mvc
      .perform(
        multipart("/api/media")
          .file(
            new MockMultipartFile("file", "private.png", "image/png", truncated)
          )
          .with(user(principal(owner)))
          .with(csrf())
      )
      .andExpect(status().isBadRequest())
      .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    assertThat(usage.count(owner.id, today())).isZero();
    assertThat(upload(owner)).isNotBlank();
  }

  private LocalDate today() {
    return LocalDate.now(Clock.systemUTC());
  }

  private String upload(AppUser actor) throws Exception {
    return media.upload(actor.id, MediaProtectionFixtures.file("png")).id();
  }

  private Long publish(String id) {
    return posts
      .create(
        owner.id,
        new PostInput(
          "NOTE",
          "CIRCLE",
          circleId,
          "照片",
          "权限测试",
          null,
          "",
          "",
          "",
          List.of(id)
        )
      )
      .id();
  }

  private void warm(String id, AppUser actor) throws Exception {
    mvc
      .perform(
        get("/api/media/" + id + "?width=320").with(user(principal(actor)))
      )
      .andExpect(status().isOk());
  }

  private void denied(String id, AppUser actor) throws Exception {
    for (String suffix : List.of("", "?width=320"))
      mvc
        .perform(get("/api/media/" + id + suffix).with(user(principal(actor))))
        .andExpect(status().isNotFound());
  }

  private SharedItemContracts.Registration registration() {
    return new SharedItemContracts.Registration(
      "相机",
      "",
      owner.id,
      UUID.randomUUID().toString()
    );
  }

  private SharedItemContracts.ItemView createItem() throws Exception {
    return items.create(
      circleId,
      owner.id,
      registration(),
      List.of(MediaProtectionFixtures.file("png"))
    );
  }

  private AppUser account() {
    var row = new AppUser();
    row.username = "mp_" + UUID.randomUUID().toString().substring(0, 12);
    row.displayName = "媒体测试";
    row.passwordHash = "unused";
    row.bio = "";
    row.avatarColor = "sage";
    row.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(row);
    return row;
  }

  private MemberPrincipal principal(AppUser actor) {
    return new MemberPrincipal(actor.id, actor.username, "", 0L);
  }
}
