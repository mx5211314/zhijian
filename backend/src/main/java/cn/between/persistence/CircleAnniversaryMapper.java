package cn.between.persistence;

import cn.between.domain.CircleAnniversary;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface CircleAnniversaryMapper extends BaseMapper<CircleAnniversary> {
  @Select("SELECT * FROM circle_anniversary WHERE id = #{id} FOR UPDATE")
  CircleAnniversary lockById(Long id);
}
