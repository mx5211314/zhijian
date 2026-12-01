package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 评论与共同补充产生的站内通知。 */
@TableName("notification_entry")
public class NotificationEntry {
  /** POST、COMMENT 或 CONTRIBUTION，用于重新鉴权与精确定位。 */
  public String targetType;

  @TableId(type = IdType.AUTO)
  /** 通知主键。 */
  public Long id;

  /** 接收通知的用户主键。 */
  public Long userId;
  /** 触发通知的用户主键。 */
  public Long actorId;
  /** 关联记录，读取时仍需核对可见权限。 */
  public Long postId;
  /** 通知类型：COMMENT 评论、CONTRIBUTION 共同补充、MENTION 提及、REPLY 回复。 */
  public String kind;
  /** 触发通知的评论或补充主键，旧通知为空。 */
  public Long activityId;
  /** 通知内容摘要。 */
  public String body;
  /** 读完通知的时间，为空表示未读。 */
  public LocalDateTime readAt;
  /** 通知生成时间，UTC。 */
  public LocalDateTime createdAt;
}
