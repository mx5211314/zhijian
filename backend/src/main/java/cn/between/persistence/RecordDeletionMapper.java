package cn.between.persistence;

import cn.between.domain.*;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.*;

public interface RecordDeletionMapper extends BaseMapper<RecordDeletion> {
  @Select("SELECT * FROM post WHERE id = #{id} FOR UPDATE")
  Post lockPost(Long id);
  @Select("SELECT * FROM contribution WHERE id = #{id} FOR UPDATE")
  Contribution lockContribution(Long id);
  @Select("SELECT * FROM post WHERE id = #{id}")
  Post postIncludingDeleted(Long id);
  @Select("SELECT * FROM contribution WHERE id = #{id}")
  Contribution contributionIncludingDeleted(Long id);
  @Select("SELECT * FROM record_deletion WHERE id = #{id} FOR UPDATE")
  RecordDeletion lockById(Long id);
  @Update("UPDATE post SET deleted = FALSE, revision = revision + 1 WHERE id = #{id} AND deleted = TRUE")
  int restorePost(Long id);
  @Update("UPDATE contribution SET deleted = FALSE, revision = revision + 1 WHERE id = #{id} AND deleted = TRUE")
  int restoreContribution(Long id);
  @Delete("DELETE FROM post WHERE id = #{id} AND deleted = TRUE")
  int purgePost(Long id);
  @Delete("DELETE FROM contribution WHERE id = #{id} AND deleted = TRUE")
  int purgeContribution(Long id);
}
