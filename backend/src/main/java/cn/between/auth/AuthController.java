package cn.between.auth;

import cn.between.common.*;
import cn.between.common.Views.UserView;
import cn.between.config.AppProperties;
import cn.between.persistence.AppUserMapper;
import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.springframework.security.authentication.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

  private final AppUserMapper users;
  private final AuthenticationManager authentication;
  private final SecurityContextRepository contexts;
  private final CsrfTokenRepository csrf;
  private final RegistrationService registration;
  private final AppProperties properties;
  private final LoginAttemptLimiter attempts;
  private final RegistrationProperties registrationProperties;

  public AuthController(
    AppUserMapper users,
    AuthenticationManager authentication,
    SecurityContextRepository contexts,
    CsrfTokenRepository csrf,
    RegistrationService registration,
    AppProperties properties,
    LoginAttemptLimiter attempts,
    RegistrationProperties registrationProperties
  ) {
    this.users = users;
    this.authentication = authentication;
    this.contexts = contexts;
    this.csrf = csrf;
    this.registration = registration;
    this.properties = properties;
    this.attempts = attempts;
    this.registrationProperties = registrationProperties;
  }

  public record Login(
    @NotBlank(message = "请输入账号") @Size(max = 32) String username,
    @NotBlank(message = "请输入密码") @Size(max = 72) String password
  ) {}

  public record Register(
    @Pattern(
      regexp = "[a-zA-Z0-9_]{3,24}",
      message = "账号需为 3—24 位字母、数字或下划线"
    )
    @NotBlank
    String username,
    @NotBlank
    @Size(min = 8, max = 60, message = "密码需为 8—60 个字符")
    String password,
    @NotBlank(message = "请再次输入密码")
    @Size(max = 60)
    String confirmPassword,
    @NotBlank
    @Size(max = 30, message = "昵称最多 30 个字符")
    String displayName,
    @Size(max = 100) String invitation
  ) {}

  @GetMapping("/csrf")
  public Map<String, String> csrf(CsrfToken token) {
    return Map.of(
      "token",
      token.getToken(),
      "headerName",
      token.getHeaderName()
    );
  }

  @GetMapping("/config")
  public Map<String, Object> config() {
    return properties.demo()
      ? Map.of(
          "demo",
          true,
          "username",
          "demo",
          "password",
          "Between2026!",
          "registrationMode",
          registrationProperties.mode().name()
        )
      : Map.of(
          "demo",
          false,
          "registrationMode",
          registrationProperties.mode().name()
        );
  }

  @GetMapping("/me")
  public UserView me(@AuthenticationPrincipal MemberPrincipal p) {
    return Views.user(users.selectById(p.id()), true);
  }

  @PostMapping("/login")
  public UserView login(
    @Valid @RequestBody Login input,
    HttpServletRequest request,
    HttpServletResponse response
  ) {
    if (
      input.password().getBytes(StandardCharsets.UTF_8).length > 72
    ) throw ApiException.bad("密码的字节长度不能超过 72");
    String normalized = input.username().strip().toLowerCase(Locale.ROOT);
    String address = request.getRemoteAddr();
    attempts.check("login", normalized, address);
    org.springframework.security.core.Authentication auth;
    try {
      auth = authentication.authenticate(
        UsernamePasswordAuthenticationToken.unauthenticated(
          normalized,
          input.password()
        )
      );
    } catch (org.springframework.security.core.AuthenticationException e) {
      attempts.failure("login", normalized, address);
      throw e;
    }
    attempts.success("login", normalized, address);
    var principal = (MemberPrincipal) auth.getPrincipal();
    saveSession(principal, request, response);
    return Views.user(users.selectById(principal.id()), true);
  }

  private void saveSession(
    MemberPrincipal principal,
    HttpServletRequest request,
    HttpServletResponse response
  ) {
    // Session 只保存用户身份和认证版本，不保留认证时使用的密码散列。
    var auth = UsernamePasswordAuthenticationToken.authenticated(
      new MemberPrincipal(
        principal.id(),
        principal.username(),
        "",
        principal.authVersion()
      ),
      null,
      principal.getAuthorities()
    );
    new ChangeSessionIdAuthenticationStrategy().onAuthentication(
      auth,
      request,
      response
    );
    var context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(auth);
    SecurityContextHolder.setContext(context);
    contexts.saveContext(context, request, response);
    csrf.saveToken(null, request, response);
  }

  public record RegistrationView(UserView user, Long circleId) {}

  @PostMapping("/register")
  public RegistrationView register(
    @Valid @RequestBody Register input,
    HttpServletRequest request,
    HttpServletResponse response
  ) {
    attempts.registration(request.getRemoteAddr());
    var result = registration.register(input);
    var account = result.account();
    // 服务层返回时注册事务已提交，无须再次校验密码或消费邀请。
    saveSession(
      new MemberPrincipal(
        account.id,
        account.username,
        "",
        account.authVersion
      ),
      request,
      response
    );
    return new RegistrationView(Views.user(account), result.circleId());
  }
}
