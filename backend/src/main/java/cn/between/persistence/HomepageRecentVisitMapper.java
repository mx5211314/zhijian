package cn.between.persistence;

import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface HomepageRecentVisitMapper {
  @Select("SELECT id FROM app_user WHERE id = #{userId} FOR UPDATE")
  Long lockUser(@Param("userId") Long userId);

  @Insert("INSERT INTO homepage_recent_visit (user_id, post_id, viewed_at) VALUES(#{userId}, #{postId}, #{viewedAt}) ON DUPLICATE KEY UPDATE viewed_at = VALUES(viewed_at)")
  int touch(@Param("userId") Long userId, @Param("postId") Long postId, @Param("viewedAt") LocalDateTime viewedAt);

  @Select("SELECT post_id FROM homepage_recent_visit WHERE user_id = #{userId} ORDER BY viewed_at DESC, post_id DESC LIMIT #{limit}")
  List<Long> recent(@Param("userId") Long userId, @Param("limit") int limit);

  @Delete("DELETE FROM homepage_recent_visit WHERE user_id = #{userId} AND post_id = #{postId}")
  int forget(@Param("userId") Long userId, @Param("postId") Long postId);

  @Delete("DELETE FROM homepage_recent_visit WHERE user_id = #{userId} AND post_id NOT IN (SELECT post_id FROM (SELECT post_id FROM homepage_recent_visit WHERE user_id = #{userId} ORDER BY viewed_at DESC, post_id DESC LIMIT #{limit}) retained)")
  int trim(@Param("userId") Long userId, @Param("limit") int limit);
}
