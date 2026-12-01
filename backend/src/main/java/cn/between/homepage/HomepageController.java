package cn.between.homepage;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/homepage")
public class HomepageController {
  private final HomepagePreferenceService preferences;
  private final HomepageRecentService recent;

  public HomepageController(HomepagePreferenceService preferences, HomepageRecentService recent) {
    this.preferences = preferences;
    this.recent = recent;
  }

  @GetMapping("/preferences")
  public HomepageContracts.Preferences preferences(@AuthenticationPrincipal MemberPrincipal principal) {
    return preferences.get(principal.id());
  }

  @PutMapping("/preferences")
  public HomepageContracts.Preferences updatePreferences(
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody HomepageContracts.UpdatePreferences input
  ) {
    return preferences.update(principal.id(), input);
  }

  @GetMapping("/recent")
  public List<HomepageContracts.RecentPost> recent(@AuthenticationPrincipal MemberPrincipal principal) {
    return recent.list(principal.id());
  }

  @PutMapping("/recent/{postId}")
  public void record(
    @AuthenticationPrincipal MemberPrincipal principal,
    @PathVariable Long postId
  ) {
    recent.record(principal.id(), postId);
  }
}
