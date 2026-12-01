package cn.between.checklist;

import cn.between.common.Views.UserView;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.*;

public final class ChecklistContracts {
  private ChecklistContracts() {}
  public record CreateList(
    @NotBlank @Size(max = 80) String title,
    @NotNull @Size(max = 1000) String description,
    @NotBlank @Pattern(regexp = "WISH|PREPARATION") String category,
    @NotBlank @Pattern(regexp = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}") String requestKey
  ) {}
  public record EditList(
    @NotBlank @Size(max = 80) String title, @NotNull @Size(max = 1000) String description,
    @NotBlank @Pattern(regexp = "WISH|PREPARATION") String category, @NotNull @PositiveOrZero Long revision
  ) {}
  public record CreateItem(
    @NotBlank @Size(max = 100) String title, @NotNull @Size(max = 2000) String note, LocalDate dueOn,
    @NotBlank @Pattern(regexp = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}") String requestKey
  ) {}
  public record EditItem(
    @NotBlank @Size(max = 100) String title, @NotNull @Size(max = 2000) String note, LocalDate dueOn,
    @NotNull @PositiveOrZero Long revision
  ) {}
  public record Claim(@NotNull Boolean claimed, @NotNull @PositiveOrZero Long revision) {}
  public record Completion(@NotNull Boolean completed, @NotNull @PositiveOrZero Long revision) {}
  public record MemoryInput(
    @NotNull @PositiveOrZero Long revision, @NotBlank @Size(max = 100) String title,
    @NotBlank @Size(max = 10000) String body, @NotNull LocalDate occurredOn,
    @NotNull @Size(max = 80) String location,
    @NotNull @Size(max = 6) List<@NotBlank @Size(max = 36) String> mediaIds,
    @Size(max = 6) Map<@NotBlank @Size(max = 36) String, @NotNull @Size(max = 300) String> mediaCaptions
  ) {}
  public record ListView(Long id, Long circleId, UserView creator, String title, String description, String category,
    Long revision, long totalCount, long completedCount, boolean canManage, boolean canWrite) {}
  public record ItemView(Long id, Long listId, UserView creator, String title, String note, LocalDate dueOn,
    String status, UserView assignee, boolean assignedToMe, OffsetDateTime completedAt, Long revision,
    Long memoryPostId, boolean claimed, boolean canEdit, boolean canClaim, boolean canRelease,
    boolean canComplete, boolean canReopen, boolean canWriteMemory) {}
  public record ListPage(List<ListView> items, Long nextCursor) {}
  public record Detail(ListView list, List<ItemView> items, Long nextCursor) {}
  public record MemoryResult(ItemView item, Long postId) {}
}
