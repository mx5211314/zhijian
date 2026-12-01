package cn.between.operations;

import static cn.between.operations.OperationsContracts.*;

import cn.between.admin.AdminPolicy;
import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import java.io.IOException;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class OperationsController {

  private final OperationsService service;
  private final OperationsRepository rows;
  private final AdminPolicy admin;

  public OperationsController(
    OperationsService service,
    OperationsRepository rows,
    AdminPolicy admin
  ) {
    this.service = service;
    this.rows = rows;
    this.admin = admin;
  }

  @GetMapping("/api/operations/status")
  public Map<String, Object> status() {
    return service.status();
  }

  @GetMapping("/api/admin/operations")
  public Overview overview(@AuthenticationPrincipal MemberPrincipal p)
    throws IOException {
    return service.overview(p.id());
  }

  @PutMapping("/api/admin/operations/maintenance")
  public Maintenance maintenance(
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody MaintenanceInput input
  ) {
    return service.update(p.id(), input);
  }

  @PostMapping("/api/admin/operations/backups")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public Map<String, String> backup(
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody Confirm input
  ) {
    return Map.of("id", service.backup(p.id()));
  }

  @PostMapping("/api/admin/operations/backups/{id}/verify")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public void verify(
    @AuthenticationPrincipal MemberPrincipal p,
    @PathVariable String id
  ) {
    service.verify(p.id(), id);
  }

  @PostMapping("/api/admin/operations/backups/{id}/drills")
  @ResponseStatus(HttpStatus.ACCEPTED)
  public Map<String, String> drill(
    @AuthenticationPrincipal MemberPrincipal p,
    @PathVariable String id,
    @Valid @RequestBody Confirm input
  ) {
    return Map.of("id", service.drill(p.id(), id));
  }

  @GetMapping("/api/admin/operations/audits")
  public Page<Audit> audits(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) Long cursor,
    @RequestParam(defaultValue = "") String action
  ) {
    admin.require(p.id());
    return rows.audits(cursor, action);
  }

  @GetMapping("/api/admin/operations/faults")
  public Page<Fault> faults(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) Long cursor,
    @RequestParam(defaultValue = "") String category
  ) {
    admin.require(p.id());
    return rows.faults(cursor, category);
  }
}
