package cn.between.memorygame;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/circles/{circleId}/memory-games")
public class MemoryGameController {
  private final MemoryGameService service;

  public MemoryGameController(MemoryGameService service) {
    this.service = service;
  }

  @GetMapping
  public MemoryGameService.Page list(
    @PathVariable Long circleId,
    @AuthenticationPrincipal MemberPrincipal principal,
    @RequestParam(required = false) Long cursor
  ) {
    return service.list(circleId, principal.id(), cursor);
  }

  @PostMapping
  public MemoryGameService.Detail create(
    @PathVariable Long circleId,
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody MemoryGameInputs.Create input
  ) {
    return service.create(circleId, principal.id(), input);
  }

  @GetMapping("/{id}")
  public MemoryGameService.Detail detail(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal principal,
    @RequestParam(required = false) Long cursor
  ) {
    return service.detail(circleId, id, principal.id(), cursor);
  }

  @PutMapping("/{id}")
  public MemoryGameService.Detail update(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody MemoryGameInputs.Update input
  ) {
    return service.update(circleId, id, principal.id(), input);
  }

  @GetMapping("/{id}/editing")
  public MemoryGameService.Detail editing(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal principal
  ) {
    return service.editing(circleId, id, principal.id());
  }

  @PutMapping("/{id}/submission")
  public MemoryGameService.Detail submit(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody MemoryGameInputs.Submission input
  ) {
    return service.submit(circleId, id, principal.id(), input);
  }

  @PostMapping("/{id}/reveal")
  public MemoryGameService.Detail reveal(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody MemoryGameInputs.Reveal input
  ) {
    return service.reveal(circleId, id, principal.id(), input);
  }
}
