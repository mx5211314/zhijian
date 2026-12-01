package cn.between.operations;

import static cn.between.operations.OperationsContracts.*;

import cn.between.admin.AdminPolicy;
import cn.between.auth.MemberPrincipal;
import cn.between.common.ApiException;
import jakarta.servlet.http.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.*;
import org.springframework.web.servlet.config.annotation.*;

@Component
public class OperationsGate implements HandlerInterceptor, WebMvcConfigurer {

  private final OperationsRepository repository;
  private final AdminPolicy admin;
  private int writes;
  private boolean frozen;

  public OperationsGate(OperationsRepository repository, AdminPolicy admin) {
    this.repository = repository;
    this.admin = admin;
  }

  @Override
  public void addInterceptors(InterceptorRegistry registry) {
    registry.addInterceptor(this).addPathPatterns("/api/**");
  }

  public static boolean upload(HttpServletRequest request) {
    String path = request.getRequestURI();
    String method = request.getMethod();
    // 物品登记、修改和交接都可直接携带照片，统一纳入上传维护与故障统计。
    boolean sharedItemUpload =
      ("POST".equals(method) &&
        path.matches("/api/circles/[0-9]+/shared-items(?:/[0-9]+/loans/[0-9]+/handover)?")) ||
      ("PATCH".equals(method) &&
        path.matches("/api/circles/[0-9]+/shared-items/[0-9]+"));
    return (
      sharedItemUpload ||
      ("POST".equals(method) &&
      (path.equals("/api/media") ||
        path.matches("/api/circles/[0-9]+/files(?:/[0-9]+/versions)?")))
    );
  }

  private boolean exempt(String path) {
    return (
      path.startsWith("/api/admin/operations") ||
      path.equals("/api/admin/capabilities") ||
      path.equals("/api/operations/status") ||
      path.equals("/api/monitoring/resources") ||
      path.startsWith("/api/health/") ||
      java.util.Set.of(
        "/api/auth/csrf",
        "/api/auth/config",
        "/api/auth/me",
        "/api/auth/login",
        "/api/auth/logout"
      ).contains(path)
    );
  }

  @Override
  public synchronized boolean preHandle(
    HttpServletRequest request,
    HttpServletResponse response,
    Object handler
  ) {
    if (exempt(request.getRequestURI())) return true;
    boolean write = !java.util.Set.of("GET", "HEAD", "OPTIONS").contains(
      request.getMethod()
    );
    var state = repository.maintenance();
    var auth = SecurityContextHolder.getContext().getAuthentication();
    boolean manager =
      auth != null &&
      auth.getPrincipal() instanceof MemberPrincipal p &&
      admin.canManage(p.id());
    if (
      (frozen && write) ||
      (state.enabled() &&
        !manager &&
        (state.mode() == Mode.UNAVAILABLE ||
          (state.mode() == Mode.READ_ONLY && write) ||
          (state.mode() == Mode.PAUSE_UPLOADS && upload(request))))
    ) {
      request.setAttribute("operations.maintenance", true);
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        "SITE_MAINTENANCE",
        state.message()
      );
    }
    if (write) {
      writes++;
      request.setAttribute("operations.write", true);
    }
    return true;
  }

  @Override
  public void afterCompletion(
    HttpServletRequest request,
    HttpServletResponse response,
    Object handler,
    Exception failure
  ) {
    synchronized (this) {
      if (Boolean.TRUE.equals(request.getAttribute("operations.write"))) {
        writes--;
        notifyAll();
      }
    }
  }

  public synchronized void freeze() {
    var state = repository.maintenance();
    if (
      !state.enabled() || state.mode() == Mode.PAUSE_UPLOADS
    ) throw new ApiException(
      HttpStatus.CONFLICT,
      "BACKUP_NEEDS_MAINTENANCE",
      "请先开启只读或暂停访问维护，再创建备份"
    );
    frozen = true;
    long deadline =
      System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(30);
    while (writes > 0) {
      if (System.nanoTime() > deadline) {
        frozen = false;
        throw new IllegalStateException("业务写入未及时结束");
      }
      try {
        wait(100);
      } catch (InterruptedException interrupted) {
        frozen = false;
        Thread.currentThread().interrupt();
        throw new IllegalStateException("备份等待中断");
      }
    }
  }

  public synchronized void unfreeze() {
    frozen = false;
    notifyAll();
  }

  public void background(Runnable work) {
    synchronized (this) {
      if (frozen) return;
      writes++;
    }
    try {
      work.run();
    } finally {
      synchronized (this) {
        writes--;
        notifyAll();
      }
    }
  }
}
