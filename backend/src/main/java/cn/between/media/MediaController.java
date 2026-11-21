package cn.between.media;

import cn.between.auth.MemberPrincipal;
import cn.between.common.Views.MediaView;
import java.io.IOException;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/media")
public class MediaController {

  private final MediaService service;

  public MediaController(MediaService service) {
    this.service = service;
  }

  @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public MediaView upload(
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam("file") MultipartFile file
  ) throws IOException {
    return service.upload(p.id(), file);
  }

  @GetMapping("/{id}")
  public ResponseEntity<Resource> read(
    @PathVariable String id,
    @AuthenticationPrincipal MemberPrincipal p
  ) throws IOException {
    var asset = service.readable(id, p.id());
    var resource = service.storage().read(asset.storageKey);
    if (!resource.exists()) throw cn.between.common.ApiException.notFound();
    return ResponseEntity.ok()
      .contentType(MediaType.parseMediaType(asset.contentType))
      .cacheControl(CacheControl.noStore())
      .header("X-Content-Type-Options", "nosniff")
      .body(resource);
  }
}
