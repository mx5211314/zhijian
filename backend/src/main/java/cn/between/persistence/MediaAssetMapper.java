package cn.between.persistence;

import cn.between.domain.MediaAsset;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface MediaAssetMapper extends BaseMapper<MediaAsset> {
  record OwnerUsage(long bytes, long pending) {}

  @Select(
    "SELECT COALESCE(SUM(file_size), 0) AS bytes, COALESCE(SUM(CASE WHEN post_id IS NULL AND cover_circle_id IS NULL AND avatar_user_id IS NULL AND profile_cover_user_id IS NULL AND capsule_entry_id IS NULL AND memory_call_submission_id IS NULL THEN 1 ELSE 0 END), 0) AS pending FROM media_asset WHERE owner_id = #{ownerId}"
  )
  OwnerUsage ownerUsage(@Param("ownerId") Long ownerId);

  /** 草稿关联、发布和清理先锁同一张图片，避免并发占用。 */
  @Select("SELECT * FROM media_asset WHERE id = #{id} FOR UPDATE")
  MediaAsset lockById(String id);

  record AlbumRow(
    String id,
    int width,
    int height,
    Long postId,
    String postTitle,
    Long contributionId,
    Long uploaderId,
    String uploaderName,
    LocalDateTime createdAt,
    LocalDate occurredOn,
    String caption
  ) {}

  // 只分页当前成员有权读取的已发布附件，不扫描前几页动态来凑相册。
  @Select(
    """
    <script>
    SELECT m.id, m.width, m.height, m.post_id AS post_id,
           p.title AS post_title, m.contribution_id, u.id AS uploader_id,
           u.display_name AS uploader_name, m.created_at, p.occurred_on, m.caption
    FROM media_asset m
    JOIN post p ON p.id = m.post_id
    JOIN circle_member cm ON cm.circle_id = p.circle_id AND cm.user_id = #{userId}
    JOIN app_user u ON u.id = m.owner_id
    LEFT JOIN contribution c ON c.id = m.contribution_id AND c.post_id = p.id
    WHERE p.circle_id = #{circleId} AND p.visibility = 'CIRCLE' AND p.moderation_hidden = FALSE AND p.deleted = FALSE
      AND NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = p.author_id) OR (b.blocked_user_id = #{userId} AND b.user_id = p.author_id))
      AND NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = m.owner_id) OR (b.blocked_user_id = #{userId} AND b.user_id = m.owner_id))
      AND (m.contribution_id IS NULL OR (c.id IS NOT NULL AND c.moderation_hidden = FALSE AND c.deleted = FALSE
        AND NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = c.author_id) OR (b.blocked_user_id = #{userId} AND b.user_id = c.author_id))))
    <if test="undated">
      AND p.occurred_on IS NULL
    </if>
    <if test="fromDate != null">
      AND p.occurred_on &gt;= #{fromDate} AND p.occurred_on &lt; #{untilDate}
    </if>
    <if test="searchPattern != null">
      AND p.title LIKE #{searchPattern} ESCAPE '!'
    </if>
    <if test="beforeTime != null">
      AND (m.created_at &lt; #{beforeTime}
           OR (m.created_at = #{beforeTime} AND m.id &lt; #{beforeId}))
    </if>
    ORDER BY m.created_at DESC, m.id DESC
    LIMIT #{limit}
    </script>
    """
  )
  List<AlbumRow> circleAlbum(
    @Param("circleId") Long circleId,
    @Param("userId") Long userId,
    @Param("beforeTime") LocalDateTime beforeTime,
    @Param("beforeId") String beforeId,
    @Param("fromDate") LocalDate fromDate,
    @Param("untilDate") LocalDate untilDate,
    @Param("undated") boolean undated,
    @Param("searchPattern") String searchPattern,
    @Param("limit") int limit
  );
}
