package cn.between.content;

import cn.between.common.ApiException;
import cn.between.common.Views.PostView;
import cn.between.domain.Post;
import cn.between.persistence.PostMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MemoryTimelineService {

  private final PostService service;
  private final PostMapper posts;

  public MemoryTimelineService(PostService service, PostMapper posts) {
    this.service = service;
    this.posts = posts;
  }

  public record Page(
    List<PostView> items,
    String nextCursor,
    List<Integer> years,
    long undatedCount,
    LocalDate today
  ) {}

  private record Cursor(LocalDate date, long id) {}

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Page page(
    Long userId,
    Long circleId,
    String mode,
    Integer year,
    String search,
    String cursor
  ) {
    if (
      !Set.of("timeline", "on-this-day", "undated").contains(mode)
    ) throw ApiException.bad("请选择有效的回忆视图");
    if (year != null && (year < 1000 || year > 9999)) throw ApiException.bad(
      "请选择有效年份"
    );
    if (search != null && search.length() > 100) throw ApiException.bad(
      "搜索词最多 100 个字符"
    );
    var today = LocalDate.now(ZoneId.of("Asia/Shanghai"));
    var q = memories(userId, circleId, search);
    if (mode.equals("undated")) {
      if (year != null) throw ApiException.bad("日期待补视图不能指定年份");
      q.isNull("occurred_on");
    } else {
      q.isNotNull("occurred_on");
      if (year != null) {
        q.ge("occurred_on", LocalDate.of(year, 1, 1));
        if (year < 9999) q.lt("occurred_on", LocalDate.of(year + 1, 1, 1));
      }
      if (mode.equals("on-this-day")) q.lt(
        "occurred_on",
        today.withDayOfYear(1)
      )
        .apply("MONTH(occurred_on) = {0}", today.getMonthValue())
        .apply("DAY(occurred_on) = {0}", today.getDayOfMonth());
    }
    if (cursor != null && !cursor.isBlank()) {
      var before = decode(cursor, mode);
      if (mode.equals("undated")) q.lt("id", before.id());
      else q.and(w ->
        w
          .lt("occurred_on", before.date())
          .or(n -> n.eq("occurred_on", before.date()).lt("id", before.id()))
      );
    }
    if (mode.equals("undated")) q.orderByDesc("id");
    else q.orderByDesc("occurred_on", "id");
    var rows = posts.selectList(q.last("LIMIT 13"));
    var visible = rows.subList(0, Math.min(12, rows.size()));
    var years = posts
      .selectObjs(
        memories(userId, circleId, search)
          .select("DISTINCT YEAR(occurred_on)")
          .isNotNull("occurred_on")
          .orderByDesc("YEAR(occurred_on)")
          .last("LIMIT 400")
      )
      .stream()
      .map(value -> ((Number) value).intValue())
      .toList();
    long undated = posts.selectCount(
      memories(userId, circleId, search).isNull("occurred_on")
    );
    return new Page(
      visible
        .stream()
        .map(post -> service.view(post, userId))
        .toList(),
      rows.size() > 12 ? encode(visible.getLast(), mode) : null,
      years,
      undated,
      today
    );
  }

  private QueryWrapper<Post> memories(Long id, Long circleId, String search) {
    var q = service.readableQuery(id, circleId).eq("kind", "MEMORY");
    if (search != null && !search.isBlank()) q.and(w ->
      w.like("title", search.strip()).or().like("body", search.strip())
    );
    return q;
  }

  private static String encode(Post last, String mode) {
    String value =
      "v1|" +
      mode +
      "|" +
      (last.occurredOn == null ? "u" : last.occurredOn.toString()) +
      "|" +
      last.id;
    return Base64.getUrlEncoder()
      .withoutPadding()
      .encodeToString(value.getBytes(StandardCharsets.UTF_8));
  }

  private static Cursor decode(String cursor, String mode) {
    try {
      if (
        cursor.length() > 120 || !cursor.matches("[A-Za-z0-9_-]+")
      ) throw new IllegalArgumentException();
      var parts = new String(
        Base64.getUrlDecoder().decode(cursor),
        StandardCharsets.UTF_8
      ).split("\\|", -1);
      if (
        parts.length != 4 || !parts[0].equals("v1") || !parts[1].equals(mode)
      ) throw new IllegalArgumentException();
      long id = Long.parseLong(parts[3]);
      if (id < 1) throw new IllegalArgumentException();
      LocalDate date = mode.equals("undated")
        ? null
        : LocalDate.parse(parts[2]);
      if (
        mode.equals("undated") && !parts[2].equals("u")
      ) throw new IllegalArgumentException();
      return new Cursor(date, id);
    } catch (RuntimeException invalid) {
      throw ApiException.bad("回忆分页位置无效，请重新加载");
    }
  }
}
