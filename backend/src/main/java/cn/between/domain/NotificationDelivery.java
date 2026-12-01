package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("notification_delivery")
public class NotificationDelivery {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long userId;
  public String eventKey;
  public LocalDateTime sentAt;
}
