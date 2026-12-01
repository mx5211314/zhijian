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
  private final MediaThumbnails thumbnails;

  public MediaController(MediaService service, MediaThumbnails thumbnails) {
    this.service = service;
    this.thumbnails = thumbnails;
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
    @RequestParam(required = false) Integer width,
    @AuthenticationPrincipal MemberPrincipal p
  ) throws IOException {
    var asset = service.readable(id, p.id());
    var resource = service.storage().read(asset.storageKey);
    if (!resource.exists()) throw cn.between.common.ApiException.notFound();
    return ResponseEntity.ok()
      .contentType(MediaType.parseMediaType(asset.contentType))
      .cacheControl(CacheControl.noStore())
      .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
        .filename("image/png".equals(asset.contentType) ? "image.png" : "image.jpg").build().toString())
      .header("X-Content-Type-Options", "nosniff")
      .body(width == null ? resource : thumbnails.read(asset, resource, width));
  }
}
