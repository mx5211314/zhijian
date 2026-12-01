package cn.between.persistence;

import cn.between.domain.ChecklistItem;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Select;

public interface ChecklistItemMapper extends BaseMapper<ChecklistItem> {
  @Select("SELECT * FROM checklist_item WHERE id = #{id} FOR UPDATE")
  ChecklistItem lockById(Long id);
}
