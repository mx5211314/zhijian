package cn.between.common;

import cn.between.domain.AppUser;
import java.time.*;
import java.util.List;

public final class Views {

  private Views() {}

  public record UserView(
    Long id,
    String username,
    String displayName,
    String bio,
    String avatarColor,
    String avatarMediaId,
    String avatarUrl
  ) {}

  /** 无查看者的共享投影默认不携带私有头像。 */
  public static UserView user(AppUser u) {
    return user(u, false);
  }

  public static UserView user(AppUser u, boolean includeAvatar) {
    var id = includeAvatar ? u.avatarMediaId : null;
    return new UserView(
      u.id,
      u.username,
      u.displayName,
      u.bio,
      u.avatarColor,
      id,
      id == null ? null : "/api/media/" + id
    );
  }

  public record MemberView(UserView user, String role) {}

  public record CircleView(
    Long id,
    String name,
    String description,
    String coverKey,
    Long ownerId,
    String visibility,
    String status,
    LocalDateTime archivedAt,
    String myRole,
    String announcement,
    int memberCount,
    long postCount,
    List<UserView> members,
    String coverMediaId,
    int coverPosition,
    String theme
  ) {}

  public record MediaView(String id, String url, int width, int height) {}

  public record PhotoUploader(Long id, String displayName) {}

  /** 相册使用独立的投影，不向浏览器返回存储路径或登录账号。 */
  public record CirclePhoto(
    String id,
    String url,
    int width,
    int height,
    Long postId,
    String postTitle,
    Long contributionId,
    PhotoUploader uploader,
    LocalDateTime createdAt
  ) {}

  public record CirclePhotoPage(List<CirclePhoto> items, String nextCursor) {}

  public record PostView(
    Long id,
    UserView author,
    Long circleId,
    String circleName,
    String kind,
    String visibility,
    String title,
    String body,
    LocalDate occurredOn,
    String timeLabel,
    String location,
    String linkUrl,
    LocalDateTime createdAt,
    LocalDateTime updatedAt,
    Long revision,
    List<MediaView> images,
    long reactionCount,
    long commentCount,
    long contributionCount,
    boolean reacted,
    boolean bookmarked,
    boolean canDelete,
    boolean canEdit,
    boolean canInteract
  ) {}

  public record CommentView(
    Long id,
    UserView author,
    String body,
    LocalDateTime createdAt,
    boolean canDelete,
    boolean canEdit,
    Long revision,
    LocalDateTime updatedAt
  ) {}

  public record ContributionView(
    Long id,
    UserView author,
    String body,
    LocalDateTime createdAt,
    List<MediaView> images,
    boolean canDelete,
    boolean canEdit,
    Long revision,
    LocalDateTime updatedAt
  ) {}

  public record PostDetail(
    PostView post,
    List<CommentView> comments,
    List<ContributionView> contributions
  ) {}

  public record FeedPage(List<PostView> items, Long nextCursor) {}

  public record NotificationView(
    Long id,
    UserView actor,
    Long postId,
    String postTitle,
    String kind,
    String body,
    boolean read,
    LocalDateTime createdAt
  ) {}
}
