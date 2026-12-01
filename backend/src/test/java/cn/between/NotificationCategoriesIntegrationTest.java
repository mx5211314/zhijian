package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.activity.ActivityContracts.Create;
import cn.between.activity.ActivityService;
import cn.between.auth.MemberPrincipal;
import cn.between.circle.CircleService;
import cn.between.content.PostInput;
import cn.between.content.PostService;
import cn.between.domain.*;
import cn.between.occasion.OccasionService;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class NotificationCategoriesIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired PostService posts;
  @Autowired CommentEntryMapper comments;
  @Autowired NotificationEntryMapper notifications;
  @Autowired ActivityService activities;
  @Autowired OccasionService occasions;
  @Autowired BlockService blocks;
  @Autowired cn.between.auth.SecurityEventService security;
  private AppUser owner, friend, stranger;
  private Long circleId, postId;

  @BeforeEach void setup() {
    owner = account("发起人"); friend = account("朋友"); stranger = account("圈外人");
    circleId = circles.create(owner.id, "通知分类验收", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
    postId = post(owner);
  }
  private AppUser account(String name) {
    var row = new AppUser(); row.username = "nc_" + UUID.randomUUID().toString().replace("-", "").substring(0, 24);
    row.displayName = name; row.passwordHash = "test"; row.bio = ""; row.avatarColor = "sage";
    row.authVersion = 0L; row.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(row); return row;
  }
  private MemberPrincipal principal(AppUser row) { return new MemberPrincipal(row.id, row.username, "", 0L); }
  private Long post(AppUser author) {
    return posts.create(author.id, new PostInput("MEMORY", "CIRCLE", circleId, "共同回忆", "正文", null, "", "", "", List.of())).id();
  }
  private void categories(AppUser user, int comment, int mention, int contribution, int registration) throws Exception {
    mvc.perform(get("/api/notifications/categories").with(user(principal(user))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.comments").value(comment))
      .andExpect(jsonPath("$.mentions").value(mention)).andExpect(jsonPath("$.contributions").value(contribution))
      .andExpect(jsonPath("$.activities").value(registration));
  }
  private long activity() {
    var start = OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MINUTES).plusDays(3);
    return activities.create(circleId, owner.id, new Create("周末见面", "说明", start, start.plusHours(2), "公园", UUID.randomUUID().toString())).id();
  }

  @Test void categoriesAreAppliedBeforePaginationAndCountsCoverAllPages() throws Exception {
    posts.comment(postId, owner.id, "我的留言");
    Long replyTo = comments.selectList(new com.baomidou.mybatisplus.core.conditions.query.QueryWrapper<CommentEntry>()
      .eq("post_id", postId).eq("author_id", owner.id)).getFirst().id;
    for (int i = 0; i < 27; i++) posts.comment(postId, friend.id, "留言" + i);
    posts.comment(postId, friend.id, "回复", replyTo, List.of());
    posts.comment(postId, friend.id, "提及", null, List.of(owner.id));
    posts.contribute(postId, friend.id, "补充", List.of());
    categories(owner, 28, 1, 1, 0);
    var result = mvc.perform(get("/api/notifications/page?category=comments").with(user(principal(owner))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(24))
      .andExpect(jsonPath("$.items[0].kind").value("REPLY")).andExpect(jsonPath("$.unreadCount").value(28))
      .andReturn().getResponse().getContentAsString();
    var cursor = json.readTree(result).get("nextCursor").asLong();
    mvc.perform(get("/api/notifications/page?category=comments&cursor=" + cursor).with(user(principal(owner))))
      .andExpect(jsonPath("$.items.length()").value(4)).andExpect(jsonPath("$.unreadCount").value(28))
      .andExpect(jsonPath("$.nextCursor").doesNotExist());
    mvc.perform(get("/api/notifications/page?category=mentions").with(user(principal(owner))))
      .andExpect(jsonPath("$.items.length()").value(1)).andExpect(jsonPath("$.items[0].kind").value("MENTION"));
    mvc.perform(get("/api/notifications/page?category=contributions").with(user(principal(owner))))
      .andExpect(jsonPath("$.items.length()").value(1)).andExpect(jsonPath("$.items[0].kind").value("CONTRIBUTION"));
    mvc.perform(get("/api/notifications/page").with(user(principal(owner))))
      .andExpect(jsonPath("$.unreadCount").value(30));
  }

  @Test void mentionCategoryIncludesPostCommentAndContributionTargets() throws Exception {
    Long otherPost = post(friend);
    posts.comment(otherPost, friend.id, "评论中提及", null, List.of(owner.id));
    posts.contribute(otherPost, friend.id, "补充中提及", List.of(), List.of(owner.id));
    // 正文提及复用既有事件写入结构，验证 SQL 不会把来源类型误当展示分类。
    var entry = new NotificationEntry(); entry.userId = owner.id; entry.actorId = friend.id;
    entry.postId = otherPost; entry.kind = "MENTION"; entry.targetType = "POST"; entry.activityId = otherPost;
    entry.body = "正文中提及"; entry.createdAt = LocalDateTime.now(Clock.systemUTC()); notifications.insert(entry);
    categories(owner, 0, 3, 0, 0);
    mvc.perform(get("/api/notifications/page?category=mentions").with(user(principal(owner))))
      .andExpect(jsonPath("$.items.length()").value(3)).andExpect(jsonPath("$.unreadCount").value(3));
  }

  @Test void readingOneCategoryDoesNotConsumeOtherCategories() throws Exception {
    posts.comment(postId, friend.id, "留言");
    posts.comment(postId, friend.id, "提及", null, List.of(owner.id));
    posts.contribute(postId, friend.id, "补充", List.of());
    var comment = notifications.visibleCategoryPage(owner.id, null, 24, List.of("COMMENT", "REPLY")).getFirst();
    mvc.perform(put("/api/notifications/read").with(user(principal(owner))).with(csrf())
      .contentType("application/json").content("{\"ids\":[" + comment.id + "]}"))
      .andExpect(status().isOk());
    categories(owner, 0, 1, 1, 0);
  }

  @Test void removedAndBlockedMembersCannotReadOrCountHiddenCategories() throws Exception {
    posts.comment(postId, owner.id, "提及朋友", null, List.of(friend.id));
    categories(friend, 0, 1, 0, 0); categories(stranger, 0, 0, 0, 0);
    blocks.add(friend.id, owner.id); categories(friend, 0, 0, 0, 0);
    mvc.perform(get("/api/notifications/page?category=mentions").with(user(principal(friend))))
      .andExpect(jsonPath("$.items").isEmpty());
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因"); categories(friend, 0, 0, 0, 0);
  }

  @Test void invalidCategoriesCursorsAndAnonymousRequestsAreRejected() throws Exception {
    for (String value : List.of("unknown", "COMMENT", ""))
      mvc.perform(get("/api/notifications/page").param("category", value).with(user(principal(owner))))
        .andExpect(status().isBadRequest());
    mvc.perform(get("/api/notifications/page?category=comments&cursor=0").with(user(principal(owner))))
      .andExpect(status().isBadRequest());
    mvc.perform(get("/api/notifications/categories")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/occasion-notices/registrations")).andExpect(status().isUnauthorized());
  }

  @Test void registrationChangesNotifyOnlyOrganizerAndDuplicateStatesAreIdempotent() throws Exception {
    long id = activity();
    activities.respond(circleId, id, owner.id, "GOING"); categories(owner, 0, 0, 0, 0);
    activities.respond(circleId, id, friend.id, "GOING");
    activities.respond(circleId, id, friend.id, "GOING"); categories(owner, 0, 0, 0, 1);
    activities.respond(circleId, id, friend.id, "TENTATIVE");
    activities.respond(circleId, id, friend.id, "DECLINED");
    activities.withdraw(circleId, id, friend.id); activities.withdraw(circleId, id, friend.id);
    categories(owner, 0, 0, 0, 4); categories(friend, 0, 0, 0, 0);
    mvc.perform(get("/api/occasion-notices/registrations").with(user(principal(owner))))
      .andExpect(jsonPath("$.items.length()").value(4)).andExpect(jsonPath("$.items[0].kind").value("ACTIVITY_RSVP"))
      .andExpect(jsonPath("$.items[0].body").value(org.hamcrest.Matchers.containsString("撤回")));
  }

  @Test void registrationPagingReadAndCircleMembershipStayIsolated() throws Exception {
    long id = activity();
    for (int i = 0; i < 27; i++) activities.respond(circleId, id, friend.id, i % 2 == 0 ? "GOING" : "TENTATIVE");
    var first = occasions.registrations(owner.id, null); assertThat(first.items()).hasSize(24); assertThat(first.unreadCount()).isEqualTo(27);
    assertThat(occasions.registrations(owner.id, first.nextCursor()).items()).hasSize(3);
    occasions.read(friend.id, List.of(first.items().getFirst().id())); assertThat(occasions.registrationUnreadCount(owner.id)).isEqualTo(27);
    occasions.read(owner.id, List.of(first.items().getFirst().id())); assertThat(occasions.registrationUnreadCount(owner.id)).isEqualTo(26);
    blocks.add(owner.id, friend.id); assertThat(occasions.registrations(owner.id, null).items()).isEmpty();
    assertThat(occasions.registrationUnreadCount(owner.id)).isZero();
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因"); assertThat(occasions.registrations(owner.id, null).items()).isEmpty();
  }

  @Test void registrationMessagesNeverCrowdOutExistingOccasionReminders() {
    var start = OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MINUTES).plusDays(3);
    var original = activities.create(circleId, friend.id, new Create("朋友发起的见面", "说明", start,
      start.plusHours(2), "公园", UUID.randomUUID().toString()));
    activities.respond(circleId, original.id(), owner.id, "GOING");
    activities.edit(circleId, original.id(), friend.id, new cn.between.activity.ActivityContracts.Edit(
      original.title(), original.description(), original.startsAt(), original.endsAt(), "新地点", original.revision()));
    long id = activity();
    for (int i = 0; i < 85; i++) activities.respond(circleId, id, friend.id, i % 2 == 0 ? "GOING" : "TENTATIVE");
    assertThat(occasions.notices(owner.id)).singleElement().satisfies(notice ->
      assertThat(notice.kind()).isEqualTo("ACTIVITY_CHANGED"));
    assertThat(occasions.registrationUnreadCount(owner.id)).isEqualTo(85);
  }

  @Test void securityCategoryUsesOnlyOwnSecurityEvents() throws Exception {
    security.record(owner.id, "PASSWORD_CHANGED", "修改了密码", true);
    security.record(friend.id, "EMAIL_CHANGED", "修改了邮箱", true);
    var own = security.list(owner.id, null).items().getFirst();
    mvc.perform(get("/api/auth/security/events").with(user(principal(owner))))
      .andExpect(jsonPath("$.items[?(@.kind == 'PASSWORD_CHANGED')].id").value(org.hamcrest.Matchers.contains(own.id().intValue())))
      .andExpect(jsonPath("$.items[?(@.kind == 'EMAIL_CHANGED')]").isEmpty());
    mvc.perform(put("/api/auth/security/events/read").with(user(principal(friend))).with(csrf())
      .contentType("application/json").content("{\"throughId\":" + own.id() + "}")).andExpect(status().isNotFound());
    assertThat(security.summary(owner.id).unreadCount()).isEqualTo(1);
  }
}
