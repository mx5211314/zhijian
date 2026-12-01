package cn.between.feedback;

import cn.between.auth.MemberPrincipal;
import cn.between.feedback.FeedbackContracts.*;
import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/feedback")
public class FeedbackController {

  private final FeedbackService service;

  public FeedbackController(FeedbackService service) {
    this.service = service;
  }

  @PostMapping
  public Item create(
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody Create input,
    @RequestHeader(value = "User-Agent", defaultValue = "") String userAgent
  ) {
    String browser = input.browserInfo();
    if (browser == null || browser.isBlank()) {
      browser = userAgent.chars().filter(c -> !Character.isISOControl(c))
        .limit(512).collect(StringBuilder::new, StringBuilder::appendCodePoint, StringBuilder::append).toString();
    }
    return service.create(principal.id(), new Create(input.category(), input.description(),
      input.pagePath(), input.screenshotDataUrl(), browser, input.errorCode(), input.requestId()));
  }

  @GetMapping
  public Page mine(
    @AuthenticationPrincipal MemberPrincipal principal,
    @RequestParam(required = false) Long cursor
  ) {
    return service.mine(principal.id(), cursor);
  }

  @GetMapping("/{id}")
  public Detail detail(
    @AuthenticationPrincipal MemberPrincipal principal,
    @PathVariable Long id
  ) {
    return service.detail(principal.id(), id);
  }

  @GetMapping("/{id}/screenshot")
  public ResponseEntity<byte[]> screenshot(
    @AuthenticationPrincipal MemberPrincipal principal,
    @PathVariable Long id
  ) {
    return ResponseEntity.ok()
      .contentType(MediaType.IMAGE_JPEG)
      .cacheControl(CacheControl.noStore())
      .header("X-Content-Type-Options", "nosniff")
      .body(service.screenshot(principal.id(), id));
  }

  @PostMapping("/{id}/messages")
  public Message reply(
    @AuthenticationPrincipal MemberPrincipal principal,
    @PathVariable Long id,
    @Valid @RequestBody MessageInput input
  ) {
    return service.addMessage(principal.id(), id, input);
  }
}
