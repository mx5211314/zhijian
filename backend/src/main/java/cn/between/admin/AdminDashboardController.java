package cn.between.admin;

import static cn.between.admin.AdminDashboardContracts.*;

import cn.between.auth.MemberPrincipal;
import cn.between.operations.OperationsContracts;
import java.io.IOException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/dashboard")
public class AdminDashboardController {

  private final AdminDashboardService service;

  public AdminDashboardController(AdminDashboardService service) {
    this.service = service;
  }

  @GetMapping
  public Overview overview(@AuthenticationPrincipal MemberPrincipal p) {
    return service.overview(p.id());
  }

  @GetMapping("/storage")
  public OperationsContracts.Storage storage(
    @AuthenticationPrincipal MemberPrincipal p
  ) throws IOException {
    return service.storage(p.id());
  }

  @GetMapping("/errors")
  public OperationsContracts.Page<OperationsContracts.Fault> errors(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) Long cursor,
    @RequestParam(defaultValue = "") String category
  ) {
    return service.errors(p.id(), cursor, category);
  }

  @GetMapping("/publications")
  public Page<Publication> publications(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) Long cursor,
    @RequestParam(defaultValue = "") String action
  ) {
    return service.publications(p.id(), cursor, action);
  }

  @GetMapping("/audits")
  public Page<Audit> audits(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) Long cursor,
    @RequestParam(defaultValue = "") String action
  ) {
    return service.audits(p.id(), cursor, action);
  }
}
