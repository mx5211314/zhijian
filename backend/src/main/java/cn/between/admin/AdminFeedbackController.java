package cn.between.admin;

import cn.between.auth.MemberPrincipal;
import cn.between.feedback.FeedbackContracts.*;
import cn.between.feedback.FeedbackService;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/feedback")
public class AdminFeedbackController {

  private final FeedbackService service;

  public AdminFeedbackController(FeedbackService service) {
    this.service = service;
  }

  @GetMapping
  public Page list(
    @AuthenticationPrincipal MemberPrincipal principal,
    @RequestParam(defaultValue = "all") String status,
    @RequestParam(required = false) Long cursor
  ) {
    return service.managed(principal.id(), status, cursor);
  }

  @PatchMapping("/{id}/status")
  public Item status(
    @AuthenticationPrincipal MemberPrincipal principal,
    @PathVariable Long id,
    @Valid @RequestBody StatusInput input
  ) {
    return service.updateStatus(principal.id(), id, input);
  }
}
