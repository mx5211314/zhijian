package cn.between.persistence;

import cn.between.domain.MemoryCall;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface MemoryCallMapper extends BaseMapper<MemoryCall> {
  @Select("SELECT * FROM memory_call WHERE id = #{id} FOR UPDATE")
  MemoryCall lockById(Long id);
}
