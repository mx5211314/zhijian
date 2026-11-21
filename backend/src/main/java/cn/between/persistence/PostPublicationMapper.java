package cn.between.persistence;

import cn.between.domain.PostPublication;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.*;

public interface PostPublicationMapper extends BaseMapper<PostPublication> {
  @Select("SELECT * FROM post_publication WHERE token = #{token}")
  PostPublication byToken(String token);

  /** 圈子归档时永久撤回旧公开链接，恢复不自动再次公开。 */
  @Delete(
    "DELETE FROM post_publication WHERE post_id IN (SELECT id FROM post WHERE circle_id = #{circleId})"
  )
  int revokeCircle(Long circleId);

  @Delete(
    "DELETE FROM post_publication WHERE post_id IN (SELECT id FROM post WHERE circle_id = #{circleId} AND author_id = #{authorId})"
  )
  int revokeMember(
    @Param("circleId") Long circleId,
    @Param("authorId") Long authorId
  );
}
