package cn.between.content;

import cn.between.auth.MemberPrincipal;
import cn.between.common.Views.PostView;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

/** 草稿和动态分开存储，任何读取都必须验证作者身份。 */
@RestController
@RequestMapping("/api/drafts")
public class DraftController {

  private final DraftService service;
  private final ContentWriteService writes;

  public DraftController(DraftService service, ContentWriteService writes) {
    this.service = service;
    this.writes = writes;
  }

  public record Input(
    @NotNull @Min(0) Long revision,
    @NotBlank String kind,
    @NotBlank String visibility,
    Long circleId,
    @NotNull @Size(max = 100) String title,
    @NotNull @Size(max = 10000) String body,
    LocalDate occurredOn,
    @NotNull @Size(max = 50) String timeLabel,
    @NotNull @Size(max = 80) String location,
    @NotNull @Size(max = 2000) String linkUrl,
    @NotNull @Size(max = 6) List<@NotBlank @Size(max = 36) String> mediaIds,
    @Size(max = 20) List<@NotNull @Positive Long> mentionUserIds,
    @Size(max = 6) Map<@NotBlank @Size(max = 36) String, @NotNull @Size(max = 300) String> mediaCaptions
  ) {
    public Input(Long revision, String kind, String visibility, Long circleId, String title, String body,
        LocalDate occurredOn, String timeLabel, String location, String linkUrl, List<String> mediaIds, List<Long> mentionUserIds) {
      this(revision, kind, visibility, circleId, title, body, occurredOn, timeLabel, location, linkUrl, mediaIds, mentionUserIds, null);
    }
    public Input(Long revision, String kind, String visibility, Long circleId, String title, String body,
        LocalDate occurredOn, String timeLabel, String location, String linkUrl, List<String> mediaIds) {
      this(revision, kind, visibility, circleId, title, body, occurredOn, timeLabel, location, linkUrl, mediaIds, null);
    }
  }

  public record Revision(@NotNull @Min(0) Long revision) {}

  @GetMapping
  public List<DraftService.DraftView> list(
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.list(p.id());
  }

  @GetMapping("/{id}")
  public DraftService.DraftView detail(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.detail(id, p.id());
  }

  @PostMapping
  public DraftService.DraftView create(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestHeader(value = "Idempotency-Key", required = false) String requestKey,
    @Valid @RequestBody Input input
  ) {
    return writes.createDraft(p.id(), input, requestKey);
  }

  @PutMapping("/{id}")
  public DraftService.DraftView save(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody Input input
  ) {
    return service.save(id, p.id(), input);
  }

  @DeleteMapping("/{id}")
  public void delete(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam Long revision
  ) {
    service.delete(id, p.id(), revision);
  }

  @PostMapping("/{id}/publish")
  public PostView publish(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestHeader(value = "Idempotency-Key", required = false) String requestKey,
    @Valid @RequestBody Revision input
  ) {
    return writes.publishDraft(id, p.id(), input.revision(), requestKey);
  }
}
