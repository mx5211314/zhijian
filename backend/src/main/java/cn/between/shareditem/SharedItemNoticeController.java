package cn.between.shareditem;

import cn.between.auth.MemberPrincipal;
import cn.between.shareditem.SharedItemContracts.NoticeView;
import jakarta.servlet.http.HttpServletResponse;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/shared-item-notices")
public class SharedItemNoticeController {
  private final SharedItemService service;
  public SharedItemNoticeController(SharedItemService service) { this.service=service; }
  @ModelAttribute public void noStore(HttpServletResponse response) { response.setHeader("Cache-Control","private, no-store"); }
  @GetMapping public List<NoticeView> notices(@AuthenticationPrincipal MemberPrincipal p, @RequestParam(required=false) Long circleId) { return service.notices(p.id(),circleId); }
  @PutMapping("/{id}/read") @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
  public void read(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) { service.readNotice(p.id(),id); }
}
