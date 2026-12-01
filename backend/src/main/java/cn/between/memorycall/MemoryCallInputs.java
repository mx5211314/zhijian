package cn.between.memorycall;

import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;

public final class MemoryCallInputs {

  private MemoryCallInputs() {}

  public record Create(
    @NotBlank @Size(max = 100) String title,
    @NotBlank @Size(max = 2000) String prompt,
    @NotNull Instant deadline,
    @NotBlank @Pattern(regexp = "IMMEDIATE|SEALED") String revealMode
  ) {}

  public record Edit(
    @NotNull @Min(0) Long revision,
    @NotBlank @Size(max = 100) String title,
    @NotBlank @Size(max = 2000) String prompt,
    @NotNull Instant deadline,
    @NotBlank @Pattern(regexp = "IMMEDIATE|SEALED") String revealMode
  ) {}

  public record Submission(
    @NotNull @Min(0) Long revision,
    @NotBlank @Size(max = 5000) String body,
    @NotNull @Size(max = 3) List<@NotBlank @Size(max = 36) String> mediaIds
  ) {}

  public record Version(@NotNull @Min(0) Long revision) {}

  public record Reveal(
    @NotNull @Min(0) Long revision,
    @NotEmpty @Size(max = 50) List<@NotNull @Positive Long> submissionIds,
    @AssertTrue(message = "请先预览并确认要揭晓的投稿") boolean confirmed
  ) {}
}
