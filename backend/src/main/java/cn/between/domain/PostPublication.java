package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 作者对指定内容版本的公开授权，撤回后不保留可复用的链接。 */
@TableName("post_publication")
public class PostPublication {

  @TableId(type = IdType.INPUT)
  public Long postId;

  /** 随机公开令牌，不使用私密记录的自增编号。 */
  public String token;
  /** 作者实际预览并确认的主记录版本。 */
  public Long revision;
  public Boolean includeTime;
  public Boolean includeLocation;
  public Boolean includeLink;
  public LocalDateTime publishedAt;
}
