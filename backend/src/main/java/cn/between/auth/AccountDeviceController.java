package cn.between.auth;

import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AccountDeviceController {
  private final DeviceSessionService devices;
  private final SecurityEventService events;

  public AccountDeviceController(DeviceSessionService devices, SecurityEventService events) {
    this.devices = devices;
    this.events = events;
  }

  @GetMapping("/devices")
  public List<DeviceSessionService.DeviceView> devices(@AuthenticationPrincipal MemberPrincipal principal, HttpServletRequest request) {
    return devices.list(principal, request);
  }

  @DeleteMapping("/devices/{id}")
  public DeviceSessionService.SignedOut revoke(@AuthenticationPrincipal MemberPrincipal principal, @PathVariable String id, HttpServletRequest request) {
    var session = request.getSession(false);
    synchronized (SessionIdentity.mutex(session)) {
      var result = devices.revoke(SessionIdentity.refresh(principal, session), id, request);
      if (result.current()) {
        session.invalidate();
        SecurityContextHolder.clearContext();
      }
      return result;
    }
  }

  @PostMapping("/devices/logout-others")
  public DeviceSessionService.OthersSignedOut others(@AuthenticationPrincipal MemberPrincipal principal, HttpServletRequest request, HttpServletResponse response) {
    var session = request.getSession(false);
    synchronized (SessionIdentity.mutex(session)) {
      // 服务代理返回前已提交数据库并保存新身份，旧请求只能在此后重新校验。
      return devices.revokeOthers(SessionIdentity.refresh(principal, session), request, response);
    }
  }

  @GetMapping("/security/events")
  public SecurityEventService.EventPage events(@AuthenticationPrincipal MemberPrincipal principal, @RequestParam(required = false) @Positive Long cursor) {
    return events.list(principal.id(), cursor);
  }

  @GetMapping("/security/summary")
  public SecurityEventService.Summary summary(@AuthenticationPrincipal MemberPrincipal principal) {
    return events.summary(principal.id());
  }

  public record ReadEvents(@NotNull @Positive Long throughId) {}

  @PutMapping("/security/events/read")
  public SecurityEventService.Summary read(@AuthenticationPrincipal MemberPrincipal principal, @Valid @RequestBody ReadEvents input) {
    return events.read(principal.id(), input.throughId());
  }
}
