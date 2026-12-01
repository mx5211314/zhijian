package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 圈子邀请链接及有效期。 */
@TableName("circle_invite")
public class CircleInvite {

  @TableId(type = IdType.AUTO)
  /** 邀请主键。 */
  public Long id;

  /** 邀请加入的圈子主键。 */
  public Long circleId;
  /** 创建邀请的用户主键。 */
  public Long createdBy;
  /** 邀请令牌的 SHA-256 散列，不保存原始令牌。 */
  public String tokenHash;
  /** 邀请到期时间，UTC。 */
  public LocalDateTime expiresAt;
  /** 邀请最多可被新成员使用的次数。 */
  public Integer maxUses;
  /** 已经成功加入的新成员次数。 */
  public Integer useCount;
  /** 成功消费单次邀请的账号；旧邀请不推测历史消费人。 */
  public Long usedBy;
  /** 是否已撤销，撤销后不可再加入。 */
  public Boolean revoked;
}
