package cn.between.content;

import cn.between.circle.AccessPolicy;
import cn.between.common.*;
import cn.between.common.Views.PostView;
import cn.between.domain.Post;
import cn.between.persistence.PostMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class PinService {
  private final PostMapper rows;
  private final PostService posts;
  private final AccessPolicy access;
  public PinService(PostMapper rows, PostService posts, AccessPolicy access) {
    this.rows = rows; this.posts = posts; this.access = access;
  }
  private List<Post> visible(Long circleId, Long userId) {
    return rows.selectList(posts.readableQuery(userId, circleId).eq("visibility", "CIRCLE")
      .isNotNull("pin_position").orderByAsc("pin_position", "id"));
  }
  public List<PostView> list(Long circleId, Long userId) {
    access.requireCircle(circleId, userId);
    return visible(circleId, userId).stream().map(p -> posts.view(p, userId)).toList();
  }
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PostView toggle(Long postId, Long userId, boolean active) {
    var post = access.requireWritablePost(postId, userId);
    if (post.circleId == null || !"CIRCLE".equals(post.visibility)) throw ApiException.bad("仅圈内记录可以置顶");
    access.requireManager(post.circleId, userId);
    Integer position = null;
    if (active) {
      if (post.pinPosition != null) return posts.view(post, userId);
      var pinned = rows.selectList(new QueryWrapper<Post>().eq("circle_id", post.circleId).isNotNull("pin_position"));
      if (pinned.size() >= 10) throw ApiException.bad("最多置顶 10 条记录，请先取消其他置顶");
      position = pinned.stream().mapToInt(p -> p.pinPosition).max().orElse(0) + 1;
    }
    rows.update(null, new UpdateWrapper<Post>().eq("id", postId).set("pin_position", position));
    return posts.view(rows.selectById(postId), userId);
  }
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public List<PostView> order(Long circleId, Long userId, List<Long> ids) {
    access.requireActive(circleId, userId); access.requireManager(circleId, userId);
    var visible = visible(circleId, userId);
    if (ids == null || ids.size() > 10 || new HashSet<>(ids).size() != ids.size()
        || !new HashSet<>(ids).equals(new HashSet<>(visible.stream().map(p -> p.id).toList())))
      throw new ApiException(HttpStatus.CONFLICT, "PIN_ORDER_CHANGED", "置顶列表已经变化，请刷新后重新排序");
    // 只重排当前有权看到的记录，并保留不可见记录占用的位置。
    var positions = visible.stream().map(p -> p.pinPosition).sorted().toList();
    for (int i = 0; i < ids.size(); i++) rows.update(null, new UpdateWrapper<Post>().eq("id", ids.get(i)).set("pin_position", positions.get(i)));
    return list(circleId, userId);
  }
}
