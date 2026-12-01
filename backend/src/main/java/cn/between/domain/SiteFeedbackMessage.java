package cn.between.domain;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;

@TableName("site_feedback_message")
public class SiteFeedbackMessage {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long feedbackId;
  public Long userId;
  public String authorRole;
  public String body;
  public LocalDateTime createdAt;
}
