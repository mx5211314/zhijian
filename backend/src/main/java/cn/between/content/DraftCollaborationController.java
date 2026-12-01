package cn.between.content;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/drafts/collaboration")
public class DraftCollaborationController {
  private final DraftCollaborationService service;

  public DraftCollaborationController(DraftCollaborationService service) {
    this.service = service;
  }

  public record CreateInput(@NotEmpty @Size(max = 20) List<@NotNull @Positive Long> collaboratorIds) {}
  public record SectionInput(@NotBlank @Size(max = 100) String title) {}
  public record SectionBodyInput(@NotNull @Min(0) Long revision, @NotNull @Size(max = 10000) String body) {}
  public record SuggestionInput(@NotBlank @Size(max = 10000) String proposedBody, @Size(max = 500) String note) {}
  public record DecisionInput(@NotNull @Min(0) Long revision, String action, Boolean accept) {
    public String resolvedAction() {
      if (action != null && !action.isBlank()) return action;
      return accept == null ? null : accept ? "ACCEPT" : "REJECT";
    }
  }
  public record PublishInput(@NotNull @Min(0) Long draftRevision,
      @NotBlank @Pattern(regexp = "[0-9a-f]{64}") String previewRevision) {}

  @GetMapping
  public List<DraftCollaborationService.CollaborationView> list(@AuthenticationPrincipal MemberPrincipal user) {
    return service.list(user.id());
  }

  @PostMapping("/from/{draftId}")
  public DraftCollaborationService.CollaborationView create(@PathVariable Long draftId,
      @AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody CreateInput input) {
    return service.create(draftId, user.id(), new DraftCollaborationService.CreateInput(input.collaboratorIds()));
  }

  @GetMapping("/{id}")
  public DraftCollaborationService.CollaborationView detail(@PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal user) {
    return service.detail(id, user.id());
  }

  @PostMapping("/{id}/sections")
  public DraftCollaborationService.CollaborationView addSection(@PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody SectionInput input) {
    return service.addSection(id, user.id(), new DraftCollaborationService.SectionInput(input.title()));
  }

  @PutMapping("/{id}/sections/{sectionId}/claim")
  public DraftCollaborationService.CollaborationView claim(@PathVariable Long id, @PathVariable Long sectionId,
      @AuthenticationPrincipal MemberPrincipal user) {
    return service.claim(id, sectionId, user.id());
  }

  @PutMapping("/{id}/sections/{sectionId}")
  public DraftCollaborationService.CollaborationView saveSection(@PathVariable Long id, @PathVariable Long sectionId,
      @AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody SectionBodyInput input) {
    return service.saveSection(id, sectionId, user.id(), new DraftCollaborationService.SectionBodyInput(input.revision(), input.body()));
  }

  @PostMapping("/{id}/sections/{sectionId}/suggestions")
  public DraftCollaborationService.CollaborationView suggest(@PathVariable Long id, @PathVariable Long sectionId,
      @AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody SuggestionInput input) {
    return service.suggest(id, sectionId, user.id(), new DraftCollaborationService.SuggestionInput(input.proposedBody(), input.note()));
  }

  @PostMapping("/{id}/suggestions/{suggestionId}/decision")
  public DraftCollaborationService.CollaborationView decide(@PathVariable Long id, @PathVariable Long suggestionId,
      @AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody DecisionInput input) {
    return service.decide(id, suggestionId, user.id(), new DraftCollaborationService.DecisionInput(input.revision(), input.resolvedAction()));
  }

  @PostMapping("/{id}/publish")
  public cn.between.common.Views.PostView publish(@PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal user,
      @RequestHeader(value = "Idempotency-Key", required = false) String requestKey,
      @Valid @RequestBody PublishInput input) {
    return service.publish(id, user.id(), input.draftRevision(), input.previewRevision(), requestKey);
  }
}
