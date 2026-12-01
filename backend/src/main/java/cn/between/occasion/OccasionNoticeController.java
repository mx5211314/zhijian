package cn.between.occasion;

import cn.between.auth.MemberPrincipal;
import cn.between.common.ApiException;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import static cn.between.occasion.OccasionContracts.*;

@RestController
@RequestMapping("/api/occasion-notices")
public class OccasionNoticeController {
  private final OccasionService service;
  public OccasionNoticeController(OccasionService service) { this.service=service; }
  @GetMapping public List<Notice> list(@AuthenticationPrincipal MemberPrincipal p) {return service.notices(p.id());}
  @GetMapping("/registrations") public OccasionService.RegistrationPage registrations(
    @AuthenticationPrincipal MemberPrincipal p, @RequestParam(required=false) Long cursor
  ) { return service.registrations(p.id(), cursor); }
  @PutMapping("/read") public void read(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody ReadInput input) {service.read(p.id(),input.ids());}
  @PutMapping("/{id}/read") public void readOne(@AuthenticationPrincipal MemberPrincipal p,@PathVariable Long id) {
    if(service.notices(p.id()).stream().noneMatch(n->n.id().equals(id))) throw ApiException.notFound();
    service.read(p.id(),List.of(id));
  }
}
