package cn.between.notification;

import cn.between.announcement.AnnouncementService;
import cn.between.domain.*;
import cn.between.notification.NotificationContracts.Attention;
import cn.between.occasion.OccasionService;
import cn.between.persistence.*;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 提醒资格独立于原消息列表，关闭提醒不会隐藏内容或消除未读。 */
@Service
public class NotificationAttentionService {
  private final NotificationPreferenceService preferences;
  private final NotificationEntryMapper notifications;
  private final PostMapper posts;
  private final OccasionService occasions;
  private final AnnouncementService announcements;

  public NotificationAttentionService(NotificationPreferenceService preferences, NotificationEntryMapper notifications, PostMapper posts, OccasionService occasions, AnnouncementService announcements) {
    this.preferences = preferences; this.notifications = notifications; this.posts = posts; this.occasions = occasions; this.announcements = announcements;
  }

  @Transactional(readOnly = true)
  public Attention attention(Long userId) {
    var p = preferences.current(userId);
    var now = NotificationPreferenceService.now();
    var responseIds = new ArrayList<Long>();
    var occasionIds = new ArrayList<Long>();
    var previous = new HashMap<String, LocalDateTime>();
    if (p.inAppEnabled) {
      for (var n : notifications.visibleForUser(userId)) {
        var post = posts.selectById(n.postId);
        if (n.readAt != null || post == null || !preferences.allowed(p, post.circleId, n.kind, now)) continue;
        if (distinct(previous, "response:" + n.postId + ":" + n.actorId + ":" + n.kind, n.createdAt, p.repeatMinutes)) responseIds.add(n.id);
      }
      for (var n : occasions.notices(userId)) {
        String kind = n.anniversaryId() == null ? "ACTIVITY" : "ANNIVERSARY";
        if (n.read() || !preferences.allowed(p, n.circleId(), kind, now)) continue;
        String key = "occasion:" + n.circleId() + ":" + kind + ":" + (n.activityId() == null ? n.anniversaryId() : n.activityId());
        if (distinct(previous, key, n.createdAt().toLocalDateTime(), p.repeatMinutes)) occasionIds.add(n.id());
      }
    }
    long announcementCount = p.announcementInApp && !NotificationRules.quiet(p, now) ? announcements.summary(userId).unreadCount() : 0;
    return new Attention(responseIds, occasionIds, announcementCount);
  }

  private boolean distinct(Map<String, LocalDateTime> previous, String key, LocalDateTime created, int minutes) {
    var last = previous.get(key);
    if (last != null && minutes > 0 && Math.abs(Duration.between(created, last).toMinutes()) < minutes) return false;
    previous.put(key, created);
    return true;
  }
}
