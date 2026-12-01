package cn.between.notification;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views;
import cn.between.common.Views.NotificationView;
import cn.between.domain.NotificationEntry;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.NotificationEntryMapper;
import cn.between.persistence.PostMapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

  public record NotificationPage(List<NotificationView> items, Long nextCursor, long unreadCount) {}

  @GetMapping("/page")
  @org.springframework.transaction.annotation.Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
  public NotificationPage page(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) Long cursor,
    @RequestParam(required = false) String category
  ) {
    if (cursor != null && cursor <= 0) throw ApiException.bad("分页位置无效");
    var selected = NotificationCategory.parse(category);
    var rows = selected == null ? notifications.visiblePage(p.id(), cursor, 25)
      : notifications.visibleCategoryPage(p.id(), cursor, 25, selected.kinds());
    var items = rows.stream().limit(24).map(n -> view(n, p.id())).filter(Objects::nonNull).toList();
    long unread = selected == null ? notifications.visibleUnreadCount(p.id())
      : notifications.visibleUnreadByKind(p.id()).stream().filter(row -> selected.kinds().contains(row.kind()))
        .mapToLong(NotificationEntryMapper.KindUnread::unreadCount).sum();
    return new NotificationPage(items, rows.size() > 24 ? rows.get(23).id : null, unread);
  }

  public record CategoryCounts(long comments, long mentions, long contributions, long activities) {}

  @GetMapping("/categories")
  public CategoryCounts categories(@AuthenticationPrincipal MemberPrincipal p) {
    long comments = 0, mentions = 0, contributions = 0;
    for (var row : notifications.visibleUnreadByKind(p.id())) {
      switch (row.kind()) {
        case "COMMENT", "REPLY" -> comments += row.unreadCount();
        case "MENTION" -> mentions += row.unreadCount();
        case "CONTRIBUTION" -> contributions += row.unreadCount();
        default -> { }
      }
    }
    return new CategoryCounts(comments, mentions, contributions, occasions.registrationUnreadCount(p.id()));
  }

  private final NotificationEntryMapper notifications;
  private final AppUserMapper users;
  private final PostMapper posts;
  private final AccessPolicy access;
  private final cn.between.occasion.OccasionService occasions;

  public NotificationController(
    NotificationEntryMapper notifications,
    AppUserMapper users,
    PostMapper posts,
    AccessPolicy access,
    cn.between.occasion.OccasionService occasions
  ) {
    this.notifications = notifications;
    this.users = users;
    this.posts = posts;
    this.access = access;
    this.occasions = occasions;
  }

  @GetMapping
  public List<NotificationView> list(
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return notifications
      .visibleForUser(p.id())
      .stream()
      .map(n -> view(n, p.id()))
      .filter(Objects::nonNull)
      .toList();
  }

  private NotificationView view(NotificationEntry n, Long userId) {
        var post = posts.selectById(n.postId);
        // SQL 已按权限分页；这里再处理查询后原记录刚被删除或权限改变的情况。
        if (!access.canRead(post, userId)) return null;
        return new NotificationView(
          n.id,
          access.userView(users.selectById(n.actorId), userId),
          n.postId,
          post.title.isBlank()
            ? post.body.substring(0, Math.min(30, post.body.length()))
            : post.title,
          n.kind,
          n.body,
          n.readAt != null,
          n.createdAt,
          n.targetType,
          n.activityId
        );
  }

  /** 解析通知地址时重新鉴权，读取目标不产生已读副作用。 */
  @GetMapping("/{id}")
  @org.springframework.transaction.annotation.Transactional(readOnly = true)
  public NotificationView detail(
    @AuthenticationPrincipal MemberPrincipal p,
    @PathVariable Long id
  ) {
    var row = notifications.visibleById(p.id(), id);
    var result = row == null ? null : view(row, p.id());
    if (result == null) throw ApiException.notFound();
    return result;
  }

  @PutMapping("/read")
  public void read(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestBody(required = false) ReadInput input
  ) {
    if (input != null) {
      if (
        input.ids() == null ||
        input.ids().size() > 80 ||
        input
          .ids()
          .stream()
          .anyMatch(id -> id == null || id < 1)
      ) throw ApiException.bad("请选择有效的通知");
    }
    // 显式 ID 逐一按相同可见性 SQL 校验，不局限于最前面的旧 80 条。
    var visible = (input == null
      ? notifications.visibleForUser(p.id()).stream().map(n -> n.id)
      : input.ids().stream().filter(id -> notifications.visibleById(p.id(), id) != null))
      .collect(java.util.stream.Collectors.toSet());
    if (visible.isEmpty()) return;
    notifications.update(
      null,
      new UpdateWrapper<NotificationEntry>()
        .eq("user_id", p.id())
        .in("id", visible)
        .isNull("read_at")
        .set("read_at", LocalDateTime.now(java.time.Clock.systemUTC()))
    );
  }

  public record ReadInput(List<Long> ids) {}

  @PutMapping("/{id}/read")
  public void readOne(
    @AuthenticationPrincipal MemberPrincipal p,
    @PathVariable Long id
  ) {
    if (
      notifications.visibleById(p.id(), id) == null
    ) throw ApiException.notFound();
    read(p, new ReadInput(List.of(id)));
  }
}
