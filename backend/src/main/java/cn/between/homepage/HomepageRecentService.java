package cn.between.homepage;

import cn.between.common.ApiException;
import cn.between.content.PostService;
import cn.between.persistence.HomepageRecentVisitMapper;
import java.time.LocalDateTime;
import java.util.ArrayList;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;

@Service
public class HomepageRecentService {
  private static final int MAX_VISITS = 40;
  private static final int PAGE_SIZE = 10;

  private final HomepageRecentVisitMapper visits;
  private final PostService posts;

  public HomepageRecentService(HomepageRecentVisitMapper visits, PostService posts) {
    this.visits = visits;
    this.posts = posts;
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void record(Long userId, Long postId) {
    visits.lockUser(userId);
    // 必须先完成与动态详情相同的实时读取授权；拒绝跨圈、隐藏和已删除记录。
    posts.detail(postId, userId);
    visits.touch(userId, postId, LocalDateTime.now(java.time.Clock.systemUTC()));
    visits.trim(userId, MAX_VISITS);
  }

  public java.util.List<HomepageContracts.RecentPost> list(Long userId) {
    var result = new ArrayList<HomepageContracts.RecentPost>();
    for (var postId : visits.recent(userId, MAX_VISITS)) {
      try {
        // 阅读历史不是访问凭证；每次返回正文前重新检查当前成员、屏蔽和记录状态。
        var post = posts.detail(postId, userId).post();
        var snippet = post.body() == null ? "" : post.body().substring(0, Math.min(90, post.body().length()));
        result.add(new HomepageContracts.RecentPost(post.id(), post.title(), snippet, post.circleName(), post.kind()));
        if (result.size() == PAGE_SIZE) break;
      } catch (ApiException error) {
        if (error.status == org.springframework.http.HttpStatus.NOT_FOUND) {
          visits.forget(userId, postId);
          continue;
        }
        throw error;
      }
    }
    return result;
  }
}
