package cn.between.relationship;

import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public final class RelationshipContracts {
  private RelationshipContracts() {}

  public record ArchiveInput(
    @NotBlank @Size(max = 80) String friendName,
    @Positive Long friendUserId,
    LocalDate firstMetOn,
    @NotNull @Size(max = 200) String firstMetPlace,
    @NotNull @Pattern(regexp = "PRIVATE|FRIEND") String meetingVisibility,
    @NotNull @PositiveOrZero Long revision
  ) {}

  public record EntryInput(
    @NotNull @Pattern(regexp = "EXPERIENCE|PREFERENCE") String kind,
    @NotNull @Size(max = 40) String category,
    @NotBlank @Size(max = 120) String title,
    @NotNull @Size(max = 3000) String body,
    LocalDate occurredOn,
    @NotNull @Size(max = 200) String location,
    @Positive Long postId,
    @NotNull @Pattern(regexp = "PRIVATE|FRIEND") String visibility,
    @NotNull @PositiveOrZero Long revision
  ) {}

  public record Person(Long id, String displayName) {}
  public record ArchiveSummary(Long id, String friendName, Long friendUserId,
    LocalDate firstMetOn, String firstMetPlace, String meetingVisibility, Long revision, LocalDateTime updatedAt) {}
  public record EntryView(Long id, String kind, String category, String title, String body,
    LocalDate occurredOn, String location, Long postId, String postTitle, String visibility, Long revision) {}
  public record ArchiveView(Long id, String friendName, Long friendUserId, String linkedFriendName,
    boolean canShare, LocalDate firstMetOn, String firstMetPlace, String meetingVisibility,
    Long revision, LocalDateTime updatedAt, List<EntryView> entries) {}
  /** 朋友投影没有本人的私人称呼、未授权字段、总条目数量或编辑修订号。 */
  public record SharedEntry(Long id, String kind, String category, String title, String body,
    LocalDate occurredOn, String location, Long postId, String postTitle) {}
  public record ReceivedSummary(Long id, String ownerName) {}
  public record ReceivedView(Long id, String ownerName, LocalDate firstMetOn, String firstMetPlace,
    List<SharedEntry> entries) {}
  public record SharedRecord(Long id, String title, String excerpt, LocalDate occurredOn,
    String location, String kind) {}
  public record MemoryItem(String key, String source, String title, String body,
    LocalDate occurredOn, String location, Long postId) {}
  public record MemoryList(List<MemoryItem> items, boolean hasMoreEntries, String nextRecordsCursor) {}
}
