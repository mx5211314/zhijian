package cn.between.circle;

import cn.between.auth.MemberPrincipal;
import cn.between.common.Views.*;
import cn.between.media.CirclePhotoService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class CircleController {

  private final CircleService service;
  private final CirclePhotoService photos;

  public CircleController(CircleService service, CirclePhotoService photos) {
    this.service = service;
    this.photos = photos;
  }

  public record CreateCircle(
    @NotBlank(message = "给圈子起个名字吧") @Size(max = 40) String name,
    @NotNull @Size(max = 300) String description,
    @NotBlank String coverKey,
    @Valid Appearance appearance
  ) {}

  public record UpdateCircle(
    @NotBlank @Size(max = 40) String name,
    @NotNull @Size(max = 300) String description,
    @NotBlank String coverKey,
    @Valid Appearance appearance
  ) {}

  public record Appearance(
    @Pattern(regexp = "[0-9a-f-]{36}") String mediaId,
    @NotNull @Min(0) @Max(100) Integer position,
    @NotBlank @Pattern(regexp = "forest|sea|sunset|dusk") String theme
  ) {}

  public record RoleUpdate(
    @NotBlank String role,
    @NotBlank(message = "操作原因不能为空") @Size(max = 200) String reason
  ) {}

  public record TransferOwner(
    @NotNull Long memberId,
    @NotBlank(message = "操作原因不能为空") @Size(max = 200) String reason
  ) {}

  public record MemberAction(@NotBlank(message = "操作原因不能为空") @Size(max = 200) String reason) {}

  public record Announcement(
    @NotNull @Size(max = 2000, message = "公告最多 2000 个字符") String text
  ) {}

  @PatchMapping("/api/circles/{id}/announcement")
  public CircleView announcement(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody Announcement input
  ) {
    return service.announcement(id, p.id(), input.text());
  }

  @GetMapping("/api/circles/{id}/invites")
  public List<CircleService.InviteSummary> invitations(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.invitations(id, p.id());
  }

  @GetMapping("/api/circles")
  public List<CircleView> list(@AuthenticationPrincipal MemberPrincipal p) {
    return service.list(p.id());
  }

  @GetMapping("/api/circles/archived")
  public List<CircleView> archived(@AuthenticationPrincipal MemberPrincipal p) {
    return service.archivedByOwner(p.id());
  }

  @GetMapping("/api/circles/page")
  public cn.between.common.CursorPage<CircleView> page(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) String cursor
  ) {
    return service.page(p.id(), cursor, false);
  }

  @GetMapping("/api/circles/archived/page")
  public cn.between.common.CursorPage<CircleView> archivedPage(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) String cursor
  ) {
    return service.page(p.id(), cursor, true);
  }

  @PostMapping("/api/circles")
  public CircleView create(
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody CreateCircle input
  ) {
    return service.create(
      p.id(),
      input.name(),
      input.description(),
      input.coverKey(),
      input.appearance()
    );
  }

  @GetMapping("/api/circles/{id}")
  public CircleView detail(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.detail(id, p.id());
  }

  @GetMapping("/api/circles/{id}/photos")
  public CirclePhotoPage photos(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) String cursor,
    @RequestParam(required = false) String month,
    @RequestParam(required = false) String search
  ) {
    return photos.list(id, p.id(), cursor, month, search);
  }

  @PatchMapping("/api/circles/{id}")
  public CircleView update(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody UpdateCircle input
  ) {
    return service.update(
      id,
      p.id(),
      new CircleService.UpdateCircle(
        input.name(),
        input.description(),
        input.coverKey()
      ),
      input.appearance()
    );
  }

  @GetMapping("/api/circles/{id}/members")
  public List<MemberView> members(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.members(id, p.id());
  }

  @GetMapping("/api/circles/{id}/members/management")
  public CircleMembersView memberManagement(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.memberManagement(id, p.id());
  }

  @DeleteMapping("/api/circles/{id}/members/{memberId}")
  public void remove(
    @PathVariable Long id,
    @PathVariable Long memberId,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody MemberAction input
  ) {
    service.removeMember(id, memberId, p.id(), input.reason());
  }

  @PatchMapping("/api/circles/{id}/members/{memberId}/role")
  public void role(
    @PathVariable Long id,
    @PathVariable Long memberId,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody RoleUpdate input
  ) {
    service.setMemberRole(id, memberId, input.role(), p.id(), input.reason());
  }

  @PostMapping("/api/circles/{id}/transfer-owner")
  public void transfer(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody TransferOwner input
  ) {
    service.transferOwner(id, input.memberId(), p.id(), input.reason());
  }

  @PostMapping("/api/circles/{id}/archive")
  public void archive(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    service.archive(id, p.id());
  }

  @PostMapping("/api/circles/{id}/restore")
  public void restore(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    service.restore(id, p.id());
  }

  @PostMapping("/api/circles/{id}/invites")
  public CircleService.InviteView invite(
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.invite(id, p.id());
  }

  @DeleteMapping("/api/circles/{id}/invites/{inviteId}")
  public void revoke(
    @PathVariable Long id,
    @PathVariable Long inviteId,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    service.revoke(id, inviteId, p.id());
  }

  @GetMapping("/api/invitations/{token}")
  public Map<String, Object> invitation(
    @PathVariable String token,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.preview(token, p == null ? null : p.id());
  }

  public record ApplyInvitation(@Size(max = 200) String message) {}

  @PostMapping("/api/invitations/{token}/accept")
  public JoinRequestService.RequestView accept(
    @PathVariable String token,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody(required = false) ApplyInvitation input
  ) {
    return service.request(
      token,
      p.id(),
      input == null ? null : input.message()
    );
  }
}
