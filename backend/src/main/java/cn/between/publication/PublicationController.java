package cn.between.publication;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/posts/{id}")
public class PublicationController {

  private final PublicationService service;

  public PublicationController(PublicationService service) {
    this.service = service;
  }

  public record PublishInput(
    @NotNull @Min(0) Long revision,
    @NotNull @AssertTrue(message = "请先检查预览并确认公开") Boolean confirmed,
    boolean includeTime,
    boolean includeLocation,
    boolean includeLink
  ) {}

  @GetMapping("/publication")
  public PublicationService.Status status(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.status(id, p.id());
  }

  @PostMapping("/publish-public")
  public PublicationService.Status publish(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody PublishInput input
  ) {
    return service.publish(
      id,
      p.id(),
      input.revision(),
      input.confirmed(),
      new PublicationService.Options(
        input.includeTime(),
        input.includeLocation(),
        input.includeLink()
      )
    );
  }

  @DeleteMapping("/publication")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void revoke(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    service.revoke(id, p.id());
  }
}
