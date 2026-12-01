package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 绑定当前成员关系，退圈时级联删除。 */
@TableName("circle_notification_mute")
public class CircleNotificationMute {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long memberId;
  public Long userId;
  public Long circleId;
  public LocalDateTime mutedUntil;
}
