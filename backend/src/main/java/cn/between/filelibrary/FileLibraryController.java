package cn.between.filelibrary;

import static cn.between.filelibrary.FileLibraryContracts.*;

import cn.between.auth.MemberPrincipal;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/circles/{circleId}/files")
public class FileLibraryController {

  private final FileLibraryService service;

  public FileLibraryController(FileLibraryService service) {
    this.service = service;
  }

  @ModelAttribute
  public void privateResponse(HttpServletResponse response) {
    response.setHeader("Cache-Control", "private, no-store");
  }

  @GetMapping
  public FilePage list(
    @PathVariable Long circleId,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) String category,
    @RequestParam(required = false) String search,
    @RequestParam(required = false) Long cursor,
    @RequestParam(required = false) Long postId,
    @RequestParam(required = false) Long activityId
  ) {
    return service.list(
      circleId,
      p.id(),
      category,
      search,
      cursor,
      postId,
      activityId
    );
  }

  @GetMapping("/{id}")
  public FileDetail detail(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return service.detail(circleId, id, p.id());
  }

  @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public FileView create(
    @PathVariable Long circleId,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam MultipartFile file,
    @RequestParam String title,
    @RequestParam String category,
    @RequestParam(defaultValue = "") String description,
    @RequestParam(defaultValue = "") String note,
    @RequestParam(required = false) Long postId,
    @RequestParam(required = false) Long activityId,
    @RequestParam String requestKey
  ) throws IOException {
    return service.create(
      circleId,
      p.id(),
      file,
      title,
      category,
      description,
      note,
      postId,
      activityId,
      requestKey
    );
  }

  @PatchMapping("/{id}")
  public FileView edit(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody Metadata input
  ) {
    return service.edit(circleId, id, p.id(), input);
  }

  @PostMapping(
    value = "/{id}/versions",
    consumes = MediaType.MULTIPART_FORM_DATA_VALUE
  )
  public FileView version(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam MultipartFile file,
    @RequestParam String note,
    @RequestParam Long revision,
    @RequestParam String requestKey
  ) throws IOException {
    return service.addVersion(
      circleId,
      id,
      p.id(),
      file,
      note,
      revision,
      requestKey
    );
  }

  @DeleteMapping("/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam Long revision
  ) {
    service.delete(circleId, id, p.id(), revision);
  }

  @GetMapping("/{id}/download")
  public ResponseEntity<Resource> download(
    @PathVariable Long circleId,
    @PathVariable Long id,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) Integer version
  ) throws IOException {
    var file = service.download(circleId, id, p.id(), version);
    return ResponseEntity.ok()
      .cacheControl(CacheControl.noStore().cachePrivate())
      .contentLength(file.size())
      .contentType(MediaType.parseMediaType(file.contentType()))
      .header("X-Content-Type-Options", "nosniff")
      .header(
        "Content-Disposition",
        ContentDisposition.attachment()
          .filename(file.filename(), StandardCharsets.UTF_8)
          .build()
          .toString()
      )
      .body(file.resource());
  }

  @GetMapping("/references")
  public ReferencePage references(
    @PathVariable Long circleId,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam String kind,
    @RequestParam(required = false) String search,
    @RequestParam(required = false) Long cursor
  ) {
    return service.references(circleId, p.id(), kind, search, cursor);
  }
}
