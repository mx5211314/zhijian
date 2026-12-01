package cn.between.admin;

import cn.between.auth.MemberPrincipal;
import cn.between.help.HelpContracts.*;
import cn.between.help.HelpService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/help")
public class AdminHelpController {
  private final HelpService service;
  public AdminHelpController(HelpService service) { this.service = service; }

  @GetMapping
  public List<Managed> list(@AuthenticationPrincipal MemberPrincipal principal) { return service.managed(principal.id()); }

  @PostMapping
  public Managed create(@AuthenticationPrincipal MemberPrincipal principal, @Valid @RequestBody Input input) {
    return service.save(principal.id(), null, input);
  }

  @PutMapping("/{id}")
  public Managed edit(@AuthenticationPrincipal MemberPrincipal principal, @PathVariable Long id, @Valid @RequestBody Input input) {
    return service.save(principal.id(), id, input);
  }
}
