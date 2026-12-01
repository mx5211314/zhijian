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
class RecordSortingIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired PostMapper rows;
  @Autowired ContributionMapper additions;
  @Autowired CommentEntryMapper comments;
  @Autowired PostReactionMapper reactions;
  @Autowired BlockService blocks;
  AppUser owner, friend, outsider;
  Long circleId;

  @BeforeEach
  void setup() {
    owner = account("排序发起人"); friend = account("排序朋友"); outsider = account("排序非成员");
    circleId = circles.create(owner.id, "排序测试圈", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }

  @Test
  void publicationOrderUsesTimestampInsteadOfIdAndKeepsIdTieBreak() {
    var a = story(owner, null, List.of()); var b = story(owner, null, List.of()); var c = story(owner, null, List.of());
    at(a, "2020-01-01T00:00:00"); at(b, "2019-01-01T00:00:00"); at(c, "2020-01-01T00:00:00");
    assertThat(ids(page("newest"))).containsExactly(c.id(), a.id(), b.id());
    assertThat(ids(page("oldest"))).containsExactly(b.id(), a.id(), c.id());
  }

  @Test
  void occurrenceDateOrdersMissingDatesLastWithoutGuessingFuzzyTime() {
    var older = story(owner, LocalDate.of(2000, 1, 1), List.of());
    var recent = story(owner, LocalDate.of(2025, 1, 1), List.of());
    var fuzzy = story(owner, null, List.of()); var undated = story(owner, null, List.of());
    rows.update(null, new UpdateWrapper<Post>().eq("id", fuzzy.id()).set("time_label", "某个夏天"));
    assertThat(ids(page("occurred"))).containsExactly(recent.id(), older.id(), undated.id(), fuzzy.id());
  }

  @Test
  void visibleCommentsContributionsAndReactionsAffectOrderButEditsAndBookmarksDoNot() {
    var commented = story(owner, null, List.of()); var supplemented = story(owner, null, List.of());
    var liked = story(owner, null, List.of()); var edited = story(owner, null, List.of());
    for (var p : List.of(commented, supplemented, liked, edited)) at(p, "2020-01-01T00:00:00");
    var comment = posts.comment(commented.id(), friend.id, "评论").comments().getFirst();
    comments.update(null, new UpdateWrapper<CommentEntry>().eq("id", comment.id()).set("created_at", LocalDateTime.parse("2021-01-01T00:00:00")));
    var addition = posts.contribute(supplemented.id(), friend.id, "补充", List.of()).contributions().getFirst();
    additions.update(null, new UpdateWrapper<Contribution>().eq("id", addition.id()).set("created_at", LocalDateTime.parse("2022-01-01T00:00:00")));
    posts.reaction(liked.id(), friend.id, true);
    reactions.update(null, new UpdateWrapper<PostReaction>().eq("post_id", liked.id()).set("created_at", LocalDateTime.parse("2023-01-01T00:00:00")));
    rows.update(null, new UpdateWrapper<Post>().eq("id", edited.id()).set("updated_at", LocalDateTime.parse("2030-01-01T00:00:00")));
    posts.bookmark(edited.id(), friend.id, true);
    assertThat(ids(page("recentInteraction"))).containsExactly(liked.id(), supplemented.id(), commented.id(), edited.id());
    blocks.add(owner.id, friend.id);
    assertThat(ids(page("recentInteraction"))).containsExactly(edited.id(), liked.id(), supplemented.id(), commented.id());
    blocks.remove(owner.id, friend.id);
    posts.reaction(liked.id(), friend.id, false);
    additions.update(null, new UpdateWrapper<Contribution>().eq("id", addition.id()).set("deleted", true));
    comments.update(null, new UpdateWrapper<CommentEntry>().eq("id", comment.id()).set("moderation_hidden", true));
    assertThat(ids(page("recentInteraction"))).containsExactly(edited.id(), liked.id(), supplemented.id(), commented.id());
  }

  @Test
  void photosFirstIncludesVisibleContributionPhotosAndRetainsTextOnlyRecords() throws Exception {
    var main = story(owner, null, List.of(upload(owner)));
    var contribution = story(owner, null, List.of());
    var addition = posts.contribute(contribution.id(), friend.id, "补充照片", List.of(upload(friend))).contributions().getFirst();
    var text = story(owner, null, List.of());
    assertThat(ids(page("photosFirst"))).containsExactly(contribution.id(), main.id(), text.id());
    additions.update(null, new UpdateWrapper<Contribution>().eq("id", addition.id()).set("moderation_hidden", true));
    assertThat(ids(page("photosFirst"))).containsExactly(main.id(), text.id(), contribution.id());
    additions.update(null, new UpdateWrapper<Contribution>().eq("id", addition.id()).set("moderation_hidden", false));
    blocks.add(owner.id, friend.id);
    assertThat(ids(page("photosFirst"))).containsExactly(main.id(), text.id(), contribution.id());
    blocks.remove(owner.id, friend.id);
    additions.update(null, new UpdateWrapper<Contribution>().eq("id", addition.id()).set("deleted", true));
    assertThat(ids(page("photosFirst"))).containsExactly(main.id(), text.id(), contribution.id());
    assertThat(ids(posts.feed(owner.id, circleId, null, null, null, null, true, filters("photosFirst")))).containsExactly(main.id());
  }

  @Test
  void participationMeansAuthorshipOrVisibleContributionNotCommentLikeOrBookmark() {
    var started = story(owner, null, List.of()); var supplemented = story(friend, null, List.of());
    var addition = posts.contribute(supplemented.id(), owner.id, "我记得", List.of()).contributions().getFirst();
    posts.contribute(supplemented.id(), owner.id, "另一段", List.of());
    var social = story(friend, null, List.of());
    posts.comment(social.id(), owner.id, "评论"); posts.reaction(social.id(), owner.id, true); posts.bookmark(social.id(), owner.id, true);
    posts.create(owner.id, new PostInput("NOTE", "CIRCLE", circleId, "自己的日常", "正文", null, "", "", "", List.of()));
    assertThat(ids(page("participated"))).containsExactly(supplemented.id(), started.id());
    additions.update(null, new UpdateWrapper<Contribution>().eq("post_id", supplemented.id()).set("moderation_hidden", true));
    assertThat(ids(page("participated"))).containsExactly(started.id());
    additions.update(null, new UpdateWrapper<Contribution>().eq("id", addition.id()).set("moderation_hidden", false).set("deleted", true));
    assertThat(ids(page("participated"))).containsExactly(started.id());
    assertThat(posts.feed(owner.id, circleId, "NOTE", null, null, null, false, filters("participated")).items()).isEmpty();
  }

  @Test
  void allModesPaginateTiesAndMissingDatesWithoutGaps() {
    var expected = new ArrayList<Long>();
    for (int i = 0; i < 29; i++) {
      var record = story(owner, i < 17 ? LocalDate.of(2020, 1, 1) : null, List.of());
      at(record, "2020-01-01T00:00:00"); expected.add(record.id());
    }
    for (String sort : List.of("newest", "oldest", "occurred", "recentInteraction", "photosFirst", "participated")) {
      var wanted = new ArrayList<>(expected);
      if ("occurred".equals(sort)) {
        Collections.reverse(wanted.subList(0, 17)); Collections.reverse(wanted.subList(17, wanted.size()));
      } else if (!"oldest".equals(sort)) Collections.reverse(wanted);
      var actual = new ArrayList<Long>();
      Long cursor = null; String token = null; int pages = 0;
      do {
        var page = posts.feed(owner.id, circleId, null, null, null, cursor, false, filters(sort), token);
        actual.addAll(ids(page)); cursor = page.nextCursor(); token = page.nextSortCursor();
        assertThat(++pages).isLessThan(5);
      } while (cursor != null);
      assertThat(actual).as(sort).containsExactlyElementsOf(wanted);
    }
  }

  @Test
  void snapshotCursorContinuesAfterAnchorDeletionOrChangedActivity() {
    for (int i = 0; i < 15; i++) { var p = story(owner, null, List.of()); at(p, "2020-01-01T00:00:00"); }
    var first = page("recentInteraction");
    posts.comment(first.nextCursor(), friend.id, "锚点互动变新");
    var second = posts.feed(owner.id, circleId, null, null, null, first.nextCursor(), false, filters("recentInteraction"), first.nextSortCursor());
    assertThat(second.items()).hasSize(3);
    posts.delete(first.nextCursor(), owner.id);
    assertThat(ids(posts.feed(owner.id, circleId, null, null, null, first.nextCursor(), false, filters("recentInteraction"), first.nextSortCursor()))).containsExactlyElementsOf(ids(second));
    assertThatThrownBy(() -> posts.feed(owner.id, circleId, null, null, null, first.nextCursor(), false, filters("recentInteraction"))).hasMessageContaining("分页位置无效");
  }

  @Test
  void cursorsRejectOtherUsersModesFiltersMalformedDataAndMismatchedIds() throws Exception {
    for (int i = 0; i < 13; i++) story(owner, null, List.of());
    var first = page("newest");
    for (String sort : List.of("occurred", "photosFirst", "recentInteraction", "participated")) {
      mvc.perform(get("/api/posts").param("sort", sort).param("circleId", circleId.toString()).param("sortCursor", first.nextSortCursor()).with(user(principal(owner)))).andExpect(status().isBadRequest());
    }
    mvc.perform(get("/api/posts").param("sortCursor", first.nextSortCursor()).param("circleId", circleId.toString()).with(user(principal(friend)))).andExpect(status().isBadRequest());
    mvc.perform(get("/api/posts").param("sortCursor", first.nextSortCursor()).param("circleId", circleId.toString()).param("search", "变更筛选").with(user(principal(owner)))).andExpect(status().isBadRequest());
    mvc.perform(get("/api/posts").param("sortCursor", first.nextSortCursor()).param("circleId", circleId.toString()).param("cursor", "999999").with(user(principal(owner)))).andExpect(status().isBadRequest());
    for (String token : List.of("???", "a", "x".repeat(1025)))
      mvc.perform(get("/api/posts").param("sortCursor", token).with(user(principal(owner)))).andExpect(status().isBadRequest());
    mvc.perform(get("/api/posts").param("sort", "DROP TABLE post").with(user(principal(owner)))).andExpect(status().isBadRequest());
    mvc.perform(get("/api/posts").param("cursor", "0").with(user(principal(owner)))).andExpect(status().isBadRequest());
  }

  @Test
  void everyModeEnforcesPrivateCircleModerationDeletionAndBlockBoundaries() throws Exception {
    var visible = story(owner, null, List.of()); var hidden = story(owner, null, List.of()); var deleted = story(owner, null, List.of());
    posts.contribute(visible.id(), friend.id, "我参与", List.of());
    rows.update(null, new UpdateWrapper<Post>().eq("id", hidden.id()).set("moderation_hidden", true)); posts.delete(deleted.id(), owner.id);
    posts.create(owner.id, new PostInput("MEMORY", "SELF", null, "私密", "正文", null, "", "", "", List.of()));
    for (String sort : List.of("newest", "occurred", "recentInteraction", "photosFirst", "participated")) {
      assertThat(ids(posts.feed(friend.id, circleId, null, null, null, null, false, filters(sort)))).containsExactly(visible.id());
      assertThat(posts.feed(outsider.id, null, null, null, null, null, false, filters(sort)).items()).isEmpty();
      mvc.perform(get("/api/posts").param("circleId", circleId.toString()).param("sort", sort).with(user(principal(outsider)))).andExpect(status().isNotFound());
    }
    blocks.add(friend.id, owner.id);
    for (String sort : List.of("newest", "occurred", "recentInteraction", "photosFirst", "participated"))
      assertThat(posts.feed(friend.id, null, null, null, null, null, false, filters(sort)).items()).isEmpty();
    blocks.remove(friend.id, owner.id); circles.removeMember(circleId, friend.id, friend.id, "测试操作原因");
    for (String sort : List.of("newest", "occurred", "recentInteraction", "photosFirst", "participated"))
      assertThat(posts.feed(friend.id, null, null, null, null, null, false, filters(sort)).items()).isEmpty();
  }

  private FeedPage page(String sort) { return posts.feed(owner.id, circleId, null, null, null, null, false, filters(sort)); }
  private PostService.SearchFilters filters(String sort) { return new PostService.SearchFilters(null, null, null, null, sort); }
  private List<Long> ids(FeedPage page) { return page.items().stream().map(PostView::id).toList(); }
  private PostView story(AppUser actor, LocalDate date, List<String> photos) {
    return posts.create(actor.id, new PostInput("MEMORY", "CIRCLE", circleId, "排序回忆", "正文", date, "", "", "", photos));
  }
  private void at(PostView post, String time) { rows.update(null, new UpdateWrapper<Post>().eq("id", post.id()).set("created_at", LocalDateTime.parse(time))); }
  private AppUser account(String name) {
    var user = new AppUser(); user.username = "sorting_" + UUID.randomUUID().toString().substring(0, 8);
    user.passwordHash = "unused-test-hash"; user.displayName = name; user.bio = ""; user.avatarColor = "sage"; user.createdAt = LocalDateTime.now(Clock.systemUTC());
    users.insert(user); return user;
  }
  private MemberPrincipal principal(AppUser user) { return new MemberPrincipal(user.id, user.username, "", 0L); }
  private String upload(AppUser actor) throws Exception {
    var bytes = new ByteArrayOutputStream(); ImageIO.write(new BufferedImage(2, 2, BufferedImage.TYPE_INT_RGB), "png", bytes);
    var result = mvc.perform(multipart("/api/media").file(new MockMultipartFile("file", "sorting.png", "image/png", bytes.toByteArray())).with(user(principal(actor))).with(csrf())).andExpect(status().isOk()).andReturn();
    return json.readTree(result.getResponse().getContentAsByteArray()).get("id").asText();
  }
}
