package cn.between.habit;

import static cn.between.habit.HabitContracts.*;
import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/circles/{circleId}/habits")
public class HabitController {
  private final HabitService service;
  public HabitController(HabitService service) { this.service = service; }

  @GetMapping
  public HabitPage list(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p,
      @RequestParam(required = false) Long cursor) { return service.list(circleId, p.id(), cursor); }
  @PostMapping("/current")
  public HabitPage current(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p) { return service.current(circleId, p.id()); }
  @PostMapping("/weekly")
  public WeeklyQuestion weekly(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p) { return service.weekly(circleId, p.id()); }
  @PostMapping
  public Detail create(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p,
      @Valid @RequestBody TravelInput input) { return service.create(circleId, p.id(), input); }
  @GetMapping("/{id}")
  public Detail detail(@PathVariable Long circleId, @PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p,
      @RequestParam(required = false) Long cursor) { return service.detail(circleId, id, p.id(), cursor); }
  @PatchMapping("/{id}")
  public Detail edit(@PathVariable Long circleId, @PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p,
      @Valid @RequestBody EditInput input) { return service.edit(circleId, id, p.id(), input); }
  @PostMapping("/{id}/finish")
  public Detail finish(@PathVariable Long circleId, @PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p,
      @Valid @RequestBody RevisionInput input) { return service.finish(circleId, id, p.id(), input); }
  @PutMapping("/{id}/entries/{date}")
  public Detail save(@PathVariable Long circleId, @PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p,
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
      @Valid @RequestBody EntryInput input) { return service.save(circleId, id, p.id(), date, input); }
  @DeleteMapping("/{id}/entries/{date}")
  public Detail delete(@PathVariable Long circleId, @PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p,
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date, @RequestParam Long revision) {
    return service.delete(circleId, id, p.id(), date, revision);
  }
}
