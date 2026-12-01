package cn.between.admin;

import cn.between.announcement.AnnouncementContracts.*;
import cn.between.announcement.AnnouncementService;
import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin")
public class AdminAnnouncementController {

  private final AdminPolicy admin;
  private final AnnouncementService announcements;

  public AdminAnnouncementController(
    AdminPolicy admin,
    AnnouncementService announcements
  ) {
    this.admin = admin;
    this.announcements = announcements;
  }

  @GetMapping("/capabilities")
  public Map<String, Boolean> capabilities(
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return Map.of("canManage", admin.canManage(p.id()));
  }

  @GetMapping("/announcements")
  public AdminPage list(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(defaultValue = "all") String status,
    @RequestParam(required = false) Long cursor
  ) {
    return announcements.managed(p.id(), status, cursor);
  }

  @PostMapping("/announcements")
  public AdminView create(
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody Create input
  ) {
    return announcements.create(p.id(), input);
  }

  @PatchMapping("/announcements/{id}")
  public AdminView edit(
    @AuthenticationPrincipal MemberPrincipal p,
    @PathVariable Long id,
    @Valid @RequestBody Edit input
  ) {
    return announcements.edit(p.id(), id, input);
  }

  @PostMapping("/announcements/{id}/publish")
  public AdminView publish(
    @AuthenticationPrincipal MemberPrincipal p,
    @PathVariable Long id,
    @Valid @RequestBody Revision input
  ) {
    return announcements.publish(p.id(), id, input.revision());
  }

  @PostMapping("/announcements/{id}/withdraw")
  public AdminView withdraw(
    @AuthenticationPrincipal MemberPrincipal p,
    @PathVariable Long id,
    @Valid @RequestBody Revision input
  ) {
    return announcements.withdraw(p.id(), id, input.revision());
  }

  @DeleteMapping("/announcements/{id}")
  public void delete(
    @AuthenticationPrincipal MemberPrincipal p,
    @PathVariable Long id,
    @RequestParam Long revision
  ) {
    announcements.deleteDraft(p.id(), id, revision);
  }

  @PostMapping("/announcements/import-history")
  public ImportResult history(
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody HistoricalImport input
  ) {
    return announcements.importHistory(p.id(), input.items());
  }
}
