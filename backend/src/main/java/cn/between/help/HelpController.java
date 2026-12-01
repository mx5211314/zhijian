package cn.between.help;

import cn.between.help.HelpContracts.*;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/help")
public class HelpController {
  private final HelpService service;
  public HelpController(HelpService service) { this.service = service; }

  @GetMapping
  public ResponseEntity<List<Summary>> list(@RequestParam(defaultValue = "") String query,
      @RequestParam(defaultValue = "all") String kind, @RequestParam(defaultValue = "all") String category) {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.list(query, kind, category));
  }

  @GetMapping("/{slug}")
  public ResponseEntity<Detail> detail(@PathVariable String slug) {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.detail(slug));
  }
}
