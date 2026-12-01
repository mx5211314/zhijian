package cn.between.operations;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;

public final class OperationsContracts {

  private OperationsContracts() {}

  public enum Mode {
    READ_ONLY,
    PAUSE_UPLOADS,
    UNAVAILABLE,
  }

  public record Maintenance(
    boolean enabled,
    Mode mode,
    String message,
    int retentionDays,
    long revision,
    Instant updatedAt
  ) {}

  public record MaintenanceInput(
    @NotNull Boolean enabled,
    @NotNull Mode mode,
    @NotBlank @Size(max = 500) String message,
    @Min(1) @Max(365) int retentionDays,
    @PositiveOrZero long revision
  ) {}

  public record Confirm(
    @AssertTrue(message = "请确认本次操作") boolean confirmed
  ) {}

  public record Storage(
    long imageBytes,
    long imageCount,
    long attachmentBytes,
    long attachmentCount,
    long otherBytes,
    long usedBytes,
    long remainingBytes,
    long capacityBytes,
    String capacitySource,
    Instant measuredAt
  ) {}

  public record Backup(
    String id,
    String status,
    String verification,
    long bytes,
    int tableCount,
    long rowCount,
    long fileCount,
    Instant createdAt,
    Instant completedAt,
    Instant expiresAt,
    Instant verifiedAt,
    String result
  ) {}

  public record Drill(
    String id,
    String backupId,
    String status,
    int tableCount,
    long rowCount,
    long fileCount,
    Instant createdAt,
    Instant completedAt,
    Instant expiresAt,
    String result
  ) {}

  public record Fault(
    long id,
    String category,
    String code,
    String route,
    String requestId,
    Instant createdAt
  ) {}

  public record FaultSummary(long api, long upload, long mail, Instant since) {}

  public record Audit(
    long id,
    long actorId,
    Long announcementId,
    String targetId,
    String action,
    Instant createdAt
  ) {}

  public record Page<T>(List<T> items, Long nextCursor) {}

  public record Overview(
    Storage storage,
    Maintenance maintenance,
    List<Backup> backups,
    List<Drill> drills,
    FaultSummary faults,
    boolean busy
  ) {}
}
