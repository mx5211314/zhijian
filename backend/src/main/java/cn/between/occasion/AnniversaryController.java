package cn.between.occasion;

import static cn.between.occasion.OccasionContracts.*;
import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/circles/{circleId}/anniversaries")
public class AnniversaryController {
  private final AnniversaryService service;
  private final OccasionService reminders;
  public AnniversaryController(AnniversaryService service,OccasionService reminders) {this.service=service;this.reminders=reminders;}
  @GetMapping public List<AnniversaryView> list(@PathVariable Long circleId,@AuthenticationPrincipal MemberPrincipal p) {return service.list(circleId,p.id());}
  @PostMapping public AnniversaryView create(@PathVariable Long circleId,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody Create input) {return service.create(circleId,p.id(),input);}
  @GetMapping("/{id}") public AnniversaryView detail(@PathVariable Long circleId,@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p) {return service.detail(circleId,id,p.id());}
  @PatchMapping("/{id}") public AnniversaryView edit(@PathVariable Long circleId,@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody Edit input) {return service.edit(circleId,id,p.id(),input);}
  @DeleteMapping("/{id}") public void delete(@PathVariable Long circleId,@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@RequestParam Long revision) {service.delete(circleId,id,p.id(),revision);}
  @PutMapping("/{id}/reminder") public Reminder reminder(@PathVariable Long circleId,@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody ReminderInput input) {return reminders.set(circleId,id,p.id(),false,input);}
  @GetMapping("/{id}/memories") public MemoryPage memories(@PathVariable Long circleId,@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@RequestParam(required=false) Long cursor) {return service.memories(circleId,id,p.id(),cursor);}
  @GetMapping("/{id}/calendar") public ResponseEntity<String> calendar(@PathVariable Long circleId,@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p) {
    return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=anniversary-"+id+".ics").header(HttpHeaders.CACHE_CONTROL,"private, no-store")
      .contentType(MediaType.parseMediaType("text/calendar;charset=UTF-8")).body(OccasionCalendar.anniversary(service.detail(circleId,id,p.id())));
  }
}
