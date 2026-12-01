package cn.between.content;

import cn.between.common.ApiException;
import cn.between.domain.Post;
import cn.between.persistence.PostMapper;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/** 记录排序与复合游标；所有 SQL 片段只由白名单和已认证的 Long 主键生成。 */
final class PostOrdering {
  private PostOrdering() {}

  static String visiblePhotos(Long userId, BlockPolicy blocks) {
    return "EXISTS (SELECT 1 FROM media_asset m WHERE m.post_id = post.id AND "
      + visibleActor("m.owner_id", userId, blocks)
      + " AND (m.contribution_id IS NULL OR EXISTS (SELECT 1 FROM contribution c"
      + " WHERE c.id = m.contribution_id AND c.post_id = post.id AND c.deleted = FALSE"
      + " AND c.moderation_hidden = FALSE AND " + visibleActor("c.author_id", userId, blocks) + ")))";
  }

  static void participated(QueryWrapper<Post> query, Long userId) {
    query.eq("kind", "MEMORY").and(w -> w.eq("author_id", userId).or().apply(
      "EXISTS (SELECT 1 FROM contribution c WHERE c.post_id = post.id AND c.author_id = {0}"
        + " AND c.deleted = FALSE AND c.moderation_hidden = FALSE)", userId));
  }

  private static String visibleActor(String column, Long userId, BlockPolicy blocks) {
    return "(" + column + " = " + userId.longValue() + " OR " + column
      + " NOT IN (" + blocks.excludedSql(userId) + "))";
  }

  private static String recentInteraction(Long userId, BlockPolicy blocks) {
    return "GREATEST(post.created_at, COALESCE((SELECT MAX(c.created_at) FROM comment_entry c"
      + " WHERE c.post_id = post.id AND c.moderation_hidden = FALSE AND "
      + visibleActor("c.author_id", userId, blocks) + "), post.created_at),"
      + " COALESCE((SELECT MAX(c.created_at) FROM contribution c WHERE c.post_id = post.id"
      + " AND c.deleted = FALSE AND c.moderation_hidden = FALSE AND "
      + visibleActor("c.author_id", userId, blocks) + "), post.created_at),"
      + " COALESCE((SELECT MAX(r.created_at) FROM post_reaction r WHERE r.post_id = post.id AND "
      + visibleActor("r.user_id", userId, blocks) + "), post.created_at))";
  }

  private record Key(String sql, String type) {
    String projection() {
      // 直接读取数据库墙上时间，不能让 JDBC Timestamp.toString() 套用本机时区。
      return "number".equals(type) ? sql : "CAST(" + sql + " AS CHAR(64))";
    }

    Object parse(String value) {
      return switch (type) {
        case "time" -> LocalDateTime.parse(value.replace(' ', 'T'));
        case "date" -> LocalDate.parse(value);
        default -> Long.parseLong(value);
      };
    }
  }

  static Paging apply(
    QueryWrapper<Post> query, PostMapper posts, BlockPolicy blocks, Long userId,
    String sort, Long cursor, String sortCursor, Object... context
  ) {
    var keys = new ArrayList<Key>();
    if ("occurred".equals(sort)) {
      keys.add(new Key("CASE WHEN occurred_on IS NULL THEN 0 ELSE 1 END", "number"));
      keys.add(new Key("COALESCE(occurred_on, '1970-01-01')", "date"));
    } else if ("photosFirst".equals(sort)) {
      keys.add(new Key("CASE WHEN " + visiblePhotos(userId, blocks) + " THEN 1 ELSE 0 END", "number"));
    } else if ("recentInteraction".equals(sort)) {
      keys.add(new Key(recentInteraction(userId, blocks), "time"));
    }
    keys.add(new Key("created_at", "time"));
    keys.add(new Key("id", "number"));
    var paging = new Paging(query, posts, keys, "oldest".equals(sort), fingerprint(userId, sort, context));
    if (sortCursor != null) {
      paging.after(paging.decode(sortCursor, cursor));
    } else if (cursor != null) {
      if (cursor <= 0) throw invalidCursor();
      // 兼容旧数字游标，但绝不读取已失权锚点的排序信息。
      paging.afterAnchor(cursor);
    }
    String order = String.join(", ", keys.stream().map(k -> k.sql() + (paging.ascending ? " ASC" : " DESC")).toList());
    query.last("ORDER BY " + order + " LIMIT 13");
    return paging;
  }

  private static String fingerprint(Long userId, String sort, Object[] context) {
    var parts = new ArrayList<Object>();
    parts.add(userId);
    parts.add(sort);
    parts.addAll(Arrays.asList(context));
    // 长度前缀区分空值、分隔符和用户输入，避免筛选指纹碰撞。
    String value = String.join("", parts.stream().map(p -> p == null ? "-1:" : p.toString().length() + ":" + p).toList());
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException impossible) {
      throw new IllegalStateException(impossible);
    }
  }

  private static ApiException invalidCursor() {
    return ApiException.bad("记录分页位置无效，请重新加载");
  }

  static final class Paging {
    private final QueryWrapper<Post> query;
    private final QueryWrapper<Post> baseQuery;
    private final PostMapper posts;
    private final List<Key> keys;
    private final boolean ascending;
    private final String fingerprint;

    private Paging(QueryWrapper<Post> query, PostMapper posts, List<Key> keys, boolean ascending, String fingerprint) {
      this.query = query;
      this.baseQuery = query.clone();
      this.posts = posts;
      this.keys = keys;
      this.ascending = ascending;
      this.fingerprint = fingerprint;
    }

    private List<String> values(Long id) {
      var columns = new ArrayList<String>();
      for (int i = 0; i < keys.size(); i++) columns.add(keys.get(i).projection() + " AS sort_key_" + i);
      var lookup = baseQuery.clone().select(columns).eq("id", id).last("LIMIT 1");
      var rows = posts.selectMaps(lookup);
      if (rows.isEmpty()) throw invalidCursor();
      var values = new ArrayList<String>();
      for (int i = 0; i < keys.size(); i++) {
        Object value = rows.getFirst().get("sort_key_" + i);
        if (value == null) throw invalidCursor();
        values.add(keys.get(i).parse(value.toString().strip()).toString());
      }
      return values;
    }

    private void afterAnchor(Long id) {
      if (posts.selectCount(query.clone().eq("id", id)) != 1) throw invalidCursor();
      after(values(id));
    }

    private void after(List<String> values) {
      query.and(disjunction -> {
        for (int i = 0; i < keys.size(); i++) {
          final int position = i;
          if (i > 0) disjunction.or();
          disjunction.nested(term -> {
            for (int j = 0; j < position; j++)
              term.apply(keys.get(j).sql() + " = {0}", keys.get(j).parse(values.get(j)));
            term.apply(keys.get(position).sql() + (ascending ? " > {0}" : " < {0}"),
              keys.get(position).parse(values.get(position)));
          });
        }
      });
    }

    String encode(Long id) {
      String payload = "v1|" + fingerprint + "|" + String.join("|", values(id));
      return Base64.getUrlEncoder().withoutPadding().encodeToString(payload.getBytes(StandardCharsets.UTF_8));
    }

    private List<String> decode(String token, Long cursor) {
      try {
        if (token.length() > 1024 || !token.matches("[A-Za-z0-9_-]+")) throw new IllegalArgumentException();
        var parts = new String(Base64.getUrlDecoder().decode(token), StandardCharsets.UTF_8).split("\\|", -1);
        if (parts.length != keys.size() + 2 || !"v1".equals(parts[0]) || !fingerprint.equals(parts[1]))
          throw new IllegalArgumentException();
        var values = Arrays.asList(parts).subList(2, parts.length);
        for (int i = 0; i < keys.size(); i++) keys.get(i).parse(values.get(i));
        long id = Long.parseLong(values.getLast());
        if (id <= 0 || (cursor != null && cursor.longValue() != id)) throw new IllegalArgumentException();
        return values;
      } catch (RuntimeException invalid) {
        throw invalidCursor();
      }
    }
  }
}
