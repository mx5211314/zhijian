package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 围绕主记录的聊天评论。 */
@TableName("comment_entry")
public class CommentEntry {
  /** 直接回复对象与讨论根评论，删除后保留讨论归属。 */
  public Long replyToCommentId;
  public Long threadRootId;

  /** 仅作者编辑时递增的修订号。 */
  public Long revision;
  /** 最近编辑时间，与原发布时间分开。 */
  public LocalDateTime updatedAt;

  @TableId(type = IdType.AUTO)
  /** 评论主键。 */
  public Long id;

  /** 评论所属主记录。 */
  public Long postId;
  /** 评论作者用户主键。 */
  public Long authorId;
  /** 评论纯文本正文。 */
  public String body;
  /** 评论发布时间，UTC。 */
  public LocalDateTime createdAt;
  /** 审核隐藏标记，不受作者编辑版本影响。 */
  public Boolean moderationHidden;
}
