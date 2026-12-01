package cn.between.persistence;

import cn.between.voice.MemoryVoiceMemo;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.time.LocalDate;
import org.apache.ibatis.annotations.*;

public interface MemoryVoiceMemoMapper extends BaseMapper<MemoryVoiceMemo> {
  @Select("SELECT * FROM memory_voice_memo WHERE id = #{id}")
  MemoryVoiceMemo withAudio(Long id);

  @Select("SELECT uploads FROM memory_voice_daily_quota WHERE author_id = #{authorId} AND quota_date = #{day}")
  Integer dailyUploads(@Param("authorId") Long authorId, @Param("day") LocalDate day);

  @Insert("INSERT INTO memory_voice_daily_quota(author_id, quota_date, uploads) VALUES(#{authorId}, #{day}, 1)")
  int startDailyQuota(@Param("authorId") Long authorId, @Param("day") LocalDate day);

  @Update("UPDATE memory_voice_daily_quota SET uploads = uploads + 1 WHERE author_id = #{authorId} AND quota_date = #{day} AND uploads < 10")
  int incrementDailyQuota(@Param("authorId") Long authorId, @Param("day") LocalDate day);
}
