package cn.between.migration;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import java.io.IOException;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import static cn.between.migration.MigrationContracts.*;

@RestController
@RequestMapping("/api/data-migration")
public class MigrationController {
  private final MigrationService service;private final MigrationExportService exports;
  public MigrationController(MigrationService service,MigrationExportService exports) {this.service=service;this.exports=exports;}
  @PostMapping("/jobs") public Job create(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody Create input) throws IOException {return service.create(p.id(),input);}
  @GetMapping("/jobs") public JobPage list(@AuthenticationPrincipal MemberPrincipal p,@RequestParam(required=false) String cursor) {return service.list(p.id(),cursor);}
  @GetMapping("/jobs/{id}") public Job get(@AuthenticationPrincipal MemberPrincipal p,@PathVariable String id) {return service.get(p.id(),id);}
  @PostMapping(value="/jobs/{id}/items/{itemId}/photo",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
  public Job upload(@AuthenticationPrincipal MemberPrincipal p,@PathVariable String id,@PathVariable String itemId,@RequestParam MultipartFile file) throws IOException {return service.upload(p.id(),id,itemId,file);}
  @PostMapping("/jobs/{id}/commit") public Job commit(@AuthenticationPrincipal MemberPrincipal p,@PathVariable String id,@Valid @RequestBody Commit input) {return service.commit(p.id(),id,input);}
  @PostMapping("/export/preview") public ExportPreview preview(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody Export input) {return exports.preview(p.id(),input);}
  @PostMapping("/export") public ResponseEntity<byte[]> export(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody Export input) throws IOException {
    String extension=input.format().toLowerCase(java.util.Locale.ROOT);
    String type=switch(input.format()) {case "JSON"->"application/json";case "PDF"->"application/pdf";default->"application/zip";};
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.parseMediaType(type))
      .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"between-migration."+extension+"\"")
      .header("X-Content-Type-Options","nosniff").body(exports.export(p.id(),input));
  }
}
