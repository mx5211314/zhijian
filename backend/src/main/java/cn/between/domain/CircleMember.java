package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 圈子成员及其角色。 */
@TableName("circle_member")
public class CircleMember {

  @TableId(type = IdType.AUTO)
  /** 成员关系主键。 */
  public Long id;

  /** 所属圈子主键。 */
  public Long circleId;
  /** 成员用户主键，与圈子组成唯一关系。 */
  public Long userId;
  /** 成员角色：OWNER 圈主、ADMIN 管理员、MEMBER 普通成员。 */
  public String role;
  /** 加入圈子的时间，UTC。 */
  public LocalDateTime joinedAt;
  /** 仅属于本成员的圈子展示偏好。 */
  public Integer sortOrder;
  public Boolean pinned;
  public LocalDateTime inactivitySnoozedUntil;
}
