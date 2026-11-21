package cn.between.domain;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

/** 用户主动建立的单向关系，读取内容时按双向关系过滤。 */
@TableName("user_block")
public class UserBlock {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long userId;
  public Long blockedUserId;
  public LocalDateTime createdAt;
}
