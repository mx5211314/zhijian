package cn.between.persistence;

import cn.between.domain.DraftCollaboration;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.*;

public interface DraftCollaborationMapper extends BaseMapper<DraftCollaboration> {
  @Select("SELECT * FROM draft_collaboration WHERE id = #{id} FOR UPDATE")
  DraftCollaboration lockById(Long id);
}
