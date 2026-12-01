package cn.between.ledger;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.List;

public final class LedgerContracts {
  private LedgerContracts() {}
  public record Create(@NotBlank @Size(max=80) String title, @Size(max=500) String description,
      @NotNull @Size(min=1,max=50) List<@NotNull Long> participantIds, @NotBlank String requestKey) {}
  public record ShareInput(@NotNull Long userId, @JsonDeserialize(using=LedgerAmountDeserializer.class) String amount) {}
  public record ExpenseInput(@NotBlank @Size(max=100) String purpose,
      @NotBlank @JsonDeserialize(using=LedgerAmountDeserializer.class) String amount, @NotNull Long payerId,
      @NotNull LocalDate occurredOn, @NotBlank String splitMode,
      @NotNull @Size(min=1,max=50) List<@NotNull @Valid ShareInput> shares, @NotNull @PositiveOrZero Long revision, String requestKey) {}
  public record Reason(@NotNull @PositiveOrZero Long revision, @NotBlank @Size(max=300) String reason) {}
  public record Settle(@NotNull Long fromUserId, @NotNull Long toUserId,
      @NotBlank @JsonDeserialize(using=LedgerAmountDeserializer.class) String amount, @Size(max=300) String note,
      boolean confirmed, @NotNull @PositiveOrZero Long revision, @NotBlank String requestKey) {}
  public record Participant(Long userId, String displayName, boolean active) {}
  public record Share(Long userId, String amount) {}
  public record Expense(Long id, String purpose, String amount, Long payerId, Long recordedBy, LocalDate occurredOn,
      String splitMode, List<Share> shares, OffsetDateTime createdAt, OffsetDateTime updatedAt,
      Long voidedBy, OffsetDateTime voidedAt, String voidReason, boolean canManage) {}
  public record Balance(Long userId, String owed, String paid, String sent, String received, String net) {}
  public record Transfer(Long fromUserId, Long toUserId, String amount, boolean canConfirm) {}
  public record Settlement(Long id, Long fromUserId, Long toUserId, String amount, String note, Long confirmedBy,
      OffsetDateTime confirmedAt, Long reversedBy, OffsetDateTime reversedAt, String reverseReason, boolean canReverse) {}
  public record Summary(Long id, Long circleId, String title, String description, String total, int expenseCount,
      int participantCount, String myNet, boolean settled, OffsetDateTime updatedAt) {}
  public record Page(List<Summary> items, Long nextCursor) {}
  public record Detail(Long id, Long circleId, Long creatorId, String title, String description, Long revision,
      boolean canWrite, boolean expensesLocked, List<Participant> participants, List<Expense> expenses, String total,
      List<Balance> balances, List<Transfer> transfers, List<Settlement> settlements, OffsetDateTime createdAt) {}
}
