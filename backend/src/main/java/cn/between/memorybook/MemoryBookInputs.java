package cn.between.memorybook;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.util.List;

public final class MemoryBookInputs {
  private MemoryBookInputs() {}
  public record Create(@NotBlank @Pattern(regexp = "MONTHLY|YEARLY|TOPIC") String kind, Long circleId,
    LocalDate from, LocalDate to, @NotBlank @Size(max = 100) String title, boolean generate) {}
  public record Entry(@NotNull Long id, @NotNull @Size(max = 100) String title,
    @NotNull @Size(max = 10000) String body, @NotNull @Size(max = 100) String chapter,
    @NotNull @Size(max = 6) List<@NotBlank @Size(max = 36) String> mediaIds) {}
  public record Edit(@NotNull @PositiveOrZero Long revision, @NotBlank @Size(max = 100) String title,
    @NotNull @Size(max = 2000) String description, @Size(max = 36) String coverMediaId,
    @NotNull @Size(max = 100) List<@NotNull @Valid Entry> entries,
    @Size(max = 30) List<@NotBlank @Size(max = 40) String> participants,
    @Pattern(regexp = "FOREST|PAPER|OCEAN") String coverTheme) {
    public Edit(Long revision, String title, String description, String coverMediaId, List<Entry> entries) {
      this(revision, title, description, coverMediaId, entries, null, null);
    }
  }
  public record Source(@NotNull @PositiveOrZero Long revision, @NotNull Long postId, @NotNull @PositiveOrZero Long sourceRevision) {}
  public record Submission(@NotNull Long postId, @NotNull @PositiveOrZero Long sourceRevision, boolean outputAllowed) {
    public Submission(Long postId, Long sourceRevision) { this(postId, sourceRevision, false); }
  }
  public record Confirm(@NotNull @PositiveOrZero Long revision, @AssertTrue boolean confirmed, boolean share) {}
  public record Invitation(@NotNull @PositiveOrZero Long revision, @NotNull Long userId) {}
  public record Decision(@NotNull @PositiveOrZero Long revision, boolean accept) {}
  public record Consent(@NotNull @PositiveOrZero Long revision, boolean allowed) {}
  public record Export(Long circleId, LocalDate from, LocalDate to, boolean includeUndated,
    boolean includeAuthorizedContributions, @AssertTrue boolean confirmed) {}
}
