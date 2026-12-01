package cn.between.persistence;

import cn.between.domain.NotificationEntry;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.util.List;
import org.apache.ibatis.annotations.Delete;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface NotificationEntryMapper extends BaseMapper<NotificationEntry> {
  /** 可见性条件在 LIMIT 前执行，避免被隐藏的通知挤掉正常回应。 */
  String VISIBLE_SQL = """
    SELECT n.id, n.user_id, n.actor_id, n.post_id, n.kind, n.activity_id, n.target_type,
           n.read_at, n.created_at,
           CASE WHEN n.target_type = 'POST' THEN SUBSTRING(p.body, 1, 180)
                WHEN n.activity_id IS NULL THEN ''
                WHEN COALESCE(n.target_type, n.kind) = 'COMMENT' THEN SUBSTRING(c.body, 1, 180)
                ELSE SUBSTRING(a.body, 1, 180) END AS body
    FROM notification_entry n
    JOIN post p ON p.id = n.post_id
    LEFT JOIN comment_entry c ON COALESCE(n.target_type, n.kind) = 'COMMENT' AND c.id = n.activity_id
         AND c.post_id = p.id AND c.author_id = n.actor_id
    LEFT JOIN contribution a ON COALESCE(n.target_type, n.kind) = 'CONTRIBUTION' AND a.id = n.activity_id
         AND a.post_id = p.id AND a.author_id = n.actor_id
    WHERE n.user_id = #{userId} AND p.moderation_hidden = FALSE AND p.deleted = FALSE
      AND ((p.visibility = 'SELF' AND p.author_id = #{userId})
        OR (p.visibility = 'CIRCLE' AND EXISTS (
          SELECT 1 FROM circle_member m WHERE m.circle_id = p.circle_id AND m.user_id = #{userId}
        )))
      AND NOT EXISTS (SELECT 1 FROM user_block b
        WHERE (b.user_id = #{userId} AND b.blocked_user_id IN (p.author_id, n.actor_id))
           OR (b.blocked_user_id = #{userId} AND b.user_id IN (p.author_id, n.actor_id)))
      AND ((n.kind = 'MENTION' AND n.target_type = 'POST' AND n.actor_id = p.author_id)
        OR (COALESCE(n.target_type, n.kind) = 'COMMENT' AND (
        (n.activity_id IS NOT NULL AND c.id IS NOT NULL AND c.moderation_hidden = FALSE)
        OR (n.activity_id IS NULL
          AND EXISTS (SELECT 1 FROM comment_entry x WHERE x.post_id = p.id AND x.author_id = n.actor_id AND x.moderation_hidden = FALSE)
          AND NOT EXISTS (SELECT 1 FROM comment_entry x WHERE x.post_id = p.id AND x.author_id = n.actor_id AND x.moderation_hidden = TRUE))))
        OR (COALESCE(n.target_type, n.kind) = 'CONTRIBUTION' AND (
        (n.activity_id IS NOT NULL AND a.id IS NOT NULL AND a.moderation_hidden = FALSE AND a.deleted = FALSE)
        OR (n.activity_id IS NULL
          AND EXISTS (SELECT 1 FROM contribution x WHERE x.post_id = p.id AND x.author_id = n.actor_id AND x.moderation_hidden = FALSE AND x.deleted = FALSE)
          AND NOT EXISTS (SELECT 1 FROM contribution x WHERE x.post_id = p.id AND x.author_id = n.actor_id AND x.moderation_hidden = TRUE)))))
    """;

  @Select("<script>" + VISIBLE_SQL +
    "<if test='cursor != null'> AND n.id &lt; #{cursor}</if> ORDER BY n.id DESC LIMIT #{limit}</script>")
  List<NotificationEntry> visiblePage(
    @Param("userId") Long userId, @Param("cursor") Long cursor, @Param("limit") int limit
  );

  @Select("<script>" + VISIBLE_SQL +
    " AND n.kind IN <foreach collection='kinds' item='kind' open='(' separator=',' close=')'>#{kind}</foreach>" +
    "<if test='cursor != null'> AND n.id &lt; #{cursor}</if> ORDER BY n.id DESC LIMIT #{limit}</script>")
  List<NotificationEntry> visibleCategoryPage(
    @Param("userId") Long userId, @Param("cursor") Long cursor, @Param("limit") int limit,
    @Param("kinds") List<String> kinds
  );

  record KindUnread(String kind, long unreadCount) {}

  @Select("SELECT kind, COUNT(*) AS unread_count FROM (" + VISIBLE_SQL +
    ") visible_notices WHERE read_at IS NULL GROUP BY kind")
  List<KindUnread> visibleUnreadByKind(@Param("userId") Long userId);

  default List<NotificationEntry> visibleForUser(Long userId) {
    return visiblePage(userId, null, 80);
  }

  @Select("SELECT COUNT(*) FROM (" + VISIBLE_SQL + ") visible_notices WHERE read_at IS NULL")
  long visibleUnreadCount(@Param("userId") Long userId);

  @Select("SELECT id FROM (" + VISIBLE_SQL + ") visible_notices WHERE read_at IS NULL ORDER BY id")
  List<Long> visibleUnreadIds(@Param("userId") Long userId);

  @Select("<script>SELECT id FROM (" + VISIBLE_SQL + ") visible_notices WHERE read_at IS NULL AND kind IN " +
    "<foreach collection='kinds' item='kind' open='(' separator=',' close=')'>#{kind}</foreach> ORDER BY id</script>")
  List<Long> visibleCategoryUnreadIds(@Param("userId") Long userId,@Param("kinds") List<String> kinds);

  @Select(VISIBLE_SQL + " AND n.id = #{id}")
  NotificationEntry visibleById(@Param("userId") Long userId, @Param("id") Long id);

  @Delete("DELETE FROM notification_entry WHERE post_id = #{postId}")
  int deleteForHiddenPost(@Param("postId") Long postId);

  @Delete(
    "DELETE FROM notification_entry WHERE post_id = #{postId} AND COALESCE(target_type, kind) = #{kind} AND actor_id = #{authorId} AND (activity_id = #{activityId} OR activity_id IS NULL)"
  )
  int deleteForHiddenActivity(
    @Param("postId") Long postId,
    @Param("kind") String kind,
    @Param("authorId") Long authorId,
    @Param("activityId") Long activityId
  );
}
