package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 日常分享与多人共同回忆的主记录。 */
@TableName("post")
public class Post {

  /** 回收站记录在普通查询中统一过滤，实际清理由保留期任务执行。 */
  @TableLogic(value = "0", delval = "1")
  public Boolean deleted;
  /** 圈内置顶顺序，为空时未置顶。 */
  public Integer pinPosition;

  /** 编辑版本，避免两个浏览器覆盖同一记录。 */
  public Long revision;

  @TableId(type = IdType.AUTO)
  /** 记录主键。 */
  public Long id;

  /** 发起记录的用户主键。 */
  public Long authorId;
  /** 所属圈子主键，仅自己可见时为空。 */
  public Long circleId;
  /** 记录类型：NOTE 日常、MEMORY 共同回忆。 */
  public String kind;
  /** 可见范围：SELF 仅作者、CIRCLE 仅圈内成员。 */
  public String visibility;
  /** 记录标题，共同回忆必须填写。 */
  public String title;
  /** 记录正文，作为纯文本展示。 */
  public String body;
  /** 事情实际发生的日期，可为空。 */
  public LocalDate occurredOn;
  /** 模糊时间描述，例如某个夏天。 */
  public String timeLabel;
  /** 用户自愿填写的地点描述。 */
  public String location;
  /** 外部 HTTP 或 HTTPS 链接。 */
  public String linkUrl;
  /** 记录发布时间，UTC，与事情发生日期分开。 */
  public LocalDateTime createdAt;
  /** 记录最近更新时间，UTC。 */
  public LocalDateTime updatedAt;
  /** 审核隐藏与作者编辑分开保存，普通内容更新不能清除此标记。 */
  public Boolean moderationHidden;
}
