package cn.between.persistence;

import cn.between.domain.CircleFootprintRoute;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface CircleFootprintRouteMapper extends BaseMapper<CircleFootprintRoute> {
  @Select("SELECT * FROM circle_footprint_route WHERE id = #{id} FOR UPDATE")
  CircleFootprintRoute lockById(Long id);
}
