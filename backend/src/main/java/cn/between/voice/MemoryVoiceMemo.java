package cn.between.voice;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 录音独立存储，普通元数据查询始终排除音频字节。 */
@TableName("memory_voice_memo")
public class MemoryVoiceMemo {
  @TableId(type = IdType.AUTO)
  public Long id;
  public Long postId;
  public Long contributionId;
  public Long authorId;
  public String targetKey;
  public String contentType;
  public Long fileSize;
  @TableField(select = false)
  public byte[] audioData;
  public LocalDateTime createdAt;
}
