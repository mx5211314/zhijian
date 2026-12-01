package cn.between.memorycall;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/circles/{circleId}/memory-calls")
public class MemoryCallController {

  private final MemoryCallService service;

  public MemoryCallController(MemoryCallService service) {
    this.service = service;
  }

  @GetMapping
  public MemoryCallService.CallPage list(
    @PathVariable Long circleId,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) Long cursor
  ) {
    return service.list(circleId, p.id(), cursor);
  }

  @PostMapping
  public MemoryCallService.Detail create(
    @PathVariable Long circleId,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody MemoryCallInputs.Create input
  ) {
    return service.create(circleId, p.id(), input);
  }

  @GetMapping("/{id}")
  public MemoryCallService.Detail detail(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) Long cursor
  ) {
    return service.detail(circleId, id, p.id(), cursor);
  }

  @PutMapping("/{id}")
  public MemoryCallService.Detail edit(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody MemoryCallInputs.Edit input
  ) {
    return service.edit(circleId, id, p.id(), input);
  }

  @PutMapping("/{id}/submission")
  public MemoryCallService.Detail submit(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody MemoryCallInputs.Submission input
  ) {
    return service.submit(circleId, id, p.id(), input);
  }

  @PostMapping("/{id}/close")
  public MemoryCallService.Detail close(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody MemoryCallInputs.Version input
  ) {
    return service.close(circleId, id, p.id(), input.revision());
  }

  @PostMapping("/{id}/reveal")
  public MemoryCallService.Detail reveal(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody MemoryCallInputs.Reveal input
  ) {
    return service.reveal(circleId, id, p.id(), input);
  }
}
