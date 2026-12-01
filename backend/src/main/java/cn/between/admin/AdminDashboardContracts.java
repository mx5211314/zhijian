package cn.between.admin;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public final class AdminDashboardContracts {

  private AdminDashboardContracts() {}

  public record Overview(
    long accounts,
    long circles,
    long activeCircles,
    long archivedCircles,
    long pendingRequests,
    long publishedAnnouncements,
    long draftAnnouncements,
    long withdrawnAnnouncements,
    Instant measuredAt
  ) {}

  public record Publication(
    long id,
    long actorId,
    String actorName,
    Long announcementId,
    String title,
    String currentStatus,
    LocalDate occurredOn,
    boolean historical,
    String action,
    Instant createdAt
  ) {}

  public record Audit(
    long id,
    long actorId,
    String actorName,
    Long announcementId,
    String targetId,
    String action,
    Instant createdAt
  ) {}

  public record Page<T>(List<T> items, Long nextCursor) {}
}
