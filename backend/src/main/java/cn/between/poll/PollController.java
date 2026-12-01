package cn.between.poll;

import cn.between.auth.MemberPrincipal;
import cn.between.poll.PollContracts.*;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/circles/{circleId}/polls")
public class PollController {
  private final PollService service;
  public PollController(PollService service) { this.service = service; }
  @GetMapping
  public Page list(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal user, @RequestParam(required = false) Long cursor) {
    return service.list(circleId, user.id(), cursor);
  }
  @GetMapping("/{id}")
  public PollView detail(@PathVariable Long circleId, @PathVariable Long id, @AuthenticationPrincipal MemberPrincipal user) {
    return service.detail(circleId, id, user.id());
  }
  @PostMapping
  public PollView create(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody Create input) {
    return service.create(circleId, user.id(), input);
  }
  @PutMapping("/{id}/vote")
  public PollView vote(@PathVariable Long circleId, @PathVariable Long id, @AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody Vote input) {
    return service.vote(circleId, id, user.id(), input);
  }
}
