package cn.between.todo;

import cn.between.auth.MemberPrincipal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class CircleTodoController {
  private final CircleTodoService service;

  public CircleTodoController(CircleTodoService service) { this.service = service; }

  @GetMapping("/api/circle-todos")
  public List<CircleTodoService.Todo> list(@AuthenticationPrincipal MemberPrincipal principal,
      @RequestParam(required = false) Long circleId) {
    return service.list(principal.id(), circleId);
  }
}
