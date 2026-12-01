package cn.between.persistence;

import cn.between.domain.RecordFileCleanup;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface RecordFileCleanupMapper extends BaseMapper<RecordFileCleanup> {
  @Select("SELECT * FROM record_file_cleanup WHERE storage_key = #{key} FOR UPDATE")
  RecordFileCleanup lockByKey(String key);
}
