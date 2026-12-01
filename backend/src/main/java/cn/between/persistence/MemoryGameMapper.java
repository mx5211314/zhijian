package cn.between.persistence;

import cn.between.domain.MemoryGame;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface MemoryGameMapper extends BaseMapper<MemoryGame> {
  @Select("SELECT * FROM memory_game WHERE id = #{id} FOR UPDATE")
  MemoryGame lockById(Long id);
}
