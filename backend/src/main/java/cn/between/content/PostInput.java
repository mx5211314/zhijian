package cn.between.content;

import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public record PostInput(
  @NotBlank String kind,
  @NotBlank String visibility,
  Long circleId,
  @NotNull @Size(max = 100, message = "标题最多 100 个字符") String title,
  @NotBlank(message = "写下一点内容吧")
  @Size(max = 10000, message = "正文最多 10000 个字符")
  String body,
  LocalDate occurredOn,
  @NotNull @Size(max = 50) String timeLabel,
  @NotNull @Size(max = 80) String location,
  @NotNull @Size(max = 2000) String linkUrl,
  @NotNull @Size(max = 6) List<@NotBlank @Size(max = 36) String> mediaIds,
  @Size(max = 20) List<@NotNull @Positive Long> mentionUserIds,
  @Size(max = 6) Map<@NotBlank @Size(max = 36) String, @NotNull @Size(max = 300) String> mediaCaptions
) {
  public PostInput(String kind, String visibility, Long circleId, String title, String body,
      LocalDate occurredOn, String timeLabel, String location, String linkUrl, List<String> mediaIds, List<Long> mentionUserIds) {
    this(kind, visibility, circleId, title, body, occurredOn, timeLabel, location, linkUrl, mediaIds, mentionUserIds, null);
  }
  public PostInput(String kind, String visibility, Long circleId, String title, String body,
      LocalDate occurredOn, String timeLabel, String location, String linkUrl, List<String> mediaIds) {
    this(kind, visibility, circleId, title, body, occurredOn, timeLabel, location, linkUrl, mediaIds, List.of());
  }
}
