package cn.between.safety;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

@RestController
@Validated
@RequestMapping("/api")
public class SafetyController {

  private final BlockService blocks;
  private final ReportService reports;

  public SafetyController(BlockService blocks, ReportService reports) {
    this.blocks = blocks;
    this.reports = reports;
  }

  public record ReportInput(
    @NotBlank String targetType,
    @NotNull @Positive Long targetId,
    @NotBlank String reason,
    @Size(max = 1000) String details
  ) {}

  public record Decision(
    @NotBlank String action,
    @NotBlank @Size(max = 500) String note,
    @Min(0) Long targetRevision
  ) {}

  public record PublicReportInput(
    @NotBlank String reason,
    @Size(max = 1000) String details
  ) {}

  @PostMapping("/public/posts/{token}/reports")
  public ReportService.ReportView reportPublic(
    @PathVariable String token,
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody PublicReportInput input
  ) {
    return reports.createPublic(
      principal.id(),
      token,
      input.reason(),
      input.details()
    );
  }

  @GetMapping("/blocks")
  public List<BlockService.BlockView> blocks(
    @AuthenticationPrincipal MemberPrincipal principal
  ) {
    return blocks.list(principal.id());
  }

  @PostMapping("/blocks/{userId}")
  public void block(
    @AuthenticationPrincipal MemberPrincipal principal,
    @PathVariable @Positive Long userId
  ) {
    blocks.add(principal.id(), userId);
  }

  @DeleteMapping("/blocks/{userId}")
  public void unblock(
    @AuthenticationPrincipal MemberPrincipal principal,
    @PathVariable @Positive Long userId
  ) {
    blocks.remove(principal.id(), userId);
  }

  @GetMapping("/reports")
  public ReportService.Page<ReportService.ReportView> mine(
    @AuthenticationPrincipal MemberPrincipal principal,
    @RequestParam(required = false) @Positive Long cursor
  ) {
    return reports.mine(principal.id(), cursor);
  }

  @PostMapping("/reports")
  public ReportService.ReportView report(
    @AuthenticationPrincipal MemberPrincipal principal,
    @Valid @RequestBody ReportInput input
  ) {
    return reports.create(
      principal.id(),
      input.targetType(),
      input.targetId(),
      input.reason(),
      input.details()
    );
  }

  @GetMapping("/moderation/capabilities")
  public Map<String, Boolean> capabilities(
    @AuthenticationPrincipal MemberPrincipal principal
  ) {
    return Map.of("canReview", reports.canReview(principal.id()));
  }

  @GetMapping("/moderation/reports")
  public ReportService.Page<ReportService.QueueView> queue(
    @AuthenticationPrincipal MemberPrincipal principal,
    @RequestParam(required = false) @Positive Long cursor
  ) {
    return reports.queue(principal.id(), cursor);
  }

  @PostMapping("/moderation/reports/{id}/decision")
  public ReportService.ReportView decide(
    @AuthenticationPrincipal MemberPrincipal principal,
    @PathVariable @Positive Long id,
    @Valid @RequestBody Decision input
  ) {
    return reports.decide(
      id,
      principal.id(),
      input.action(),
      input.note(),
      input.targetRevision()
    );
  }
}
