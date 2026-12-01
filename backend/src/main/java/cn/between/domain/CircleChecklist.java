package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 成员共同维护的一份心愿或准备清单。 */
@TableName("circle_checklist")
public class CircleChecklist {
  @TableId(type = IdType.AUTO) public Long id;
  public Long circleId;
  public Long creatorId;
  public String title;
  public String description;
  public String category;
  public Long revision;
  public Boolean deleted;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
