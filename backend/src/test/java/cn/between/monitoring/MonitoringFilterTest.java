package cn.between.monitoring;

import static org.assertj.core.api.Assertions.*;

import jakarta.servlet.ServletException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.*;

class MonitoringFilterTest {

  @Test
  void unhandledExceptionIsCountedAsServerFailureAndOnce() {
    var metrics = new MonitoringMetrics();
    var filter = new MonitoringFilter(metrics);
    var request = new MockHttpServletRequest("GET", "/api/example");
    var response = new MockHttpServletResponse();
    assertThatThrownBy(() ->
      filter.doFilter(request, response, (req, res) -> {
        throw new ServletException("模拟异常");
      })
    ).isInstanceOf(ServletException.class);
    assertThat(metrics.snapshot().api().total()).isEqualTo(1);
    assertThat(metrics.snapshot().api().failed()).isEqualTo(1);
    assertThat(metrics.snapshot().routes().getFirst().route()).isEqualTo(
      "UNMATCHED"
    );
  }

  @Test
  void contextPathAndMonitoringEndpointsDoNotDistortApiTiming()
    throws Exception {
    var metrics = new MonitoringMetrics();
    var filter = new MonitoringFilter(metrics);
    for (String path : new String[] {
      "/api/health/ready",
      "/api/admin/operations/monitoring",
      "/api/monitoring/resources",
      "/assets/a.js",
    }) {
      var request = new MockHttpServletRequest("GET", "/between" + path);
      request.setContextPath("/between");
      filter.doFilter(request, new MockHttpServletResponse(), (req, res) -> {});
    }
    assertThat(metrics.snapshot().api().total()).isZero();
    var login = new MockHttpServletRequest("POST", "/between/api/auth/login");
    login.setContextPath("/between");
    filter.doFilter(login, new MockHttpServletResponse(), (req, res) ->
      ((jakarta.servlet.http.HttpServletResponse) res).setStatus(429)
    );
    assertThat(metrics.snapshot().logins().total()).isEqualTo(1);
    assertThat(metrics.snapshot().logins().failureRate()).isEqualTo(1);
    assertThat(metrics.snapshot().api().failed()).isZero();
  }
}
