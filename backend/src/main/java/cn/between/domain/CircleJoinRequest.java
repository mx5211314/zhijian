package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 邀请只授予申请资格，批准以后单独建立成员关系。 */
@TableName("circle_join_request")
public class CircleJoinRequest {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long circleId;
  public Long inviteId;
  public Long applicantId;
  public String message;
  public String status;
  public Long reviewerId;
  public String reviewNote;
  public LocalDateTime createdAt;
  public LocalDateTime resolvedAt;
  public LocalDateTime resultReadAt;
}
