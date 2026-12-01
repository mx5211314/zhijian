package cn.between.content;

import cn.between.auth.MemberPrincipal;
import cn.between.common.Views.PostView;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class PinController {
  private final PinService service;
  public PinController(PinService service) { this.service = service; }
  public record Toggle(boolean active) {}
  public record Order(@NotNull @Size(max = 10) List<@NotNull @Positive Long> postIds) {}
  @GetMapping("/circles/{circleId}/pins")
  public List<PostView> list(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal user) {
    return service.list(circleId, user.id());
  }
  @PutMapping("/posts/{id}/pin")
  public PostView toggle(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal user, @RequestBody Toggle input) {
    return service.toggle(id, user.id(), input.active());
  }
  @PutMapping("/circles/{circleId}/pins/order")
  public List<PostView> order(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody Order input) {
    return service.order(circleId, user.id(), input.postIds());
  }
}
