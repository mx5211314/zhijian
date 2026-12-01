package cn.between.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Locale;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class EmailSecurityController {

  private final EmailSecurityService service;
  private final LoginAttemptLimiter attempts;

  public EmailSecurityController(
    EmailSecurityService service,
    LoginAttemptLimiter attempts
  ) {
    this.service = service;
    this.attempts = attempts;
  }

  public record Binding(
    @NotBlank @Email @Size(max = 254) String email,
    @NotBlank @Size(max = 72) String currentPassword
  ) {}

  public record VerifyBinding(
    @NotBlank @Pattern(regexp = "[0-9a-fA-F-]{36}") String challengeId,
    @NotBlank @Pattern(regexp = "[0-9]{6}") String code,
    @NotBlank @Size(max = 72) String currentPassword
  ) {}

  public record RecoveryRequest(
    @NotBlank @Size(max = 32) String username,
    @NotBlank @Email @Size(max = 254) String email
  ) {}

  public record Reset(
    @NotBlank @Pattern(regexp = "[0-9a-fA-F-]{36}") String challengeId,
    @NotBlank @Pattern(regexp = "[0-9]{6}") String code,
    @NotBlank @Size(max = 60) String newPassword,
    @NotBlank @Size(max = 60) String confirmPassword
  ) {}

  @GetMapping("/email")
  public EmailSecurityService.Settings settings(
    @AuthenticationPrincipal MemberPrincipal principal
  ) {
    return service.settings(principal.id());
  }

  @GetMapping("/email-recovery/config")
  public Map<String, Boolean> config() {
    return Map.of("enabled", service.enabled());
  }

  @PostMapping("/email/code")
  public EmailSecurityService.Requested bindCode(
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody Binding input,
    HttpServletRequest request
  ) {
    String email = EmailSecurityService.normalize(input.email());
    attempts.emailRequest(
      "BIND",
      principal.username(),
      email,
      request.getRemoteAddr()
    );
    return attempts.verify(
      "current-password",
      principal.username(),
      request.getRemoteAddr(),
      () ->
        service.requestBinding(principal.id(), email, input.currentPassword())
    );
  }

  @PostMapping("/email/verify")
  public EmailSecurityService.Settings bind(
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody VerifyBinding input,
    HttpServletRequest request
  ) {
    return attempts.verify(
      "current-password",
      principal.username(),
      request.getRemoteAddr(),
      () ->
        service.verifyBinding(
          principal.id(),
          input.challengeId(),
          input.code(),
          input.currentPassword()
        )
    );
  }

  @DeleteMapping("/email")
  public EmailSecurityService.Settings unbind(
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody AccountSecurityController.CurrentPassword input,
    HttpServletRequest request
  ) {
    return attempts.verify(
      "current-password",
      principal.username(),
      request.getRemoteAddr(),
      () -> service.unbind(principal.id(), input.currentPassword())
    );
  }

  @PostMapping("/email-recovery/code")
  public EmailSecurityService.Requested requestCode(
    @Valid @RequestBody RecoveryRequest input,
    HttpServletRequest request
  ) {
    String email = EmailSecurityService.normalize(input.email());
    attempts.emailRequest(
      "RESET",
      input.username().strip().toLowerCase(Locale.ROOT),
      email,
      request.getRemoteAddr()
    );
    return service.requestRecovery(input.username(), email);
  }

  @PostMapping("/email-recovery/reset")
  public ResponseEntity<Void> reset(
    @Valid @RequestBody Reset input,
    HttpServletRequest request
  ) {
    attempts.verify(
      "email-reset",
      input.challengeId(),
      request.getRemoteAddr(),
      () -> {
        service.resetPassword(
          input.challengeId(),
          input.code(),
          input.newPassword(),
          input.confirmPassword()
        );
        return null;
      }
    );
    var session = request.getSession(false);
    if (session != null) session.invalidate();
    SecurityContextHolder.clearContext();
    return ResponseEntity.noContent().build();
  }
}
