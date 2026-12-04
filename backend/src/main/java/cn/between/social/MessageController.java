package cn.between.social;

import static cn.between.social.SocialContracts.*;
import cn.between.social.SocialContracts.Thread;
import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/messages")
public class MessageController {
  private final MessageService service;
  public MessageController(MessageService service){this.service=service;}
  @GetMapping("/settings") public Preference settings(@AuthenticationPrincipal MemberPrincipal p){return service.settings(p.id());}
  @PutMapping("/settings") public Preference settings(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody ReceiveInput input){return service.settings(p.id(),input.receiveMode());}
  @GetMapping("/contacts") public List<Person> contacts(@AuthenticationPrincipal MemberPrincipal p){return service.contacts(p.id());}
  @GetMapping("/conversations") public ConversationPage list(@AuthenticationPrincipal MemberPrincipal p,@RequestParam(required=false) Long cursor,@RequestParam(required=false) String pageToken){return service.conversations(p.id(),cursor,pageToken);}
  @PostMapping("/conversations") public Thread start(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody StartInput input){return service.start(p.id(),input);}
  @GetMapping("/conversations/{id}") public Thread thread(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@RequestParam(required=false) Long before){return service.thread(id,p.id(),before);}
  @PostMapping("/conversations/{id}/messages") public Thread send(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody SendInput input){return service.send(id,p.id(),input);}
  @PostMapping("/conversations/{id}/decision") public Thread decide(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody DecisionInput input){return service.decide(id,p.id(),input.action());}
  @PutMapping("/conversations/{id}/read") @ResponseStatus(HttpStatus.NO_CONTENT) public void read(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody ReadInput input){service.read(id,p.id(),input.messageId());}
  @PostMapping("/conversations/{id}/block") @ResponseStatus(HttpStatus.NO_CONTENT) public void block(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p){service.block(id,p.id());}
  @PostMapping("/reports") public ReportView report(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody ReportInput input){return service.report(p.id(),input);}
  @GetMapping("/reports") public Page<ReportView> reports(@AuthenticationPrincipal MemberPrincipal p,@RequestParam(required=false) Long cursor){return service.reports(p.id(),cursor);}
}
