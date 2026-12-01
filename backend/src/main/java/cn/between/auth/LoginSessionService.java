package cn.between.auth;

import jakarta.servlet.http.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.stereotype.Service;

/** 所有登录方式共用会话轮换、凭据清理与设备登记。 */
@Service
public class LoginSessionService {
  private final SecurityContextRepository contexts;
  private final CsrfTokenRepository csrf;
  private final DeviceSessionService devices;
  public LoginSessionService(SecurityContextRepository contexts, CsrfTokenRepository csrf, DeviceSessionService devices) {
    this.contexts = contexts; this.csrf = csrf; this.devices = devices;
  }
  public void save(MemberPrincipal principal, HttpServletRequest request, HttpServletResponse response) {
    var previous = request.getSession(false);
    String previousId = previous == null ? null : previous.getId();
    if (previous != null) {
      previous.removeAttribute(AdvancedSecurityService.PENDING);
      previous.removeAttribute(AdvancedSecurityService.SETUP);
    }
    var identity = new MemberPrincipal(principal.id(), principal.username(), "", principal.authVersion());
    var auth = UsernamePasswordAuthenticationToken.authenticated(identity, null, identity.getAuthorities());
    new ChangeSessionIdAuthenticationStrategy().onAuthentication(auth, request, response);
    var context = SecurityContextHolder.createEmptyContext(); context.setAuthentication(auth);
    SecurityContextHolder.setContext(context); contexts.saveContext(context, request, response);
    csrf.saveToken(null, request, response);
    try { devices.register(identity, request, response, previousId); }
    catch (RuntimeException error) { request.getSession().invalidate(); SecurityContextHolder.clearContext(); throw error; }
  }
}
