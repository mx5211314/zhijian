package cn.between.preservation;

import cn.between.auth.MemberPrincipal;
import cn.between.common.ApiException;
import jakarta.validation.Valid;
import java.io.IOException;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import static cn.between.preservation.PreservationContracts.*;

@RestController
@RequestMapping("/api/preservation")
public class PreservationController {
  private final PreservationService service;
  private final AccountArchiveService archives;

  public PreservationController(PreservationService service, AccountArchiveService archives) {
    this.service = service;
    this.archives = archives;
  }

  @GetMapping("/status")
  public Status status(@AuthenticationPrincipal MemberPrincipal user) {
    return service.status(user.id());
  }

  @GetMapping("/settings")
  public Settings settings(@AuthenticationPrincipal MemberPrincipal user) {
    return service.settings(user.id());
  }

  @PutMapping("/settings")
  public Settings settings(@AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody SettingsInput input) {
    return service.update(user.id(), input);
  }

  @GetMapping("/records")
  public RecordPage records(@AuthenticationPrincipal MemberPrincipal user,
      @RequestParam(defaultValue = "all") String filter, @RequestParam(required = false) Long cursor) {
    return service.records(user.id(), filter, cursor);
  }

  @PutMapping("/records/{id}")
  public SavedRecord saveRecord(@AuthenticationPrincipal MemberPrincipal user, @PathVariable Long id,
      @Valid @RequestBody SavedInput input) {
    return service.saveRecord(user.id(), id, input.saved());
  }

  @GetMapping("/circles")
  public java.util.List<CircleArchive> circles(@AuthenticationPrincipal MemberPrincipal user) {
    return service.circles(user.id());
  }

  @GetMapping("/contacts")
  public java.util.List<Contact> contacts(@AuthenticationPrincipal MemberPrincipal user) {
    return service.contacts(user.id());
  }

  @PostMapping("/contacts")
  public java.util.List<Contact> addContact(@AuthenticationPrincipal MemberPrincipal user,
      @Valid @RequestBody ContactInput input) {
    return service.addContact(user.id(), input);
  }

  @GetMapping("/contact-requests")
  public java.util.List<Contact> requests(@AuthenticationPrincipal MemberPrincipal user) {
    return service.incoming(user.id());
  }

  @PutMapping("/contact-requests/{id}")
  public java.util.List<Contact> accept(@AuthenticationPrincipal MemberPrincipal user, @PathVariable Long id,
      @Valid @RequestBody AcceptInput input) {
    return service.accept(user.id(), id, input.accepted());
  }

  @DeleteMapping("/contacts/{id}")
  public ResponseEntity<Void> removeContact(@AuthenticationPrincipal MemberPrincipal user, @PathVariable Long id) {
    service.removeContact(user.id(), id);
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/notices")
  public NoticePage notices(@AuthenticationPrincipal MemberPrincipal user,
      @RequestParam(required = false) Long cursor) {
    return service.notices(user.id(), cursor);
  }

  @PostMapping("/notices/read")
  public ResponseEntity<Void> readNotices(@AuthenticationPrincipal MemberPrincipal user,
      @Valid @RequestBody NoticeRead input) {
    service.read(user.id(), input.throughId());
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/export")
  public ResponseEntity<org.springframework.core.io.Resource> export(@AuthenticationPrincipal MemberPrincipal user,
      @Valid @RequestBody PasswordInput input) throws IOException {
    var archive = archives.export(user.id(), input.currentPassword(), service);
    return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/zip"))
        .cacheControl(CacheControl.noStore()).header(HttpHeaders.PRAGMA, "no-cache")
        .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
            .filename("between-account-export.zip").build().toString())
        .header("X-Preservation-Export-Receipt", archive.receipt()).body(archive.resource());
  }

  @PostMapping("/pause")
  public Status pause(@AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody StateInput input) {
    return service.pause(user.id(), input);
  }

  @PostMapping("/resume")
  public Status resume(@AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody StateInput input) {
    return service.resume(user.id(), input);
  }

  @PostMapping("/deletion")
  public Status delete(@AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody DeleteInput input) {
    return service.requestDeletion(user.id(), input);
  }

  @PostMapping("/deletion/cancel")
  public Status cancelDeletion(@AuthenticationPrincipal MemberPrincipal user, @Valid @RequestBody StateInput input) {
    return service.cancelDeletion(user.id(), input);
  }
}
