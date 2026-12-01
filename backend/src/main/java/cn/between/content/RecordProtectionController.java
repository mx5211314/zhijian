package cn.between.content;

import cn.between.auth.MemberPrincipal;
import cn.between.common.Views.PostDetail;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class RecordProtectionController {
  private final RecordTrashService trash;
  private final RecordHistoryService history;
  private final PostService posts;
  public RecordProtectionController(RecordTrashService trash, RecordHistoryService history, PostService posts) {
    this.trash = trash;
    this.history = history;
    this.posts = posts;
  }
  public record RestoreVersion(@NotNull @Min(0) Long revision) {}
  public record PurgeDeleted(@NotNull @Positive Long deletionId, @NotNull @AssertTrue Boolean confirm) {}

  @GetMapping("/api/record-protection/trash")
  public RecordTrashService.TrashPage trash(@AuthenticationPrincipal MemberPrincipal p,
      @RequestParam(required = false) Long cursor) {
    return trash.list(p.id(), cursor);
  }
  @PostMapping("/api/record-protection/trash/{type}/{id}/restore")
  public void restoreDeleted(@AuthenticationPrincipal MemberPrincipal p, @PathVariable String type, @PathVariable Long id) {
    trash.restore(type, id, p.id());
  }
  @PostMapping("/api/record-protection/trash/{type}/{id}/purge")
  public void purgeDeleted(@AuthenticationPrincipal MemberPrincipal p, @PathVariable String type,
      @PathVariable Long id, @Valid @RequestBody PurgeDeleted input) {
    trash.purge(type, id, input.deletionId(), p.id());
  }
  @PostMapping("/api/record-protection/deletions/{id}/undo")
  public void undo(@AuthenticationPrincipal MemberPrincipal p, @PathVariable Long id) {
    trash.undo(id, p.id());
  }
  @GetMapping("/api/posts/{id}/history")
  public RecordHistoryService.HistoryPage history(@AuthenticationPrincipal MemberPrincipal p, @PathVariable Long id,
      @RequestParam(required = false) Long cursor) {
    return history.list(id, p.id(), cursor);
  }
  @PostMapping("/api/posts/{id}/history/{versionId}/restore")
  public PostDetail restoreVersion(@AuthenticationPrincipal MemberPrincipal p, @PathVariable Long id,
      @PathVariable Long versionId, @Valid @RequestBody RestoreVersion input) {
    history.restore(id, versionId, p.id(), input.revision());
    return posts.detail(id, p.id());
  }
}
