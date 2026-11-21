package cn.between.content;

import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.util.List;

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
  @NotNull @Size(max = 6) List<@NotBlank @Size(max = 36) String> mediaIds
) {}
