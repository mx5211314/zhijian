package cn.between.filelibrary;

import jakarta.validation.constraints.*;
import java.time.LocalDateTime;
import java.util.List;

public final class FileLibraryContracts {

  private FileLibraryContracts() {}

  public record Metadata(
    @NotBlank @Size(max = 120) String title,
    @NotBlank
    @Pattern(regexp = "ITINERARY|GUIDE|RECEIPT|REFERENCE")
    String category,
    @NotNull @Size(max = 2000) String description,
    @Positive Long postId,
    @Positive Long activityId,
    @NotNull @PositiveOrZero Long revision
  ) {}

  public record Reference(Long id, String title, String kind) {}

  public record ReferencePage(List<Reference> items, Long nextCursor) {}

  public record FileView(
    Long id,
    Long circleId,
    Long creatorId,
    String title,
    String category,
    String description,
    int currentVersion,
    long revision,
    String filename,
    long size,
    String contentType,
    LocalDateTime updatedAt,
    String note,
    Reference post,
    Reference activity,
    boolean canManage
  ) {}

  public record VersionView(
    int number,
    String filename,
    long size,
    String contentType,
    String note,
    LocalDateTime createdAt,
    Long uploaderId,
    String sha256
  ) {}

  public record FilePage(List<FileView> items, Long nextCursor) {}

  public record FileDetail(FileView file, List<VersionView> versions) {}
}
