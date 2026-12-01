package cn.between.help;

import jakarta.validation.constraints.*;
import java.time.OffsetDateTime;

public final class HelpContracts {
  private HelpContracts() {}

  public record Input(
    @NotBlank @Pattern(regexp = "[a-z0-9]+(?:-[a-z0-9]+)*") @Size(max = 80) String slug,
    @NotBlank @Size(max = 100) String title,
    @NotBlank @Size(max = 240) String summary,
    @NotBlank @Size(max = 20000) String body,
    String kind, String category, String status, Long revision
  ) {}

  public record Summary(Long id, String slug, String title, String summary, String kind,
    String category, OffsetDateTime updatedAt) {}

  public record Detail(Long id, String slug, String title, String summary, String kind,
    String category, String body, OffsetDateTime updatedAt) {}

  public record Managed(Long id, String slug, String title, String summary, String kind,
    String category, String body, String status, Long revision, OffsetDateTime updatedAt) {}

  public record Link(Long id, String slug, String title) {}
}
