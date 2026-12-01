package cn.between.homepage;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public final class HomepageContracts {
  private HomepageContracts() {}

  public record Preferences(
    List<Long> favoriteCircleIds,
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.ALWAYS) Long circleId,
    @NotNull String kind,
    @NotNull String density
  ) {}

  public record UpdatePreferences(
    @Size(max = 100) List<@NotNull Long> favoriteCircleIds,
    Long circleId,
    @NotNull String kind,
    @NotNull String density
  ) {}

  public record RecentPost(Long postId, String title, String snippet, String circleName, String kind) {}
}
