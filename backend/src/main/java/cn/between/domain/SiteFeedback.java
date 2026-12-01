package cn.between.domain;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import com.baomidou.mybatisplus.annotation.TableField;
import java.time.LocalDateTime;

@TableName(value = "site_feedback", autoResultMap = true)
public class SiteFeedback {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long userId;
  public String category;
  public String description;
  public String pagePath;
  public String browserInfo;
  public String errorCode;
  public String requestId;
  @TableField(select = false)
  public byte[] screenshotBytes;
  public String status;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
