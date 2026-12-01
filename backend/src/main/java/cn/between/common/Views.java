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
    String avatarUrl,
    String profileCoverMediaId,
    String profileCoverUrl,
    int profileCoverPosition
  ) {}

  /** 无查看者的共享投影默认不携带私有头像。 */
  public static UserView user(AppUser u) {
    return user(u, false);
  }

  public static UserView user(AppUser u, boolean includeAvatar) {
    var id = includeAvatar ? u.avatarMediaId : null;
    var cover = includeAvatar ? u.profileCoverMediaId : null;
    return new UserView(
      u.id,
      u.username,
      u.displayName,
      u.bio,
      u.avatarColor,
      id,
      id == null ? null : "/api/media/" + id,
      cover,
      cover == null ? null : "/api/media/" + cover,
      cover == null || u.profileCoverPosition == null
        ? 50
        : u.profileCoverPosition
    );
  }

  public record MemberView(UserView user, String role, OffsetDateTime joinedAt) {}

  public record CircleMembersView(
    List<MemberView> members,
    List<cn.between.circle.JoinRequestService.RequestView> pendingRequests,
    long pendingCount,
    Long pendingNextCursor
  ) {}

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
    String theme,
    long pendingJoinCount,
    boolean pinned,
    int sortOrder,
    LocalDateTime lastContentAt,
    boolean inactivityHint
  ) {}

  public record MediaView(String id, String url, int width, int height, String caption) {
    public MediaView(String id, String url, int width, int height) {
      this(id, url, width, height, "");
    }
  }

  public record MentionView(Long id, String displayName) {}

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
    LocalDateTime createdAt,
    LocalDate occurredOn,
    String caption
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
    Long bookmarkFolderId,
    boolean canDelete,
    boolean canEdit,
    boolean canInteract,
    List<MentionView> mentions,
    Integer pinPosition,
    boolean canPin
  ) {}

  public record CommentView(
    Long id,
    UserView author,
    String body,
    LocalDateTime createdAt,
    boolean canDelete,
    boolean canEdit,
    Long revision,
    LocalDateTime updatedAt,
    List<MentionView> mentions,
    Long replyToCommentId,
    Long threadRootId,
    MentionView replyToAuthor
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
    LocalDateTime updatedAt,
    List<MentionView> mentions
  ) {}

  public record PostDetail(
    PostView post,
    List<CommentView> comments,
    List<ContributionView> contributions
  ) {}

  public record FeedPage(List<PostView> items, Long nextCursor, String nextSortCursor) {}

  public record NotificationView(
    Long id,
    UserView actor,
    Long postId,
    String postTitle,
    String kind,
    String body,
    boolean read,
    LocalDateTime createdAt,
    String targetType,
    Long activityId
  ) {}
}
