package cn.between.content;

import cn.between.auth.MemberPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/bookmark-folders")
public class BookmarkFolderController {
  private final BookmarkFolderService service;
  public BookmarkFolderController(BookmarkFolderService service) { this.service = service; }
  public record Input(@NotBlank @Size(max = 40) String name) {}

  @GetMapping
  public List<BookmarkFolderService.FolderView> list(@AuthenticationPrincipal MemberPrincipal p) {
    return service.list(p.id());
  }

  @PostMapping
  public BookmarkFolderService.FolderView create(@AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Input input) {
    return service.create(p.id(), input.name());
  }

  @PatchMapping("/{id}")
  public BookmarkFolderService.FolderView rename(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p, @Valid @RequestBody Input input) {
    return service.rename(id, p.id(), input.name());
  }

  @DeleteMapping("/{id}")
  public void delete(@PathVariable Long id, @AuthenticationPrincipal MemberPrincipal p) {
    service.delete(id, p.id());
  }
}
