package cn.between.memorybook;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import java.io.IOException;
import java.util.List;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/personal-export")
public class PersonalExportController {
  private final PersonalExportService service;
  public PersonalExportController(PersonalExportService service) { this.service=service; }
  @GetMapping("/consents") public PersonalExportService.ConsentPage consents(@AuthenticationPrincipal MemberPrincipal p,@RequestParam(required=false) Long cursor) { return service.consents(p.id(),cursor); }
  @PutMapping("/consents/{id}") public void consent(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody MemoryBookInputs.Consent input) { service.consent(id,p.id(),input); }
  @PostMapping public ResponseEntity<byte[]> export(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody MemoryBookInputs.Export input) throws IOException {
    return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/zip")).cacheControl(CacheControl.noStore())
      .header(HttpHeaders.CONTENT_DISPOSITION,"attachment; filename=\"between-personal-data.zip\"").body(service.export(p.id(),input));
  }
}
