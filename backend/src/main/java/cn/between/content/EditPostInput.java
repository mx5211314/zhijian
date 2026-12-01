package cn.between.content;

import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** 编辑不接收圈子、类型或可见性，避免改变已有共同内容的隐私边界。 */
public record EditPostInput(
  @NotNull @Min(0) Long revision,
  @NotNull @Size(max = 100) String title,
  @NotBlank @Size(max = 10000) String body,
  LocalDate occurredOn,
  @NotNull @Size(max = 50) String timeLabel,
  @NotNull @Size(max = 80) String location,
  @NotNull @Size(max = 2000) String linkUrl,
  @NotNull @Size(max = 6) List<@NotBlank @Size(max = 36) String> mediaIds,
  @Size(max = 20) List<@NotNull @Positive Long> mentionUserIds,
  @Size(max = 6) Map<@NotBlank @Size(max = 36) String, @NotNull @Size(max = 300) String> mediaCaptions
) {
  public EditPostInput(Long revision, String title, String body, LocalDate occurredOn,
      String timeLabel, String location, String linkUrl, List<String> mediaIds, List<Long> mentionUserIds) {
    this(revision, title, body, occurredOn, timeLabel, location, linkUrl, mediaIds, mentionUserIds, null);
  }
  public EditPostInput(Long revision, String title, String body, LocalDate occurredOn,
      String timeLabel, String location, String linkUrl, List<String> mediaIds) {
    this(revision, title, body, occurredOn, timeLabel, location, linkUrl, mediaIds, null);
  }
}
