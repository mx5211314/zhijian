package cn.between.media;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.CirclePhoto;
import cn.between.common.Views.CirclePhotoPage;
import cn.between.common.Views.PhotoUploader;
import cn.between.persistence.MediaAssetMapper;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeParseException;
import java.util.Base64;
import org.springframework.stereotype.Service;

@Service
public class CirclePhotoService {

  private static final int PAGE_SIZE = 24;
  private final MediaAssetMapper assets;
  private final AccessPolicy access;

  public CirclePhotoService(MediaAssetMapper assets, AccessPolicy access) {
    this.assets = assets;
    this.access = access;
  }

  public CirclePhotoPage list(Long circleId, Long userId, String cursor) {
    access.requireCircle(circleId, userId);
    var boundary = cursor == null ? null : Cursor.decode(cursor);
    var rows = assets.circleAlbum(
      circleId,
      userId,
      boundary == null ? null : boundary.time(),
      boundary == null ? null : boundary.id(),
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
          row.createdAt()
        )
      )
      .toList();
    // 保留时间和 ID，不依赖边界照片下一次查询时仍然存在。
    String nextCursor = null;
    if (rows.size() > PAGE_SIZE) {
      var last = rows.get(PAGE_SIZE - 1);
      nextCursor = new Cursor(last.createdAt(), last.id()).encode();
    }
    return new CirclePhotoPage(items, nextCursor);
  }

  private record Cursor(LocalDateTime time, String id) {
    String encode() {
      return Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString((time + "|" + id).getBytes(StandardCharsets.US_ASCII));
    }

    static Cursor decode(String encoded) {
      if (!encoded.matches("[A-Za-z0-9_-]{1,128}")) throw invalidCursor();
      try {
        var value = new String(
          Base64.getUrlDecoder().decode(encoded),
          StandardCharsets.US_ASCII
        );
        int separator = value.indexOf('|');
        if (separator < 0) throw invalidCursor();
        var id = value.substring(separator + 1);
        if (!id.matches("[A-Za-z0-9_-]{1,36}")) throw invalidCursor();
        var time = LocalDateTime.parse(value.substring(0, separator));
        if (time.getYear() < 1 || time.getYear() > 9999) throw invalidCursor();
        return new Cursor(time, id);
      } catch (IllegalArgumentException | DateTimeParseException e) {
        throw invalidCursor();
      }
    }

    private static ApiException invalidCursor() {
      return ApiException.bad("相册分页游标无效，请重新打开相册");
    }
  }
}
