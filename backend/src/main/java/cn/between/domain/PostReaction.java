package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 用户对记录的喜欢关系。 */
@TableName("post_reaction")
public class PostReaction {

  @TableId(type = IdType.AUTO)
  /** 喜欢关系主键。 */
  public Long id;

  /** 喜欢该记录的用户主键。 */
  public Long userId;
  /** 被喜欢的记录主键，与用户组成唯一关系。 */
  public Long postId;
  /** 喜欢时间，UTC。 */
  public LocalDateTime createdAt;
}
