package cn.between.domain;

import com.baomidou.mybatisplus.annotation.*;
import java.time.LocalDateTime;

/** 文件删除在记录清理事务提交后执行，失败留在数据库中重试。 */
@TableName("record_file_cleanup")
public class RecordFileCleanup {
  @TableId(type = IdType.INPUT)
  public String storageKey;
  public LocalDateTime createdAt;
  public Integer attempts;
}
