package cn.between.notification;

import cn.between.auth.VerificationMailer;
import cn.between.domain.*;
import cn.between.occasion.OccasionService;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.slf4j.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationEmailService {
  private static final Logger log = LoggerFactory.getLogger(NotificationEmailService.class);
  private final AppUserMapper users;
  private final NotificationPreferenceMapper rows;
  private final NotificationPreferenceService preferences;
  private final NotificationEntryMapper notifications;
  private final PostMapper posts;
  private final OccasionService occasions;
  private final SiteAnnouncementMapper announcements;
  private final AnnouncementReadMapper reads;
  private final NotificationDeliveryMapper deliveries;
  private final VerificationMailer mailer;
  private final NotificationMailSender sender;

  public NotificationEmailService(AppUserMapper users, NotificationPreferenceMapper rows, NotificationPreferenceService preferences, NotificationEntryMapper notifications, PostMapper posts, OccasionService occasions, SiteAnnouncementMapper announcements, AnnouncementReadMapper reads, NotificationDeliveryMapper deliveries, VerificationMailer mailer, NotificationMailSender sender) {
    this.users = users; this.rows = rows; this.preferences = preferences; this.notifications = notifications; this.posts = posts; this.occasions = occasions; this.announcements = announcements; this.reads = reads; this.deliveries = deliveries; this.mailer = mailer; this.sender = sender;
  }

  @Transactional
  public void deliver(Long userId, LocalDateTime now) {
    // 账号锁使同一账号的订阅修改和摘要投递串行，多个实例也不会重复选择同一批消息。
    var u = users.lockById(userId);
    var p = rows.selectById(userId);
    if (u == null || p == null || !mailer.enabled() || (!p.emailEnabled && !p.announcementEmail) || u.emailVerifiedAt == null || u.emailAddress == null || !NotificationPreferenceService.consentMatches(p, u) || NotificationRules.quiet(p, now)) return;
    if (p.lastEmailAttemptAt != null && p.lastEmailAttemptAt.plusMinutes(1).isAfter(now)) return;
    if (p.lastEmailedAt != null && p.lastEmailedAt.plusMinutes(p.repeatMinutes).isAfter(now)) return;
    var candidates = new ArrayList<String>();
    if (p.emailEnabled && p.responseSubscribedAt != null) {
      for (var n : notifications.visibleForUser(userId)) {
        var post = posts.selectById(n.postId);
        if (post != null && n.readAt == null && !n.createdAt.isBefore(p.responseSubscribedAt) && preferences.allowed(p, post.circleId, n.kind, now)) candidates.add("response:" + n.id);
      }
      for (var n : occasions.notices(userId)) {
        if (!n.read() && !n.createdAt().toLocalDateTime().isBefore(p.responseSubscribedAt) && preferences.allowed(p, n.circleId(), n.anniversaryId() == null ? "ACTIVITY" : "ANNIVERSARY", now)) candidates.add("occasion:" + n.id());
      }
    }
    if (p.announcementEmail && p.announcementSubscribedAt != null) {
      var rows = announcements.selectList(new QueryWrapper<SiteAnnouncement>().eq("status", "PUBLISHED").eq("historical", false).ge("published_at", p.announcementSubscribedAt).orderByDesc("id").last("LIMIT 80"));
      for (var n : rows) {
        boolean read = reads.selectCount(new QueryWrapper<AnnouncementRead>().eq("user_id", userId).eq("announcement_id", n.id).ge("read_revision", n.revision)) > 0;
        if (!read) candidates.add("announcement:" + n.id + ":" + n.revision);
      }
    }
    if (candidates.isEmpty()) return;
    var sent = deliveries.selectList(new QueryWrapper<NotificationDelivery>().eq("user_id", userId).in("event_key", candidates)).stream().map(n -> n.eventKey).collect(java.util.stream.Collectors.toSet());
    var pending = candidates.stream().filter(key -> !sent.contains(key)).distinct().toList();
    if (pending.isEmpty()) return;
    rows.update(null, new UpdateWrapper<NotificationPreference>().eq("user_id", userId).set("last_email_attempt_at", now));
    try { sender.send(u.emailAddress, pending.size()); }
    catch (RuntimeException failure) { log.warn("订阅消息摘要投递失败，稍后重试；未记录收件人或私密内容"); return; }
    for (var key : pending) { var d = new NotificationDelivery(); d.userId = userId; d.eventKey = key; d.sentAt = now; deliveries.insert(d); }
    rows.update(null, new UpdateWrapper<NotificationPreference>().eq("user_id", userId).set("last_emailed_at", now));
  }
}
