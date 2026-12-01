package cn.between.mood;

import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class MoodJournalContracts {

  private MoodJournalContracts() {}

  public record JournalInput(
    @NotNull LocalDate entryDate,
    @NotBlank @Pattern(regexp = "HAPPY|CALM|GRATEFUL|EXCITED|TIRED|ANXIOUS|SAD|ANGRY|LONELY|CONFUSED") String mood,
    @NotNull @Size(max = 2000) String reason,
    @NotNull @Size(max = 300) String activity,
    @NotNull @Size(max = 200) String song,
    @NotNull @Size(max = 200) String book,
    @Positive Long storyPostId,
    @NotNull @PositiveOrZero Long revision
  ) {}

  public record ShareInput(
    boolean includeReason,
    boolean includeActivity,
    boolean includeSong,
    boolean includeBook
  ) {}

  public record ShareSettings(
    Long circleId,
    boolean includeReason,
    boolean includeActivity,
    boolean includeSong,
    boolean includeBook
  ) {}

  /** 作者本人专用完整投影，包含该作者自己设定的圈子授权。 */
  public record JournalView(
    Long id, LocalDate entryDate, String mood, String reason, String activity,
    String song, String book, Long storyPostId, String storyTitle, Long revision,
    LocalDateTime createdAt, LocalDateTime updatedAt, List<ShareSettings> shares
  ) {}

  /** 圈友视图不含手记编号、故事关联和未授权字段。 */
  public record CircleJournalView(
    LocalDate entryDate, String mood, String reason, String activity,
    String song, String book, String authorName
  ) {}
}
