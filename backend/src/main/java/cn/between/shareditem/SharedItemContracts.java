package cn.between.shareditem;

import jakarta.validation.constraints.*;
import java.time.*;
import java.util.List;

public final class SharedItemContracts {
  private SharedItemContracts() {}
  public record Person(Long id, String displayName) {}
  public record Photo(String id, String url, int width, int height) {}
  public record Registration(@NotBlank @Size(max=80) String name, @NotNull @Size(max=2000) String description,
    @NotNull @Positive Long custodianId, @NotBlank @Size(max=36) String requestKey) {}
  public record Edit(@NotBlank @Size(max=80) String name, @NotNull @Size(max=2000) String description,
    @NotNull @Positive Long custodianId, @NotNull @PositiveOrZero Long revision, boolean replacePhotos) {}
  public record Application(@NotNull LocalDate startsOn, @NotNull LocalDate dueOn,
    @NotNull @Size(max=1000) String note, @NotBlank @Size(max=36) String requestKey) {}
  public record Decision(@NotNull Boolean approved, @NotNull @PositiveOrZero Long revision) {}
  public record Version(@NotNull @PositiveOrZero Long revision) {}
  public record Handover(@NotBlank @Pattern(regexp="OUT|RETURN") String kind, @NotBlank @Size(max=1000) String note,
    @NotNull @PositiveOrZero Long revision, @NotBlank @Size(max=36) String requestKey) {}
  public record Extension(@NotNull LocalDate dueOn, @NotBlank @Size(max=1000) String note,
    @NotNull @PositiveOrZero Long revision) {}
  public record ItemView(Long id, Long circleId, String name, String description, Person owner, Person custodian,
    String status, Long revision, List<Photo> photos, boolean canManage, boolean canApply, boolean writable) {}
  public record LoanView(Long id, Person borrower, LocalDate startsOn, LocalDate dueOn, String note, String status,
    Long revision, boolean overdue, boolean canDecide, boolean canCancel, boolean canHandover, boolean canReturn, boolean canExtend) {}
  public record HandoverView(Long id, Long loanId, String kind, String note, Person actor,
    LocalDate previousDueOn, LocalDate dueOn, OffsetDateTime createdAt, List<Photo> photos) {}
  public record Detail(ItemView item, List<LoanView> loans, List<HandoverView> handovers) {}
  public record ItemPage(List<ItemView> items, Long nextCursor) {}
  public record NoticeView(Long id, Long circleId, Long itemId, String itemName, Long loanId,
    String kind, LocalDate dueOn, boolean read, OffsetDateTime createdAt) {}
}

