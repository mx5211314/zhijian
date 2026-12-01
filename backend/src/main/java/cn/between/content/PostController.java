package cn.between.content;

import cn.between.auth.MemberPrincipal;
import cn.between.common.Views.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.Map;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/posts")
public class PostController {

  private final PostService service;
  private final ContentWriteService writes;

  public PostController(PostService service, ContentWriteService writes) {
    this.service = service;
    this.writes = writes;
  }

  public record CommentInput(
    @NotBlank(message = "写一点内容吧") @Size(max = 2000) String body,
    @Positive Long replyToCommentId,
    @Size(max = 20) List<@NotNull @Positive Long> mentionUserIds
  ) {}

  public record ContributionInput(
    @NotBlank(message = "写一点内容吧") @Size(max = 5000) String body,
    @NotNull @Size(max = 6) List<@NotBlank @Size(max = 36) String> mediaIds,
    @Size(max = 20) List<@NotNull @Positive Long> mentionUserIds,
    @Size(max = 6) Map<@NotBlank @Size(max = 36) String, @NotNull @Size(max = 300) String> mediaCaptions
  ) {}

  public record Toggle(boolean active) {}

  public record EditComment(
    @NotBlank @Size(max = 2000) String body,
    @NotNull @Min(0) Long revision,
    @Size(max = 20) List<@NotNull @Positive Long> mentionUserIds
  ) {}

  public record EditContribution(
    @NotBlank @Size(max = 5000) String body,
    @NotNull @Min(0) Long revision,
    @NotNull @Size(max = 6) List<@NotBlank @Size(max = 36) String> mediaIds,
    @Size(max = 20) List<@NotNull @Positive Long> mentionUserIds,
    @Size(max = 6) Map<@NotBlank @Size(max = 36) String, @NotNull @Size(max = 300) String> mediaCaptions
  ) {}

  @PatchMapping("/{id}")
  public PostView edit(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody EditPostInput input
  ) {
    return service.edit(id, p.id(), input);
  }

  @PatchMapping("/{id}/comments/{commentId}")
  public PostDetail editComment(
    @PathVariable Long id,
    @PathVariable Long commentId,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody EditComment input
  ) {
    return service.editComment(
      id,
      commentId,
      p.id(),
      input.body(),
      input.revision(),
      input.mentionUserIds()
    );
  }

  @PatchMapping("/{id}/contributions/{contributionId}")
  public PostDetail editContribution(
    @PathVariable Long id,
    @PathVariable Long contributionId,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody EditContribution input
  ) {
    return service.editContribution(
      id,
      contributionId,
      p.id(),
      input.body(),
      input.revision(),
      input.mediaIds(),
      input.mentionUserIds(),
      input.mediaCaptions()
    );
  }

  @GetMapping
  public FeedPage feed(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) Long circleId,
    @RequestParam(required = false) String kind,
    @RequestParam(required = false) String search,
    @RequestParam(required = false) String scope,
    @RequestParam(required = false) Long cursor,
    @RequestParam(defaultValue = "false") boolean photosOnly,
    @RequestParam(required = false) Long authorId,
    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fromDate,
    @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate toDate,
    @RequestParam(required = false) Long folderId,
    @RequestParam(required = false) String sort,
    @RequestParam(required = false) String sortCursor
  ) {
    return service.feed(
      p.id(),
      circleId,
      kind,
      search,
      scope,
      cursor,
      photosOnly,
      new PostService.SearchFilters(authorId, fromDate, toDate, folderId, sort),
      sortCursor
    );
  }

  @GetMapping("/authors")
  public List<PostService.AuthorOption> authors(@AuthenticationPrincipal MemberPrincipal p, @RequestParam(required = false) Long circleId) {
    return service.authors(p.id(), circleId);
  }

  public record MoveBookmark(@Positive Long folderId) {}

  @PutMapping("/{id}/bookmark-folder")
  public PostView moveBookmark(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody MoveBookmark input) {
    return service.moveBookmark(id, p.id(), input.folderId());
  }

  @PostMapping
  public PostView create(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestHeader(value = "Idempotency-Key", required = false) String requestKey,
    @Valid @RequestBody PostInput input
  ) {
    return writes.createPost(p.id(), input, requestKey);
  }

  @GetMapping("/{id}")
  public PostDetail detail(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.detail(id, p.id());
  }

  @DeleteMapping("/{id}")
  public RecordTrashService.DeletionReceipt delete(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.delete(id, p.id());
  }

  @PostMapping("/{id}/comments")
  public PostDetail comment(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody CommentInput input
  ) {
    return service.comment(id, p.id(), input.body(), input.replyToCommentId(), input.mentionUserIds());
  }

  @PostMapping("/{id}/contributions")
  public PostDetail contribution(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody ContributionInput input
  ) {
    return service.contribute(id, p.id(), input.body(), input.mediaIds(), input.mentionUserIds(), input.mediaCaptions());
  }

  @DeleteMapping("/{id}/comments/{commentId}")
  public void deleteComment(
    @PathVariable Long id,
    @PathVariable Long commentId,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    service.deleteComment(id, commentId, p.id());
  }

  @DeleteMapping("/{id}/contributions/{contributionId}")
  public RecordTrashService.DeletionReceipt deleteContribution(
    @PathVariable Long id,
    @PathVariable Long contributionId,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.deleteContribution(id, contributionId, p.id());
  }

  @PutMapping("/{id}/reaction")
  public PostView reaction(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestBody Toggle input
  ) {
    return service.reaction(id, p.id(), input.active());
  }

  @PutMapping("/{id}/bookmark")
  public PostView bookmark(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestBody Toggle input
  ) {
    return service.bookmark(id, p.id(), input.active());
  }

  @PostMapping("/{id}/bookmark/restore")
  public PostView restoreBookmark(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody MoveBookmark input
  ) {
    return service.restoreBookmark(id, p.id(), input.folderId());
  }
}
