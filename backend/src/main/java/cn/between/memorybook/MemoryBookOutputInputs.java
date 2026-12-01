package cn.between.memorybook;

import jakarta.validation.constraints.*;

public final class MemoryBookOutputInputs {
  private MemoryBookOutputInputs() {}
  public record Request(@NotNull @PositiveOrZero Long revision,
    @NotBlank @Pattern(regexp="BOOK|PHOTOS|IMAGES") String format,
    @Min(1) @Max(4) int photosPerPage, @Size(max=1024) String shareUrl, boolean confirmed) {}
  public record Qr(@NotNull @PositiveOrZero Long revision, @NotBlank @Size(max=1024) String shareUrl) {}
}
