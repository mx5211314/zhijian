package cn.between.feedback;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;
import java.util.List;

public final class FeedbackContracts {

  private FeedbackContracts() {}

  public record Create(
    String category,
    @NotBlank @Size(max = 4000) String description,
    @Size(max = 240) String pagePath,
    @Size(max = 4_200_000) String screenshotDataUrl,
    @Size(max = 512) String browserInfo,
    @Size(max = 80) String errorCode,
    @Size(max = 80) String requestId
  ) {
    public Create(String category, String description, String pagePath, String screenshotDataUrl) {
      this(category, description, pagePath, screenshotDataUrl, null, null, null);
    }
  }

  public record MessageInput(@NotBlank @Size(max = 4000) String body) {}

  public record StatusInput(String status) {}

  public record Item(
    Long id,
    Long userId,
    String category,
    String description,
    String pagePath,
    String browserInfo,
    String errorCode,
    String requestId,
    boolean hasScreenshot,
    String status,
    LocalDateTime createdAt,
    LocalDateTime updatedAt
  ) {}

  public record Message(
    Long id,
    String authorRole,
    String displayName,
    String body,
    LocalDateTime createdAt
  ) {}

  public record Detail(Item feedback, List<Message> messages) {}

  public record Page(List<Item> items, Long nextCursor) {}
}
