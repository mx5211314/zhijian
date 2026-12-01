package cn.between.photopeople;

import cn.between.auth.MemberPrincipal;
import cn.between.common.Views.CirclePhotoPage;
import cn.between.photopeople.PhotoPeopleContracts.*;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
public class PhotoPeopleController {

  private final PhotoPeopleService service;

  public PhotoPeopleController(PhotoPeopleService service) {
    this.service = service;
  }

  private <T> ResponseEntity<T> response(T data) {
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(data);
  }

  @GetMapping("/api/photos/{mediaId}/people")
  public ResponseEntity<Detail> get(
    @PathVariable String mediaId,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return response(service.get(mediaId, p.id()));
  }

  @PostMapping("/api/photos/{mediaId}/people")
  public ResponseEntity<Detail> add(
    @PathVariable String mediaId,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody AddTag input
  ) {
    return response(service.add(mediaId, p.id(), input));
  }

  @PostMapping("/api/photos/{mediaId}/people/{tagId}/confirm")
  public ResponseEntity<Detail> confirm(
    @PathVariable String mediaId,
    @PathVariable Long tagId,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return response(service.confirm(mediaId, tagId, p.id()));
  }

  @DeleteMapping("/api/photos/{mediaId}/people/{tagId}")
  public ResponseEntity<Detail> remove(
    @PathVariable String mediaId,
    @PathVariable Long tagId,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return response(service.remove(mediaId, tagId, p.id()));
  }

  @PutMapping("/api/photos/{mediaId}/group-story")
  public ResponseEntity<Detail> story(
    @PathVariable String mediaId,
    @AuthenticationPrincipal MemberPrincipal p,
    @Valid @RequestBody UpdateStory input
  ) {
    return response(service.story(mediaId, p.id(), input));
  }

  @GetMapping("/api/circles/{circleId}/photo-people")
  public ResponseEntity<List<Person>> people(
    @PathVariable Long circleId,
    @AuthenticationPrincipal MemberPrincipal p
  ) {
    return response(service.people(circleId, p.id()));
  }

  @GetMapping("/api/circles/{circleId}/people-photos")
  public ResponseEntity<CirclePhotoPage> photos(
    @PathVariable Long circleId,
    @AuthenticationPrincipal MemberPrincipal p,
    @RequestParam(required = false) Long userId,
    @RequestParam(required = false) String name,
    @RequestParam(defaultValue = "false") boolean pendingMine,
    @RequestParam(required = false) String month,
    @RequestParam(required = false) String search,
    @RequestParam(required = false) String cursor
  ) {
    return response(
      service.photos(
        circleId,
        p.id(),
        userId,
        name,
        pendingMine,
        month,
        search,
        cursor
      )
    );
  }
}
