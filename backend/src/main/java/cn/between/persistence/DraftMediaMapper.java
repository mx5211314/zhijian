package cn.between.persistence;

import cn.between.domain.DraftMedia;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.*;

public interface DraftMediaMapper extends BaseMapper<DraftMedia> {
  /** 按草稿主键读取附件标识，绝不信任前端传入的其他草稿附件。 */
  @Select(
    "SELECT media_id FROM draft_media WHERE draft_id = #{draftId} ORDER BY id"
  )
  java.util.List<String> imageIds(Long draftId);

  @Select(
    "SELECT draft_id FROM draft_media WHERE media_id = #{mediaId} FOR UPDATE"
  )
  Long lockDraftId(String mediaId);

  @Delete("DELETE FROM draft_media WHERE draft_id = #{draftId}")
  int deleteForDraft(Long draftId);
}
