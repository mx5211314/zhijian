package cn.between.circle;

import cn.between.auth.MemberPrincipal;
import cn.between.common.Views.CircleView;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class CircleOrganizationController {
  private final CircleOrganizationService service;
  public CircleOrganizationController(CircleOrganizationService service) { this.service = service; }

  public record Organization(@NotNull @Size(max = 50) List<@NotNull @Positive Long> circleIds,
      @NotNull @Size(max = 50) List<@NotNull @Positive Long> pinnedCircleIds) {}

  @PutMapping("/api/circles/organization")
  public List<CircleView> save(@AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Organization input) {
    return service.save(p.id(), input.circleIds(), input.pinnedCircleIds());
  }

  @PostMapping("/api/circles/{id}/organization/snooze")
  public CircleView snooze(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) {
    return service.snooze(id, p.id());
  }

  @GetMapping("/api/circles/{id}/archive-impact")
  public CircleOrganizationService.ArchiveImpact impact(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) {
    return service.impact(id, p.id());
  }
}
