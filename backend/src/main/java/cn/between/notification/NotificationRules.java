package cn.between.notification;

import cn.between.domain.NotificationPreference;
import java.time.*;

/** 时间和分类规则集中处理，站内及邮件采用同一解释。 */
public final class NotificationRules {
  private NotificationRules() {}

  public static boolean category(NotificationPreference p, String kind) {
    return switch (kind) {
      case "COMMENT" -> p.commentEnabled;
      case "REPLY" -> p.replyEnabled;
      case "MENTION" -> p.mentionEnabled;
      case "CONTRIBUTION" -> p.contributionEnabled;
      case "ACTIVITY" -> p.activityEnabled;
      case "ANNIVERSARY" -> p.anniversaryEnabled;
      default -> false;
    };
  }

  public static boolean quiet(NotificationPreference p, LocalDateTime utc) {
    if (!Boolean.TRUE.equals(p.quietEnabled)) return false;
    var time = utc.atOffset(ZoneOffset.UTC).atZoneSameInstant(ZoneId.of(p.timeZone)).toLocalTime();
    var start = LocalTime.parse(p.quietStart);
    var end = LocalTime.parse(p.quietEnd);
    return start.isBefore(end)
      ? !time.isBefore(start) && time.isBefore(end)
      : !time.isBefore(start) || time.isBefore(end);
  }
}
