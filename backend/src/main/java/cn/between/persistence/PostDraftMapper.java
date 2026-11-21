package cn.between.persistence;

import cn.between.domain.PostDraft;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.*;

public interface PostDraftMapper extends BaseMapper<PostDraft> {
  /** 发布时锁住草稿，重复提交不能产生两条主记录。 */
  @Select(
    "SELECT * FROM post_draft WHERE id = #{id} AND author_id = #{authorId} FOR UPDATE"
  )
  PostDraft lockOwned(@Param("id") Long id, @Param("authorId") Long authorId);
}
