package cn.between.poll;

import cn.between.common.Views.UserView;
import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;
import java.util.List;

public final class PollContracts {
  private PollContracts() {}
  public record Create(
    @NotBlank @Size(max = 100) String question,
    @NotNull @Size(min = 2, max = 10) List<@NotBlank @Size(max = 100) String> options,
    boolean multiple, @NotNull OffsetDateTime closesAt, boolean allowChange,
    @NotBlank @Pattern(regexp = "ALWAYS|AFTER_VOTE|AFTER_CLOSE") String resultsVisibility,
    @NotBlank @Pattern(regexp = "[0-9a-fA-F-]{36}") String requestKey
  ) {}
  public record Vote(@NotNull @Size(min = 1, max = 10) List<@NotNull @Positive Long> optionIds,
    @NotNull @Min(0) Long revision) {}
  public record Option(Long id, String label, Long voteCount) {}
  public record PollView(Long id, Long circleId, UserView creator, String question,
    boolean multiple, OffsetDateTime closesAt, boolean allowChange, String resultsVisibility,
    boolean closed, boolean resultsVisible, List<Option> options, Long participantCount,
    List<Long> myOptionIds, Long ballotRevision, boolean canVote) {}
  public record Page(List<PollView> items, Long nextCursor) {}
}
