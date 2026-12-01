package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.auth.*;
import cn.between.circle.*;
import cn.between.content.*;
import cn.between.domain.*;
import cn.between.notification.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class NotificationUnreadIntegrationTest {
  @Autowired NotificationUnreadService unread;
  @Autowired NotificationEntryMapper notices;
  @Autowired SiteAnnouncementMapper announcements;
  @Autowired AppUserMapper users;
  @Autowired CircleService circles;
  @Autowired JoinRequestService requests;
  @Autowired PostService posts;
  @Autowired BlockService blocks;
  @Autowired SecurityEventService security;
  @Autowired JdbcTemplate db;
  @Autowired MockMvc mvc;
  AppUser owner, friend, outsider;
  Long circleId, postId;

  @BeforeEach void setup() {
    owner=account(); friend=account(); outsider=account();
    circleId=circles.create(owner.id,"未读统计测试","","forest").id();
    circles.addMember(circleId,friend.id,"ADMIN");
    postId=posts.create(owner.id,new PostInput("NOTE","CIRCLE",circleId,"记录","正文",null,"","","",List.of())).id();
  }
  private LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
  private AppUser account() {
    var u=new AppUser(); u.username="unread_"+UUID.randomUUID().toString().replace("-","").substring(0,18);
    u.displayName="圈友"; u.bio=""; u.passwordHash="test"; u.avatarColor="sage"; u.authVersion=0L; u.createdAt=now(); users.insert(u); return u;
  }
  private MemberPrincipal principal(AppUser u) { return new MemberPrincipal(u.id,u.username,"",0L); }
  private NotificationEntry response(String kind) {
    db.update("INSERT INTO comment_entry(post_id,author_id,body,created_at) VALUES(?,?,?,?)",postId,friend.id,"回应",now());
    var n=new NotificationEntry(); n.postId=postId; n.userId=owner.id; n.actorId=friend.id; n.kind=kind; n.body="回应";
    n.targetType="COMMENT"; n.activityId=db.queryForObject("SELECT MAX(id) FROM comment_entry WHERE post_id=?",Long.class,postId); n.createdAt=now(); notices.insert(n); return n;
  }
  private long count(String category) { return unread.summary(owner.id).categories().get(category); }
  private Long announcement() {
    db.update("INSERT INTO site_announcement(creator_id,updated_by,title,summary,body,kind,status,occurred_on,revision,request_key,request_hash,created_at,updated_at) VALUES(?,?,?,'','正文','NOTICE','PUBLISHED',?,1,?,?,?,?)",
      owner.id,owner.id,"公告",LocalDate.now(),UUID.randomUUID().toString(),"hash",now(),now());
    return db.queryForObject("SELECT MAX(id) FROM site_announcement WHERE creator_id=?",Long.class,owner.id);
  }
  private void occasion(String kind,Long activity) {
    Long member=db.queryForObject("SELECT id FROM circle_member WHERE circle_id=? AND user_id=?",Long.class,circleId,owner.id);
    db.update("INSERT INTO occasion_notice(member_id,actor_id,activity_id,dedupe_key,kind,body,created_at) VALUES(?,?,?,?,?,'提醒',?)",member,friend.id,activity,UUID.randomUUID().toString(),kind,now());
  }
  private void otherCategories() {
    db.update("INSERT INTO circle_activity(circle_id,creator_id,title,description,starts_at,ends_at,location,status,revision,request_key,request_hash,created_at,updated_at) VALUES(?,?,'见面','',?,?,'','PLANNED',0,?,'hash',?,?)",circleId,owner.id,now().plusDays(1),now().plusDays(2),UUID.randomUUID().toString(),now(),now());
    Long activity=db.queryForObject("SELECT MAX(id) FROM circle_activity WHERE circle_id=?",Long.class,circleId);
    occasion("ACTIVITY_REMINDER",activity); occasion("ACTIVITY_RSVP",activity);
    Long member=db.queryForObject("SELECT id FROM circle_member WHERE circle_id=? AND user_id=?",Long.class,circleId,owner.id);
    db.update("INSERT INTO time_capsule(creator_id,circle_id,mode,title,opens_on,opens_at,created_at,request_key,request_hash) VALUES(?,?,'GROUP','胶囊',?,?,?,?,'hash')",owner.id,circleId,LocalDate.now().plusDays(1),now().plusDays(1),now(),UUID.randomUUID().toString());
    Long capsule=db.queryForObject("SELECT MAX(id) FROM time_capsule WHERE creator_id=?",Long.class,owner.id);
    db.update("INSERT INTO capsule_participant(capsule_id,user_id,member_id,can_write) VALUES(?,?,?,TRUE)",capsule,owner.id,member);
    db.update("INSERT INTO capsule_notice(capsule_id,user_id,kind,created_at) VALUES(?,?,'OPENED',?)",capsule,owner.id,now());
    db.update("INSERT INTO shared_item(circle_id,owner_id,custodian_id,name,description,request_key,request_hash,created_at,updated_at) VALUES(?,?,?,'帐篷','',?,'hash',?,?)",circleId,owner.id,owner.id,UUID.randomUUID().toString(),now(),now());
    Long item=db.queryForObject("SELECT MAX(id) FROM shared_item WHERE circle_id=?",Long.class,circleId);
    db.update("INSERT INTO shared_item_loan(item_id,borrower_id,starts_on,due_on,note,status,request_key,request_hash,created_at,updated_at) VALUES(?,?,?,?,'','PENDING',?,'hash',?,?)",item,friend.id,LocalDate.now(),LocalDate.now().plusDays(1),UUID.randomUUID().toString(),now(),now());
    Long loan=db.queryForObject("SELECT MAX(id) FROM shared_item_loan WHERE item_id=?",Long.class,item);
    db.update("INSERT INTO shared_item_notice(loan_id,recipient_id,kind,event_key,created_at) VALUES(?,?,'REQUEST',?,?)",loan,owner.id,UUID.randomUUID().toString(),now());
  }

  @Test void countsBeyondListLimitAndDoesNotDeduplicateRealUnread() {
    for(int i=0;i<125;i++) response("COMMENT");
    response("REPLY"); response("MENTION");
    assertThat(notices.visibleForUser(owner.id)).hasSize(80);
    assertThat(count("comments")).isEqualTo(126); assertThat(count("mentions")).isEqualTo(1);
    assertThat(count("responses")).isEqualTo(127);
    assertThat(unread.summary(owner.id).total()).isEqualTo(127);
    var marked=unread.readCategory(owner.id,"comments");
    assertThat(marked.markedCount()).isEqualTo(126); assertThat(count("comments")).isZero();
    assertThat(count("mentions")).isEqualTo(1);
  }
  @Test void allCategoriesAreCountedOnceAndMarkingEachLeavesOthersAlone() {
    response("COMMENT"); response("MENTION"); announcement(); otherCategories();
    var invite=circles.invite(circleId,owner.id); circles.request(invite.token(),outsider.id,"我是朋友");
    security.record(owner.id,"NEW_DEVICE_LOGIN","新登录",true);
    var before=unread.summary(owner.id);
    assertThat(before.total()).isEqualTo(9);
    for(var category:List.of("comments","mentions","announcements","items","capsules","activities","occasions","requests","security")) {
      assertThat(unread.summary(owner.id).categories().get(category)).isEqualTo(1);
      assertThat(unread.readCategory(owner.id,category).markedCount()).isEqualTo(1);
      assertThat(unread.readCategory(owner.id,category).markedCount()).isZero();
    }
    assertThat(unread.summary(owner.id).total()).isZero();
  }
  @Test void newEventsAfterCategoryReadRemainUnread() {
    response("COMMENT"); unread.readCategory(owner.id,"comments");
    var fresh=response("COMMENT");
    assertThat(count("comments")).isEqualTo(1); assertThat(notices.selectById(fresh.id).readAt).isNull();
  }
  @Test void actualUnreadIgnoresReminderPreferencesAndCircleMute() {
    response("COMMENT"); response("COMMENT");
    db.update("INSERT INTO notification_preference(user_id,in_app_enabled,announcement_in_app,quiet_enabled) VALUES(?,FALSE,FALSE,TRUE)",owner.id);
    assertThat(count("comments")).isEqualTo(2);
  }
  @Test void strangersCannotReadOrClearAnotherUsersCounts() {
    var row=response("COMMENT");
    assertThat(unread.summary(outsider.id).total()).isZero();
    assertThat(unread.readCategory(outsider.id,"responses").markedCount()).isZero();
    assertThat(notices.selectById(row.id).readAt).isNull();
  }
  @Test void leavingCircleAndBlockingImmediatelyRemoveUnread() {
    var row=response("COMMENT");
    circles.removeMember(circleId,friend.id,owner.id, "测试操作原因");
    // 作者仍是成员，原评论是否可读由原通知权限规则决定；收件人离圈才必须移除。
    db.update("DELETE FROM circle_member WHERE circle_id=? AND user_id=?",circleId,owner.id);
    assertThat(count("comments")).isZero();
    assertThat(unread.readCategory(owner.id,"comments").markedCount()).isZero();
    assertThat(notices.selectById(row.id).readAt).isNull();
  }
  @Test void blockedActorsAndHiddenRecordsDoNotLeakCounts() {
    response("COMMENT");
    blocks.add(owner.id,friend.id);
    assertThat(count("comments")).isZero();
  }
  @Test void managerReadDoesNotApproveAndIsIndependentPerManager() {
    var invite=circles.invite(circleId,owner.id);
    var request=circles.request(invite.token(),outsider.id,"我是朋友");
    assertThat(count("requests")).isEqualTo(1);
    unread.readCategory(owner.id,"requests");
    assertThat(count("requests")).isZero();
    assertThat(requests.summary(owner.id).pendingCount()).isEqualTo(1);
    assertThat(unread.summary(friend.id).categories().get("requests")).isEqualTo(1);
    assertThat(requests.ownDetail(request.id(),outsider.id).status()).isEqualTo("PENDING");
    requests.decision(circleId,request.id(),owner.id,"REJECT","");
    assertThat(unread.summary(outsider.id).categories().get("requests")).isEqualTo(1);
    unread.readCategory(outsider.id,"requests");
    assertThat(unread.summary(outsider.id).categories().get("requests")).isZero();
  }
  @Test void repeatedManagerReadWithinOneTransactionDoesNotReuseUnreadCache() {
    // 固定查询中的时间参数，稳定覆盖同一事务复用旧查询缓存的情况。
    var fixed=Clock.fixed(Instant.now(),ZoneOffset.UTC);
    try (var clocks=org.mockito.Mockito.mockStatic(Clock.class,org.mockito.Mockito.CALLS_REAL_METHODS)) {
      clocks.when(Clock::systemUTC).thenReturn(fixed);
      var invite=circles.invite(circleId,owner.id);
      var request=circles.request(invite.token(),outsider.id,"我是朋友");
      assertThat(count("requests")).isEqualTo(1);
      var first=unread.readCategory(owner.id,"requests");
      assertThat(first.markedCount()).isEqualTo(1);
      assertThat(first.ids()).containsExactly(request.id());
      assertThat(count("requests")).isZero();
      assertThat(requests.unreadRequests(owner.id)).isEmpty();
      assertThat(unread.readCategory(owner.id,"requests").markedCount()).isZero();
      assertThat(db.queryForObject("SELECT COUNT(*) FROM join_request_read WHERE request_id=?",Long.class,request.id())).isEqualTo(1);
      assertThat(unread.summary(friend.id).categories().get("requests")).isEqualTo(1);
      assertThat(requests.ownDetail(request.id(),outsider.id).status()).isEqualTo("PENDING");
    }
  }
  @Test void revisedAnnouncementsBecomeUnreadAgain() {
    var id=announcement(); unread.readCategory(owner.id,"announcements");
    assertThat(count("announcements")).isZero();
    var row=announcements.selectById(id);
    row.revision++; announcements.updateById(row);
    assertThat(count("announcements")).isEqualTo(1);
  }
  @Test void endpointsEnforceAuthenticationCsrfAndCategoryValidation() throws Exception {
    mvc.perform(get("/api/notifications/unread")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/notifications/unread").with(user(principal(owner)))).andExpect(status().isOk()).andExpect(jsonPath("$.categories.security").value(0));
    mvc.perform(put("/api/notifications/categories/comments/read").with(user(principal(owner)))).andExpect(status().isForbidden());
    mvc.perform(put("/api/notifications/categories/invalid/read").with(user(principal(owner))).with(csrf())).andExpect(status().isBadRequest());
    response("COMMENT");
    mvc.perform(put("/api/notifications/categories/comments/read").with(user(principal(owner))).with(csrf())).andExpect(status().isOk()).andExpect(jsonPath("$.markedCount").value(1));
  }
}
