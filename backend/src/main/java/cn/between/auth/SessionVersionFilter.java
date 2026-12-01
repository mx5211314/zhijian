package cn.between.auth;

import cn.between.common.ApiErrorHandler;
import cn.between.common.ApiException;
import cn.between.persistence.AppUserMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.Objects;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/** 账号认证版本变化后，所有浏览器的旧 Session 在下一次请求立即失效。 */
public class SessionVersionFilter extends OncePerRequestFilter {

  private final AppUserMapper users;
  private final ObjectMapper json;
  private final DeviceSessionService devices;

  public SessionVersionFilter(AppUserMapper users, ObjectMapper json, DeviceSessionService devices) {
    this.users = users;
    this.json = json;
    this.devices = devices;
  }

  @Override
  protected void doFilterInternal(
    HttpServletRequest request,
    HttpServletResponse response,
    FilterChain chain
  ) throws ServletException, IOException {
    var authentication = SecurityContextHolder.getContext().getAuthentication();
    if (
      authentication != null &&
      authentication.getPrincipal() instanceof MemberPrincipal principal
    ) {
      var session = request.getSession(false);
      boolean valid;
      try {
        // 只锁认证校验，避免普通业务请求阻塞同浏览器的其他请求。
        synchronized (SessionIdentity.mutex(session)) {
          valid = valid(SessionIdentity.refresh(principal, session), request, session);
        }
      } catch (ApiException changedIdentity) {
        if (!"SESSION_REVOKED".equals(changedIdentity.code)) throw changedIdentity;
        valid = false;
      }
      if (!valid) {
        SecurityContextHolder.clearContext();
        response.setStatus(401);
        response.setContentType("application/json;charset=UTF-8");
        json.writeValue(
          response.getOutputStream(),
          ApiErrorHandler.body("SESSION_REVOKED", "登录已失效，请重新登录")
        );
        return;
      }
    }
    chain.doFilter(request, response);
  }

  private boolean valid(MemberPrincipal principal, HttpServletRequest request, HttpSession session) {
    var account = users.selectById(principal.id());
    if (account != null && Objects.equals(account.authVersion, principal.authVersion())
      && devices.checkAndTouch(principal, request)) return true;
    if (session != null) {
      try {
        session.invalidate();
      } catch (IllegalStateException alreadyInvalidated) {
        // 另一个退出请求已完成会话清理，继续返回统一的失效响应。
      }
    }
    return false;
  }
}
