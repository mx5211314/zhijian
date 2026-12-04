package cn.between.social;

import java.time.*;
import java.util.List;
import jakarta.validation.constraints.*;

public final class SocialContracts {
  private SocialContracts() {}
  public record Page<T>(List<T> items, Long nextCursor) {}
  public record Person(Long id, String displayName, String avatarColor) {}
  public record Author(String key, String displayName, String avatarColor, boolean following, boolean mine) {}
  public record Preference(String receiveMode, List<String> interests) {}
  public record ReceiveInput(@NotNull @Pattern(regexp="REQUESTS|CIRCLE|NOBODY") String receiveMode) {}
  public record InterestsInput(@NotNull @Size(max=5) List<@NotBlank @Size(max=24) String> interests) {}
  public record StartInput(Long targetUserId, String authorKey, @NotBlank @Size(max=2000) String body, @NotBlank @Pattern(regexp="[0-9a-f-]{36}") String requestKey) {}
  public record SendInput(@NotBlank @Size(max=2000) String body, @NotBlank @Pattern(regexp="[0-9a-f-]{36}") String requestKey) {}
  public record DecisionInput(@NotNull @Pattern(regexp="ACCEPT|DECLINE|REFUSE") String action) {}
  public record ReadInput(@NotNull @Min(1) Long messageId) {}
  public record Message(Long id, boolean mine, String body, boolean removed, LocalDateTime createdAt) {}
  public record Conversation(Long id, Person peer, String status, boolean incoming, boolean blocked, boolean canSend, long unreadCount, String preview, LocalDateTime updatedAt) {}
  public record ConversationPage(List<Conversation> items, Long nextCursor, String nextPageToken) {}
  public record Thread(Conversation conversation, List<Message> messages, Long nextCursor) {}
  public record ReportInput(@NotNull @Min(1) Long messageId, @NotNull @Pattern(regexp="SPAM|HARASSMENT|PRIVACY|OTHER") String reason, @Size(max=1000) String details) {}
  public record ReportView(Long id, Long messageId, String reason, String details, String status, String reviewNote, LocalDateTime createdAt) {}
  public record ReviewItem(ReportView report, String body) {}
  public record ReviewInput(@NotNull @Pattern(regexp="REMOVE|DISMISS") String action, @NotBlank @Size(max=500) String note) {}
  public record DiscoverInput(@NotNull @Min(0) Long revision, @NotNull @AssertTrue Boolean confirmed, @NotNull @Size(max=5) List<@NotBlank @Size(max=24) String> tags) {}
  public record DiscoverStatus(boolean active, List<String> tags) {}
  public record FollowInput(@NotNull Boolean active) {}
  public record PostItem(Long id, String token, Author author, List<String> tags, String recommendation, cn.between.publication.PublicationService.PublicPost post) {}
  public record ActivityInput(@NotBlank @Size(max=80) String title, @NotNull @Size(max=2000) String description, @NotNull OffsetDateTime startsAt, @NotNull OffsetDateTime endsAt, @NotNull @Size(max=120) String location, @NotNull @Size(max=5) List<@NotBlank @Size(max=24) String> tags, @NotNull @AssertTrue Boolean confirmed, String requestKey, Long revision) {}
  public record PublicActivity(String key, Author author, String title, String description, OffsetDateTime startsAt, OffsetDateTime endsAt, String location, List<String> tags, Long revision, boolean active, String recommendation) {}
}
