package cn.between.persistence;

import cn.between.domain.DraftCollaborationSection;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.*;

public interface DraftCollaborationSectionMapper extends BaseMapper<DraftCollaborationSection> {
  @Select("SELECT * FROM draft_collaboration_section WHERE id = #{id} AND collaboration_id = #{collaborationId} FOR UPDATE")
  DraftCollaborationSection lockSection(@Param("id") Long id, @Param("collaborationId") Long collaborationId);
}
