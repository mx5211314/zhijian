package cn.between.operations;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.HandlerMapping;

/** 包裹整个请求，使 multipart 解析失败也能进入上传故障概览。 */
@Component
@Order(Ordered.LOWEST_PRECEDENCE)
public class OperationsFaultFilter extends OncePerRequestFilter {

  private final OperationsFaultRecorder faults;

  public OperationsFaultFilter(OperationsFaultRecorder faults) {
    this.faults = faults;
  }

  @Override
  protected void doFilterInternal(
    HttpServletRequest request,
    HttpServletResponse response,
    FilterChain chain
  ) throws ServletException, IOException {
    try {
      chain.doFilter(request, response);
    } finally {
      if (
        !Boolean.TRUE.equals(request.getAttribute("operations.maintenance"))
      ) {
        Object pattern = request.getAttribute(
          HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE
        );
        String route = pattern instanceof String value ? value : "";
        String requestId = org.slf4j.MDC.get("requestId");
        if (response.getStatus() >= 500) faults.record(
          "API",
          "HTTP_" + response.getStatus(),
          route,
          requestId
        );
        if (
          OperationsGate.upload(request) && response.getStatus() >= 400
        ) faults.record(
          "UPLOAD",
          "HTTP_" + response.getStatus(),
          route,
          requestId
        );
      }
    }
  }
}
