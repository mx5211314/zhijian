package cn.between.welcome;

import cn.between.common.Views.UserView;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.LocalDateTime;
import java.util.List;

public final class WelcomeContracts {
  private WelcomeContracts() {}

  public record FeatureInput(@NotNull @Positive Long postId, @NotNull @Size(max = 200) String note) {}
  public record UpdateWelcome(
      @NotBlank @Size(max = 80) String title,
      @NotNull @Size(max = 3000) String introduction,
      @NotNull @Size(max = 1500) String relationships,
      @NotNull @Size(max = 3000) String conventions,
      @NotNull @Size(max = 8) List<@NotNull @Valid FeatureInput> featured,
      @NotNull @PositiveOrZero Long revision) {}
  public record UpdateIntroduction(
      @NotBlank @Size(max = 40) String name,
      @NotNull @Size(max = 150) String relationship,
      @NotNull @Size(max = 600) String about,
      @NotNull @Size(max = 200) String interests,
      @NotNull @AssertTrue(message = "请确认愿意将介绍展示给圈内成员") Boolean consent,
      @NotNull @PositiveOrZero Long revision) {}
  public record FeatureView(Long postId, String title, String excerpt, String note, boolean available) {}
  public record CandidatePage(List<FeatureView> items, Long nextCursor) {}
  public record IntroductionView(Long id, UserView user, String name, String relationship, String about,
      String interests, Long revision, LocalDateTime updatedAt) {}
  public record IntroductionPage(List<IntroductionView> items, Long nextCursor) {}
  public record MyIntroduction(IntroductionView card, Long revision) {}
  public record WelcomeView(Long circleId, String circleName, String circleDescription, String status,
      boolean canManage, String title, String introduction, String relationships, String conventions,
      Long revision, List<FeatureView> featured, IntroductionView myIntroduction, Long introductionRevision) {}
}
