package cn.between.announcement;

import jakarta.validation.constraints.*;
import java.time.*;
import java.util.List;

public final class AnnouncementContracts {

  private AnnouncementContracts() {}

  public record Content(
    @NotBlank @Size(max = 100) String title,
    @NotNull @Size(max = 240) String summary,
    @NotBlank @Size(max = 10000) String body,
    @NotBlank @Pattern(regexp = "UPDATE|NOTICE") String kind,
    @NotNull LocalDate occurredOn,
    boolean historical,
    @Positive Long helpArticleId
  ) {
    public Content(String title, String summary, String body, String kind, LocalDate occurredOn, boolean historical) {
      this(title, summary, body, kind, occurredOn, historical, null);
    }
  }

  public record Create(
    @jakarta.validation.Valid @NotNull Content content,
    @NotBlank
    @Pattern(
      regexp = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    )
    String requestKey
  ) {}

  public record HistoricalEntry(
    @NotBlank @Pattern(regexp = "[a-z0-9-]{3,100}") String sourceKey,
    @jakarta.validation.Valid @NotNull Content content
  ) {}

  public record HistoricalImport(
    @NotNull
    @Size(max = 30)
    List<@jakarta.validation.Valid HistoricalEntry> items
  ) {}

  public record ImportResult(int imported, int skipped, List<Long> ids) {}

  public record Edit(
    @jakarta.validation.Valid @NotNull Content content,
    @NotNull @PositiveOrZero Long revision
  ) {}

  public record Revision(@NotNull @PositiveOrZero Long revision) {}

  public record ReadItem(
    @NotNull @Positive Long id,
    @NotNull @PositiveOrZero Long revision
  ) {}

  public record ReadBatch(
    @NotNull @Size(max = 80) List<@jakarta.validation.Valid ReadItem> items
  ) {}

  public record ReadResult(List<Long> markedIds) {}

  public record PublicView(
    Long id,
    String title,
    String summary,
    String body,
    String kind,
    LocalDate occurredOn,
    OffsetDateTime publishedAt,
    OffsetDateTime updatedAt,
    Long revision,
    boolean historical,
    boolean read,
    boolean requiresAttention,
    cn.between.help.HelpContracts.Link helpArticle
  ) {}

  public record AdminView(
    Long id,
    String title,
    String summary,
    String body,
    String kind,
    String status,
    LocalDate occurredOn,
    OffsetDateTime publishedAt,
    OffsetDateTime updatedAt,
    Long revision,
    boolean historical,
    String sourceKey,
    Long helpArticleId
  ) {}

  public record PublicPage(List<PublicView> items, String nextCursor) {}

  public record AdminPage(List<AdminView> items, Long nextCursor) {}

  public record Summary(long unreadCount, List<PublicView> items) {}
}
