package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 人物只绑定当前圈友身份，退圈后不会恢复旧标记。 */
@TableName("photo_person_tag")
public class PhotoPersonTag {

  @TableId(type = IdType.AUTO)
  public Long id;

  public String mediaId;
  public Long postId;
  public Long contributionId;
  public Long memberId;
  public Long creatorId;
  public String personKey;
  public String name;
  public Integer positionX;
  public Integer positionY;
  public String state;
  public LocalDateTime createdAt;
}
