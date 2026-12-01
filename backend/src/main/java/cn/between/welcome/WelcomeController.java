package cn.between.welcome;

import cn.between.auth.MemberPrincipal;
import cn.between.welcome.WelcomeContracts.*;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/circles/{circleId}/welcome")
public class WelcomeController {
  private final WelcomeService service;
  public WelcomeController(WelcomeService service) { this.service = service; }

  @GetMapping
  public WelcomeView get(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p) {
    return service.get(circleId, p.id());
  }
  @PutMapping
  public WelcomeView update(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p,
      @Valid @RequestBody UpdateWelcome input) { return service.update(circleId, p.id(), input); }
  @GetMapping("/candidates")
  public CandidatePage candidates(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p,
      @RequestParam(defaultValue = "") String search, @RequestParam(required = false) Long cursor) {
    return service.candidates(circleId, p.id(), search, cursor);
  }
  @GetMapping("/introductions")
  public IntroductionPage introductions(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p,
      @RequestParam(required = false) Long cursor) { return service.introductions(circleId, p.id(), cursor); }
  @PutMapping("/introductions/mine")
  public MyIntroduction introduce(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p,
      @Valid @RequestBody UpdateIntroduction input) { return service.introduce(circleId, p.id(), input); }
  @DeleteMapping("/introductions/mine")
  public MyIntroduction withdraw(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p,
      @RequestParam Long revision) { return service.withdraw(circleId, p.id(), revision); }
}
