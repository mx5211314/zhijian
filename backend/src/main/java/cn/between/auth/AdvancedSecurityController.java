package cn.between.auth;

import cn.between.common.Views;
import cn.between.persistence.AppUserMapper;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AdvancedSecurityController {
  private final AdvancedSecurityService advanced;
  private final PasskeyService passkeys;
  private final LoginSessionService sessions;
  private final LoginAttemptLimiter attempts;
  private final AppUserMapper users;
  public AdvancedSecurityController(AdvancedSecurityService advanced, PasskeyService passkeys, LoginSessionService sessions, LoginAttemptLimiter attempts, AppUserMapper users) {
    this.advanced = advanced; this.passkeys = passkeys; this.sessions = sessions; this.attempts = attempts; this.users = users;
  }
  public record Verify(@NotBlank @Pattern(regexp="[0-9]{6}", message="请输入 6 位验证码") String code, boolean trustDevice) {}
  public record Proof(@NotBlank @Size(max=72) String currentPassword, @Size(max=6) String code) {}
  public record Register(@NotBlank @Size(max=72) String currentPassword, @Size(max=6) String code, @NotBlank @Size(max=60) String name) {}
  public record Credential(@NotNull JsonNode credential) {}
  @GetMapping("/advanced-security")
  public PasskeyService.Status status(@AuthenticationPrincipal MemberPrincipal p) { return passkeys.status(p.id()); }
  @PostMapping("/mfa/setup")
  public AdvancedSecurityService.SetupView setup(@AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Proof input, HttpServletRequest request) {
    synchronized(SessionIdentity.mutex(request.getSession())) {
      var current = SessionIdentity.refresh(p, request.getSession());
      return attempts.verify("current-password", p.username(), request.getRemoteAddr(), () -> advanced.setup(current, input.currentPassword(), request));
    }
  }
  @PostMapping("/mfa/enable")
  public void enable(@AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Verify input, HttpServletRequest request, HttpServletResponse response) {
    synchronized(SessionIdentity.mutex(request.getSession())) {
      var current = SessionIdentity.refresh(p, request.getSession());
      attempts.verify("totp", p.username(), request.getRemoteAddr(), () -> { advanced.enable(current, input.code(), request, response); return null; });
    }
  }
  @PostMapping("/mfa/disable")
  public void disable(@AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Proof input, HttpServletRequest request, HttpServletResponse response) {
    synchronized(SessionIdentity.mutex(request.getSession())) {
      var current = SessionIdentity.refresh(p, request.getSession());
      attempts.verify("current-password", p.username(), request.getRemoteAddr(), () -> { advanced.disable(current, input.currentPassword(), input.code(), request, response); return null; });
    }
  }
  @PostMapping("/mfa/verify")
  public Views.UserView verify(@Valid @RequestBody Verify input, HttpServletRequest request, HttpServletResponse response) {
    synchronized(SessionIdentity.mutex(request.getSession())) {
      var pending = advanced.pending(request); advanced.countAttempt(request, pending);
      var principal = attempts.verify("totp", pending.username(), request.getRemoteAddr(), () -> advanced.verifyLogin(pending, input.code()));
      request.getSession().removeAttribute(AdvancedSecurityService.PENDING);
      sessions.save(principal, request, response);
      if (input.trustDevice()) advanced.trust(principal, request, response);
      return Views.user(users.selectById(principal.id()), true);
    }
  }
  @PostMapping("/passkeys/register/options")
  public JsonNode register(@AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Register input, HttpServletRequest request) {
    synchronized(SessionIdentity.mutex(request.getSession())) {
      var current = SessionIdentity.refresh(p, request.getSession());
      return attempts.verify("current-password", p.username(), request.getRemoteAddr(), () -> passkeys.startRegistration(current, input.currentPassword(), input.code(), input.name(), request));
    }
  }
  @PostMapping("/passkeys/register/finish")
  public void registered(@AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Credential input, HttpServletRequest request) {
    synchronized(SessionIdentity.mutex(request.getSession())) { passkeys.finishRegistration(SessionIdentity.refresh(p, request.getSession()), input.credential(), request); }
  }
  @PostMapping("/passkeys/login/options")
  public JsonNode loginOptions(HttpServletRequest request) {
    attempts.check("passkey", "discoverable:" + request.getRemoteAddr(), request.getRemoteAddr());
    return passkeys.startLogin(request);
  }
  @PostMapping("/passkeys/login/finish")
  public Views.UserView login(@Valid @RequestBody Credential input, HttpServletRequest request, HttpServletResponse response) {
    synchronized(SessionIdentity.mutex(request.getSession())) {
      var principal = attempts.verify("passkey", "discoverable:" + request.getRemoteAddr(), request.getRemoteAddr(), () -> passkeys.finishLogin(input.credential(), request));
      request.getSession().removeAttribute(AdvancedSecurityService.PENDING);
      request.getSession().removeAttribute(AdvancedSecurityService.SETUP);
      sessions.save(principal, request, response);
      return Views.user(users.selectById(principal.id()), true);
    }
  }
  @DeleteMapping("/passkeys/{id}")
  public void delete(@AuthenticationPrincipal MemberPrincipal p, @PathVariable String id, @Valid @RequestBody Proof input, HttpServletRequest request) {
    synchronized(SessionIdentity.mutex(request.getSession())) {
      var current = SessionIdentity.refresh(p, request.getSession());
      attempts.verify("current-password", p.username(), request.getRemoteAddr(), () -> { passkeys.delete(current, id, input.currentPassword(), input.code()); return null; });
    }
  }
  @GetMapping("/trusted-devices")
  public List<AdvancedSecurityService.TrustedView> trusted(@AuthenticationPrincipal MemberPrincipal p, HttpServletRequest request) { return advanced.trusted(p, request); }
  @DeleteMapping("/trusted-devices/{id}")
  public void revoke(@AuthenticationPrincipal MemberPrincipal p, @PathVariable String id, HttpServletRequest request) {
    synchronized(SessionIdentity.mutex(request.getSession())) { advanced.revokeTrust(SessionIdentity.refresh(p, request.getSession()), id); }
  }
}
