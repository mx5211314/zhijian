package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 朋友对共同回忆补充的独立视角。 */
@TableName("contribution")
public class Contribution {

  /** 共同补充独立进入回收站，不影响其他参与者。 */
  @TableLogic(value = "0", delval = "1")
  public Boolean deleted;

  /** 原作者编辑时递增的修订号。 */
  public Long revision;
  /** 最近编辑时间，不改写原发布时间。 */
  public LocalDateTime updatedAt;

  @TableId(type = IdType.AUTO)
  /** 补充主键。 */
  public Long id;

  /** 所属共同回忆主键。 */
  public Long postId;
  /** 补充内容的原作者主键。 */
  public Long authorId;
  /** 补充正文，不与聊天评论混合。 */
  public String body;
  /** 补充发布时间，UTC。 */
  public LocalDateTime createdAt;
  /** 审核隐藏标记，不受作者编辑版本影响。 */
  public Boolean moderationHidden;
}
