package cn.between.voice;

import cn.between.auth.MemberPrincipal;
import java.io.IOException;
import java.util.List;
import org.springframework.core.io.*;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/posts/{postId}/voice-memos")
public class MemoryVoiceMemoController {
  private final MemoryVoiceMemoService service;
  public MemoryVoiceMemoController(MemoryVoiceMemoService service) { this.service = service; }

  @GetMapping
  public ResponseEntity<List<MemoryVoiceMemoService.Memo>> list(@PathVariable Long postId,
      @AuthenticationPrincipal MemberPrincipal principal) {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(postId, principal.id()));
  }

  @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public MemoryVoiceMemoService.Memo upload(@PathVariable Long postId, @AuthenticationPrincipal MemberPrincipal principal,
      @RequestParam("file") MultipartFile file, @RequestParam(required = false) Long contributionId) throws IOException {
    return service.upload(postId, principal.id(), contributionId, file);
  }

  @GetMapping("/{memoId}/audio")
  public ResponseEntity<Resource> audio(@PathVariable Long postId, @PathVariable Long memoId,
      @AuthenticationPrincipal MemberPrincipal principal) {
    var memo = service.audio(postId, memoId, principal.id());
    return ResponseEntity.ok().contentType(MediaType.parseMediaType(memo.contentType))
      .cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff")
      .header(HttpHeaders.ACCEPT_RANGES, "bytes").contentLength(memo.audioData.length)
      .body(new ByteArrayResource(memo.audioData));
  }

  @DeleteMapping("/{memoId}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(@PathVariable Long postId, @PathVariable Long memoId, @AuthenticationPrincipal MemberPrincipal principal) {
    service.delete(postId, memoId, principal.id());
  }
}
