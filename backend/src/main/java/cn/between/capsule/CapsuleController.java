package cn.between.capsule;

import static cn.between.capsule.CapsuleContracts.*;
import cn.between.auth.MemberPrincipal;
import cn.between.common.Views.UserView;
import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/capsules")
public class CapsuleController {
  private final CapsuleService service;
  public CapsuleController(CapsuleService service) {this.service=service;}
  @ModelAttribute void noCache(HttpServletResponse response) {response.setHeader("Cache-Control","no-store");}
  @GetMapping public Page list(@AuthenticationPrincipal MemberPrincipal p,@RequestParam(required=false) Long circleId,
      @RequestParam(defaultValue="ALL") String filter,@RequestParam(required=false) Long cursor) {return service.list(p.id(),circleId,filter,cursor);}
  @GetMapping("/recipients") public List<UserView> recipients(@AuthenticationPrincipal MemberPrincipal p,@RequestParam Long circleId) {return service.recipients(circleId,p.id());}
  @PostMapping public Capsule create(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody Create input) {return service.create(p.id(),input);}
  @GetMapping("/{id}") public Capsule detail(@AuthenticationPrincipal MemberPrincipal p,@PathVariable Long id) {return service.detail(id,p.id());}
  @PostMapping("/{id}/entries") public Capsule seal(@AuthenticationPrincipal MemberPrincipal p,@PathVariable Long id,@Valid @RequestBody Seal input) {return service.seal(id,p.id(),input);}
  @GetMapping("/notices") public List<Notice> notices(@AuthenticationPrincipal MemberPrincipal p) {return service.notices(p.id());}
  @PutMapping("/notices/read") public void read(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody Read input) {service.read(p.id(),input.ids());}
}
