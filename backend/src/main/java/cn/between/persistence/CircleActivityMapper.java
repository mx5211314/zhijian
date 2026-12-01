package cn.between.persistence;

import cn.between.domain.CircleActivity;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface CircleActivityMapper extends BaseMapper<CircleActivity> {
  @Select("SELECT * FROM circle_activity WHERE id = #{id} FOR UPDATE")
  CircleActivity lockById(Long id);
}
