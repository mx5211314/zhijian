package cn.between.persistence;

import cn.between.domain.CirclePoll;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface CirclePollMapper extends BaseMapper<CirclePoll> {
  @Select("SELECT * FROM circle_poll WHERE id = #{id} FOR UPDATE")
  CirclePoll lockById(Long id);
}

