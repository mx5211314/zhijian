package cn.between.announcement;

import cn.between.announcement.AnnouncementContracts.*;
import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/announcements")
public class AnnouncementController {

  private final AnnouncementService service;

  public AnnouncementController(AnnouncementService service) {
    this.service = service;
  }

  @GetMapping
  public PublicPage list(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(defaultValue = "all") String kind,
    @RequestParam(defaultValue = "newest") String order,
    @RequestParam(required = false) String cursor
  ) {
    return service.list(p.id(), kind, order, cursor);
  }

  @GetMapping("/summary")
  public Summary summary(@AuthenticationPrincipal MemberPrincipal p) {
    return service.summary(p.id());
  }

  @GetMapping("/{id}")
  public PublicView detail(
    @AuthenticationPrincipal MemberPrincipal p,
    @PathVariable Long id
  ) {
    return service.detail(p.id(), id);
  }

  @PutMapping("/{id}/read")
  public ReadResult read(
    @AuthenticationPrincipal MemberPrincipal p,
    @PathVariable Long id,
    @Valid @RequestBody Revision input
  ) {
    return service.read(p.id(), id, input.revision());
  }

  @PutMapping("/read")
  public ReadResult readBatch(
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody ReadBatch input
  ) {
    return service.readBatch(p.id(), input.items());
  }
}
