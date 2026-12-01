package cn.between.publication;

import cn.between.auth.MemberPrincipal;
import cn.between.common.ApiException;
import cn.between.media.MediaService;
import java.io.IOException;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/public/posts/{token}")
public class PublicPostController {

  private final PublicationService service;
  private final MediaService media;

  public PublicPostController(PublicationService service, MediaService media) {
    this.service = service;
    this.media = media;
  }

  @GetMapping
  public ResponseEntity<PublicationService.PublicPost> read(
    @PathVariable String token,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return ResponseEntity.ok()
      .cacheControl(CacheControl.noStore())
      .header("X-Robots-Tag", "noindex, nofollow, noarchive")
      .body(service.read(token, p == null ? null : p.id()));
  }

  @GetMapping("/media/{mediaId}")
  public ResponseEntity<Resource> media(
    @PathVariable String token,
    @PathVariable String mediaId,
    @AuthenticationPrincipal MemberPrincipal p
  ) throws IOException {
    var asset = service.readableMedia(
      token,
      mediaId,
      p == null ? null : p.id()
    );
    var resource = media.storage().read(asset.storageKey);
    if (!resource.exists()) throw ApiException.notFound();
    return ResponseEntity.ok()
      .contentType(MediaType.parseMediaType(asset.contentType))
      .cacheControl(CacheControl.noStore())
      .header("X-Robots-Tag", "noindex, nofollow, noarchive")
      .header("X-Content-Type-Options", "nosniff")
      .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
        .filename("image/png".equals(asset.contentType) ? "image.png" : "image.jpg").build().toString())
      .body(resource);
  }
}
