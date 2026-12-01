package cn.between.content;

import cn.between.auth.MemberPrincipal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/memories")
public class MemoryTimelineController {

  private final MemoryTimelineService service;

  public MemoryTimelineController(MemoryTimelineService service) {
    this.service = service;
  }

  @GetMapping
  public MemoryTimelineService.Page page(
    @AuthenticationPrincipal MemberPrincipal principal,
    @RequestParam(required = false) Long circleId,
    @RequestParam(defaultValue = "timeline") String mode,
    @RequestParam(required = false) Integer year,
    @RequestParam(required = false) String search,
    @RequestParam(required = false) String cursor
  ) {
    return service.page(principal.id(), circleId, mode, year, search, cursor);
  }
}
