package cn.between.content;

import cn.between.auth.MemberPrincipal;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/search/recent")
public class RecentSearchController {
  private final RecentSearchService service;

  public RecentSearchController(RecentSearchService service) { this.service = service; }

  public record Input(String keyword) {}

  @GetMapping
  public ResponseEntity<List<String>> list(@AuthenticationPrincipal MemberPrincipal principal) {
    return response(service.list(principal.id()));
  }

  @PostMapping
  public ResponseEntity<List<String>> remember(@AuthenticationPrincipal MemberPrincipal principal, @RequestBody Input input) {
    return response(service.remember(principal.id(), input.keyword()));
  }

  @DeleteMapping
  public ResponseEntity<List<String>> forget(@AuthenticationPrincipal MemberPrincipal principal, @RequestParam(required = false) String keyword) {
    return response(service.forget(principal.id(), keyword));
  }

  private ResponseEntity<List<String>> response(List<String> keywords) {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(keywords);
  }
}
