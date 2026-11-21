package cn.between.common;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.UUID;
import org.slf4j.*;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

/** 请求编号由服务端生成，访问日志只记路由模板，不保存令牌、查询参数或正文。 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RequestTraceFilter extends OncePerRequestFilter {

  private static final Logger log = LoggerFactory.getLogger(
    RequestTraceFilter.class
  );

  @Override
  protected void doFilterInternal(
    HttpServletRequest request,
    HttpServletResponse response,
    FilterChain chain
  ) throws ServletException, IOException {
    String id = UUID.randomUUID().toString();
    long start = System.nanoTime();
    MDC.put("requestId", id);
    response.setHeader("X-Request-ID", id);
    try {
      chain.doFilter(request, response);
    } finally {
      var route = request.getAttribute(
        HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE
      );
      // 匹配失败时也不回退到原始 URI，防止把分享或邀请令牌写进日志。
      if (
        request.getRequestURI().startsWith("/api/") &&
        !request.getRequestURI().startsWith("/api/health/")
      ) {
        log.info(
          "HTTP method={} route={} status={} elapsedMs={}",
          request.getMethod(),
          route == null ? "/api/<unmapped>" : route,
          response.getStatus(),
          (System.nanoTime() - start) / 1_000_000
        );
      }
      MDC.remove("requestId");
    }
  }
}
