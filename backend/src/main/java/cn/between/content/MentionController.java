package cn.between.content;

import cn.between.auth.MemberPrincipal;
import cn.between.common.Views.MemberView;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class MentionController {
  private final MentionService service;
  public MentionController(MentionService service) { this.service = service; }
  @GetMapping("/api/circles/{id}/mentionable-members")
  public List<MemberView> members(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal user) {
    return service.available(id, user.id());
  }
}
