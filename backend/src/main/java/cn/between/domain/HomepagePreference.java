package cn.between.domain;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("homepage_preference")
public class HomepagePreference {
  @TableId(type = IdType.INPUT) public Long userId;
  public String favoriteCircleIds;
  @TableField(updateStrategy = FieldStrategy.ALWAYS)
  public Long circleId;
  public String kind;
  public String density;
  public LocalDateTime updatedAt;
}
