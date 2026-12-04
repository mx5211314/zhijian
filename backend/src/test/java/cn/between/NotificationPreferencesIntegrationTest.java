package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import cn.between.activity.*;
import cn.between.auth.*;
import cn.between.circle.CircleService;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.notification.*;
import cn.between.notification.NotificationContracts.*;
import cn.between.occasion.*;
import cn.between.persistence.*;
import cn.between.safety.BlockService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class NotificationPreferencesIntegrationTest {
  @Autowired NotificationPreferenceService preferences;
  @Autowired NotificationAttentionService attention;
  @Autowired NotificationEmailService emails;
  @Autowired AppUserMapper users;
  @Autowired NotificationPreferenceMapper preferenceRows;
  @Autowired NotificationEntryMapper notices;
  @Autowired NotificationDeliveryMapper deliveries;
  @Autowired CircleNotificationMuteMapper mutes;
  @Autowired CircleService circles;
  @Autowired BlockService blocks;
  @Autowired ActivityService activities;
  @Autowired AnniversaryService anniversaries;
  @Autowired OccasionService occasions;
  @Autowired JdbcTemplate db;
  @Autowired ObjectMapper json;
  @Autowired org.mybatis.spring.SqlSessionTemplate sqlSession;
  @Autowired MockMvc mvc;
  @MockitoBean VerificationMailer mailer;
  @MockitoBean NotificationMailSender sender;
  private AppUser owner, friend, outsider;
  private Long circleId;

  @BeforeEach void setup() {
    when(mailer.enabled()).thenReturn(true);
    owner = account("主人"); friend = account("朋友"); outsider = account("圈外");
    circleId = circles.create(owner.id, "提醒权限测试", "", "forest").id();
    circles.addMember(circleId, friend.id, "MEMBER");
  }
  private AppUser account(String name) {
    var u = new AppUser(); u.username = "notice_" + UUID.randomUUID().toString().replace("-", "").substring(0, 20);
    u.displayName = name; u.passwordHash = "test"; u.bio = ""; u.avatarColor = "sage"; u.authVersion = 0L; u.createdAt = now(); users.insert(u); return u;
  }
  private LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()).truncatedTo(ChronoUnit.MICROS); }
  private MemberPrincipal principal(AppUser u) { return new MemberPrincipal(u.id, u.username, "", 0L); }
  private void verifyEmail(AppUser u) {
    u.emailAddress = u.username + "@example.test"; u.emailVerifiedAt = now(); users.updateById(u);
  }
  private Preferences input(AppUser u, Map<String, Object> changes) {
    Map<String, Object> values = json.convertValue(preferences.view(u.id).settings(), new com.fasterxml.jackson.core.type.TypeReference<Map<String, Object>>() {});
    values.putAll(changes); return json.convertValue(values, Preferences.class);
  }
  private PreferenceView save(AppUser u, Map<String, Object> changes) { return preferences.save(u.id, input(u, changes)); }
  private LocalDateTime afterResponseSubscription(AppUser u) {
    // 使用入库后的同意时间构造后续事件，避开数据库微秒舍入与系统时钟精度差异。
    sqlSession.clearCache();
    var subscribed = preferenceRows.selectById(u.id).responseSubscribedAt;
    assertThat(subscribed).isNotNull();
    return subscribed.plusSeconds(1);
  }
  private Long post() {
    db.update("INSERT INTO post(author_id,circle_id,kind,visibility,title,body,time_label,location,link_url,created_at,updated_at) VALUES(?,?,'NOTE','CIRCLE','私密标题','私密正文','','','',?,?)", owner.id, circleId, now(), now());
    return db.queryForObject("SELECT MAX(id) FROM post WHERE author_id=?", Long.class, owner.id);
  }
  private NotificationEntry message(Long post, AppUser to, AppUser from, String kind, LocalDateTime created) {
    db.update("INSERT INTO comment_entry(post_id,author_id,body,created_at) VALUES(?,?,'私密评论',?)", post, from.id, created);
    Long comment = db.queryForObject("SELECT MAX(id) FROM comment_entry WHERE post_id=?", Long.class, post);
    var n = new NotificationEntry(); n.postId = post; n.actorId = from.id; n.userId = to.id; n.targetType = "COMMENT"; n.activityId = comment; n.kind = kind; n.body = "私密评论"; n.createdAt = created; notices.insert(n); return n;
  }
  private long delivered(AppUser u) {
    return db.queryForObject("SELECT COUNT(*) FROM notification_delivery WHERE user_id=?", Long.class, u.id);
  }

  @Test void defaultsDoNotSubscribeAndReadingPreferencesDoesNotCreateRows() throws Exception {
    var view = preferences.view(owner.id);
    assertThat(view.settings().commentEnabled()).isTrue();
    assertThat(view.settings().inAppEnabled()).isTrue();
    assertThat(view.settings().emailEnabled()).isFalse();
    assertThat(view.settings().announcementEmail()).isFalse();
    assertThat(view.settings().timeZone()).isEqualTo("Asia/Shanghai");
    assertThat(preferenceRows.selectById(owner.id)).isNull();
    assertThat(view.circles()).extracting(MutedCircle::circleId).containsExactly(circleId);
    mvc.perform(get("/api/notifications/preferences").with(user(principal(owner))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.settings.emailEnabled").value(false))
      .andExpect(jsonPath("$.subscribedAddress").doesNotExist());
    verifyNoInteractions(sender);
  }

  @Test void preferenceWritesRequireLoginCsrfAndMatchingRevision() throws Exception {
    mvc.perform(get("/api/notifications/preferences")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/notifications/attention")).andExpect(status().isUnauthorized());
    String body = json.writeValueAsString(input(owner, Map.of("commentEnabled", false)));
    mvc.perform(put("/api/notifications/preferences").with(user(principal(owner))).contentType("application/json").content(body))
      .andExpect(status().isForbidden());
    mvc.perform(put("/api/notifications/preferences").with(user(principal(owner))).with(csrf()).contentType("application/json").content(body))
      .andExpect(status().isOk()).andExpect(jsonPath("$.settings.revision").value(1));
    mvc.perform(put("/api/notifications/preferences").with(user(principal(owner))).with(csrf()).contentType("application/json").content(body))
      .andExpect(status().isConflict());
    assertThat(preferences.view(friend.id).settings().commentEnabled()).isTrue();
  }

  @Test void rejectsInvalidTimesZonesIntervalsAndUnverifiedSubscription() {
    assertThatThrownBy(() -> save(owner, Map.of("emailEnabled", true))).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> save(owner, Map.of("quietEnabled", true, "quietStart", "08:00", "quietEnd", "08:00"))).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> save(owner, Map.of("quietStart", "25:00"))).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> save(owner, Map.of("timeZone", "Mars/Test"))).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> save(owner, Map.of("repeatMinutes", 16))).isInstanceOf(ApiException.class);
    verifyEmail(owner); when(mailer.enabled()).thenReturn(false);
    assertThatThrownBy(() -> save(owner, Map.of("emailEnabled", true))).isInstanceOf(ApiException.class);
  }

  @Test void categoryAndChannelChangesKeepOriginalMessagesUnreadAndCanBeRestored() throws Exception {
    var n = message(post(), owner, friend, "COMMENT", now());
    assertThat(attention.attention(owner.id).responseIds()).containsExactly(n.id);
    save(owner, Map.of("commentEnabled", false));
    assertThat(attention.attention(owner.id).responseIds()).isEmpty();
    mvc.perform(get("/api/notifications").with(user(principal(owner))))
      .andExpect(status().isOk()).andExpect(jsonPath("$[0].id").value(n.id)).andExpect(jsonPath("$[0].read").value(false));
    save(owner, Map.of("commentEnabled", true, "inAppEnabled", false));
    assertThat(attention.attention(owner.id).responseIds()).isEmpty();
    save(owner, Map.of("inAppEnabled", true));
    assertThat(attention.attention(owner.id).responseIds()).containsExactly(n.id);
    assertThat(notices.selectById(n.id).readAt).isNull();
  }

  @Test void categoriesRemainIndependentAndRepeatedUnreadResponsesAreGrouped() {
    Long p = post();
    var a = message(p, owner, friend, "COMMENT", now().minusMinutes(4));
    var b = message(p, owner, friend, "COMMENT", now());
    var reply = message(p, owner, friend, "REPLY", now());
    var mention = message(p, owner, friend, "MENTION", now());
    assertThat(attention.attention(owner.id).responseIds()).containsExactlyInAnyOrder(b.id, reply.id, mention.id);
    save(owner, Map.of("replyEnabled", false, "mentionEnabled", false, "repeatMinutes", 0));
    assertThat(attention.attention(owner.id).responseIds()).containsExactlyInAnyOrder(a.id, b.id);
    assertThat(notices.visibleForUser(owner.id)).hasSize(4);
  }

  @Test void muteRequiresCurrentMembershipAndExpiresWithoutMarkingMessagesRead() throws Exception {
    var n = message(post(), friend, owner, "COMMENT", now());
    String path = "/api/notifications/circles/" + circleId + "/mute";
    mvc.perform(put(path).with(user(principal(friend))).contentType("application/json").content("{\"durationMinutes\":60}"))
      .andExpect(status().isForbidden());
    mvc.perform(put(path).with(user(principal(outsider))).with(csrf()).contentType("application/json").content("{\"durationMinutes\":60}"))
      .andExpect(status().isNotFound());
    preferences.mute(friend.id, circleId, 60);
    mvc.perform(get("/api/notifications/preferences").with(user(principal(friend))))
      .andExpect(status().isOk()).andExpect(jsonPath("$.circles[0].mutedUntil").value(org.hamcrest.Matchers.endsWith("Z")));
    assertThat(attention.attention(friend.id).responseIds()).isEmpty();
    assertThat(preferences.view(owner.id).circles().getFirst().muted()).isFalse();
    db.update("UPDATE circle_notification_mute SET muted_until=? WHERE user_id=?", now().minusMinutes(1), friend.id);
    sqlSession.clearCache();
    assertThat(attention.attention(friend.id).responseIds()).containsExactly(n.id);
    preferences.mute(friend.id, circleId, 0);
    preferences.unmute(friend.id, circleId);
    assertThat(attention.attention(friend.id).responseIds()).containsExactly(n.id);
    preferences.mute(friend.id, circleId, 0);
    circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    assertThat(attention.attention(friend.id).responseIds()).isEmpty();
    assertThat(preferences.view(friend.id).circles()).isEmpty();
    assertThat(db.queryForObject("SELECT COUNT(*) FROM circle_notification_mute WHERE user_id=?", Long.class, friend.id)).isZero();
    mvc.perform(delete(path).with(user(principal(friend))).with(csrf())).andExpect(status().isNotFound());
    circles.addMember(circleId, friend.id, "MEMBER");
    assertThat(preferences.view(friend.id).circles().getFirst().muted()).isFalse();
  }

  @Test void hiddenDeletedAndBlockedSourcesNeverCountOrEmail() {
    verifyEmail(owner); save(owner, Map.of("emailEnabled", true));
    Long hidden = post(), deleted = post(), blocked = post();
    message(hidden, owner, friend, "COMMENT", now()); message(deleted, owner, friend, "COMMENT", now()); message(blocked, owner, friend, "COMMENT", now());
    db.update("UPDATE post SET moderation_hidden=TRUE WHERE id=?", hidden);
    db.update("UPDATE post SET deleted=TRUE WHERE id=?", deleted);
    blocks.add(owner.id, friend.id);
    assertThat(attention.attention(owner.id).responseIds()).isEmpty();
    emails.deliver(owner.id, now()); verifyNoInteractions(sender);
  }

  @Test void quietHoursUseChosenZoneAcrossMidnightAndDaylightSaving() {
    var p = preferences.current(owner.id); p.quietEnabled = true; p.quietStart = "22:00"; p.quietEnd = "08:00";
    assertThat(NotificationRules.quiet(p, LocalDateTime.of(2026,11,26,14,0))).isTrue();
    assertThat(NotificationRules.quiet(p, LocalDateTime.of(2026,11,27,0,0))).isFalse();
    p.timeZone = "America/New_York";
    assertThat(NotificationRules.quiet(p, LocalDateTime.of(2026,7,2,2,0))).isTrue();
    assertThat(NotificationRules.quiet(p, LocalDateTime.of(2026,1,2,3,0))).isTrue();
    p.quietStart = "09:00"; p.quietEnd = "17:00";
    assertThat(NotificationRules.quiet(p, LocalDateTime.of(2026,1,2,14,0))).isTrue();
    assertThat(NotificationRules.quiet(p, LocalDateTime.of(2026,1,2,22,0))).isFalse();
  }

  @Test void emailSubscriptionDeduplicatesAndHonorsRateLimitAndUnsubscribe() {
    verifyEmail(owner);
    Long p = post(); message(p, owner, friend, "COMMENT", now().minusMinutes(1));
    save(owner, Map.of("emailEnabled", true, "repeatMinutes", 15));
    var at = afterResponseSubscription(owner);
    message(p, owner, friend, "COMMENT", at);
    emails.deliver(owner.id, at);
    verify(sender).send(owner.emailAddress, 1); assertThat(delivered(owner)).isEqualTo(1);
    message(p, owner, friend, "COMMENT", at.plusSeconds(1)); emails.deliver(owner.id, at.plusMinutes(2));
    verifyNoMoreInteractions(sender);
    emails.deliver(owner.id, at.plusMinutes(16)); verify(sender, times(2)).send(owner.emailAddress, 1);
    emails.deliver(owner.id, at.plusHours(1)); verifyNoMoreInteractions(sender);
    save(owner, Map.of("emailEnabled", false)); message(p, owner, friend, "COMMENT", now());
    emails.deliver(owner.id, at.plusHours(2)); verifyNoMoreInteractions(sender);
    var stopped = preferenceRows.selectById(owner.id); assertThat(stopped.subscribedAddress).isNull(); assertThat(stopped.responseSubscribedAt).isNull();
  }

  @Test void smtpFailureRetriesAfterOneMinuteAndReadMessagesAreNotSent() {
    verifyEmail(owner); save(owner, Map.of("emailEnabled", true));
    var at = afterResponseSubscription(owner);
    var n = message(post(), owner, friend, "COMMENT", at);
    doThrow(new IllegalStateException("local SMTP unavailable")).doNothing().when(sender).send(anyString(), anyInt());
    emails.deliver(owner.id, at); assertThat(delivered(owner)).isZero();
    emails.deliver(owner.id, at.plusSeconds(30)); verify(sender, times(1)).send(owner.emailAddress, 1);
    emails.deliver(owner.id, at.plusSeconds(61)); assertThat(delivered(owner)).isEqualTo(1);
    var second = message(n.postId, owner, friend, "COMMENT", at.plusSeconds(62));
    db.update("UPDATE notification_entry SET read_at=? WHERE id=?", now(), second.id);
    emails.deliver(owner.id, at.plusHours(1)); verify(sender, times(2)).send(owner.emailAddress, 1);
  }

  @Test void existingSubscribersCanEditAndUnsubscribeWhileSmtpIsUnavailable() {
    verifyEmail(owner); save(owner, Map.of("emailEnabled", true)); when(mailer.enabled()).thenReturn(false);
    assertThat(save(owner, Map.of("commentEnabled", false)).settings().emailEnabled()).isTrue();
    assertThat(save(owner, Map.of("emailEnabled", false)).settings().emailEnabled()).isFalse();
  }

  @Test void reverifyingEvenTheSameEmailRequiresExplicitRenewedConsent() {
    verifyEmail(owner); save(owner, Map.of("emailEnabled", true));
    owner.emailVerifiedAt = owner.emailVerifiedAt.plusSeconds(1); users.updateById(owner);
    assertThat(preferences.view(owner.id).settings().emailEnabled()).isFalse();
    // 旧事件与重新订阅留出明确时间间隔，避免同一数据库微秒内落盘后被判为新事件。
    message(post(), owner, friend, "COMMENT", now().minusSeconds(1)); emails.deliver(owner.id, now()); verifyNoInteractions(sender);
    save(owner, Map.of("emailEnabled", true));
    var afterConsent = afterResponseSubscription(owner);
    message(post(), owner, friend, "COMMENT", afterConsent); emails.deliver(owner.id, afterConsent); verify(sender).send(owner.emailAddress, 1);
  }

  @Test void mutedAndQuietMailIsDeferredAndLeavingCancelsPendingDelivery() {
    verifyEmail(friend); save(friend, Map.of("emailEnabled", true));
    var at = afterResponseSubscription(friend); message(post(), friend, owner, "COMMENT", at);
    preferences.mute(friend.id, circleId, 60); emails.deliver(friend.id, at); verifyNoInteractions(sender);
    preferences.unmute(friend.id, circleId);
    save(friend, Map.of("quietEnabled", true, "quietStart", "22:00", "quietEnd", "08:00"));
    var quiet = at.toLocalDate().plusDays(1).atTime(15,0);
    emails.deliver(friend.id, quiet); verifyNoInteractions(sender);
    emails.deliver(friend.id, quiet.plusHours(9)); verify(sender).send(friend.emailAddress, 1);
    message(post(), friend, owner, "COMMENT", now()); circles.removeMember(circleId, friend.id, owner.id, "测试操作原因");
    emails.deliver(friend.id, quiet.plusDays(2)); verifyNoMoreInteractions(sender);
  }

  @Test void emailOnlyChannelStillReceivesActivityAndAnniversaryMessages() {
    verifyEmail(friend); save(friend, Map.of("inAppEnabled", false, "emailEnabled", true));
    var start = OffsetDateTime.now(ZoneOffset.UTC).truncatedTo(ChronoUnit.MINUTES).plusDays(2);
    var a = activities.create(circleId, owner.id, new ActivityContracts.Create("见面", "", start, start.plusHours(1), "河边", UUID.randomUUID().toString()));
    activities.respond(circleId, a.id(), friend.id, "GOING");
    occasions.dispatch(start.toInstant().minusSeconds(3000));
    assertThat(occasions.notices(friend.id)).hasSize(1);
    assertThat(attention.attention(friend.id).occasionIds()).isEmpty();
    emails.deliver(friend.id, start.toLocalDateTime().minusMinutes(40)); verify(sender).send(friend.emailAddress, 1);
    save(friend, Map.of("activityEnabled", false, "anniversaryEnabled", false));
    var d = anniversaries.create(circleId, owner.id, new OccasionContracts.Create("相识", "", start.toLocalDate().minusYears(3), UUID.randomUUID().toString()));
    occasions.set(circleId, d.id(), friend.id, false, new OccasionContracts.ReminderInput(true, 0));
    occasions.dispatch(start.toLocalDate().atTime(9,0).atZone(OccasionDates.ZONE).toInstant());
    assertThat(occasions.notices(friend.id)).hasSize(2);
    emails.deliver(friend.id, start.toLocalDateTime().plusDays(1)); verifyNoMoreInteractions(sender);
  }

  private Long announcement(LocalDateTime published, boolean historical) {
    db.update("INSERT INTO site_announcement(creator_id,updated_by,title,summary,body,kind,status,occurred_on,published_at,historical,request_key,request_hash,created_at,updated_at) VALUES(?,?,'站点更新','','说明','UPDATE','PUBLISHED',?,?,?,?,'hash',?,?)",
      owner.id, owner.id, published.toLocalDate(), published, historical, UUID.randomUUID().toString(), published, published);
    sqlSession.clearCache();
    return db.queryForObject("SELECT MAX(id) FROM site_announcement WHERE creator_id=?", Long.class, owner.id);
  }

  @Test void announcementChannelIsIndependentAndUsesItsOwnConsentTime() {
    verifyEmail(owner); save(owner, Map.of("emailEnabled", true, "inAppEnabled", false));
    // 当前用户注册后、订阅公告邮件之前的更新仍可站内提醒。
    var past = announcement(now(), false);
    assertThat(attention.attention(owner.id).announcementCount()).isPositive();
    save(owner, Map.of("announcementEmail", true, "announcementInApp", false));
    assertThat(attention.attention(owner.id).announcementCount()).isZero();
    emails.deliver(owner.id, now()); verifyNoInteractions(sender);
    sqlSession.clearCache();
    var afterConsent = preferenceRows.selectById(owner.id).announcementSubscribedAt.plusSeconds(1);
    Long fresh = announcement(afterConsent, false); announcement(afterConsent, true);
    emails.deliver(owner.id, afterConsent); verify(sender).send(owner.emailAddress, 1);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM notification_delivery WHERE user_id=? AND event_key=?", Long.class, owner.id, "announcement:" + fresh + ":0")).isEqualTo(1);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM notification_delivery WHERE user_id=? AND event_key=?", Long.class, owner.id, "announcement:" + past + ":0")).isZero();
  }
}
