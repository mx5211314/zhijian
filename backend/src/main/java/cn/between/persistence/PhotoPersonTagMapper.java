package cn.between.persistence;

import cn.between.domain.PhotoPersonTag;
import cn.between.photopeople.PhotoPeopleContracts.Person;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.*;

public interface PhotoPersonTagMapper extends BaseMapper<PhotoPersonTag> {
  record TagRow(
    Long id,
    Long userId,
    String name,
    int x,
    int y,
    String state,
    Long creatorId
  ) {}

  String TAG_JOINS = """
  LEFT JOIN circle_member tagged ON tagged.id = t.member_id
  LEFT JOIN app_user person ON person.id = tagged.user_id
  """;
  String TAG_VISIBLE = """
  AND t.post_id = m.post_id AND (t.contribution_id = m.contribution_id OR (t.contribution_id IS NULL AND m.contribution_id IS NULL))
  AND (t.member_id IS NULL OR (tagged.id IS NOT NULL AND tagged.circle_id = #{circleId}))
  AND (tagged.user_id = #{userId} OR (
    NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = t.creator_id) OR (b.blocked_user_id = #{userId} AND b.user_id = t.creator_id))
    AND (tagged.user_id IS NULL OR NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = tagged.user_id) OR (b.blocked_user_id = #{userId} AND b.user_id = tagged.user_id)))
  ))
  """;
  String PHOTO_FROM = """
  FROM media_asset m
  JOIN post p ON p.id = m.post_id
  JOIN circle_member viewer ON viewer.circle_id = p.circle_id AND viewer.user_id = #{userId}
  JOIN app_user uploader ON uploader.id = m.owner_id
  LEFT JOIN contribution c ON c.id = m.contribution_id AND c.post_id = p.id
  """;
  String PHOTO_VISIBLE = """
  WHERE p.circle_id = #{circleId} AND p.visibility = 'CIRCLE' AND p.deleted = FALSE AND p.moderation_hidden = FALSE
    AND NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = p.author_id) OR (b.blocked_user_id = #{userId} AND b.user_id = p.author_id))
    AND NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = m.owner_id) OR (b.blocked_user_id = #{userId} AND b.user_id = m.owner_id))
    AND (m.contribution_id IS NULL OR (c.id IS NOT NULL AND c.deleted = FALSE AND c.moderation_hidden = FALSE
      AND NOT EXISTS (SELECT 1 FROM user_block b WHERE (b.user_id = #{userId} AND b.blocked_user_id = c.author_id) OR (b.blocked_user_id = #{userId} AND b.user_id = c.author_id))))
  """;

  @Select(
    "SELECT t.id, tagged.user_id, CASE WHEN t.member_id IS NULL THEN t.name ELSE person.display_name END AS name, t.position_x AS x, t.position_y AS y, t.state, t.creator_id FROM photo_person_tag t JOIN media_asset m ON m.id = t.media_id " +
      TAG_JOINS +
      " WHERE t.media_id = #{mediaId} " +
      TAG_VISIBLE +
      " ORDER BY t.id"
  )
  List<TagRow> visibleTags(
    @Param("mediaId") String mediaId,
    @Param("circleId") Long circleId,
    @Param("userId") Long userId
  );

  @Select(
    """
    SELECT u.id AS user_id, u.display_name AS name FROM circle_member cm JOIN app_user u ON u.id = cm.user_id
    WHERE cm.circle_id = #{circleId} AND NOT EXISTS (SELECT 1 FROM user_block b
      WHERE (b.user_id = #{userId} AND b.blocked_user_id = u.id) OR (b.blocked_user_id = #{userId} AND b.user_id = u.id))
    ORDER BY cm.id
    """
  )
  List<Person> members(
    @Param("circleId") Long circleId,
    @Param("userId") Long userId
  );

  @Select(
    "SELECT DISTINCT tagged.user_id, CASE WHEN t.member_id IS NULL THEN t.name ELSE person.display_name END AS name " +
      PHOTO_FROM +
      " JOIN photo_person_tag t ON t.media_id = m.id " +
      TAG_JOINS +
      PHOTO_VISIBLE +
      TAG_VISIBLE +
      " ORDER BY name, user_id"
  )
  List<Person> people(
    @Param("circleId") Long circleId,
    @Param("userId") Long userId
  );

  @Select(
    "<script>" +
      """
      SELECT m.id, m.width, m.height, m.post_id, p.title AS post_title, m.contribution_id,
        uploader.id AS uploader_id, uploader.display_name AS uploader_name, m.created_at, p.occurred_on, m.caption
      """ +
      PHOTO_FROM +
      PHOTO_VISIBLE +
      """
      AND EXISTS (SELECT 1 FROM photo_person_tag t
      """ +
      TAG_JOINS +
      " WHERE t.media_id = m.id " +
      TAG_VISIBLE +
      """
        <if test="personKey != null"> AND t.person_key = #{personKey} </if>
        <if test="pendingMine"> AND tagged.user_id = #{userId} AND t.state = 'PENDING' </if>
      )
      <if test="undated"> AND p.occurred_on IS NULL </if>
      <if test="fromDate != null"> AND p.occurred_on &gt;= #{fromDate} AND p.occurred_on &lt; #{untilDate} </if>
      <if test="searchPattern != null"> AND p.title LIKE #{searchPattern} ESCAPE '!' </if>
      <if test="beforeTime != null"> AND (m.created_at &lt; #{beforeTime} OR (m.created_at = #{beforeTime} AND m.id &lt; #{beforeId})) </if>
      ORDER BY m.created_at DESC, m.id DESC LIMIT #{limit}
      </script>
      """
  )
  List<MediaAssetMapper.AlbumRow> photos(
    @Param("circleId") Long circleId,
    @Param("userId") Long userId,
    @Param("personKey") String personKey,
    @Param("pendingMine") boolean pendingMine,
    @Param("fromDate") LocalDate fromDate,
    @Param("untilDate") LocalDate untilDate,
    @Param("undated") boolean undated,
    @Param("searchPattern") String searchPattern,
    @Param("beforeTime") LocalDateTime beforeTime,
    @Param("beforeId") String beforeId,
    @Param("limit") int limit
  );
}
