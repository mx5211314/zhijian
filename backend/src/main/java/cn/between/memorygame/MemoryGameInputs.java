package cn.between.memorygame;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

public final class MemoryGameInputs {
  private MemoryGameInputs() {}

  public record Item(
    @NotNull @Positive Long sourcePostId,
    @Size(max = 36) String mediaId,
    @NotBlank @Size(max = 500) String clue,
    @Size(max = 100) String target,
    @NotBlank @Size(max = 500) String answer,
    @NotNull @Size(max = 2000) String story,
    @Min(1) @Max(100) Integer previewPercent
  ) {}

  public record Create(
    @NotBlank @Pattern(regexp = "PHOTO_GUESS|STORY_MATCH") String kind,
    @NotBlank @Size(max = 100) String title,
    @NotBlank @Size(max = 2000) String prompt,
    @NotNull Instant revealAt,
    @NotEmpty @Size(max = 20) List<@Valid Item> items
  ) {}

  public record Update(
    @NotNull @PositiveOrZero Long revision,
    @NotBlank @Pattern(regexp = "PHOTO_GUESS|STORY_MATCH") String kind,
    @NotBlank @Size(max = 100) String title,
    @NotBlank @Size(max = 2000) String prompt,
    @NotNull Instant revealAt,
    @NotEmpty @Size(max = 20) List<@Valid Item> items
  ) {}

  public record Submission(
    @NotNull @PositiveOrZero Long revision,
    @NotNull @Size(max = 20) List<@Size(max = 500) String> answers
  ) {}

  public record Reveal(
    @NotNull @PositiveOrZero Long revision,
    @AssertTrue boolean confirmed
  ) {}
}
