package cn.between.circle;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class JoinRequestController {
  private final JoinRequestService service;
  public JoinRequestController(JoinRequestService service) { this.service = service; }
  public record Decision(@NotBlank @Pattern(regexp = "APPROVE|REJECT") String decision, @Size(max = 200) String note) {}
  @GetMapping("/api/join-requests/summary")
  public JoinRequestService.Summary summary(@AuthenticationPrincipal MemberPrincipal p) { return service.summary(p.id()); }
  @GetMapping("/api/join-requests")
  public JoinRequestService.Page mine(@AuthenticationPrincipal MemberPrincipal p, @RequestParam(required = false) Long cursor) { return service.mine(p.id(), cursor); }
  @GetMapping("/api/join-requests/{id}")
  public JoinRequestService.RequestView detail(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) { return service.ownDetail(id, p.id()); }
  @PostMapping("/api/join-requests/{id}/withdraw")
  public JoinRequestService.RequestView withdraw(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) { return service.withdraw(id, p.id()); }
  @PutMapping("/api/join-requests/{id}/read")
  public void read(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) { service.read(id, p.id()); }
  @GetMapping("/api/circles/{circleId}/join-requests")
  public JoinRequestService.Page managed(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p,
      @RequestParam(defaultValue = "PENDING") String status, @RequestParam(required = false) Long cursor) {
    return service.managed(circleId, p.id(), status, cursor);
  }
  @PostMapping("/api/circles/{circleId}/join-requests/{id}/decision")
  public JoinRequestService.RequestView decide(@PathVariable Long circleId, @PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Decision input) {
    return service.decision(circleId, id, p.id(), input.decision(), input.note());
  }
  @GetMapping("/api/circles/{circleId}/join-requests/{id}")
  public JoinRequestService.RequestView managedDetail(@PathVariable Long circleId, @PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal p) {
    return service.managedDetail(circleId, id, p.id());
  }
}
