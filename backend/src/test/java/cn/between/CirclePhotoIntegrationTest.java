package cn.between;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.Views.CirclePhoto;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.AppUser;
import cn.between.domain.MediaAsset;
import cn.between.media.CirclePhotoService;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.ContributionMapper;
import cn.between.persistence.MediaAssetMapper;
import cn.between.persistence.PostMapper;
import cn.between.safety.BlockService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.time.*;
import java.util.*;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class CirclePhotoIntegrationTest {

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
  PostService posts;

  @Autowired
  CirclePhotoService photos;

  @Autowired
  MediaAssetMapper media;

  @Autowired
  PostMapper postRows;

  @Autowired
  ContributionMapper contributionRows;

  @Autowired
  BlockService blocks;

  private AppUser owner, friend, outsider;
  private Long circleId;

  @BeforeEach
  void setup() {
    owner = account("相册发起人");
    friend = account("相册补充者");
    outsider = account("非成员");
    circleId = circles.create(owner.id, "相册测试圈", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  @Test
  void listsMainAndContributionPhotosWithTheirRealUploaders() throws Exception {
    var main = upload(owner);
    var added = upload(friend);
    var story = posts.create(
      owner.id,
      story(circleId, "照片来自两个人", List.of(main))
    );
    var contribution = posts
      .contribute(story.id(), friend.id, "我的视角", List.of(added))
      .contributions()
      .getFirst();

    mvc
      .perform(get(album()).with(user(principal(friend))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(2))
      .andExpect(jsonPath("$.items[0].postTitle").value(story.title()))
      .andExpect(jsonPath("$.items[1].postTitle").value(story.title()))
      .andExpect(jsonPath("$.items[0].storageKey").doesNotExist())
      .andExpect(jsonPath("$.items[0].uploader.username").doesNotExist());
    var rows = photos.list(circleId, friend.id, null).items();
    assertThat(rows)
      .extracting(CirclePhoto::id)
      .containsExactlyInAnyOrder(main, added);
    assertThat(rows)
      .filteredOn(row -> row.id().equals(main))
      .singleElement()
      .satisfies(row -> {
        assertThat(row.uploader().id()).isEqualTo(owner.id);
        assertThat(row.contributionId()).isNull();
        assertThat(row.url()).isEqualTo("/api/media/" + main);
      });
    assertThat(rows)
      .filteredOn(row -> row.id().equals(added))
      .singleElement()
      .satisfies(row -> {
        assertThat(row.uploader().displayName()).isEqualTo(friend.displayName);
        assertThat(row.contributionId()).isEqualTo(contribution.id());
        assertThat(row.postId()).isEqualTo(story.id());
      });
  }

  @Test
  void includesContributionOnlyStoriesButNotPrivatePendingOrOtherCirclePhotos()
    throws Exception {
    var contributionPhoto = upload(friend);
    var ownPrivatePhoto = upload(owner);
    var otherCirclePhoto = upload(owner);
    var unbound = upload(owner);
    var story = posts.create(
      owner.id,
      story(circleId, "只有补充带照片", List.of())
    );
    posts.contribute(
      story.id(),
      friend.id,
      "只有我这段带图",
      List.of(contributionPhoto)
    );
    posts.create(
      owner.id,
      new PostInput(
        "NOTE",
        "SELF",
        null,
        "私人照片",
        "只给自己",
        null,
        "",
        "",
        "",
        List.of(ownPrivatePhoto)
      )
    );
    var otherCircle = circles.create(owner.id, "另一个圈", "", "forest").id();
    posts.create(
      owner.id,
      story(otherCircle, "另圈照片", List.of(otherCirclePhoto))
    );

    assertThat(media.selectById(unbound).postId).isNull();
    assertThat(photos.list(circleId, owner.id, null).items())
      .extracting(CirclePhoto::id)
      .containsExactly(contributionPhoto);
    assertThat(photos.list(otherCircle, owner.id, null).items())
      .extracting(CirclePhoto::id)
      .containsExactly(otherCirclePhoto);
    mvc
      .perform(
        get("/api/posts")
          .param("circleId", circleId.toString())
          .param("photosOnly", "true")
          .with(user(principal(owner)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(1))
      .andExpect(jsonPath("$.items[0].id").value(story.id().intValue()));
  }

  @Test
  void checksMembershipIncludingAfterLeavingAndDoesNotAllowOwnerOfPhotoToBypassIt()
    throws Exception {
    var main = upload(owner);
    var added = upload(friend);
    var story = posts.create(
      owner.id,
      story(circleId, "只有圈内可看", List.of(main))
    );
    posts.contribute(
      story.id(),
      friend.id,
      "退圈也不能再看自己添到圈里的图片",
      List.of(added)
    );
    posts.bookmark(story.id(), friend.id, true);

    mvc.perform(get(album())).andExpect(status().isUnauthorized());
    mvc
      .perform(get(album()).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
    mvc
      .perform(get("/api/media/" + main).with(user(principal(friend))))
      .andExpect(status().isOk());
    mvc
      .perform(get("/api/media/" + added).with(user(principal(friend))))
      .andExpect(status().isOk());

    circles.removeMember(circleId, friend.id, friend.id, "测试操作原因");
    for (String path : List.of(
      album(),
      "/api/posts/" + story.id(),
      "/api/media/" + main,
      "/api/media/" + added
    )) {
      mvc
        .perform(get(path).with(user(principal(friend))))
        .andExpect(status().isNotFound());
    }
    mvc
      .perform(
        get("/api/posts")
          .param("scope", "saved")
          .with(user(principal(friend)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items").isEmpty());
    assertThat(photos.list(circleId, owner.id, null).items()).hasSize(2);
  }

  @Test
  void paginationHandlesTimestampTiesAndADeletedBoundaryPhoto()
    throws Exception {
    var timestamp = LocalDateTime.of(2026, 1, 2, 3, 4, 5, 345678000);
    for (int i = 0; i < 28; i++) {
      var asset = new MediaAsset();
      asset.id = "album-" + "%02d".formatted(i);
      asset.ownerId = owner.id;
      asset.storageKey = asset.id + ".png";
      asset.contentType = "image/png";
      asset.fileSize = 1L;
      asset.width = 1;
      asset.height = 1;
      asset.createdAt = i < 26 ? timestamp : timestamp.minusNanos(1000);
      media.insert(asset);
    }
    for (int i = 0; i < 28; i += 6) {
      var ids = new ArrayList<String>();
      for (int j = i; j < Math.min(28, i + 6); j++) ids.add(
        "album-" + "%02d".formatted(j)
      );
      posts.create(owner.id, story(circleId, "分页故事 " + i, ids));
    }

    var first = photos.list(circleId, friend.id, null);
    assertThat(first.items()).hasSize(24);
    assertThat(first.items().getFirst().id()).isEqualTo("album-25");
    assertThat(first.items().getLast().id()).isEqualTo("album-02");
    assertThat(first.nextCursor()).isNotBlank();
    media.deleteById(first.items().getLast().id());

    var second = photos.list(circleId, friend.id, first.nextCursor());
    assertThat(second.items())
      .extracting(CirclePhoto::id)
      .containsExactly("album-01", "album-00", "album-27", "album-26");
    assertThat(second.nextCursor()).isNull();
    mvc
      .perform(
        get(album())
          .param("cursor", first.nextCursor())
          .with(user(principal(friend)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(4))
      .andExpect(jsonPath("$.nextCursor").doesNotExist());
  }

  @Test
  void returnsEmptyAlbumAndRejectsMalformedCursors() throws Exception {
    mvc
      .perform(get(album()).with(user(principal(friend))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items").isEmpty());
    for (String invalid : List.of(
      "",
      "?",
      "abc",
      "x".repeat(129),
      "MjAyNi0xMy0yNFQwMDowMHxwaG90bw"
    )) {
      mvc
        .perform(
          get(album())
            .param("cursor", invalid)
            .with(user(principal(friend)))
        )
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }
  }

  @Test
  void archivedCircleKeepsItsAlbumReadableForMembers() throws Exception {
    var main = upload(owner);
    posts.create(owner.id, story(circleId, "归档后仍可回看", List.of(main)));
    circles.archive(circleId, owner.id);
    mvc
      .perform(get(album()).with(user(principal(friend))))
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items[0].id").value(main));
    mvc
      .perform(get(album()).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
  }

  @Test
  void filtersByStoryMonthInsteadOfUploadMonthAndIncludesContributionPhotos()
    throws Exception {
    var main = upload(owner);
    var extra = upload(friend);
    var winter = upload(owner);
    var undated = upload(owner);
    var summer = posts.create(
      owner.id,
      datedStory("海边的夏天", LocalDate.of(2018, 8, 16), List.of(main))
    );
    posts.contribute(summer.id(), friend.id, "朋友记得的夏天", List.of(extra));
    posts.create(
      owner.id,
      datedStory("冬天", LocalDate.of(2020, 12, 1), List.of(winter))
    );
    posts.create(owner.id, story(circleId, "日期还没想起", List.of(undated)));

    var result = photos.list(circleId, friend.id, null, "2018-08", " 夏天 ");
    assertThat(result.items())
      .extracting(CirclePhoto::id)
      .containsExactlyInAnyOrder(main, extra);
    assertThat(result.items()).allSatisfy(photo ->
      assertThat(photo.occurredOn()).isEqualTo(LocalDate.of(2018, 8, 16))
    );
    assertThat(photos.list(circleId, friend.id, null, "undated", null).items())
      .extracting(CirclePhoto::id)
      .containsExactly(undated);
    assertThat(
      photos.list(circleId, friend.id, null, "2018-09", null).items()
    ).isEmpty();
    mvc
      .perform(
        get(album())
          .param("month", "2018-08")
          .param("search", "夏天")
          .with(user(principal(friend)))
      )
      .andExpect(status().isOk())
      .andExpect(jsonPath("$.items.length()").value(2))
      .andExpect(jsonPath("$.items[0].occurredOn").value("2018-08-16"));
  }

  @Test
  void storySearchTreatsSqlWildcardsAsLiteralText() throws Exception {
    var exact = upload(owner);
    var other = upload(owner);
    posts.create(
      owner.id,
      datedStory("记住100%_!的快乐", LocalDate.of(2026, 5, 1), List.of(exact))
    );
    posts.create(
      owner.id,
      datedStory("记住100XYZ的快乐", LocalDate.of(2026, 5, 1), List.of(other))
    );
    assertThat(photos.list(circleId, friend.id, null, null, "100%_!").items())
      .extracting(CirclePhoto::id)
      .containsExactly(exact);
    assertThat(
      photos.list(circleId, friend.id, null, null, "不存在' OR 1=1").items()
    ).isEmpty();
  }

  @Test
  void filteredPaginationBindsCircleUserAndFiltersAndSurvivesBoundaryDeletion()
    throws Exception {
    var timestamp = LocalDateTime.of(2026, 1, 2, 3, 4, 5);
    var ids = new ArrayList<String>();
    for (int i = 0; i < 28; i++) {
      var asset = new MediaAsset();
      asset.id = "filter-" + "%02d".formatted(i);
      asset.ownerId = owner.id;
      asset.storageKey = asset.id + ".png";
      asset.contentType = "image/png";
      asset.fileSize = 1L;
      asset.width = asset.height = 1;
      asset.createdAt = timestamp;
      media.insert(asset);
      ids.add(asset.id);
    }
    for (int i = 0; i < ids.size(); i += 6) {
      posts.create(
        owner.id,
        datedStory(
          "同一次远足 " + i,
          LocalDate.of(2018, 8, 16),
          ids.subList(i, Math.min(i + 6, ids.size()))
        )
      );
    }
    var first = photos.list(circleId, friend.id, null, "2018-08", "远足");
    assertThat(first.items()).hasSize(24);
    media.deleteById(first.items().getLast().id());
    var second = photos.list(
      circleId,
      friend.id,
      first.nextCursor(),
      "2018-08",
      " 远足 "
    );
    assertThat(second.items())
      .extracting(CirclePhoto::id)
      .containsExactly("filter-03", "filter-02", "filter-01", "filter-00");
    assertThat(second.nextCursor()).isNull();
    for (String month : List.of("2018-09", "undated", "")) {
      mvc
        .perform(
          get(album())
            .param("month", month)
            .param("search", "远足")
            .param("cursor", first.nextCursor())
            .with(user(principal(friend)))
        )
        .andExpect(status().isBadRequest());
    }
    mvc
      .perform(
        get(album())
          .param("month", "2018-08")
          .param("search", "其他")
          .param("cursor", first.nextCursor())
          .with(user(principal(friend)))
      )
      .andExpect(status().isBadRequest());
    mvc
      .perform(
        get(album())
          .param("month", "2018-08")
          .param("search", "远足")
          .param("cursor", first.nextCursor())
          .with(user(principal(owner)))
      )
      .andExpect(status().isBadRequest());
    var other = circles.create(owner.id, "另一个相册", "", "forest").id();
    circles.addMember(other, friend.id, "MEMBER");
    mvc
      .perform(
        get("/api/circles/" + other + "/photos")
          .param("month", "2018-08")
          .param("search", "远足")
          .param("cursor", first.nextCursor())
          .with(user(principal(friend)))
      )
      .andExpect(status().isBadRequest());
    var legacy = Base64.getUrlEncoder()
      .withoutPadding()
      .encodeToString(
        (timestamp + "|filter-03").getBytes(
          java.nio.charset.StandardCharsets.US_ASCII
        )
      );
    assertThat(photos.list(circleId, friend.id, legacy).items()).hasSize(3);
    mvc
      .perform(
        get(album())
          .param("month", "2018-08")
          .param("cursor", legacy)
          .with(user(principal(friend)))
      )
      .andExpect(status().isBadRequest());
  }

  @Test
  void filtersRetainMembershipHiddenAndBothDirectionsOfBlockRules()
    throws Exception {
    var main = upload(owner);
    var extra = upload(friend);
    var hidden = upload(owner);
    var visible = posts.create(
      owner.id,
      datedStory("夏天可见", LocalDate.of(2018, 8, 16), List.of(main))
    );
    var contribution = posts
      .contribute(visible.id(), friend.id, "朋友照片", List.of(extra))
      .contributions()
      .getFirst();
    var hiddenPost = posts.create(
      owner.id,
      datedStory("夏天隐藏", LocalDate.of(2018, 8, 1), List.of(hidden))
    );
    var row = postRows.selectById(hiddenPost.id());
    row.moderationHidden = true;
    postRows.updateById(row);
    var extraRow = contributionRows.selectById(contribution.id());
    extraRow.moderationHidden = true;
    contributionRows.updateById(extraRow);
    assertThat(
      photos.list(circleId, friend.id, null, "2018-08", "夏天").items()
    )
      .extracting(CirclePhoto::id)
      .containsExactly(main);
    extraRow.moderationHidden = false;
    contributionRows.updateById(extraRow);
    blocks.add(owner.id, friend.id);
    assertThat(photos.list(circleId, owner.id, null, "2018-08", "夏天").items())
      .extracting(CirclePhoto::id)
      .containsExactly(main);
    assertThat(
      photos.list(circleId, friend.id, null, "2018-08", "夏天").items()
    ).isEmpty();
    mvc
      .perform(
        get(album())
          .param("month", "2018-08")
          .with(user(principal(outsider)))
      )
      .andExpect(status().isNotFound());
    circles.removeMember(circleId, friend.id, friend.id, "测试操作原因");
    mvc
      .perform(
        get(album())
          .param("month", "2018-08")
          .with(user(principal(friend)))
      )
      .andExpect(status().isNotFound());
  }

  @Test
  void rejectsInvalidMonthsAndLongSearch() throws Exception {
    for (String month : List.of(
      "2026-00",
      "2026-13",
      "2026-1",
      "2026-11-01",
      "0000-01",
      "9999-12",
      "yesterday"
    )) {
      mvc
        .perform(
          get(album())
            .param("month", month)
            .with(user(principal(friend)))
        )
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("INVALID_INPUT"));
    }
    mvc
      .perform(
        get(album())
          .param("search", "字".repeat(101))
          .with(user(principal(friend)))
      )
      .andExpect(status().isBadRequest());
  }

  private PostInput datedStory(
    String title,
    LocalDate date,
    List<String> images
  ) {
    return new PostInput(
      "MEMORY",
      "CIRCLE",
      circleId,
      title,
      "故事发生时间与上传时间不同。",
      date,
      "",
      "",
      "",
      images
    );
  }

  private String album() {
    return "/api/circles/" + circleId + "/photos";
  }

  private AppUser account(String displayName) {
    var account = new AppUser();
    account.username = "album_" + UUID.randomUUID().toString().substring(0, 8);
    account.passwordHash = passwords.encode("AlbumTest2026!");
    account.displayName = displayName;
    account.bio = "";
    account.avatarColor = "sage";
    account.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(account);
    return account;
  }

  private MemberPrincipal principal(AppUser account) {
    return new MemberPrincipal(account.id, account.username, "", 0L);
  }

  private PostInput story(Long circle, String title, List<String> images) {
    return new PostInput(
      "MEMORY",
      "CIRCLE",
      circle,
      title,
      "一起记下这件事。",
      null,
      "",
      "",
      "",
      images
    );
  }

  private String upload(AppUser actor) throws Exception {
    var bytes = new ByteArrayOutputStream();
    ImageIO.write(
      new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB),
      "png",
      bytes
    );
    var result = mvc
      .perform(
        multipart("/api/media")
          .file(
            new MockMultipartFile(
              "file",
              "album.png",
              "image/png",
              bytes.toByteArray()
            )
          )
          .with(user(principal(actor)))
          .with(csrf())
      )
      .andExpect(status().isOk())
      .andReturn();
    return json
      .readTree(result.getResponse().getContentAsByteArray())
      .get("id")
      .asText();
  }
}
