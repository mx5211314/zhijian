package cn.between.persistence;

import cn.between.domain.DraftCollaborationSuggestion;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.*;

public interface DraftCollaborationSuggestionMapper extends BaseMapper<DraftCollaborationSuggestion> {
  @Select("SELECT * FROM draft_collaboration_suggestion WHERE id = #{id} AND collaboration_id = #{collaborationId} FOR UPDATE")
  DraftCollaborationSuggestion lockSuggestion(@Param("id") Long id, @Param("collaborationId") Long collaborationId);
}
