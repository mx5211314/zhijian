package cn.between.footprint;

import static cn.between.footprint.FootprintContracts.*;
import cn.between.auth.MemberPrincipal;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/circles/{circleId}/footprints")
public class FootprintController {
  private final FootprintService service;
  public FootprintController(FootprintService service) {this.service=service;}
  @ModelAttribute public void privateResponse(HttpServletResponse response) {response.setHeader("Cache-Control","private, no-store");}
  @GetMapping public FootprintPage list(@PathVariable Long circleId,@AuthenticationPrincipal MemberPrincipal p) {return service.list(circleId,p.id());}
  @PostMapping public FootprintView create(@PathVariable Long circleId,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody Create input) {return service.create(circleId,p.id(),input);}
  @PatchMapping("/{id}") public FootprintView edit(@PathVariable Long circleId,@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody Edit input) {return service.edit(circleId,id,p.id(),input);}
  @DeleteMapping("/{id}") @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
  public void delete(@PathVariable Long circleId,@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@RequestParam Long revision) {service.delete(circleId,id,p.id(),revision);}
  @GetMapping("/references") public ReferencePage references(@PathVariable Long circleId,@AuthenticationPrincipal MemberPrincipal p,@RequestParam String kind,@RequestParam(required=false) String search,@RequestParam(required=false) Long cursor) {return service.references(circleId,p.id(),kind,search,cursor);}
  @GetMapping("/routes") public List<RouteView> routes(@PathVariable Long circleId,@AuthenticationPrincipal MemberPrincipal p) {return service.routes(circleId,p.id());}
  @PostMapping("/routes") public RouteView createRoute(@PathVariable Long circleId,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody CreateRoute input) {return service.createRoute(circleId,p.id(),input);}
  @PatchMapping("/routes/{id}") public RouteView editRoute(@PathVariable Long circleId,@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody EditRoute input) {return service.editRoute(circleId,id,p.id(),input);}
  @DeleteMapping("/routes/{id}") @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
  public void deleteRoute(@PathVariable Long circleId,@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@RequestParam Long revision) {service.deleteRoute(circleId,id,p.id(),revision);}
}
