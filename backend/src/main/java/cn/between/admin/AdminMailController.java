package cn.between.admin;

import cn.between.auth.MemberPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/mail")
public class AdminMailController {

  private final AdminMailService service;

  public AdminMailController(AdminMailService service) {
    this.service = service;
  }

  @GetMapping
  public AdminMailService.Settings settings(
    @AuthenticationPrincipal MemberPrincipal p,
    HttpServletRequest request
  ) {
    return service.settings(p.id(), request);
  }

  @PutMapping
  public AdminMailService.Settings update(
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody AdminMailService.Update input,
    HttpServletRequest request
  ) {
    return service.update(p.id(), input, request);
  }
}
