package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 圈子成员变更及其操作原因。 */
@TableName("circle_member_action")
public class CircleMemberAction {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long circleId;
  public Long actorId;
  public Long memberId;
  public String action;
  public String reason;
  public LocalDateTime createdAt;
}
