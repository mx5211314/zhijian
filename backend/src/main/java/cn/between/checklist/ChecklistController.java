package cn.between.checklist;

import cn.between.auth.MemberPrincipal;
import cn.between.checklist.ChecklistContracts.*;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/circles/{circleId}/checklists")
public class ChecklistController {
  private final ChecklistService service;
  public ChecklistController(ChecklistService service) { this.service = service; }
  @GetMapping public ListPage lists(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p,
      @RequestParam(defaultValue = "all") String category, @RequestParam(required = false) Long cursor) {
    return service.lists(circleId, p.id(), category, cursor);
  }
  @PostMapping public ListView create(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody CreateList input) {
    return service.create(circleId, p.id(), input);
  }
  @GetMapping("/{listId}") public Detail detail(@PathVariable Long circleId, @PathVariable Long listId,
      @AuthenticationPrincipal MemberPrincipal p, @RequestParam(defaultValue = "all") String filter, @RequestParam(required = false) Long cursor) {
    return service.detail(circleId, listId, p.id(), filter, cursor);
  }
  @PatchMapping("/{listId}") public ListView edit(@PathVariable Long circleId, @PathVariable Long listId,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody EditList input) { return service.edit(circleId, listId, p.id(), input); }
  @DeleteMapping("/{listId}") @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
  public void deleteList(@PathVariable Long circleId, @PathVariable Long listId, @AuthenticationPrincipal MemberPrincipal p, @RequestParam Long revision) {
    service.deleteList(circleId, listId, p.id(), revision);
  }
  @PostMapping("/{listId}/items") public ItemView add(@PathVariable Long circleId, @PathVariable Long listId,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody CreateItem input) { return service.add(circleId, listId, p.id(), input); }
  @PatchMapping("/{listId}/items/{id}") public ItemView editItem(@PathVariable Long circleId, @PathVariable Long listId, @PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody EditItem input) { return service.editItem(circleId, listId, id, p.id(), input); }
  @DeleteMapping("/{listId}/items/{id}") @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
  public void deleteItem(@PathVariable Long circleId, @PathVariable Long listId, @PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal p, @RequestParam Long revision) { service.deleteItem(circleId, listId, id, p.id(), revision); }
  @PutMapping("/{listId}/items/{id}/claim") public ItemView claim(@PathVariable Long circleId, @PathVariable Long listId, @PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Claim input) { return service.claim(circleId, listId, id, p.id(), input); }
  @PutMapping("/{listId}/items/{id}/completion") public ItemView complete(@PathVariable Long circleId, @PathVariable Long listId, @PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Completion input) { return service.complete(circleId, listId, id, p.id(), input); }
  @PostMapping("/{listId}/items/{id}/memory") public MemoryResult memory(@PathVariable Long circleId, @PathVariable Long listId, @PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody MemoryInput input) { return service.memory(circleId, listId, id, p.id(), input); }
}
