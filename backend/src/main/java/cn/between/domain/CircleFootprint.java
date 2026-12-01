package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.math.BigDecimal;
import java.time.*;

/** 手动记录的圈内足迹，坐标仅保存成员选择的精度。 */
@TableName("circle_footprint")
public class CircleFootprint {
  @TableId(type = IdType.AUTO) public Long id;
  public Long circleId;
  public Long creatorId;
  public String title;
  public String story;
  public String label;
  public String precisionLevel;
  public BigDecimal latitude;
  public BigDecimal longitude;
  @TableField(updateStrategy = FieldStrategy.ALWAYS) public LocalDate occurredOn;
  @TableField(updateStrategy = FieldStrategy.ALWAYS) public Long postId;
  @TableField(updateStrategy = FieldStrategy.ALWAYS) public Long activityId;
  public Long revision;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
