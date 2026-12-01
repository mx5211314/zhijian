package cn.between.admin;

import cn.between.auth.EmailProperties;
import cn.between.auth.VerificationMailer;
import cn.between.common.ApiException;
import cn.between.domain.AdminAudit;
import cn.between.persistence.AdminAuditMapper;
import cn.between.persistence.AppUserMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AdminMailService {

  private final AdminPolicy admin;
  private final AppUserMapper users;
  private final PasswordEncoder passwords;
  private final VerificationMailer mailer;
  private final LocalMailSettingsStore store;
  private final AdminAuditMapper audits;
  private final Map<Long, Instant> attempts = new HashMap<>();

  public AdminMailService(
    AdminPolicy admin,
    AppUserMapper users,
    PasswordEncoder passwords,
    VerificationMailer mailer,
    LocalMailSettingsStore store,
    AdminAuditMapper audits
  ) {
    this.admin = admin;
    this.users = users;
    this.passwords = passwords;
    this.mailer = mailer;
    this.store = store;
    this.audits = audits;
  }

  public record Settings(
    boolean enabled,
    boolean configured,
    String host,
    int port,
    String username,
    String from,
    String security,
    boolean canConfigureLocally
  ) {}

  public record Update(
    boolean enabled,
    @NotNull @Size(max = 255) String host,
    @NotNull @Min(1) @Max(65535) Integer port,
    @NotNull @Size(max = 254) String username,
    @NotNull @Size(max = 500) String password,
    @NotNull @Size(max = 254) String from,
    @NotBlank @Pattern(regexp = "TLS|STARTTLS") String security,
    @NotBlank @Size(max = 200) String currentPassword
  ) {
    @Override
    public String toString() {
      return "MailUpdate[enabled=" + enabled + ", credentials=<redacted>]";
    }
  }

  public Settings settings(Long userId, HttpServletRequest request) {
    admin.require(userId);
    var p = mailer.currentSettings();
    return new Settings(
      p.enabled(),
      p.host() != null &&
        !p.host().isBlank() &&
        p.password() != null &&
        !p.password().isBlank(),
      text(p.host()),
      p.port() == null ? 587 : p.port(),
      text(p.username()),
      text(p.from()),
      p.security() == null ? "STARTTLS" : p.security(),
      local(request) && store.writable()
    );
  }

  @Transactional
  public synchronized Settings update(
    Long userId,
    Update input,
    HttpServletRequest request
  ) {
    admin.require(userId);
    if (!local(request) || !store.writable()) throw new ApiException(
      HttpStatus.FORBIDDEN,
      "LOCAL_MAIL_ONLY",
      "邮件授权码只允许在本机配置，请使用本机管理入口"
    );
    var last = attempts.get(userId);
    if (
      last != null && last.plusSeconds(10).isAfter(Instant.now())
    ) throw new ApiException(
      HttpStatus.TOO_MANY_REQUESTS,
      "MAIL_CONFIGURATION_COOLDOWN",
      "刚刚检查过配置，请稍后再试"
    );
    if (attempts.size() > 1000) attempts.clear();
    attempts.put(userId, Instant.now());
    var user = users.selectById(userId);
    if (
      user == null ||
      input.currentPassword().getBytes(StandardCharsets.UTF_8).length > 72 ||
      !passwords.matches(input.currentPassword(), user.passwordHash)
    ) throw ApiException.bad("当前账号密码不正确");
    var old = mailer.currentSettings();
    String secret = input.password().isBlank()
      ? text(old.password())
      : input.password();
    if (
      input.enabled() &&
      input.password().isBlank() &&
      (!Objects.equals(old.host(), input.host().strip()) ||
        !Objects.equals(old.username(), input.username().strip()))
    ) throw ApiException.bad("更换发信主机或账号时，请重新填写 SMTP 授权码");
    var next = new EmailProperties(
      input.enabled(),
      input.host().strip(),
      input.port(),
      input.username().strip(),
      secret,
      input.from().strip(),
      input.security()
    );
    try {
      if (next.enabled()) {
        if (
          Set.of("localhost", "127.0.0.1", "::1").contains(next.host())
        ) throw ApiException.bad(
          "管理端启用必须使用真实发信服务，不能把本机测试收件箱当作上线邮件"
        );
        if (
          !next.host().matches("[A-Za-z0-9.-]+") || next.host().length() > 253
        ) throw ApiException.bad("SMTP 主机名无效");
        mailer.checkConnection(next);
      }
      admin.require(userId);
      store.save(next);
      mailer.configure(next);
    } catch (ApiException rejected) {
      throw rejected;
    } catch (IllegalStateException invalid) {
      throw ApiException.bad(
        "邮件配置不完整，请核对发信邮箱、授权码和 TLS 模式"
      );
    } catch (Exception unavailable) {
      throw ApiException.bad(
        "邮件服务连接或授权校验未通过，原配置没有更改。请核对 SMTP 主机、端口、TLS 和授权码"
      );
    }
    var audit = new AdminAudit();
    audit.actorId = userId;
    audit.action = next.enabled() ? "MAIL_ENABLE" : "MAIL_DISABLE";
    audit.createdAt = LocalDateTime.now(Clock.systemUTC());
    audits.insert(audit);
    return settings(userId, request);
  }

  static boolean local(HttpServletRequest request) {
    if (
      request.getHeader("X-Between-Proxy") != null ||
      !Set.of("127.0.0.1", "0:0:0:0:0:0:0:1", "::1").contains(
        request.getRemoteAddr()
      )
    ) return false;
    if (
      !Set.of("127.0.0.1", "localhost", "::1").contains(request.getServerName())
    ) return false;
    String origin = request.getHeader("Origin");
    if (origin != null) try {
      if (
        !Set.of("127.0.0.1", "localhost", "::1").contains(
          URI.create(origin).getHost()
        )
      ) return false;
    } catch (RuntimeException invalid) {
      return false;
    }
    return true;
  }

  private static String text(String value) {
    return value == null ? "" : value;
  }
}
