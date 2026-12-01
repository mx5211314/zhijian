package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("help_article")
public class HelpArticle {
  @TableId(type = IdType.AUTO)
  public Long id;
  public String slug;
  public String title;
  public String summary;
  public String body;
  public String kind;
  public String category;
  public String status;
  public Long revision;
  public LocalDateTime createdAt;
  public LocalDateTime updatedAt;
}
