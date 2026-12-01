package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.*;
import cn.between.domain.*;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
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
class ListPaginationIntegrationTest {
  @Autowired CircleService circles;
  @Autowired CircleOrganizationService organization;
  @Autowired CircleMemberMapper members;
  @Autowired CircleMapper circleRows;
  @Autowired AppUserMapper users;
  @Autowired PostMapper posts;
  @Autowired CommentEntryMapper comments;
  @Autowired NotificationEntryMapper notifications;
  @Autowired UserBlockMapper blocks;
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  AppUser owner, friend, outsider;

  @BeforeEach void setup() { owner = account(); friend = account(); outsider = account(); }
  AppUser account() {
    var row = new AppUser(); row.username = "pages_" + UUID.randomUUID().toString().replace("-", "").substring(0, 18);
    row.displayName = "分页验收"; row.passwordHash = "test"; row.bio = ""; row.avatarColor = "sage";
    row.authVersion = 0L; row.createdAt = LocalDateTime.now(Clock.systemUTC()); users.insert(row); return row;
  }
  MemberPrincipal principal(AppUser row) { return new MemberPrincipal(row.id, row.username, "", 0L); }
  List<Long> circleIds(int count) {
    var ids = new ArrayList<Long>();
    for (int i = 0; i < count; i++) ids.add(circles.create(owner.id, "分页圈子" + i, "", "forest").id());
    return ids;
  }
  Long record(Long circleId) {
    var row = new Post(); row.authorId = owner.id; row.circleId = circleId; row.kind = "MEMORY";
    row.visibility = "CIRCLE"; row.title = "分页记录"; row.body = "正文";
    row.createdAt = row.updatedAt = LocalDateTime.now(Clock.systemUTC()); posts.insert(row); return row.id;
  }
  Long notification(Long circleId, Long postId, AppUser recipient) {
    var comment = new CommentEntry(); comment.postId = postId; comment.authorId = friend.id; comment.body = "分页回应";
    comment.createdAt = LocalDateTime.now(Clock.systemUTC()); comments.insert(comment);
    var row = new NotificationEntry(); row.userId = recipient.id; row.actorId = friend.id; row.postId = postId;
    row.kind = "COMMENT"; row.targetType = "COMMENT"; row.activityId = comment.id; row.body = comment.body;
    row.createdAt = comment.createdAt; notifications.insert(row); return row.id;
  }

  @Test void personalizedBoundarySurvivesArchiveAndNeverLeaksForeignCircles() throws Exception {
    var ids = circleIds(27); Collections.reverse(ids);
    organization.save(owner.id, ids, List.of(ids.getFirst()));
    var first = circles.page(owner.id, null, false);
    assertThat(first.items()).extracting(c -> c.id()).containsExactlyElementsOf(ids.subList(0, 12));
    circles.archive(ids.get(11), owner.id);
    organization.save(owner.id, ids.stream().filter(id -> !id.equals(ids.get(11))).sorted().toList(), List.of());
    circles.create(owner.id, "翻页期间新建", "", "forest");
    var second = circles.page(owner.id, first.nextCursor(), false);
    var third = circles.page(owner.id, second.nextCursor(), false);
    var rest = new ArrayList<Long>(); second.items().forEach(c -> rest.add(c.id())); third.items().forEach(c -> rest.add(c.id()));
    assertThat(rest).containsExactlyElementsOf(ids.subList(12, 27));
    assertThat(third.nextCursor()).isNull();
    mvc.perform(get("/api/circles/page").param("cursor", first.nextCursor()).with(user(principal(outsider))))
      .andExpect(status().isBadRequest());
    mvc.perform(get("/api/circles/archived/page").param("cursor", first.nextCursor()).with(user(principal(owner))))
      .andExpect(status().isBadRequest());
  }

  @Test void removedBoundaryMemberDoesNotBreakNextPageOrReturnRemovedCircles() {
    var ids = circleIds(15); ids.forEach(id -> circles.addMember(id, friend.id, "MEMBER"));
    var first = circles.page(friend.id, null, false);
    circles.removeMember(ids.get(11), friend.id, owner.id, "分页权限回归：移出边界成员");
    circles.removeMember(ids.get(13), friend.id, owner.id, "分页权限回归：移出后续成员");
    var second = circles.page(friend.id, first.nextCursor(), false);
    assertThat(second.items()).extracting(c -> c.id()).containsExactly(ids.get(12), ids.get(14));
  }

  @Test void archivedPaginationUsesCurrentMembershipAndSurvivesDeletedBoundary() throws Exception {
    var ids = circleIds(14); ids.forEach(id -> circles.addMember(id, friend.id, "MEMBER"));
    ids.forEach(id -> circles.archive(id, owner.id));
    var first = circles.page(friend.id, null, true);
    assertThat(first.items()).hasSize(12);
    circleRows.deleteById(ids.get(2));
    var last = circles.page(friend.id, first.nextCursor(), true);
    assertThat(last.items()).extracting(c -> c.id()).containsExactly(ids.get(1), ids.get(0));
    assertThat(circles.page(outsider.id, null, true).items()).isEmpty();
    for (String cursor : List.of("0", "-1", "bad", "c1.invalid", "999999999999999999999999999"))
      mvc.perform(get("/api/circles/page").param("cursor", cursor).with(user(principal(owner))))
        .andExpect(status().isBadRequest());
    mvc.perform(get("/api/circles/page")).andExpect(status().isUnauthorized());
  }

  @Test void notificationsContinueAfterBoundaryDeletionAndLateReadsBeyondOldEightyLimit() throws Exception {
    Long circleId = circleIds(1).getFirst(); circles.addMember(circleId, friend.id, "MEMBER");
    Long postId = record(circleId); var ids = new ArrayList<Long>();
    for (int i = 0; i < 101; i++) ids.add(notification(circleId, postId, owner));
    var first = mvc.perform(get("/api/notifications/page").with(user(principal(owner))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(24))
      .andExpect(jsonPath("$.unreadCount").value(101)).andReturn().getResponse().getContentAsString();
    long cursor = json.readTree(first).get("nextCursor").asLong();
    notifications.deleteById(cursor);
    Long newer = notification(circleId, postId, owner);
    mvc.perform(get("/api/notifications/page").param("cursor", Long.toString(cursor)).with(user(principal(owner))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(24))
      .andExpect(jsonPath("$.unreadCount").value(101))
      .andExpect(jsonPath("$.items[0].id").value(cursor - 1));
    mvc.perform(put("/api/notifications/read").with(user(principal(owner))).with(csrf())
      .contentType("application/json").content("{\"ids\":[" + ids.getFirst() + "]}"))
      .andExpect(status().isOk());
    assertThat(notifications.selectById(ids.getFirst()).readAt).isNotNull();
    assertThat(notifications.selectById(newer).readAt).isNull();
    assertThat(notifications.visibleUnreadCount(owner.id)).isEqualTo(100);
  }

  @Test void notificationPaginationAndExplicitReadRecheckMembershipBlocksAndRecipient() throws Exception {
    Long circleId = circleIds(1).getFirst(); circles.addMember(circleId, friend.id, "MEMBER");
    Long postId = record(circleId); Long id = notification(circleId, postId, owner);
    mvc.perform(put("/api/notifications/" + id + "/read").with(user(principal(outsider))).with(csrf()))
      .andExpect(status().isNotFound());
    var block = new UserBlock(); block.userId = owner.id; block.blockedUserId = friend.id;
    block.createdAt = LocalDateTime.now(Clock.systemUTC()); blocks.insert(block);
    mvc.perform(get("/api/notifications/page").with(user(principal(owner))))
      .andExpect(jsonPath("$.items").isEmpty()).andExpect(jsonPath("$.unreadCount").value(0));
    mvc.perform(put("/api/notifications/" + id + "/read").with(user(principal(owner))).with(csrf()))
      .andExpect(status().isNotFound());
    blocks.delete(new QueryWrapper<UserBlock>().eq("user_id", owner.id).eq("blocked_user_id", friend.id));
    members.delete(new QueryWrapper<CircleMember>().eq("user_id", owner.id).eq("circle_id", circleId));
    mvc.perform(get("/api/notifications/page").with(user(principal(owner))))
      .andExpect(jsonPath("$.items").isEmpty()).andExpect(jsonPath("$.unreadCount").value(0));
    mvc.perform(put("/api/notifications/read").with(user(principal(owner))).with(csrf())
      .contentType("application/json").content("{\"ids\":[" + id + "]}"))
      .andExpect(status().isOk());
    assertThat(notifications.selectById(id).readAt).isNull();
    mvc.perform(get("/api/notifications/page?cursor=0").with(user(principal(owner))))
      .andExpect(status().isBadRequest());
    mvc.perform(get("/api/notifications/page")).andExpect(status().isUnauthorized());
  }
}
