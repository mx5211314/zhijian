package cn.between.notification;

import cn.between.auth.VerificationMailer;
import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.notification.NotificationContracts.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class NotificationPreferenceService {
  private final NotificationPreferenceMapper preferences;
  private final CircleNotificationMuteMapper mutes;
  private final AppUserMapper users;
  private final CircleMemberMapper members;
  private final CircleMapper circles;
  private final AccessPolicy access;
  private final VerificationMailer mailer;

  public NotificationPreferenceService(NotificationPreferenceMapper preferences, CircleNotificationMuteMapper mutes, AppUserMapper users, CircleMemberMapper members, CircleMapper circles, AccessPolicy access, VerificationMailer mailer) {
    this.preferences = preferences; this.mutes = mutes; this.users = users; this.members = members; this.circles = circles; this.access = access; this.mailer = mailer;
  }

  public NotificationPreference current(Long userId) {
    var p = preferences.selectById(userId);
    if (p != null) return p;
    p = new NotificationPreference();
    p.userId = userId;
    p.commentEnabled = p.replyEnabled = p.mentionEnabled = p.contributionEnabled = p.activityEnabled = p.anniversaryEnabled = true;
    p.inAppEnabled = p.announcementInApp = true;
    p.emailEnabled = p.announcementEmail = p.quietEnabled = false;
    p.quietStart = "22:00"; p.quietEnd = "08:00"; p.timeZone = "Asia/Shanghai"; p.repeatMinutes = 30; p.revision = 0L;
    return p;
  }

  @Transactional(readOnly = true)
  public PreferenceView view(Long userId) {
    var u = users.selectById(userId);
    if (u == null) throw ApiException.notFound();
    var p = current(userId);
    boolean verified = u.emailAddress != null && u.emailVerifiedAt != null;
    boolean subscribed = verified && consentMatches(p, u);
    var settings = new Preferences(p.commentEnabled, p.replyEnabled, p.mentionEnabled, p.contributionEnabled, p.activityEnabled, p.anniversaryEnabled, p.inAppEnabled, p.emailEnabled && subscribed, p.announcementInApp, p.announcementEmail && subscribed, p.quietEnabled, p.quietStart, p.quietEnd, p.timeZone, p.repeatMinutes, p.revision);
    var now = now();
    var rows = members.selectList(new QueryWrapper<CircleMember>().eq("user_id", userId));
    var circleViews = rows.stream().map(m -> {
      var c = circles.selectById(m.circleId);
      if (c == null) return null;
      var mute = muteRow(userId, m.circleId);
      return new MutedCircle(c.id, c.name, active(mute, now), mute == null || mute.mutedUntil == null ? null : mute.mutedUntil.atOffset(ZoneOffset.UTC));
    }).filter(Objects::nonNull).toList();
    return new PreferenceView(settings, mailer.enabled(), verified, circleViews);
  }

  @Transactional
  public PreferenceView save(Long userId, Preferences input) {
    validate(input);
    var u = users.lockById(userId);
    if (u == null) throw ApiException.notFound();
    var old = preferences.selectById(userId);
    var p = old == null ? current(userId) : old;
    if (!p.revision.equals(input.revision())) throw new ApiException(HttpStatus.CONFLICT, "NOTIFICATION_PREFERENCES_CHANGED", "提醒设置已在另一处修改，请重新加载后保存");
    boolean email = input.emailEnabled() || input.announcementEmail();
    boolean consent = consentMatches(p, u);
    boolean newResponses = input.emailEnabled() && (!consent || !p.emailEnabled);
    boolean newAnnouncements = input.announcementEmail() && (!consent || !p.announcementEmail);
    if (email && (u.emailAddress == null || u.emailVerifiedAt == null)) throw ApiException.bad("请先在账号安全中验证邮箱");
    if ((newResponses || newAnnouncements) && !mailer.enabled()) throw ApiException.bad("邮件服务暂不可用，请稍后再订阅");
    p.commentEnabled = input.commentEnabled(); p.replyEnabled = input.replyEnabled(); p.mentionEnabled = input.mentionEnabled(); p.contributionEnabled = input.contributionEnabled();
    p.activityEnabled = input.activityEnabled(); p.anniversaryEnabled = input.anniversaryEnabled(); p.inAppEnabled = input.inAppEnabled(); p.emailEnabled = input.emailEnabled();
    p.announcementInApp = input.announcementInApp(); p.announcementEmail = input.announcementEmail(); p.quietEnabled = input.quietEnabled();
    p.quietStart = input.quietStart(); p.quietEnd = input.quietEnd(); p.timeZone = input.timeZone(); p.repeatMinutes = input.repeatMinutes(); p.revision++;
    if (email) {
      var subscribedNow = now();
      if (!consent) p.subscribedAt = subscribedNow;
      p.subscribedAddress = u.emailAddress;
      p.subscribedVerifiedAt = u.emailVerifiedAt;
      p.responseSubscribedAt = !input.emailEnabled() ? null : newResponses ? subscribedNow : p.responseSubscribedAt;
      p.announcementSubscribedAt = !input.announcementEmail() ? null : newAnnouncements ? subscribedNow : p.announcementSubscribedAt;
    } else {
      p.subscribedAddress = null; p.subscribedAt = null; p.subscribedVerifiedAt = null;
      p.responseSubscribedAt = null; p.announcementSubscribedAt = null;
    }
    if (old == null) preferences.insert(p);
    else {
      preferences.updateById(p);
      preferences.update(null, new UpdateWrapper<NotificationPreference>().eq("user_id", userId)
        .set("subscribed_address", p.subscribedAddress).set("subscribed_at", p.subscribedAt)
        .set("subscribed_verified_at", p.subscribedVerifiedAt)
        .set("response_subscribed_at", p.responseSubscribedAt).set("announcement_subscribed_at", p.announcementSubscribedAt));
    }
    return view(userId);
  }

  private void validate(Preferences p) {
    if (p == null || p.repeatMinutes() == null || !Set.of(0, 15, 30, 60, 180).contains(p.repeatMinutes())) throw ApiException.bad("请选择有效的重复提醒间隔");
    try {
      if (!p.quietStart().matches("[0-2][0-9]:[0-5][0-9]") || !p.quietEnd().matches("[0-2][0-9]:[0-5][0-9]")) throw new DateTimeException("time");
      var start = LocalTime.parse(p.quietStart()); var end = LocalTime.parse(p.quietEnd());
      if (Boolean.TRUE.equals(p.quietEnabled()) && start.equals(end)) throw ApiException.bad("安静时段的开始和结束时间不能相同");
      if (!ZoneId.getAvailableZoneIds().contains(p.timeZone())) throw new DateTimeException("zone");
    } catch (DateTimeException | NullPointerException e) { throw ApiException.bad("请选择有效的时间和时区"); }
  }

  @Transactional
  public PreferenceView mute(Long userId, Long circleId, int minutes) {
    if (!Set.of(0, 60, 480, 1440, 10080).contains(minutes)) throw ApiException.bad("请选择有效的免打扰时长");
    access.requireActive(circleId, userId);
    var member = members.selectOne(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", userId));
    var row = muteRow(userId, circleId);
    if (row == null) { row = new CircleNotificationMute(); row.userId = userId; row.circleId = circleId; row.memberId = member.id; row.mutedUntil = minutes == 0 ? null : now().plusMinutes(minutes); mutes.insert(row); }
    else mutes.update(null, new UpdateWrapper<CircleNotificationMute>().eq("id", row.id).set("muted_until", minutes == 0 ? null : now().plusMinutes(minutes)));
    return view(userId);
  }

  @Transactional
  public PreferenceView unmute(Long userId, Long circleId) {
    if (circles.lockById(circleId) == null) throw ApiException.notFound();
    access.requireCircle(circleId, userId);
    mutes.delete(new QueryWrapper<CircleNotificationMute>().eq("user_id", userId).eq("circle_id", circleId));
    return view(userId);
  }

  public boolean allowed(NotificationPreference p, Long circleId, String kind, LocalDateTime now) {
    return (circleId == null || access.isMember(circleId, p.userId)) && NotificationRules.category(p, kind) && !NotificationRules.quiet(p, now) && !active(circleId == null ? null : muteRow(p.userId, circleId), now);
  }

  static boolean consentMatches(NotificationPreference p, AppUser u) {
    return p.subscribedAt != null && p.subscribedVerifiedAt != null
      && Objects.equals(p.subscribedAddress, u.emailAddress) && p.subscribedVerifiedAt.equals(u.emailVerifiedAt);
  }

  private CircleNotificationMute muteRow(Long userId, Long circleId) {
    return mutes.selectOne(new QueryWrapper<CircleNotificationMute>().eq("user_id", userId).eq("circle_id", circleId));
  }
  private boolean active(CircleNotificationMute m, LocalDateTime now) { return m != null && (m.mutedUntil == null || m.mutedUntil.isAfter(now)); }
  static LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
}
