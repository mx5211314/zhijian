package cn.between.persistence;

import java.time.LocalDateTime;
import org.apache.ibatis.annotations.*;

/** 整理元数据只基于查看者有权读取的圈内记录，防止隐藏内容泄漏。 */
@Mapper
public interface CircleOrganizationMapper {
  String VISIBLE_POST = "p.circle_id = #{circleId} AND p.visibility = 'CIRCLE' AND p.deleted = FALSE "
    + "AND p.moderation_hidden = FALSE AND EXISTS (SELECT 1 FROM circle_member cm WHERE cm.circle_id = p.circle_id AND cm.user_id = #{userId}) "
    + "AND NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = p.author_id) OR (b.blocked_user_id = #{userId} AND b.user_id = p.author_id))";
  String VISIBLE_CONTRIBUTION = "c.deleted = FALSE AND c.moderation_hidden = FALSE AND NOT EXISTS "
    + "(SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = c.author_id) OR (b.blocked_user_id = #{userId} AND b.user_id = c.author_id))";

  @Select("SELECT MAX(created_at) FROM (SELECT p.created_at FROM post p WHERE " + VISIBLE_POST
    + " UNION ALL SELECT c.created_at FROM contribution c JOIN post p ON p.id = c.post_id WHERE "
    + VISIBLE_POST + " AND " + VISIBLE_CONTRIBUTION + ") visible_content")
  LocalDateTime lastContentAt(@Param("circleId") Long circleId, @Param("userId") Long userId);

  @Select("SELECT COUNT(*) FROM post p WHERE " + VISIBLE_POST)
  long visiblePostCount(@Param("circleId") Long circleId, @Param("userId") Long userId);

  @Select("SELECT COUNT(*) FROM media_asset m JOIN post p ON p.id = m.post_id LEFT JOIN contribution c ON c.id = m.contribution_id AND c.post_id = p.id WHERE "
    + VISIBLE_POST + " AND (m.contribution_id IS NULL OR (c.id IS NOT NULL AND " + VISIBLE_CONTRIBUTION + "))"
    + " AND NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = m.owner_id) OR (b.blocked_user_id = #{userId} AND b.user_id = m.owner_id))")
  long visiblePhotoCount(@Param("circleId") Long circleId, @Param("userId") Long userId);

  @Select("SELECT COUNT(*) FROM circle_invite WHERE circle_id = #{circleId} AND revoked = FALSE AND use_count = 0 AND expires_at > #{now}")
  long activeInviteCount(@Param("circleId") Long circleId, @Param("now") LocalDateTime now);

  @Select("SELECT COUNT(*) FROM circle_join_request WHERE circle_id = #{circleId} AND status = 'PENDING'")
  long pendingRequestCount(@Param("circleId") Long circleId);

  @Select("SELECT COUNT(*) FROM post_publication pub JOIN post p ON p.id = pub.post_id WHERE p.circle_id = #{circleId}")
  long publicLinkCount(@Param("circleId") Long circleId);
}
