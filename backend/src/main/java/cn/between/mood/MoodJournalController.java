package cn.between.mood;

import static cn.between.mood.MoodJournalContracts.*;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class MoodJournalController {

  private final MoodJournalService journals;

  public MoodJournalController(MoodJournalService journals) { this.journals = journals; }

  @GetMapping("/api/mood-journals")
  public List<JournalView> ownMonth(@AuthenticationPrincipal MemberPrincipal principal, @RequestParam String month) {
    return journals.ownMonth(principal.id(), month);
  }

  @PostMapping("/api/mood-journals")
  public JournalView create(@AuthenticationPrincipal MemberPrincipal principal, @Valid @RequestBody JournalInput input) {
    return journals.create(principal.id(), input);
  }

  @PutMapping("/api/mood-journals/{id}")
  public JournalView edit(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal principal, @Valid @RequestBody JournalInput input) {
    return journals.edit(principal.id(), id, input);
  }

  @DeleteMapping("/api/mood-journals/{id}")
  public void delete(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal principal) {
    journals.delete(principal.id(), id);
  }

  @GetMapping("/api/circles/{circleId}/mood-journals")
  public List<CircleJournalView> circleMonth(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal principal, @RequestParam String month) {
    return journals.circleMonth(circleId, principal.id(), month);
  }

  @PutMapping("/api/mood-journals/{id}/shares/{circleId}")
  public ShareSettings share(@PathVariable Long id, @PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal principal, @RequestBody ShareInput input) {
    return journals.setShare(principal.id(), id, circleId, input);
  }

  @DeleteMapping("/api/mood-journals/{id}/shares/{circleId}")
  public void revokeShare(@PathVariable Long id, @PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal principal) {
    journals.revokeShare(principal.id(), id, circleId);
  }
}
