package cn.between.domain;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

/** 举报只存关联编号与用户说明，不保存内容快照。 */
@TableName("content_report")
public class ContentReport {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long reporterId;
  public String targetType;
  public Long targetId;
  public Long postId;
  public Long circleId;
  /** 公开来源仅存原分享令牌，不能据此读取私密圈正文。 */
  public String publicToken;
  public Long targetAuthorId;
  public String reason;
  public String details;
  public String status;
  public LocalDateTime createdAt;
  public Long reviewerId;
  public LocalDateTime reviewedAt;
  public String reviewNote;
}
