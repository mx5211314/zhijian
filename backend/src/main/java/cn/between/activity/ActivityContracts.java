package cn.between.activity;

import cn.between.common.Views.UserView;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.List;

public final class ActivityContracts {

  private ActivityContracts() {}

  public record Create(
    @NotBlank(message = "给这次见面起个名字吧") @Size(max = 80) String title,
    @NotNull @Size(max = 2000) String description,
    @NotNull OffsetDateTime startsAt,
    @NotNull OffsetDateTime endsAt,
    @NotNull @Size(max = 80) String location,
    @NotBlank
    @Pattern(
      regexp = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    )
    String requestKey,
    OffsetDateTime registrationDeadline
  ) {
    public Create(String title,String description,OffsetDateTime startsAt,OffsetDateTime endsAt,String location,String requestKey) {
      this(title,description,startsAt,endsAt,location,requestKey,null);
    }
  }

  public record Edit(
    @NotBlank @Size(max = 80) String title,
    @NotNull @Size(max = 2000) String description,
    @NotNull OffsetDateTime startsAt,
    @NotNull OffsetDateTime endsAt,
    @NotNull @Size(max = 80) String location,
    @NotNull @PositiveOrZero Long revision,
    OffsetDateTime registrationDeadline
  ) {
    public Edit(String title,String description,OffsetDateTime startsAt,OffsetDateTime endsAt,String location,Long revision) {
      this(title,description,startsAt,endsAt,location,revision,null);
    }
  }

  public record Revision(@NotNull @PositiveOrZero Long revision) {}

  public record Cancel(
    @NotNull @PositiveOrZero Long revision,
    @NotNull @Size(max = 300) String reason
  ) {}

  public record Response(
    @NotBlank @Pattern(regexp = "GOING|TENTATIVE|DECLINED") String response
  ) {}

  public record ActivityView(
    Long id,
    Long circleId,
    UserView creator,
    String title,
    String description,
    OffsetDateTime startsAt,
    OffsetDateTime endsAt,
    String location,
    String status,
    String phase,
    Long revision,
    String cancelReason,
    String myResponse,
    long goingCount,
    long tentativeCount,
    long declinedCount,
    boolean canEdit,
    boolean canCancel,
    boolean canComplete,
    boolean canRespond,
    boolean canWriteMemory,
    OffsetDateTime registrationDeadline,
    boolean registrationClosed,
    boolean canWithdraw,
    cn.between.occasion.OccasionContracts.Reminder reminder
  ) {}

  public record ActivityPage(
    List<ActivityView> items,
    String nextCursor,
    OffsetDateTime now
  ) {}

  public record Participant(UserView user, String response) {}

  public record ParticipantPage(List<Participant> items, Long nextCursor) {}

  public record MemoryTemplate(
    Long circleId,
    String title,
    LocalDate occurredOn,
    String location
  ) {}
}
