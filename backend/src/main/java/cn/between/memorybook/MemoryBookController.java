package cn.between.memorybook;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/memory-books")
public class MemoryBookController {
  private final MemoryBookService service;
  public MemoryBookController(MemoryBookService service) { this.service=service; }
  @GetMapping public List<MemoryBookService.Summary> list(@AuthenticationPrincipal MemberPrincipal p) { return service.list(p.id()); }
  @GetMapping("/sources") public MemoryBookService.SourcePage sources(@AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required=false) Long circleId,@RequestParam(required=false) LocalDate from,@RequestParam(required=false) LocalDate to,
    @RequestParam(required=false) String search,@RequestParam(required=false) Long cursor) { return service.sources(p.id(),circleId,from,to,search,cursor); }
  @PostMapping public MemoryBookService.Detail create(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody MemoryBookInputs.Create input) { return service.create(p.id(),input); }
  @GetMapping("/{id}") public MemoryBookService.Detail detail(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p) { return service.detail(id,p.id()); }
  @PutMapping("/{id}") public MemoryBookService.Detail edit(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody MemoryBookInputs.Edit input) { return service.edit(id,p.id(),input); }
  @PostMapping("/{id}/entries") public MemoryBookService.Detail add(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody MemoryBookInputs.Source input) { return service.add(id,p.id(),input); }
  @PostMapping("/{id}/confirm") public MemoryBookService.Detail confirm(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody MemoryBookInputs.Confirm input) { return service.confirm(id,p.id(),input); }
  @DeleteMapping("/{id}") public void delete(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@RequestParam long revision) { service.delete(id,p.id(),revision); }
  @PostMapping("/{id}/invitations") public MemoryBookService.Detail invite(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody MemoryBookInputs.Invitation input) { return service.invite(id,p.id(),input); }
  @PostMapping("/{id}/submissions") public MemoryBookService.Detail submit(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody MemoryBookInputs.Submission input) { return service.submit(id,p.id(),input); }
  @PostMapping("/{id}/submissions/{submissionId}/decision") public MemoryBookService.Detail decide(@PathVariable Long id,@PathVariable Long submissionId,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody MemoryBookInputs.Decision input) { return service.decide(id,submissionId,p.id(),input); }
  @DeleteMapping("/{id}/submissions/{submissionId}") public MemoryBookService.Detail withdraw(@PathVariable Long id,@PathVariable Long submissionId,@AuthenticationPrincipal MemberPrincipal p) { return service.withdraw(id,submissionId,p.id()); }
}
