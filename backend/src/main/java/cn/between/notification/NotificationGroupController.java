package cn.between.notification;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.NotificationView;
import cn.between.common.Views.UserView;
import cn.between.domain.NotificationEntry;
import cn.between.persistence.*;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Objects;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/notifications/groups")
public class NotificationGroupController {
  private final NotificationGroupMapper groups;
  private final NotificationEntryMapper notifications;
  private final AppUserMapper users;
  private final PostMapper posts;
  private final AccessPolicy access;

  public NotificationGroupController(NotificationGroupMapper groups, NotificationEntryMapper notifications,
      AppUserMapper users, PostMapper posts, AccessPolicy access) {
    this.groups = groups; this.notifications = notifications; this.users = users; this.posts = posts; this.access = access;
  }

  public record Group(Long id, NotificationView latest, List<UserView> actors, long actorCount, long count, long unreadCount) {}
  public record Page(List<Group> items, Long nextCursor, long unreadCount) {}
  public record Items(List<NotificationView> items, Long nextCursor) {}
  public record Read(List<Long> ids) {}
  public record ReadResult(long markedCount) {}

  @GetMapping("/page")
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Page page(@AuthenticationPrincipal MemberPrincipal p, @RequestParam(required = false) Long cursor, @RequestParam(required = false) String category) {
    validCursor(cursor);
    var kinds = kinds(category);
    var rows = groups.page(p.id(), cursor, kinds);
    var items = rows.stream().limit(24).map(row -> {
      var latest = view(notifications.visibleById(p.id(), row.id), p.id());
      if (latest == null) return null;
      var actors = groups.actors(p.id(), row.id, kinds).stream()
        .map(id -> access.userView(users.selectById(id), p.id())).toList();
      return new Group(row.id, latest, actors, row.actorCount, row.count, row.unreadCount);
    }).filter(Objects::nonNull).toList();
    long unread = kinds == null ? notifications.visibleUnreadCount(p.id()) : notifications.visibleUnreadByKind(p.id()).stream()
      .filter(row -> kinds.contains(row.kind())).mapToLong(NotificationEntryMapper.KindUnread::unreadCount).sum();
    return new Page(items, rows.size() > 24 ? rows.get(23).id : null, unread);
  }

  @GetMapping("/{id}/items")
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Items items(@AuthenticationPrincipal MemberPrincipal p, @PathVariable Long id, @RequestParam(required = false) Long cursor, @RequestParam(required = false) String category) {
    validCursor(cursor);
    var kinds = kinds(category);
    var seed = notifications.visibleById(p.id(), id);
    if (seed == null || (kinds != null && !kinds.contains(seed.kind))) throw ApiException.notFound();
    var rows = groups.items(p.id(), id, cursor, kinds);
    return new Items(rows.stream().limit(24).map(row -> view(row, p.id())).filter(Objects::nonNull).toList(),
      rows.size() > 24 ? rows.get(23).id : null);
  }

  @PutMapping("/read")
  @Transactional
  public ReadResult read(@AuthenticationPrincipal MemberPrincipal p, @RequestBody Read input, @RequestParam(required = false) String category) {
    if (input == null || input.ids() == null || input.ids().size() > 80
        || input.ids().stream().anyMatch(id -> id == null || id < 1)) throw ApiException.bad("请选择有效的通知");
    long changed = 0;
    var kinds = kinds(category);
    for (var id : input.ids().stream().distinct().toList()) {
      // 组 ID 同时是快照上界，避免把读操作期间的新回应一并消掉。
      var ids = groups.unreadIds(p.id(), id, kinds);
      for (int offset = 0; offset < ids.size(); offset += 500) {
        changed += notifications.update(null, new UpdateWrapper<NotificationEntry>()
          .eq("user_id", p.id()).in("id", ids.subList(offset, Math.min(offset + 500, ids.size())))
          .isNull("read_at").set("read_at", LocalDateTime.now(Clock.systemUTC())));
      }
    }
    return new ReadResult(changed);
  }

  private void validCursor(Long cursor) {
    if (cursor != null && cursor <= 0) throw ApiException.bad("分页位置无效");
  }

  private List<String> kinds(String category) {
    var selected = NotificationCategory.parse(category);
    return selected == null ? null : selected.kinds();
  }

  private NotificationView view(NotificationEntry n, Long userId) {
    if (n == null) return null;
    var post = posts.selectById(n.postId);
    if (!access.canRead(post, userId)) return null;
    return new NotificationView(n.id, access.userView(users.selectById(n.actorId), userId), n.postId,
      post.title.isBlank() ? post.body.substring(0, Math.min(30, post.body.length())) : post.title,
      n.kind, n.body, n.readAt != null, n.createdAt, n.targetType, n.activityId);
  }
}
