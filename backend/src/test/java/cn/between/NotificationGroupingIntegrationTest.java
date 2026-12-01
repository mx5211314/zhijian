package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class NotificationGroupingIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired NotificationEntryMapper notices;
  @Autowired CommentEntryMapper comments;
  @Autowired ContributionMapper additions;
  @Autowired UserBlockMapper blocks;
  @Autowired PostMapper postRows;
  @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;
  private AppUser owner, wang, li, zhang, stranger;
  private Long circleId, postId;
  private final LocalDateTime today = LocalDateTime.of(2026, 11, 27, 8, 0);

  @BeforeEach void setup() {
    owner = account("作者"); wang = account("小王"); li = account("小李"); zhang = account("小张"); stranger = account("外人");
    circleId = circles.create(owner.id, "合并通知权限测试", "", "forest").id();
    for (var user : List.of(wang, li, zhang)) circles.addMember(circleId, user.id, "MEMBER");
    postId = posts.create(owner.id, new PostInput("MEMORY", "CIRCLE", circleId, "一起去看海", "共同记录", null, "", "", "", List.of())).id();
  }
  private AppUser account(String name) {
    var user = new AppUser(); user.username = "group_" + UUID.randomUUID().toString().replace("-", "").substring(0, 20); user.displayName = name;
    user.passwordHash = "test"; user.bio = ""; user.avatarColor = "sage"; user.authVersion = 0L; user.createdAt = today;
    users.insert(user); return user;
  }
  private MemberPrincipal principal(AppUser user) { return new MemberPrincipal(user.id, user.username, "", 0L); }
  private NotificationEntry notice(AppUser actor, String kind, LocalDateTime at) {
    var n = new NotificationEntry(); n.userId = owner.id; n.actorId = actor.id; n.postId = postId; n.kind = kind;
    n.targetType = "CONTRIBUTION".equals(kind) ? "CONTRIBUTION" : "COMMENT"; n.body = actor.displayName + kind; n.createdAt = at;
    if ("CONTRIBUTION".equals(n.targetType)) {
      var row = new Contribution(); row.postId = postId; row.authorId = actor.id; row.body = n.body; row.createdAt = at;
      row.moderationHidden = false; row.deleted = false; row.revision = 0L; additions.insert(row); n.activityId = row.id;
    } else {
      var row = new CommentEntry(); row.postId = postId; row.authorId = actor.id; row.body = n.body; row.createdAt = at; row.moderationHidden = false;
      comments.insert(row); n.activityId = row.id;
    }
    notices.insert(n); return n;
  }
  private JsonNode page(AppUser user, String query) throws Exception {
    return json.readTree(mvc.perform(get("/api/notifications/groups/page" + query).with(user(principal(user))))
      .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
  }
  private JsonNode read(AppUser user, String query, Long... ids) throws Exception {
    return json.readTree(mvc.perform(put("/api/notifications/groups/read" + query).with(user(principal(user))).with(csrf())
      .contentType("application/json").content(json.writeValueAsString(Map.of("ids", ids))))
      .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
  }

  @Test void mergesCommentsAndContributionsWithDistinctFriendsAndLatestPreview() throws Exception {
    notice(wang, "COMMENT", today); notice(li, "COMMENT", today); notice(wang, "COMMENT", today);
    var newest = notice(zhang, "CONTRIBUTION", today);
    var page = page(owner, ""); var item = page.path("items").get(0);
    assertThat(page.path("items").size()).isEqualTo(1);
    assertThat(item.path("id").asLong()).isEqualTo(newest.id);
    assertThat(item.path("count").asInt()).isEqualTo(4);
    assertThat(item.path("actorCount").asInt()).isEqualTo(3);
    assertThat(item.path("unreadCount").asInt()).isEqualTo(4);
    assertThat(item.path("actors").get(0).path("displayName").asText()).isEqualTo("小张");
    assertThat(item.path("actors").get(1).path("displayName").asText()).isEqualTo("小王");
    assertThat(page.path("unreadCount").asInt()).isEqualTo(4);
    assertThat(item.path("latest").path("body").asText()).isEqualTo("小张CONTRIBUTION");
    assertThat(notices.selectById(newest.id).readAt).isNull();
  }

  @Test void groupsAcrossUtcMidnightButSeparatesAtBeijingMidnight() throws Exception {
    notice(wang, "COMMENT", LocalDateTime.of(2026, 11, 26, 23, 59));
    notice(li, "COMMENT", LocalDateTime.of(2026, 11, 27, 0, 1));
    notice(zhang, "COMMENT", LocalDateTime.of(2026, 11, 27, 16, 0));
    var items = page(owner, "").path("items");
    assertThat(items.size()).isEqualTo(2);
    assertThat(items.get(0).path("count").asInt()).isEqualTo(1);
    assertThat(items.get(1).path("count").asInt()).isEqualTo(2);
  }

  @Test void separatesRecordsRepliesAndMentionsAndSupportsCategoryBeforeGrouping() throws Exception {
    notice(wang, "COMMENT", today); notice(li, "CONTRIBUTION", today); notice(li, "REPLY", today); notice(zhang, "MENTION", today);
    postId = posts.create(owner.id, new PostInput("MEMORY", "CIRCLE", circleId, "另一条记录", "正文", null, "", "", "", List.of())).id();
    notice(wang, "COMMENT", today);
    assertThat(page(owner, "").path("items").size()).isEqualTo(4);
    assertThat(page(owner, "?category=comments").path("unreadCount").asInt()).isEqualTo(3);
    assertThat(page(owner, "?category=contributions").path("items").get(0).path("count").asInt()).isEqualTo(1);
    assertThat(page(owner, "?category=mentions").path("items").size()).isEqualTo(1);
  }

  @Test void pagesGroupsBeforeLimitingEvenWhenOneRecordHasOverEightyResponses() throws Exception {
    for (int i = 0; i < 104; i++) notice(wang, "COMMENT", today);
    var newest = notice(li, "CONTRIBUTION", today);
    for (int i = 1; i <= 25; i++) notice(wang, "COMMENT", today.minusDays(i));
    var first = page(owner, "");
    assertThat(first.path("items").size()).isEqualTo(24);
    var second = page(owner, "?cursor=" + first.path("nextCursor").asLong());
    assertThat(second.path("items").size()).isEqualTo(2);
    assertThat(second.path("nextCursor").isNull() || second.path("nextCursor").isMissingNode()).isTrue();
    assertThat(second.path("items").get(1).path("count").asInt()).isEqualTo(105);
    assertThat(first.path("unreadCount").asInt()).isEqualTo(130);
    assertThat(read(owner, "", newest.id).path("markedCount").asInt()).isEqualTo(105);
    assertThat(page(owner, "").path("unreadCount").asInt()).isEqualTo(25);
  }

  @Test void paginatesDetailsAndKeepsSnapshotBoundForReadAndDetail() throws Exception {
    for (int i = 0; i < 26; i++) notice(wang, "COMMENT", today);
    var snapshot = notices.visibleForUser(owner.id).getFirst();
    var later = notice(li, "COMMENT", today);
    var first = json.readTree(mvc.perform(get("/api/notifications/groups/" + snapshot.id + "/items").with(user(principal(owner))))
      .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    assertThat(first.path("items").size()).isEqualTo(24);
    assertThat(first.path("items").get(0).path("id").asLong()).isEqualTo(snapshot.id);
    mvc.perform(get("/api/notifications/groups/" + snapshot.id + "/items?cursor=" + first.path("nextCursor").asLong()).with(user(principal(owner))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(2)).andExpect(jsonPath("$.nextCursor").doesNotExist());
    assertThat(read(owner, "", snapshot.id, snapshot.id).path("markedCount").asInt()).isEqualTo(26);
    assertThat(notices.selectById(later.id).readAt).isNull();
    assertThat(read(owner, "", snapshot.id).path("markedCount").asInt()).isZero();
    var group = page(owner, "").path("items").get(0);
    assertThat(group.path("count").asInt()).isEqualTo(27);
    assertThat(group.path("unreadCount").asInt()).isEqualTo(1);
  }

  @Test void categoryReadDoesNotConsumeOtherKindsFromTheSameRecord() throws Exception {
    var comment = notice(wang, "COMMENT", today); var contribution = notice(li, "CONTRIBUTION", today);
    assertThat(read(owner, "?category=comments", comment.id).path("markedCount").asInt()).isEqualTo(1);
    assertThat(notices.selectById(contribution.id).readAt).isNull();
    assertThat(read(owner, "?category=comments", contribution.id).path("markedCount").asInt()).isZero();
  }

  @Test void foreignUserCannotListReadOrExpandAnotherUsersGroup() throws Exception {
    var row = notice(wang, "COMMENT", today);
    assertThat(page(stranger, "").path("items").isEmpty()).isTrue();
    assertThat(page(wang, "").path("items").isEmpty()).isTrue();
    mvc.perform(get("/api/notifications/groups/" + row.id + "/items").with(user(principal(wang)))).andExpect(status().isNotFound());
    assertThat(read(stranger, "", row.id).path("markedCount").asInt()).isZero();
    assertThat(notices.selectById(row.id).readAt).isNull();
  }

  @Test void leavingCircleRemovesNamesCountsDetailsAndReadEligibility() throws Exception {
    var row = notice(wang, "COMMENT", today);
    row.userId = li.id; notices.updateById(row);
    circles.removeMember(circleId, li.id, owner.id, "测试操作原因");
    assertThat(page(li, "").path("unreadCount").asInt()).isZero();
    assertThat(page(li, "").path("items").isEmpty()).isTrue();
    mvc.perform(get("/api/notifications/groups/" + row.id + "/items").with(user(principal(li)))).andExpect(status().isNotFound());
    assertThat(read(li, "", row.id).path("markedCount").asInt()).isZero();
  }

  @Test void reverseBlockFiltersActorsBeforeCountingAndReading() throws Exception {
    var hidden = notice(wang, "COMMENT", today); var visible = notice(li, "COMMENT", today);
    var block = new UserBlock(); block.userId = wang.id; block.blockedUserId = owner.id; block.createdAt = today; blocks.insert(block);
    var group = page(owner, "").path("items").get(0);
    assertThat(group.path("count").asInt()).isEqualTo(1);
    assertThat(group.path("actors").get(0).path("displayName").asText()).isEqualTo("小李");
    assertThat(read(owner, "", visible.id).path("markedCount").asInt()).isEqualTo(1);
    assertThat(notices.selectById(hidden.id).readAt).isNull();
  }

  @Test void hiddenCommentAndDeletedContributionNeverInflateGroup() throws Exception {
    var comment = notice(wang, "COMMENT", today); var contribution = notice(li, "CONTRIBUTION", today); notice(zhang, "COMMENT", today);
    var c = comments.selectById(comment.activityId); c.moderationHidden = true; comments.updateById(c);
    jdbc.update("UPDATE contribution SET deleted = TRUE WHERE id = ?", contribution.activityId);
    var group = page(owner, "").path("items").get(0);
    assertThat(group.path("count").asInt()).isEqualTo(1); assertThat(group.path("actorCount").asInt()).isEqualTo(1);
    mvc.perform(get("/api/notifications/groups/" + contribution.id + "/items").with(user(principal(owner)))).andExpect(status().isNotFound());
  }

  @Test void hiddenOrDeletedRecordDoesNotLeakGroup() throws Exception {
    var row = notice(wang, "COMMENT", today);
    var post = postRows.selectById(postId); post.moderationHidden = true; postRows.updateById(post);
    assertThat(page(owner, "").path("items").isEmpty()).isTrue();
    jdbc.update("UPDATE post SET moderation_hidden = FALSE, deleted = TRUE WHERE id = ?", post.id);
    assertThat(page(owner, "").path("items").isEmpty()).isTrue();
    assertThat(read(owner, "", row.id).path("markedCount").asInt()).isZero();
  }

  @Test void validatesInputsAndRequiresAuthenticationAndCsrf() throws Exception {
    mvc.perform(get("/api/notifications/groups/page")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/notifications/groups/page?cursor=0").with(user(principal(owner)))).andExpect(status().isBadRequest());
    mvc.perform(get("/api/notifications/groups/page?category=other").with(user(principal(owner)))).andExpect(status().isBadRequest());
    mvc.perform(put("/api/notifications/groups/read").with(user(principal(owner))).contentType("application/json").content("{\"ids\":[]}"))
      .andExpect(status().isForbidden());
    for (var body : List.of("{}", "{\"ids\":[0]}", "{\"ids\":[null]}", json.writeValueAsString(Map.of("ids", Collections.nCopies(81, 1))))) {
      mvc.perform(put("/api/notifications/groups/read").with(user(principal(owner))).with(csrf()).contentType("application/json").content(body))
        .andExpect(status().isBadRequest());
    }
    assertThat(read(owner, "").path("markedCount").asInt()).isZero();
  }
}
