package cn.between.auth;

import cn.between.common.ApiErrorHandler;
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

  public SessionVersionFilter(AppUserMapper users, ObjectMapper json) {
    this.users = users;
    this.json = json;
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
      var account = users.selectById(principal.id());
      if (
        account == null ||
        !Objects.equals(account.authVersion, principal.authVersion())
      ) {
        var session = request.getSession(false);
        if (session != null) session.invalidate();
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
}
