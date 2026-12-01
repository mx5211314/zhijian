package cn.between.profile;

import cn.between.auth.MemberPrincipal;
import cn.between.content.PostService;
import cn.between.domain.Post;
import cn.between.persistence.PostMapper;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.*;
import org.springframework.web.bind.annotation.*;

@RestController
public class ProfileSummaryController {

  private final PostMapper posts;
  private final PostService content;

  public ProfileSummaryController(PostMapper posts, PostService content) {
    this.posts = posts;
    this.content = content;
  }

  public record Summary(long total, long memories, long privateCount) {}

  @GetMapping("/api/profile/summary")
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Summary summary(@AuthenticationPrincipal MemberPrincipal p) {
    return new Summary(
      posts.selectCount(
        content.readableQuery(p.id(), null).eq("author_id", p.id())
      ),
      posts.selectCount(
        content
          .readableQuery(p.id(), null)
          .eq("author_id", p.id())
          .eq("kind", "MEMORY")
      ),
      posts.selectCount(
        content
          .readableQuery(p.id(), null)
          .eq("author_id", p.id())
          .eq("visibility", "SELF")
      )
    );
  }
}
