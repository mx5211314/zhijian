package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

@TableName("circle_file_version")
public class CircleFileVersion {

  @TableId(type = IdType.AUTO)
  public Long id;

  public Long fileId;
  public Integer versionNumber;
  public Long uploaderId;
  public String originalFilename;
  public String storageKey;
  public String contentType;
  public Long fileSize;
  public String sha256;
  public String note;
  public String requestKey;
  public String requestHash;
  public LocalDateTime createdAt;
}
