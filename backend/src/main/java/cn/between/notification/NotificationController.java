package cn.between.notification;

import cn.between.auth.MemberPrincipal;
import cn.between.circle.AccessPolicy;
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

  private final NotificationEntryMapper notifications;
  private final AppUserMapper users;
  private final PostMapper posts;
  private final AccessPolicy access;

  public NotificationController(
    NotificationEntryMapper notifications,
    AppUserMapper users,
    PostMapper posts,
    AccessPolicy access
  ) {
    this.notifications = notifications;
    this.users = users;
    this.posts = posts;
    this.access = access;
  }

  @GetMapping
  public List<NotificationView> list(
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return notifications
      .visibleForUser(p.id())
      .stream()
      .map(n -> {
        var post = posts.selectById(n.postId);
        // SQL 已按权限分页；这里再处理查询后原记录刚被删除或权限改变的情况。
        if (!access.canRead(post, p.id())) return null;
        return new NotificationView(
          n.id,
          access.userView(users.selectById(n.actorId), p.id()),
          n.postId,
          post.title.isBlank()
            ? post.body.substring(0, Math.min(30, post.body.length()))
            : post.title,
          n.kind,
          n.body,
          n.readAt != null,
          n.createdAt
        );
      })
      .filter(Objects::nonNull)
      .toList();
  }

  @PutMapping("/read")
  public void read(@AuthenticationPrincipal MemberPrincipal p) {
    notifications.update(
      null,
      new UpdateWrapper<NotificationEntry>()
        .eq("user_id", p.id())
        .isNull("read_at")
        .set("read_at", LocalDateTime.now(java.time.Clock.systemUTC()))
    );
  }
}
