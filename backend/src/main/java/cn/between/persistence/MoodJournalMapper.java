package cn.between.persistence;

import cn.between.domain.MoodJournal;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface MoodJournalMapper extends BaseMapper<MoodJournal> {

  @Select("SELECT * FROM mood_journal WHERE id = #{id} FOR UPDATE")
  MoodJournal lockById(Long id);
}
