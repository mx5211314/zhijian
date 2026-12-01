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
import org.springframework.security.web.csrf.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

  private final AppUserMapper users;
  private final AuthenticationManager authentication;
  private final RegistrationService registration;
  private final AppProperties properties;
  private final LoginAttemptLimiter attempts;
  private final RegistrationProperties registrationProperties;
  private final AdvancedSecurityService advanced;
  private final LoginSessionService loginSessions;

  public AuthController(
    AppUserMapper users,
    AuthenticationManager authentication,
    RegistrationService registration,
    AppProperties properties,
    LoginAttemptLimiter attempts,
    RegistrationProperties registrationProperties,
    AdvancedSecurityService advanced,
    LoginSessionService loginSessions
  ) {
    this.users = users;
    this.authentication = authentication;
    this.registration = registration;
    this.properties = properties;
    this.attempts = attempts;
    this.registrationProperties = registrationProperties;
    this.advanced = advanced;
    this.loginSessions = loginSessions;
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
    @Size(max = 100) String invitation,
    @Size(max = 200) String joinMessage
  ) {
    public Register(String username, String password, String confirmPassword, String displayName, String invitation) {
      this(username, password, confirmPassword, displayName, invitation, null);
    }
  }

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
    var auth = attempts.verify("login", normalized, address, () ->
      authentication.authenticate(
        UsernamePasswordAuthenticationToken.unauthenticated(
          normalized,
          input.password()
        )
      )
    );
    var principal = (MemberPrincipal) auth.getPrincipal();
    if (advanced.beginSecondStep(principal, request))
      throw new ApiException(org.springframework.http.HttpStatus.UNAUTHORIZED, "TWO_FACTOR_REQUIRED", "请输入验证器的 6 位验证码完成登录");
    saveSession(principal, request, response);
    return Views.user(users.selectById(principal.id()), true);
  }

  private void saveSession(
    MemberPrincipal principal,
    HttpServletRequest request,
    HttpServletResponse response
  ) {
    loginSessions.save(principal, request, response);
  }

  public record RegistrationView(UserView user, Long circleId, Long joinRequestId) {}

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
    return new RegistrationView(Views.user(account), result.circleId(), result.joinRequestId());
  }
}
