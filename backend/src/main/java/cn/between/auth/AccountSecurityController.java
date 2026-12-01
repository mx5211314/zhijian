package cn.between.auth;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

/** 登录后的账号安全操作和未登录时的一次性恢复入口。 */
@RestController
@RequestMapping("/api/auth")
public class AccountSecurityController {

  private final AccountSecurityService service;
  private final LoginAttemptLimiter attempts;

  public AccountSecurityController(
    AccountSecurityService service,
    LoginAttemptLimiter attempts
  ) {
    this.service = service;
    this.attempts = attempts;
  }

  public record CurrentPassword(
    @NotBlank(message = "请输入当前密码") @Size(max = 72) String currentPassword
  ) {}

  public record ChangePassword(
    @NotBlank @Size(max = 72) String currentPassword,
    @NotBlank @Size(max = 60) String newPassword,
    @NotBlank @Size(max = 60) String confirmPassword
  ) {}

  public record Recovery(
    @NotBlank @Size(max = 32) String username,
    @NotBlank @Size(max = 50) String recoveryCode,
    @NotBlank @Size(max = 60) String newPassword,
    @NotBlank @Size(max = 60) String confirmPassword
  ) {}

  @GetMapping("/security")
  public AccountSecurityService.SecurityView security(
    @AuthenticationPrincipal MemberPrincipal principal
  ) {
    return service.security(principal.id());
  }

  @PostMapping("/recovery-codes")
  public Map<String, Object> codes(
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody CurrentPassword input,
    HttpServletRequest request
  ) {
    return Map.of(
      "codes",
      attempts.verify(
        "current-password",
        principal.username(),
        request.getRemoteAddr(),
        () ->
          service.generateRecoveryCodes(principal.id(), input.currentPassword())
      )
    );
  }

  @PostMapping("/password")
  public ResponseEntity<Void> password(
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody ChangePassword input,
    HttpServletRequest request
  ) {
    attempts.verify(
      "current-password",
      principal.username(),
      request.getRemoteAddr(),
      () -> {
        service.changePassword(
          principal.id(),
          input.currentPassword(),
          input.newPassword(),
          input.confirmPassword()
        );
        return null;
      }
    );
    clear(request);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/logout-all")
  public ResponseEntity<Void> logoutAll(
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody CurrentPassword input,
    HttpServletRequest request
  ) {
    attempts.verify(
      "current-password",
      principal.username(),
      request.getRemoteAddr(),
      () -> {
        service.logoutAll(principal.id(), input.currentPassword());
        return null;
      }
    );
    clear(request);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/recover")
  public ResponseEntity<Void> recover(
    @Valid @RequestBody Recovery input,
    HttpServletRequest request
  ) {
    String account = input.username().strip().toLowerCase(Locale.ROOT),
      address = request.getRemoteAddr();
    attempts.verify("recover", account, address, () -> {
      service.recover(
        account,
        input.recoveryCode(),
        input.newPassword(),
        input.confirmPassword()
      );
      return null;
    });
    clear(request);
    return ResponseEntity.noContent().build();
  }

  private void clear(HttpServletRequest request) {
    var session = request.getSession(false);
    if (session != null) session.invalidate();
    SecurityContextHolder.clearContext();
  }
}
