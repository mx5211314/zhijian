package cn.between.media;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.CirclePhoto;
import cn.between.common.Views.CirclePhotoPage;
import cn.between.common.Views.PhotoUploader;
import cn.between.persistence.MediaAssetMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.Base64;
import java.util.HexFormat;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CirclePhotoService {

  private static final int PAGE_SIZE = 24;
  private final MediaAssetMapper assets;
  private final AccessPolicy access;

  public CirclePhotoService(MediaAssetMapper assets, AccessPolicy access) {
    this.assets = assets;
    this.access = access;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public CirclePhotoPage list(Long circleId, Long userId, String cursor) {
    return list(circleId, userId, cursor, null, null);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public CirclePhotoPage list(
    Long circleId,
    Long userId,
    String cursor,
    String month,
    String search
  ) {
    access.requireCircle(circleId, userId);
    var filter = Filter.parse(month, search);
    var scope = scope(circleId, userId, filter);
    var boundary =
      cursor == null ? null : Cursor.decode(cursor, scope, filter.isEmpty());
    var rows = assets.circleAlbum(
      circleId,
      userId,
      boundary == null ? null : boundary.time(),
      boundary == null ? null : boundary.id(),
      filter.fromDate(),
      filter.untilDate(),
      filter.undated(),
      filter.searchPattern(),
      PAGE_SIZE + 1
    );
    var items = rows
      .stream()
      .limit(PAGE_SIZE)
      .map(row ->
        new CirclePhoto(
          row.id(),
          "/api/media/" + row.id(),
          row.width(),
          row.height(),
          row.postId(),
          row.postTitle(),
          row.contributionId(),
          new PhotoUploader(row.uploaderId(), row.uploaderName()),
          row.createdAt(),
          row.occurredOn(),
          row.caption()
        )
      )
      .toList();
    // 保留时间和 ID，不依赖边界照片下一次查询时仍然存在。
    String nextCursor = null;
    if (rows.size() > PAGE_SIZE) {
      var last = rows.get(PAGE_SIZE - 1);
      nextCursor = new Cursor(last.createdAt(), last.id()).encode(scope);
    }
    return new CirclePhotoPage(items, nextCursor);
  }

  private record Filter(
    String month,
    String search,
    LocalDate fromDate,
    LocalDate untilDate,
    boolean undated
  ) {
    static Filter parse(String month, String search) {
      var value = month == null ? "" : month.trim();
      var keyword = search == null ? "" : search.trim();
      if (keyword.length() > 100) throw ApiException.bad(
        "故事搜索最多 100 个字符"
      );
      if (value.isEmpty() || value.equals("undated")) {
        return new Filter(value, keyword, null, null, value.equals("undated"));
      }
      if (!value.matches("[0-9]{4}-[0-9]{2}")) throw invalidMonth();
      try {
        var parsed = YearMonth.parse(value);
        if (
          parsed.getYear() < 1000 || parsed.getYear() > 9998
        ) throw invalidMonth();
        return new Filter(
          value,
          keyword,
          parsed.atDay(1),
          parsed.plusMonths(1).atDay(1),
          false
        );
      } catch (DateTimeException e) {
        throw invalidMonth();
      }
    }

    boolean isEmpty() {
      return month.isEmpty() && search.isEmpty();
    }

    String searchPattern() {
      return search.isEmpty()
        ? null
        : "%" +
            search.replace("!", "!!").replace("%", "!%").replace("_", "!_") +
            "%";
    }

    private static ApiException invalidMonth() {
      return ApiException.bad("请选择有效的事情发生月份");
    }
  }

  private static String scope(Long circleId, Long userId, Filter filter) {
    try {
      var value =
        userId + "|" + circleId + "|" + filter.month() + "|" + filter.search();
      return HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(
          value.getBytes(StandardCharsets.UTF_8)
        )
      );
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private record Cursor(LocalDateTime time, String id) {
    String encode(String scope) {
      return Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString(
          ("2|" + scope + "|" + time + "|" + id).getBytes(
            StandardCharsets.US_ASCII
          )
        );
    }

    static Cursor decode(String encoded, String scope, boolean allowLegacy) {
      if (!encoded.matches("[A-Za-z0-9_-]{1,256}")) throw invalidCursor();
      try {
        var value = new String(
          Base64.getUrlDecoder().decode(encoded),
          StandardCharsets.US_ASCII
        );
        var parts = value.split("\\|", -1);
        if (parts.length == 2 && !allowLegacy) throw invalidCursor();
        if (
          parts.length != 2 &&
          (parts.length != 4 ||
            !parts[0].equals("2") ||
            !parts[1].equals(scope))
        ) throw invalidCursor();
        var id = parts[parts.length - 1];
        if (!id.matches("[A-Za-z0-9_-]{1,36}")) throw invalidCursor();
        var time = LocalDateTime.parse(parts[parts.length - 2]);
        if (time.getYear() < 1 || time.getYear() > 9999) throw invalidCursor();
        return new Cursor(time, id);
      } catch (IllegalArgumentException | DateTimeException e) {
        throw invalidCursor();
      }
    }

    private static ApiException invalidCursor() {
      return ApiException.bad("相册分页游标无效，请重新打开相册");
    }
  }
}
