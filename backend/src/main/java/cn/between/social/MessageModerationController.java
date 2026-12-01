package cn.between.social;

import static cn.between.social.SocialContracts.*;
import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/moderation/message-reports")
public class MessageModerationController {
  private final MessageService service;
  public MessageModerationController(MessageService service){this.service=service;}
  @GetMapping public Page<ReviewItem> queue(@AuthenticationPrincipal MemberPrincipal p,@RequestParam(required=false) Long cursor){return service.reviewQueue(p.id(),cursor);}
  @PostMapping("/{id}/decision") @ResponseStatus(HttpStatus.NO_CONTENT) public void decide(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody ReviewInput input){service.review(id,p.id(),input);}
}
