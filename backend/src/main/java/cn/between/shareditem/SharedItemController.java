package cn.between.shareditem;

import static cn.between.shareditem.SharedItemContracts.*;

import cn.between.auth.MemberPrincipal;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.io.IOException;
import java.util.List;
import org.springframework.http.*;
import org.springframework.core.io.Resource;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/circles/{circleId}/shared-items")
public class SharedItemController {
  private final SharedItemService service;
  public SharedItemController(SharedItemService service) { this.service=service; }
  @ModelAttribute public void noStore(HttpServletResponse response) { response.setHeader("Cache-Control","private, no-store"); }
  @GetMapping public ItemPage list(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p,
      @RequestParam(defaultValue="all") String filter, @RequestParam(required=false) String search, @RequestParam(required=false) Long cursor) {
    return service.list(circleId,p.id(),filter,search,cursor);
  }
  @GetMapping("/{id}") public Detail detail(@PathVariable Long circleId, @PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) {
    return service.detail(circleId,id,p.id());
  }
  @PostMapping(consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
  public ItemView create(@PathVariable Long circleId, @AuthenticationPrincipal MemberPrincipal p,
      @Valid @RequestPart("data") Registration input, @RequestPart(value="photos",required=false) List<MultipartFile> photos) throws IOException {
    return service.create(circleId,p.id(),input,photos);
  }
  @PatchMapping(value="/{id}",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
  public ItemView edit(@PathVariable Long circleId, @PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p,
      @Valid @RequestPart("data") Edit input, @RequestPart(value="photos",required=false) List<MultipartFile> photos) throws IOException {
    return service.edit(circleId,id,p.id(),input,photos);
  }
  @DeleteMapping("/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(@PathVariable Long circleId, @PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p, @RequestParam Long revision) {
    service.delete(circleId,id,p.id(),revision);
  }
  @PostMapping("/{id}/loans") public LoanView apply(@PathVariable Long circleId, @PathVariable Long id,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Application input) { return service.apply(circleId,id,p.id(),input); }
  @PostMapping("/{id}/loans/{loanId}/decision") public LoanView decide(@PathVariable Long circleId, @PathVariable Long id, @PathVariable Long loanId,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Decision input) { return service.decide(circleId,id,loanId,p.id(),input); }
  @PostMapping("/{id}/loans/{loanId}/cancel") public LoanView cancel(@PathVariable Long circleId, @PathVariable Long id, @PathVariable Long loanId,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Version input) { return service.cancel(circleId,id,loanId,p.id(),input); }
  @PostMapping(value="/{id}/loans/{loanId}/handover", consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
  public LoanView handover(@PathVariable Long circleId, @PathVariable Long id, @PathVariable Long loanId, @AuthenticationPrincipal MemberPrincipal p,
      @Valid @RequestPart("data") Handover input, @RequestPart(value="photos",required=false) List<MultipartFile> photos) throws IOException {
    return service.handover(circleId,id,loanId,p.id(),input,photos);
  }
  @PostMapping("/{id}/loans/{loanId}/extend") public LoanView extend(@PathVariable Long circleId, @PathVariable Long id, @PathVariable Long loanId,
      @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Extension input) { return service.extend(circleId,id,loanId,p.id(),input); }
  @GetMapping("/{id}/photos/{photoId}") public ResponseEntity<Resource> photo(@PathVariable Long circleId, @PathVariable Long id,
      @PathVariable String photoId, @AuthenticationPrincipal MemberPrincipal p) throws IOException {
    var photo=service.photo(circleId,id,photoId,p.id());
    if (!photo.resource().exists()) throw cn.between.common.ApiException.notFound();
    return ResponseEntity.ok().header("X-Content-Type-Options","nosniff")
      .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline()
        .filename("image/png".equals(photo.contentType()) ? "image.png" : "image.jpg").build().toString())
      .contentType(MediaType.parseMediaType(photo.contentType())).contentLength(photo.size()).body(photo.resource());
  }
}
