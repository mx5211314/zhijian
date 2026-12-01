package cn.between.relationship;

import static cn.between.relationship.RelationshipContracts.*;

import cn.between.auth.MemberPrincipal;
import cn.between.common.CursorPage;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/relationship-archives")
public class RelationshipController {
  private final RelationshipService service;
  public RelationshipController(RelationshipService service) { this.service = service; }

  @GetMapping
  public CursorPage<ArchiveSummary> list(@AuthenticationPrincipal MemberPrincipal p,
      @RequestParam(defaultValue = "") String search, @RequestParam(required = false) Long cursor,
      @RequestParam(defaultValue = "30") int limit) {
    return service.list(p.id(), search, cursor, limit);
  }
  @GetMapping("/people")
  public List<Person> people(@AuthenticationPrincipal MemberPrincipal p) { return service.people(p.id()); }
  @PostMapping
  public ArchiveView create(@AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody ArchiveInput input) {
    return service.create(p.id(), input);
  }
  @GetMapping("/{id}")
  public ArchiveView get(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) { return service.get(p.id(), id); }
  @PutMapping("/{id}")
  public ArchiveView edit(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody ArchiveInput input) {
    return service.edit(p.id(), id, input);
  }
  @DeleteMapping("/{id}")
  public void delete(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) { service.delete(p.id(), id); }
  @PostMapping("/{id}/entries")
  public EntryView addEntry(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody EntryInput input) {
    return service.addEntry(p.id(), id, input);
  }
  @PutMapping("/{id}/entries/{entryId}")
  public EntryView editEntry(@PathVariable Long id, @PathVariable Long entryId,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody EntryInput input) {
    return service.editEntry(p.id(), id, entryId, input);
  }
  @DeleteMapping("/{id}/entries/{entryId}")
  public void deleteEntry(@PathVariable Long id, @PathVariable Long entryId, @AuthenticationPrincipal MemberPrincipal p) {
    service.deleteEntry(p.id(), id, entryId);
  }
  @GetMapping("/{id}/records")
  public CursorPage<SharedRecord> records(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p,
      @RequestParam(required = false) Long cursor, @RequestParam(defaultValue = "30") int limit) {
    return service.records(p.id(), id, cursor, limit);
  }
  @GetMapping("/{id}/memory-list")
  public MemoryList memoryList(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) { return service.memoryList(p.id(), id); }
  @GetMapping("/received")
  public List<ReceivedSummary> received(@AuthenticationPrincipal MemberPrincipal p) { return service.received(p.id()); }
  @GetMapping("/received/{id}")
  public ReceivedView receivedDetail(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) { return service.receivedDetail(p.id(), id); }
}
