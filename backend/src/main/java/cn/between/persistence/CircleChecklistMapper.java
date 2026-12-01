package cn.between.persistence;

import cn.between.domain.CircleChecklist;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface CircleChecklistMapper extends BaseMapper<CircleChecklist> {
  @Select("SELECT * FROM circle_checklist WHERE id = #{id} FOR UPDATE")
  CircleChecklist lockById(Long id);
}
