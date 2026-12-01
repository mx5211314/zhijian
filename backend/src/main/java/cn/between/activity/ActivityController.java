package cn.between.activity;

import cn.between.activity.ActivityContracts.*;
import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/circles/{circleId}/activities")
public class ActivityController {

  private final ActivityService activities;
  private final cn.between.occasion.OccasionService reminders;

  public ActivityController(ActivityService activities, cn.between.occasion.OccasionService reminders) {
    this.activities = activities;
    this.reminders = reminders;
  }

  @PutMapping("/{id}/reminder")
  public cn.between.occasion.OccasionContracts.Reminder reminder(@PathVariable Long circleId,@PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody cn.between.occasion.OccasionContracts.ReminderInput input) {
    return reminders.set(circleId,id,p.id(),true,input);
  }

  @GetMapping("/{id}/calendar")
  public org.springframework.http.ResponseEntity<String> calendar(@PathVariable Long circleId,@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p) {
    return org.springframework.http.ResponseEntity.ok().header("Content-Disposition","attachment; filename=activity-"+id+".ics")
      .header("Cache-Control","private, no-store").contentType(org.springframework.http.MediaType.parseMediaType("text/calendar;charset=UTF-8"))
      .body(cn.between.occasion.OccasionCalendar.activity(activities.detail(circleId,id,p.id())));
  }

  @GetMapping
  public ActivityPage list(
    @PathVariable Long circleId,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(defaultValue = "upcoming") String filter,
    @RequestParam(required = false) String cursor
  ) {
    return activities.list(circleId, p.id(), filter, cursor);
  }

  @PostMapping
  public ActivityView create(
    @PathVariable Long circleId,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody Create input
  ) {
    return activities.create(circleId, p.id(), input);
  }

  @GetMapping("/{id}")
  public ActivityView detail(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return activities.detail(circleId, id, p.id());
  }

  @PatchMapping("/{id}")
  public ActivityView edit(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody Edit input
  ) {
    return activities.edit(circleId, id, p.id(), input);
  }

  @PostMapping("/{id}/cancel")
  public ActivityView cancel(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody Cancel input
  ) {
    return activities.cancel(circleId, id, p.id(), input);
  }

  @PostMapping("/{id}/complete")
  public ActivityView complete(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody Revision input
  ) {
    return activities.complete(circleId, id, p.id(), input.revision());
  }

  @PutMapping("/{id}/response")
  public ActivityView respond(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody Response input
  ) {
    return activities.respond(circleId, id, p.id(), input.response());
  }

  @DeleteMapping("/{id}/response")
  public ActivityView withdraw(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return activities.withdraw(circleId, id, p.id());
  }

  @GetMapping("/{id}/responses")
  public ParticipantPage participants(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(defaultValue = "GOING") String response,
    @RequestParam(required = false) Long cursor
  ) {
    return activities.participants(circleId, id, p.id(), response, cursor);
  }

  @GetMapping("/{id}/memory-template")
  public MemoryTemplate memory(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return activities.memory(circleId, id, p.id());
  }
}
