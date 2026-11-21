package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.*;

/** 用户自定义的私密圈子。 */
@TableName("circle")
public class Circle {

  @TableId(type = IdType.AUTO)
  /** 圈子主键。 */
  public Long id;

  /** 圈子名称，由用户自定义。 */
  public String name;
  /** 圈子介绍。 */
  public String description;
  /** 圈子封面资源标识。 */
  public String coverKey;
  /** 自定义封面仅当前成员可读，默认图片时为空。 */
  public String coverMediaId;
  public Integer coverPosition;
  public String theme;
  /** 当前圈主用户主键。 */
  public Long ownerId;
  /** 圈子可见性，当前仅 PRIVATE 私密圈。 */
  public String visibility;
  /** 圈子状态：ACTIVE 正常、ARCHIVED 已归档。 */
  public String status;
  /** 圈子归档时间，正常圈子为空。 */
  public LocalDateTime archivedAt;
  /** 仅本圈成员可见的纯文本公告。 */
  public String announcement;
  /** 圈子创建时间，UTC。 */
  public LocalDateTime createdAt;
}
