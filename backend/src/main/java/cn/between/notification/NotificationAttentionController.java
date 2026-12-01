package cn.between.notification;

import cn.between.auth.MemberPrincipal;
import cn.between.notification.NotificationContracts.Attention;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/notifications/attention")
public class NotificationAttentionController {
  private final NotificationAttentionService service;
  public NotificationAttentionController(NotificationAttentionService service) { this.service = service; }
  @GetMapping
  public Attention attention(@AuthenticationPrincipal MemberPrincipal p) { return service.attention(p.id()); }
}
