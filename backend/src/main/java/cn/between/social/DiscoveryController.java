package cn.between.social;

import static cn.between.social.SocialContracts.*;
import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
public class DiscoveryController {
  private final DiscoveryService service;
  public DiscoveryController(DiscoveryService service){this.service=service;}
  @GetMapping("/discovery/preferences") public Preference preferences(@AuthenticationPrincipal MemberPrincipal p){return service.preferences(p.id());}
  @PutMapping("/discovery/preferences") public Preference preferences(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody InterestsInput input){return service.preferences(p.id(),input.interests());}
  @GetMapping("/posts/{id}/discovery") public DiscoverStatus status(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p){return service.status(id,p.id());}
  @PutMapping("/posts/{id}/discovery") public DiscoverStatus enroll(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody DiscoverInput input){return service.enroll(id,p.id(),input);}
  @DeleteMapping("/posts/{id}/discovery") @ResponseStatus(HttpStatus.NO_CONTENT) public void withdraw(@PathVariable Long id,@AuthenticationPrincipal MemberPrincipal p){service.withdraw(id,p.id());}
  @GetMapping("/discovery/posts") public Page<PostItem> feed(@AuthenticationPrincipal MemberPrincipal p,@RequestParam(defaultValue="latest") String mode,@RequestParam(defaultValue="") String search,@RequestParam(defaultValue="") String tag,@RequestParam(required=false) String author,@RequestParam(required=false) Long cursor){return service.feed(p.id(),mode,search,tag,author,cursor);}
  @GetMapping("/discovery/authors/{key}") public Author author(@PathVariable String key,@AuthenticationPrincipal MemberPrincipal p){return service.author(key,p.id());}
  @PutMapping("/discovery/authors/{key}/follow") @ResponseStatus(HttpStatus.NO_CONTENT) public void follow(@PathVariable String key,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody FollowInput input){service.follow(key,p.id(),input.active());}
  @PostMapping("/discovery/authors/{key}/block") @ResponseStatus(HttpStatus.NO_CONTENT) public void block(@PathVariable String key,@AuthenticationPrincipal MemberPrincipal p){service.blockAuthor(key,p.id());}
  @GetMapping("/discovery/following") public List<Author> following(@AuthenticationPrincipal MemberPrincipal p){return service.following(p.id());}
  @GetMapping("/discovery/activities") public Page<PublicActivity> activities(@AuthenticationPrincipal MemberPrincipal p,@RequestParam(defaultValue="latest") String mode,@RequestParam(defaultValue="") String search,@RequestParam(required=false) String author,@RequestParam(defaultValue="false") boolean mine,@RequestParam(required=false) Long cursor){return service.activities(p.id(),mode,search,author,mine,cursor);}
  @PostMapping("/discovery/activities") public PublicActivity create(@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody ActivityInput input){return service.createActivity(p.id(),input);}
  @GetMapping("/discovery/activities/{key}") public PublicActivity activity(@PathVariable String key,@AuthenticationPrincipal MemberPrincipal p){return service.activity(key,p.id());}
  @PatchMapping("/discovery/activities/{key}") public PublicActivity edit(@PathVariable String key,@AuthenticationPrincipal MemberPrincipal p,@Valid @RequestBody ActivityInput input){return service.editActivity(key,p.id(),input);}
  @DeleteMapping("/discovery/activities/{key}") @ResponseStatus(HttpStatus.NO_CONTENT) public void withdrawActivity(@PathVariable String key,@AuthenticationPrincipal MemberPrincipal p,@RequestParam Long revision){service.withdrawActivity(key,p.id(),revision);}
}
