package cn.between.notification;

import cn.between.auth.MemberPrincipal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/notifications")
public class NotificationUnreadController {
  private final NotificationUnreadService service;
  public NotificationUnreadController(NotificationUnreadService service) { this.service=service; }
  @GetMapping("/unread")
  public NotificationUnreadService.Summary summary(@AuthenticationPrincipal MemberPrincipal p) {
    return service.summary(p.id());
  }
  @PutMapping("/categories/{category}/read")
  public NotificationUnreadService.ReadResult read(@AuthenticationPrincipal MemberPrincipal p,@PathVariable String category) {
    return service.readCategory(p.id(),category);
  }
}
