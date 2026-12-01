package cn.between.occasion;

import cn.between.common.Views.*;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.List;

public final class OccasionContracts {
  private OccasionContracts() {}
  public record Reminder(boolean enabled, int minutesBefore) {}
  public record ReminderInput(@NotNull Boolean enabled, @NotNull Integer minutesBefore) {}
  public record Create(@NotBlank @Size(max=80) String title, @NotNull @Size(max=2000) String description,
    @NotNull LocalDate occurredOn, @NotBlank @Pattern(regexp="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}") String requestKey) {}
  public record Edit(@NotBlank @Size(max=80) String title, @NotNull @Size(max=2000) String description,
    @NotNull LocalDate occurredOn, @NotNull @PositiveOrZero Long revision) {}
  public record AnniversaryView(Long id, Long circleId, UserView creator, String title, String description,
    LocalDate occurredOn, LocalDate nextDate, long daysUntil, int years, Long revision, boolean canManage, Reminder reminder) {}
  public record MemoryPage(List<PostView> items, Long nextCursor) {}
  public record Notice(Long id, Long circleId, Long activityId, Long anniversaryId, String title,
    String body, String kind, boolean read, OffsetDateTime createdAt) {}
  public record ReadInput(@NotNull @Size(max=80) List<@NotNull @Positive Long> ids) {}
}
