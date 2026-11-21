package cn.between.content;

import cn.between.auth.MemberPrincipal;
import cn.between.common.Views.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/posts")
public class PostController {

  private final PostService service;

  public PostController(PostService service) {
    this.service = service;
  }

  public record CommentInput(
    @NotBlank(message = "写一点内容吧") @Size(max = 2000) String body
  ) {}

  public record ContributionInput(
    @NotBlank(message = "写一点内容吧") @Size(max = 5000) String body,
    @NotNull @Size(max = 6) List<@NotBlank @Size(max = 36) String> mediaIds
  ) {}

  public record Toggle(boolean active) {}

  public record EditComment(
    @NotBlank @Size(max = 2000) String body,
    @NotNull @Min(0) Long revision
  ) {}

  public record EditContribution(
    @NotBlank @Size(max = 5000) String body,
    @NotNull @Min(0) Long revision,
    @NotNull @Size(max = 6) List<@NotBlank @Size(max = 36) String> mediaIds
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
      input.revision()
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
      input.mediaIds()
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
    @RequestParam(defaultValue = "false") boolean photosOnly
  ) {
    return service.feed(
      p.id(),
      circleId,
      kind,
      search,
      scope,
      cursor,
      photosOnly
    );
  }

  @PostMapping
  public PostView create(
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody PostInput input
  ) {
    return service.create(p.id(), input);
  }

  @GetMapping("/{id}")
  public PostDetail detail(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.detail(id, p.id());
  }

  @DeleteMapping("/{id}")
  public void delete(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    service.delete(id, p.id());
  }

  @PostMapping("/{id}/comments")
  public PostDetail comment(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody CommentInput input
  ) {
    return service.comment(id, p.id(), input.body());
  }

  @PostMapping("/{id}/contributions")
  public PostDetail contribution(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody ContributionInput input
  ) {
    return service.contribute(id, p.id(), input.body(), input.mediaIds());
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
  public void deleteContribution(
    @PathVariable Long id,
    @PathVariable Long contributionId,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    service.deleteContribution(id, contributionId, p.id());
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
}
