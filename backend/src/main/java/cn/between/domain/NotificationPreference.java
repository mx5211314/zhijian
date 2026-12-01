package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 本人提醒偏好；邮箱订阅凭据不进入共享用户投影。 */
@TableName("notification_preference")
public class NotificationPreference {
  @TableId(type = IdType.INPUT)
  public Long userId;
  public Boolean commentEnabled;
  public Boolean replyEnabled;
  public Boolean mentionEnabled;
  public Boolean contributionEnabled;
  public Boolean activityEnabled;
  public Boolean anniversaryEnabled;
  public Boolean inAppEnabled;
  public Boolean emailEnabled;
  public Boolean announcementInApp;
  public Boolean announcementEmail;
  public Boolean quietEnabled;
  public String quietStart;
  public String quietEnd;
  public String timeZone;
  public Integer repeatMinutes;
  public Long revision;
  public String subscribedAddress;
  public LocalDateTime subscribedAt;
  public LocalDateTime subscribedVerifiedAt;
  public LocalDateTime responseSubscribedAt;
  public LocalDateTime announcementSubscribedAt;
  public LocalDateTime lastEmailedAt;
  public LocalDateTime lastEmailAttemptAt;
}
