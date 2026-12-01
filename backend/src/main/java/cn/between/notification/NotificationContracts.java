package cn.between.notification;

import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;
import java.util.List;

public final class NotificationContracts {
  private NotificationContracts() {}

  public record Preferences(
    @NotNull Boolean commentEnabled, @NotNull Boolean replyEnabled,
    @NotNull Boolean mentionEnabled, @NotNull Boolean contributionEnabled,
    @NotNull Boolean activityEnabled, @NotNull Boolean anniversaryEnabled,
    @NotNull Boolean inAppEnabled, @NotNull Boolean emailEnabled,
    @NotNull Boolean announcementInApp, @NotNull Boolean announcementEmail,
    @NotNull Boolean quietEnabled, @NotBlank @Size(max = 5) String quietStart,
    @NotBlank @Size(max = 5) String quietEnd, @NotBlank @Size(max = 60) String timeZone,
    @NotNull Integer repeatMinutes, @NotNull @PositiveOrZero Long revision
  ) {}

  public record MutedCircle(Long circleId, String circleName, boolean muted, OffsetDateTime mutedUntil) {}
  public record PreferenceView(Preferences settings, boolean emailAvailable, boolean emailVerified, List<MutedCircle> circles) {}
  public record Mute(@NotNull Integer durationMinutes) {}
  public record Attention(List<Long> responseIds, List<Long> occasionIds, long announcementCount) {}
}
