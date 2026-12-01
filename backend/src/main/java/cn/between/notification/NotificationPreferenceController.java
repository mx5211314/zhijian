package cn.between.notification;

import cn.between.auth.MemberPrincipal;
import cn.between.notification.NotificationContracts.*;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/notifications")
public class NotificationPreferenceController {
  private final NotificationPreferenceService service;
  public NotificationPreferenceController(NotificationPreferenceService service) { this.service = service; }
  @GetMapping("/preferences")
  public PreferenceView get(@AuthenticationPrincipal MemberPrincipal p) { return service.view(p.id()); }
  @PutMapping("/preferences")
  public PreferenceView save(@AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Preferences input) { return service.save(p.id(), input); }
  @PutMapping("/circles/{id}/mute")
  public PreferenceView mute(@AuthenticationPrincipal MemberPrincipal p, @PathVariable Long id, @Valid @RequestBody Mute input) { return service.mute(p.id(), id, input.durationMinutes()); }
  @DeleteMapping("/circles/{id}/mute")
  public PreferenceView unmute(@AuthenticationPrincipal MemberPrincipal p, @PathVariable Long id) { return service.unmute(p.id(), id); }
}
