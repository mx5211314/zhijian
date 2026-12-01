package cn.between.capsule;

import cn.between.common.Views.MediaView;
import cn.between.common.Views.UserView;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.List;

public final class CapsuleContracts {
  private CapsuleContracts() {}

  public record Create(
    @NotBlank @Pattern(regexp="SELF|FRIENDS|GROUP") String mode, Long circleId,
    @NotNull @Size(max=20) List<@NotNull @Positive Long> recipientIds,
    @NotBlank @Size(max=80) String title, @NotNull LocalDate opensOn,
    @NotNull @Size(max=10000) String body,
    @NotNull @Size(max=6) List<@NotBlank @Size(max=36) String> mediaIds,
    @NotBlank @Size(max=36) String requestKey
  ) {}
  public record Seal(
    @NotNull @Size(max=10000) String body,
    @NotNull @Size(max=6) List<@NotBlank @Size(max=36) String> mediaIds,
    @NotBlank @Size(max=36) String requestKey
  ) {}
  public record Participant(UserView user, boolean canWrite, boolean sealed, boolean active) {}
  public record Entry(Long id, UserView author, String body, OffsetDateTime sealedAt, List<MediaView> images) {}
  public record Capsule(
    Long id, Long circleId, String circleName, String mode, String title, UserView creator,
    LocalDate opensOn, OffsetDateTime opensAt, OffsetDateTime createdAt,
    boolean opened, boolean canContribute, boolean mySealed, int sealedCount,
    List<Participant> participants, List<Entry> entries
  ) {}
  public record Page(List<Capsule> items, Long nextCursor) {}
  public record Notice(Long id, Long capsuleId, String title, String kind, LocalDate opensOn, boolean read, OffsetDateTime createdAt) {}
  public record Read(@NotNull @Size(max=80) List<@NotNull @Positive Long> ids) {}
}
