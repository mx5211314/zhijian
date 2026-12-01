package cn.between.persistence;

import cn.between.domain.CommonHabit;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface CommonHabitMapper extends BaseMapper<CommonHabit> {
  @Select("SELECT * FROM common_habit WHERE id = #{id} FOR UPDATE")
  CommonHabit lockById(Long id);
}
