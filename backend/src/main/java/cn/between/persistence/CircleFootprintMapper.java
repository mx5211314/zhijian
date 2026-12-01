package cn.between.persistence;

import cn.between.domain.CircleFootprint;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface CircleFootprintMapper extends BaseMapper<CircleFootprint> {
  @Select("SELECT * FROM circle_footprint WHERE id = #{id} FOR UPDATE")
  CircleFootprint lockById(Long id);
}
