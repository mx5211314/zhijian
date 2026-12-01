package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.common.Views.*;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.media.CirclePhotoService;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class ContentOrganizationIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired PostMapper postRows;
  @Autowired ContributionMapper contributionRows;
  @Autowired BookmarkMapper bookmarks;
  @Autowired BookmarkFolderService folders;
  @Autowired DraftService drafts;
  @Autowired CirclePhotoService photos;
  @Autowired BlockService blocks;
  private AppUser owner, friend, outsider;
  private Long circleId;

  @BeforeEach
  void setup() {
    owner = account("整理发起人");
    friend = account("整理朋友");
    outsider = account("整理非成员");
    circleId = circles.create(owner.id, "整理测试圈", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  @Test
  void combinedFiltersUseBeijingInclusiveDatesAndLiteralSearch() throws Exception {
    var image = upload(friend);
    var start = story(owner, "100%_! 海边", List.of());
    posts.contribute(start.id(), friend.id, "只有补充带照片", List.of(image));
    var end = story(owner, "100%_! 海边", List.of());
    var before = story(owner, "100%_! 海边", List.of());
    var after = story(owner, "100%_! 海边", List.of());
    var mismatch = story(owner, "100任意字符 海边", List.of());
    at(start, "2026-11-24T16:00:00");
    at(end, "2026-11-25T15:59:59");
    at(before, "2026-11-24T15:59:59");
    at(after, "2026-11-25T16:00:00");
    at(mismatch, "2026-11-25T02:00:00");
    var filters = new PostService.SearchFilters(owner.id, LocalDate.parse("2026-11-25"), LocalDate.parse("2026-11-25"), null, null);
    assertThat(posts.feed(friend.id, circleId, "MEMORY", "100%_!", null, null, false, filters).items())
      .extracting(PostView::id).containsExactly(end.id(), start.id());
    assertThat(posts.feed(friend.id, circleId, "MEMORY", "100%_!", null, null, true, filters).items())
      .extracting(PostView::id).containsExactly(start.id());
    assertThat(posts.feed(friend.id, circleId, "NOTE", "100%_!", null, null, false, filters).items()).isEmpty();
    assertThat(posts.authors(friend.id, circleId)).extracting(PostService.AuthorOption::id).containsExactly(owner.id);
    assertThat(posts.authors(outsider.id, null)).isEmpty();
    mvc.perform(get("/api/posts").param("fromDate", "2026-11-26").param("toDate", "2026-11-25").with(user(principal(friend))))
      .andExpect(status().isBadRequest());
    mvc.perform(get("/api/posts").param("sort", "id DESC; DROP TABLE post").with(user(principal(friend))))
      .andExpect(status().isBadRequest());
  }

  @Test
  void englishSearchIgnoresCaseAndPreservesPermissionBoundaries() {
    var visible = story(owner, "Vue 路线", List.of());
    posts.create(outsider.id, new PostInput("NOTE", "SELF", null, "Vue 私密", "不得搜到", null, "", "", "", List.of()));
    assertThat(posts.feed(friend.id, circleId, null, "vue", null, null, false).items()).extracting(PostView::id).containsExactly(visible.id());
    assertThat(posts.feed(outsider.id, null, "MEMORY", "VUE", null, null, false).items()).isEmpty();
  }

  @Test
  void allFourOrdersPaginateWithoutMissingOrDuplicatingSavedRecords() {
    var created = new ArrayList<Long>();
    for (int i = 0; i < 15; i++) created.add(story(owner, "分页 " + i, List.of()).id());
    var saved = new ArrayList<>(created);
    Collections.reverse(saved);
    for (Long id : saved) posts.bookmark(id, friend.id, true);
    for (String sort : List.of("newest", "oldest", "savedNewest", "savedOldest")) {
      var expected = new ArrayList<>(sort.startsWith("saved") ? saved : created);
      if (Set.of("newest", "savedNewest").contains(sort)) Collections.reverse(expected);
      var filters = new PostService.SearchFilters(null, null, null, null, sort);
      var first = posts.feed(friend.id, circleId, null, null, "saved", null, false, filters);
      assertThat(first.items()).hasSize(12);
      assertThat(first.nextCursor()).isNotNull();
      var second = posts.feed(friend.id, circleId, null, null, "saved", first.nextCursor(), false, filters);
      var actual = new ArrayList<>(first.items().stream().map(PostView::id).toList());
      actual.addAll(second.items().stream().map(PostView::id).toList());
      assertThat(actual).containsExactlyElementsOf(expected);
      assertThat(second.nextCursor()).isNull();
    }
  }

  @Test
  void folderOwnershipMoveRenameAndDeletePreserveTheBookmark() throws Exception {
    var story = story(owner, "想回看的", List.of());
    posts.bookmark(story.id(), friend.id, true);
    var folder = folders.create(friend.id, "  海边回忆  ");
    assertThat(folder.name()).isEqualTo("海边回忆");
    assertThat(folders.list(outsider.id)).isEmpty();
    var before = bookmark(story.id());
    assertThat(posts.moveBookmark(story.id(), friend.id, folder.id()).bookmarkFolderId()).isEqualTo(folder.id());
    var filters = new PostService.SearchFilters(null, null, null, folder.id(), "savedNewest");
    assertThat(posts.feed(friend.id, null, null, null, "saved", null, false, filters).items()).extracting(PostView::id).containsExactly(story.id());
    assertThat(posts.feed(friend.id, null, null, null, "saved", null, false, new PostService.SearchFilters(null, null, null, 0L, null)).items()).isEmpty();
    mvc.perform(get("/api/posts").param("scope", "saved").param("folderId", folder.id().toString()).with(user(principal(outsider))))
      .andExpect(status().isNotFound());
    mvc.perform(patch("/api/bookmark-folders/" + folder.id()).with(user(principal(outsider))).with(csrf()).contentType("application/json").content("{\"name\":\"不属于我\"}"))
      .andExpect(status().isNotFound());
    mvc.perform(delete("/api/bookmark-folders/" + folder.id()).with(user(principal(outsider))).with(csrf())).andExpect(status().isNotFound());
    var foreign = folders.create(owner.id, "他人的夹子");
    mvc.perform(put("/api/posts/" + story.id() + "/bookmark-folder").with(user(principal(friend))).with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("folderId", foreign.id())))).andExpect(status().isNotFound());
    folders.rename(folder.id(), friend.id, "海风");
    folders.delete(folder.id(), friend.id);
    var after = bookmark(story.id());
    assertThat(after.id).isEqualTo(before.id);
    assertThat(after.createdAt).isEqualTo(before.createdAt);
    assertThat(after.folderId).isNull();
    assertThat(posts.detail(story.id(), friend.id).post().bookmarked()).isTrue();
  }

  @Test
  void folderNamesArePrivateUniqueAndBounded() throws Exception {
    folders.create(friend.id, "旅行");
    folders.create(owner.id, "旅行");
    mvc.perform(post("/api/bookmark-folders").with(user(principal(friend))).with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("name", " 旅行 "))))
      .andExpect(status().isBadRequest());
    mvc.perform(post("/api/bookmark-folders").with(user(principal(friend))).with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("name", "字".repeat(41)))))
      .andExpect(status().isBadRequest());
    mvc.perform(get("/api/bookmark-folders").with(user(principal(outsider)))).andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
    for (int i = 1; i < 50; i++) folders.create(friend.id, "夹子" + i);
    assertThatThrownBy(() -> folders.create(friend.id, "第51个")).hasMessageContaining("50");
  }

  @Test
  void leavingCircleRevokesSavedSearchDetailAndOriginalMedia() throws Exception {
    var image = upload(owner);
    var story = story(owner, "退圈不可读", List.of(image));
    var folder = folders.create(friend.id, "私人夹子");
    posts.bookmark(story.id(), friend.id, true);
    posts.moveBookmark(story.id(), friend.id, folder.id());
    circles.removeMember(circleId, friend.id, friend.id, "测试操作原因");
    mvc.perform(get("/api/posts").param("scope", "saved").param("search", "退圈").param("folderId", folder.id().toString()).with(user(principal(friend))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.items").isEmpty());
    mvc.perform(get("/api/posts/" + story.id()).with(user(principal(friend)))).andExpect(status().isNotFound());
    mvc.perform(get("/api/media/" + image).with(user(principal(friend)))).andExpect(status().isNotFound());
    mvc.perform(get("/api/posts/authors").param("circleId", circleId.toString()).with(user(principal(friend)))).andExpect(status().isNotFound());
  }

  @Test
  void blockingHidingAndDeletingNeverExposeSavedContent() throws Exception {
    var image = upload(owner);
    var story = story(owner, "失权内容", List.of(image));
    posts.bookmark(story.id(), friend.id, true);
    blocks.add(friend.id, owner.id);
    assertThat(posts.feed(friend.id, null, null, null, "saved", null, true).items()).isEmpty();
    assertThat(posts.authors(friend.id, null)).isEmpty();
    blocks.remove(friend.id, owner.id);
    postRows.update(null, new UpdateWrapper<Post>().eq("id", story.id()).set("moderation_hidden", true));
    assertThat(posts.feed(friend.id, null, null, null, "saved", null, false).items()).isEmpty();
    mvc.perform(get("/api/media/" + image).with(user(principal(friend)))).andExpect(status().isNotFound());
    postRows.update(null, new UpdateWrapper<Post>().eq("id", story.id()).set("moderation_hidden", false).set("deleted", true));
    assertThat(posts.feed(friend.id, null, null, null, "saved", null, false).items()).isEmpty();
    mvc.perform(get("/api/posts/" + story.id()).with(user(principal(friend)))).andExpect(status().isNotFound());
  }

  @Test
  void photoOnlySearchExcludesHiddenDeletedAndBlockedContributions() throws Exception {
    var story = story(owner, "只有朋友补充照片", List.of());
    var contribution = posts.contribute(story.id(), friend.id, "照片", List.of(upload(friend))).contributions().getFirst();
    assertThat(posts.feed(owner.id, circleId, null, null, null, null, true).items()).hasSize(1);
    contributionRows.update(null, new UpdateWrapper<Contribution>().eq("id", contribution.id()).set("moderation_hidden", true));
    assertThat(posts.feed(owner.id, circleId, null, null, null, null, true).items()).isEmpty();
    contributionRows.update(null, new UpdateWrapper<Contribution>().eq("id", contribution.id()).set("moderation_hidden", false));
    blocks.add(owner.id, friend.id);
    assertThat(posts.feed(owner.id, circleId, null, null, null, null, true).items()).isEmpty();
    blocks.remove(owner.id, friend.id);
    contributionRows.update(null, new UpdateWrapper<Contribution>().eq("id", contribution.id()).set("deleted", true));
    assertThat(posts.feed(owner.id, circleId, null, null, null, null, true).items()).isEmpty();
  }

  @Test
  void orderAndCaptionsSurviveDraftReorderPublishEditAndClear() throws Exception {
    String a = upload(owner), b = upload(owner);
    var input = new DraftController.Input(0L, "MEMORY", "CIRCLE", circleId, "照片故事", "正文", null, "", "", "", List.of(b, a), null, Map.of(a, "第一张说明", b, "第二张说明"));
    var draft = drafts.create(owner.id, input);
    assertThat(draft.images()).extracting(MediaView::id).containsExactly(b, a);
    var saved = drafts.save(draft.id(), owner.id, new DraftController.Input(draft.revision(), "MEMORY", "CIRCLE", circleId, "照片故事", "正文", null, "", "", "", List.of(a, b), null, null));
    var published = drafts.publish(saved.id(), owner.id, saved.revision());
    assertThat(published.images()).extracting(MediaView::id).containsExactly(a, b);
    assertThat(published.images()).extracting(MediaView::caption).containsExactly("第一张说明", "第二张说明");
    var edited = posts.edit(published.id(), owner.id, new EditPostInput(published.revision(), "照片故事", "修改正文", null, "", "", "", List.of(b, a), null, Map.of(a, "", b, "<b>仅文本</b>")));
    assertThat(edited.images()).extracting(MediaView::id).containsExactly(b, a);
    assertThat(edited.images()).extracting(MediaView::caption).containsExactly("<b>仅文本</b>", "");
    assertThat(photos.list(circleId, friend.id, null).items()).anySatisfy(photo -> {
      assertThat(photo.id()).isEqualTo(b);
      assertThat(photo.caption()).isEqualTo("<b>仅文本</b>");
    });
  }

  @Test
  void contributionCaptionsAndOrderAreIndependentOfMainPhotos() throws Exception {
    var main = upload(owner);
    var story = story(owner, "共同照片", List.of(main));
    String a = upload(friend), b = upload(friend);
    var detail = posts.contribute(story.id(), friend.id, "朋友的照片", List.of(b, a), null, Map.of(a, "山", b, "海"));
    var contribution = detail.contributions().getFirst();
    assertThat(contribution.images()).extracting(MediaView::id).containsExactly(b, a);
    var edited = posts.editContribution(story.id(), contribution.id(), friend.id, "补充修改", contribution.revision(), List.of(a, b), null, Map.of(a, "山路"));
    assertThat(edited.contributions().getFirst().images()).extracting(MediaView::caption).containsExactly("山路", "海");
    assertThat(edited.post().images()).extracting(MediaView::id).containsExactly(main);
    mvc.perform(patch("/api/posts/" + story.id() + "/contributions/" + contribution.id()).with(user(principal(owner))).with(csrf()).contentType("application/json").content(json.writeValueAsString(Map.of("body", "不能修改朋友照片", "revision", 1, "mediaIds", List.of(a, b), "mediaCaptions", Map.of(a, "伪造")))))
      .andExpect(status().isForbidden());
  }

  @Test
  void captionValidationRejectsForeignIdsExtraKeysAndOversizedText() throws Exception {
    var own = upload(owner);
    var foreign = upload(friend);
    for (var payload : List.of(
      Map.of("mediaIds", List.of(own), "mediaCaptions", Map.of(foreign, "不能越权")),
      Map.of("mediaIds", List.of(foreign), "mediaCaptions", Map.of(foreign, "不能绑定")),
      Map.of("mediaIds", List.of(own), "mediaCaptions", Map.of(own, "字".repeat(301)))
    )) {
      var input = new HashMap<String, Object>();
      input.putAll(payload);
      input.putAll(Map.of("kind", "NOTE", "visibility", "CIRCLE", "circleId", circleId, "title", "校验", "body", "正文", "timeLabel", "", "location", "", "linkUrl", ""));
      mvc.perform(post("/api/posts").with(user(principal(owner))).with(csrf()).contentType("application/json").content(json.writeValueAsString(input))).andExpect(status().isBadRequest());
    }
  }

  private Bookmark bookmark(Long postId) {
    return bookmarks.selectOne(new QueryWrapper<Bookmark>().eq("post_id", postId).eq("user_id", friend.id));
  }
  private PostView story(AppUser author, String title, List<String> images) {
    return posts.create(author.id, new PostInput("MEMORY", "CIRCLE", circleId, title, "一起留住的故事", null, "", "", "", images));
  }
  private void at(PostView post, String utc) {
    postRows.update(null, new UpdateWrapper<Post>().eq("id", post.id()).set("created_at", LocalDateTime.parse(utc)));
  }
  private AppUser account(String displayName) {
    var user = new AppUser();
    user.username = "organize_" + UUID.randomUUID().toString().substring(0, 8);
    user.passwordHash = "unused-test-hash";
    user.displayName = displayName; user.bio = ""; user.avatarColor = "sage";
    user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user);
    return user;
  }
  private MemberPrincipal principal(AppUser user) { return new MemberPrincipal(user.id, user.username, "", 0L); }
  private String upload(AppUser actor) throws Exception {
    var bytes = new ByteArrayOutputStream();
    ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", bytes);
    var result = mvc.perform(multipart("/api/media").file(new MockMultipartFile("file", "test.png", "image/png", bytes.toByteArray())).with(user(principal(actor))).with(csrf())).andExpect(status().isOk()).andReturn();
    return json.readTree(result.getResponse().getContentAsByteArray()).get("id").asText();
  }
}
