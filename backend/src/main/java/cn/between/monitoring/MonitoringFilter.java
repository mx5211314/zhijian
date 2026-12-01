package cn.between.monitoring;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

/** 位于安全过滤链之外，同时观测 CSRF、鉴权和 multipart 拒绝。 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 20)
public class MonitoringFilter extends OncePerRequestFilter {

  private final MonitoringMetrics metrics;

  public MonitoringFilter(MonitoringMetrics metrics) {
    this.metrics = metrics;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    String path = request
      .getRequestURI()
      .substring(request.getContextPath().length());
    return (
      !path.startsWith("/api/") ||
      path.startsWith("/api/health/") ||
      path.equals("/api/monitoring/resources") ||
      path.equals("/api/admin/operations/monitoring")
    );
  }

  @Override
  protected void doFilterInternal(
    HttpServletRequest request,
    HttpServletResponse response,
    FilterChain chain
  ) throws ServletException, IOException {
    long start = System.nanoTime();
    boolean completed = false;
    try {
      chain.doFilter(request, response);
      completed = true;
    } finally {
      Object pattern = request.getAttribute(
        HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE
      );
      String route = pattern instanceof String value ? value : "UNMATCHED";
      String path = request
        .getRequestURI()
        .substring(request.getContextPath().length());
      boolean post = "POST".equals(request.getMethod());
      metrics.request(
        request.getMethod(),
        route,
        completed ? response.getStatus() : Math.max(500, response.getStatus()),
        System.nanoTime() - start,
        (post && path.equals("/api/media")) ||
          Boolean.TRUE.equals(
            request.getAttribute(MonitoringUploadObserver.ATTRIBUTE)
          ),
        post && path.equals("/api/auth/login")
      );
    }
  }
}
