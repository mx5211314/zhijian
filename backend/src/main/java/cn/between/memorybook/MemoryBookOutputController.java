package cn.between.memorybook;

import cn.between.auth.MemberPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.io.IOException;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/memory-books/{id}/output")
public class MemoryBookOutputController {
  private final MemoryBookOutputService service;
  public MemoryBookOutputController(MemoryBookOutputService service) { this.service=service; }
  private String origin(HttpServletRequest request) {
    var origin=request.getHeader("Origin");
    if(origin!=null) return origin;
    var port=request.getServerPort();
    return request.getScheme()+"://"+request.getServerName()+((port==80||port==443)?"":":"+port);
  }
  @PostMapping("/preview")
  public ResponseEntity<MemoryBookOutputService.Preview> preview(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal user,
    @Valid @RequestBody MemoryBookOutputInputs.Request input,HttpServletRequest request) throws IOException {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.preview(id,user.id(),input,origin(request)));
  }
  @PostMapping
  public ResponseEntity<byte[]> download(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal user,
    @Valid @RequestBody MemoryBookOutputInputs.Request input,HttpServletRequest request) throws IOException {
    var file=service.generate(id,user.id(),input,origin(request));
    return ResponseEntity.ok().contentType(MediaType.parseMediaType(file.contentType())).cacheControl(CacheControl.noStore())
      .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\""+file.filename()+"\"").body(file.bytes());
  }
  @PostMapping("/qr")
  public ResponseEntity<byte[]> qr(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal user,
    @Valid @RequestBody MemoryBookOutputInputs.Qr input,HttpServletRequest request) throws IOException {
    return ResponseEntity.ok().contentType(MediaType.IMAGE_PNG).cacheControl(CacheControl.noStore())
      .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"between-memory-book-qr.png\"")
      .body(service.qr(id,user.id(),input,origin(request)));
  }
}
