package cn.between.persistence;

import cn.between.domain.NotificationEntry;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface NotificationEntryMapper extends BaseMapper<NotificationEntry> {
  /** 可见性条件在 LIMIT 前执行，避免被隐藏的通知挤掉正常回应。 */
  @Select(
    """
    SELECT n.id, n.user_id, n.actor_id, n.post_id, n.kind, n.activity_id,
           n.read_at, n.created_at,
           CASE WHEN n.activity_id IS NULL THEN n.body
                WHEN n.kind = 'COMMENT' THEN SUBSTRING(c.body, 1, 180)
                ELSE SUBSTRING(a.body, 1, 180) END AS body
    FROM notification_entry n
    JOIN post p ON p.id = n.post_id
    LEFT JOIN comment_entry c ON n.kind = 'COMMENT' AND c.id = n.activity_id
         AND c.post_id = p.id AND c.author_id = n.actor_id
    LEFT JOIN contribution a ON n.kind = 'CONTRIBUTION' AND a.id = n.activity_id
         AND a.post_id = p.id AND a.author_id = n.actor_id
    WHERE n.user_id = #{userId} AND p.moderation_hidden = FALSE
      AND ((p.visibility = 'SELF' AND p.author_id = #{userId})
        OR (p.visibility = 'CIRCLE' AND EXISTS (
          SELECT 1 FROM circle_member m WHERE m.circle_id = p.circle_id AND m.user_id = #{userId}
        )))
      AND NOT EXISTS (SELECT 1 FROM user_block b
        WHERE (b.user_id = #{userId} AND b.blocked_user_id IN (p.author_id, n.actor_id))
           OR (b.blocked_user_id = #{userId} AND b.user_id IN (p.author_id, n.actor_id)))
      AND ((n.kind = 'COMMENT' AND (
        (n.activity_id IS NOT NULL AND c.id IS NOT NULL AND c.moderation_hidden = FALSE)
        OR (n.activity_id IS NULL
          AND EXISTS (SELECT 1 FROM comment_entry x WHERE x.post_id = p.id AND x.author_id = n.actor_id AND x.moderation_hidden = FALSE)
          AND NOT EXISTS (SELECT 1 FROM comment_entry x WHERE x.post_id = p.id AND x.author_id = n.actor_id AND x.moderation_hidden = TRUE))))
        OR (n.kind = 'CONTRIBUTION' AND (
        (n.activity_id IS NOT NULL AND a.id IS NOT NULL AND a.moderation_hidden = FALSE)
        OR (n.activity_id IS NULL
          AND EXISTS (SELECT 1 FROM contribution x WHERE x.post_id = p.id AND x.author_id = n.actor_id AND x.moderation_hidden = FALSE)
          AND NOT EXISTS (SELECT 1 FROM contribution x WHERE x.post_id = p.id AND x.author_id = n.actor_id AND x.moderation_hidden = TRUE)))))
    ORDER BY n.id DESC LIMIT 80
    """
  )
  List<NotificationEntry> visibleForUser(@Param("userId") Long userId);

  @Delete("DELETE FROM notification_entry WHERE post_id = #{postId}")
  int deleteForHiddenPost(@Param("postId") Long postId);

  @Delete(
    "DELETE FROM notification_entry WHERE post_id = #{postId} AND kind = #{kind} AND actor_id = #{authorId} AND (activity_id = #{activityId} OR activity_id IS NULL)"
  )
  int deleteForHiddenActivity(
    @Param("postId") Long postId,
    @Param("kind") String kind,
    @Param("authorId") Long authorId,
    @Param("activityId") Long activityId
  );
}
