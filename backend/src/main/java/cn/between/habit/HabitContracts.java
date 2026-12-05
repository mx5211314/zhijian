package cn.between.habit;

import jakarta.validation.constraints.*;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class HabitContracts {
  private HabitContracts() {}

  public record TravelInput(
    @NotBlank @Size(max = 100) String title,
    @NotBlank @Size(max = 500) String prompt,
    @NotNull LocalDate startDate,
    @NotNull LocalDate endDate,
    @NotBlank @Pattern(regexp = "CIRCLE|SELF") String visibility
  ) {}
  public record EditInput(
    @NotNull @PositiveOrZero Long revision,
    @NotBlank @Size(max = 100) String title,
    @NotBlank @Size(max = 500) String prompt
  ) {}
  public record RevisionInput(@NotNull @PositiveOrZero Long revision) {}
  public record EntryInput(
    @NotNull @PositiveOrZero Long revision,
    @NotNull @Size(max = 500) String content,
    @NotBlank @Pattern(regexp = "CIRCLE|SELF") String visibility,
    @NotNull Boolean skipped
  ) {}
  @JsonInclude(JsonInclude.Include.ALWAYS)
  public record HabitView(Long id, Long circleId, String kind, String title, String prompt,
    String visibility, LocalDate startDate, LocalDate endDate, String status, Long revision,
    boolean canManage, boolean canWrite, LocalDateTime finishedAt) {}
  @JsonInclude(JsonInclude.Include.ALWAYS)
  public record EntryView(Long id, Long authorId, String authorName, LocalDate entryDate,
    String content, String visibility, boolean skipped, boolean mine, Long revision) {}
  @JsonInclude(JsonInclude.Include.ALWAYS)
  public record HabitPage(List<HabitView> items, Long nextCursor, LocalDate today) {}
  @JsonInclude(JsonInclude.Include.ALWAYS)
  public record WeeklyQuestion(Detail question) {}
  @JsonInclude(JsonInclude.Include.ALWAYS)
  public record Detail(HabitView habit, List<EntryView> myEntries, List<EntryView> entries,
    Long nextCursor, String sharedRecap, String personalRecap, LocalDate today) {}
}
