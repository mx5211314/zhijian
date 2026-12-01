package cn.between.persistence;

import cn.between.domain.NotificationEntry;
import java.util.List;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

/** 复用原始通知的可见性过滤，在分页前完成合并。 */
public interface NotificationGroupMapper {
  String CATEGORY = "<if test='kinds != null'> AND n.kind IN <foreach item='kind' collection='kinds' open='(' separator=',' close=')'>#{kind}</foreach></if>";
  String VISIBLE = NotificationEntryMapper.VISIBLE_SQL + CATEGORY;
  String SNAPSHOT = " FROM (" + VISIBLE + ") v JOIN ("
    + VISIBLE + " AND n.id = #{groupId}) seed ON v.post_id = seed.post_id"
    + " AND CAST(TIMESTAMPADD(HOUR, 8, v.created_at) AS DATE) = CAST(TIMESTAMPADD(HOUR, 8, seed.created_at) AS DATE)"
    + " AND (CASE WHEN v.kind IN ('COMMENT', 'CONTRIBUTION') THEN 'RESPONSE' ELSE CONCAT(v.kind, ':', COALESCE(v.target_type, v.kind)) END)"
    + " = (CASE WHEN seed.kind IN ('COMMENT', 'CONTRIBUTION') THEN 'RESPONSE' ELSE CONCAT(seed.kind, ':', COALESCE(seed.target_type, seed.kind)) END)"
    + " WHERE v.id &lt;= seed.id";

  class GroupRow {
    public Long id;
    public long actorCount;
    public long count;
    public long unreadCount;
  }

  @Select("<script>SELECT MAX(v.id) AS id, COUNT(DISTINCT v.actor_id) AS actor_count, COUNT(*) AS count,"
    + " SUM(CASE WHEN v.read_at IS NULL THEN 1 ELSE 0 END) AS unread_count FROM ("
    + VISIBLE + ") v GROUP BY v.post_id, "
    + "CAST(TIMESTAMPADD(HOUR, 8, v.created_at) AS DATE),"
    + "CASE WHEN v.kind IN ('COMMENT', 'CONTRIBUTION') THEN 'RESPONSE' ELSE CONCAT(v.kind, ':', COALESCE(v.target_type, v.kind)) END"
    + "<if test='cursor != null'> HAVING MAX(v.id) &lt; #{cursor}</if> ORDER BY MAX(v.id) DESC LIMIT 25</script>")
  List<GroupRow> page(@Param("userId") Long userId, @Param("cursor") Long cursor, @Param("kinds") List<String> kinds);

  @Select("<script>SELECT v.*" + SNAPSHOT
    + "<if test='cursor != null'> AND v.id &lt; #{cursor}</if> ORDER BY v.id DESC LIMIT 25</script>")
  List<NotificationEntry> items(@Param("userId") Long userId, @Param("groupId") Long groupId, @Param("cursor") Long cursor, @Param("kinds") List<String> kinds);

  @Select("<script>SELECT v.actor_id" + SNAPSHOT + " GROUP BY v.actor_id ORDER BY MAX(v.id) DESC LIMIT 2</script>")
  List<Long> actors(@Param("userId") Long userId, @Param("groupId") Long groupId, @Param("kinds") List<String> kinds);

  @Select("<script>SELECT v.id" + SNAPSHOT + " AND v.read_at IS NULL ORDER BY v.id DESC</script>")
  List<Long> unreadIds(@Param("userId") Long userId, @Param("groupId") Long groupId, @Param("kinds") List<String> kinds);
}
