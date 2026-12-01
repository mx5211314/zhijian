package cn.between.auth;

import cn.between.common.ApiException;
import jakarta.servlet.http.HttpSession;
import java.util.Objects;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.web.util.WebUtils;

/** 调用方持有 Session 互斥时，重新读取同一账号最新的认证身份。 */
final class SessionIdentity {
  private SessionIdentity() {}

  static Object mutex(HttpSession session) {
    if (session == null) throw revoked();
    try {
      return WebUtils.getSessionMutex(session);
    } catch (IllegalStateException invalidated) {
      throw revoked();
    }
  }

  static MemberPrincipal refresh(MemberPrincipal expected, HttpSession session) {
    Object saved;
    try {
      saved = session.getAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
    } catch (IllegalStateException invalidated) {
      throw revoked();
    }
    if (!(saved instanceof SecurityContext context)) throw revoked();
    var authentication = context.getAuthentication();
    if (authentication == null || !(authentication.getPrincipal() instanceof MemberPrincipal current)
      || !Objects.equals(expected.id(), current.id())) throw revoked();
    SecurityContextHolder.setContext(context);
    return current;
  }

  private static ApiException revoked() {
    return new ApiException(HttpStatus.UNAUTHORIZED, "SESSION_REVOKED", "登录已失效，请重新登录");
  }
}
