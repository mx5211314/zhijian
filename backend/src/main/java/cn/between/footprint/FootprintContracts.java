package cn.between.footprint;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public final class FootprintContracts {
  private FootprintContracts() {}
  public record Content(
    @NotBlank @Size(max=100) String title, @NotNull @Size(max=2000) String story,
    @NotBlank @Size(max=120) String label, @NotBlank @Pattern(regexp="CITY|AREA|PLACE") String precision,
    @NotNull @DecimalMin("-90") @DecimalMax("90") BigDecimal latitude,
    @NotNull @DecimalMin("-180") @DecimalMax("180") BigDecimal longitude,
    LocalDate occurredOn, @Positive Long postId, @Positive Long activityId
  ) {}
  public record Create(@NotNull @Valid Content content, @NotBlank String requestKey) {}
  public record Edit(@NotNull @Valid Content content, @NotNull @PositiveOrZero Long revision) {}
  public record Reference(Long id, String title, String kind) {}
  public record ReferencePage(List<Reference> items, Long nextCursor) {}
  public record FootprintView(Long id, Long circleId, Long creatorId, String title, String story,
    String label, String precision, BigDecimal latitude, BigDecimal longitude, LocalDate occurredOn,
    Reference post, Reference activity, Long revision, boolean canManage) {}
  public record FootprintPage(List<FootprintView> items, int limit) {}
  public record RouteContent(@NotBlank @Size(max=100) String title, @NotNull @Size(max=2000) String description,
    @NotNull @Size(min=2,max=50) List<@NotNull @Positive Long> footprintIds) {}
  public record CreateRoute(@NotNull @Valid RouteContent content, @NotBlank String requestKey) {}
  public record EditRoute(@NotNull @Valid RouteContent content, @NotNull @PositiveOrZero Long revision) {}
  public record RouteView(Long id, Long circleId, String title, String description, List<FootprintView> stops,
    Long revision, boolean canManage) {}
}
