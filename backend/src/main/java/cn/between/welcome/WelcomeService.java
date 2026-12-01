package cn.between.welcome;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.domain.*;
import cn.between.persistence.*;
import cn.between.safety.BlockPolicy;
import cn.between.welcome.WelcomeContracts.*;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class WelcomeService {
  private final CircleWelcomeMapper pages;
  private final CircleWelcomeFeatureMapper features;
  private final CircleIntroductionMapper introductions;
  private final CircleMemberMapper members;
  private final AppUserMapper users;
  private final CircleMapper circles;
  private final PostMapper posts;
  private final AccessPolicy access;
  private final BlockPolicy blocks;

  public WelcomeService(CircleWelcomeMapper pages, CircleWelcomeFeatureMapper features,
      CircleIntroductionMapper introductions, CircleMemberMapper members, AppUserMapper users,
      CircleMapper circles, PostMapper posts, AccessPolicy access, BlockPolicy blocks) {
    this.pages = pages; this.features = features; this.introductions = introductions; this.members = members;
    this.users = users; this.circles = circles; this.posts = posts; this.access = access; this.blocks = blocks;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public WelcomeView get(Long circleId, Long userId) {
    return view(access.requireCircle(circleId, userId), userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public WelcomeView update(Long circleId, Long userId, UpdateWelcome input) {
    // 与归档、角色和成员变动使用相同圈子锁，避免校验通过后成员关系被并发撤销。
    if (circles.lockById(circleId) == null) throw ApiException.notFound();
    var circle = access.requireActive(circleId, userId);
    access.requireManager(circleId, userId);
    var page = pages.selectById(circleId);
    version(input.revision(), page == null ? 0L : page.revision);
    text(input.title(), 80, true); text(input.introduction(), 3000, false);
    text(input.relationships(), 1500, false); text(input.conventions(), 3000, false);
    if (input.featured() == null || input.featured().size() > 8) throw ApiException.bad("最多选择 8 条精选记录");
    var previous = featureRows(circleId).stream().map(row -> row.postId).toList();
    var ids = new HashSet<Long>();
    for (var feature : input.featured()) {
      if (feature == null || feature.postId() == null || feature.postId() <= 0 || !ids.add(feature.postId()))
        throw ApiException.bad("请选择有效且不重复的精选记录");
      text(feature.note(), 200, false);
      if (!readable(posts.selectById(feature.postId()), circleId, userId) && !previous.contains(feature.postId()))
        throw ApiException.notFound();
    }
    boolean creating = page == null;
    if (creating) { page = new CircleWelcome(); page.circleId = circleId; page.revision = 0L; }
    page.title = input.title().strip(); page.introduction = input.introduction().strip();
    page.relationships = input.relationships().strip(); page.conventions = input.conventions().strip();
    page.revision++; page.updatedAt = now();
    if (creating) pages.insert(page);
    else {
      int updated = pages.update(page, new QueryWrapper<CircleWelcome>().eq("circle_id", circleId)
        .eq("revision", input.revision()));
      if (updated != 1) throw new ApiException(HttpStatus.CONFLICT, "WELCOME_CONFLICT",
        "内容已被更新，请重新载入最新内容后再编辑");
    }
    features.delete(new QueryWrapper<CircleWelcomeFeature>().eq("circle_id", circleId));
    int position = 0;
    for (var selection : input.featured()) {
      var row = new CircleWelcomeFeature(); row.circleId = circleId; row.postId = selection.postId();
      row.note = selection.note().strip(); row.positionIndex = position++; features.insert(row);
    }
    return view(circle, userId);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public CandidatePage candidates(Long circleId, Long userId, String search, Long cursor) {
    access.requireManager(circleId, userId); text(search, 100, false); cursor(cursor);
    var query = new QueryWrapper<Post>().eq("circle_id", circleId).eq("visibility", "CIRCLE")
      .eq("deleted", false).eq("moderation_hidden", false).notInSql("author_id", blocks.excludedSql(userId));
    if (search != null && !search.isBlank()) query.and(q -> q.like("title", search.strip()).or().like("body", search.strip()));
    if (cursor != null) query.lt("id", cursor);
    var rows = posts.selectList(query.orderByDesc("id").last("LIMIT 21"));
    var page = rows.subList(0, Math.min(20, rows.size()));
    return new CandidatePage(page.stream().map(row -> feature(row, "")).toList(),
      rows.size() > 20 ? page.getLast().id : null);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public IntroductionPage introductions(Long circleId, Long userId, Long cursor) {
    access.requireCircle(circleId, userId); cursor(cursor);
    // 仅查询仍属此圈且未被双向屏蔽的成员，不将离圈用户算入分页。
    String currentMembers = "SELECT cm.id FROM circle_member cm WHERE cm.circle_id=" + circleId.longValue()
      + " AND user_id NOT IN (" + blocks.excludedSql(userId) + ")";
    var query = new QueryWrapper<CircleIntroduction>().eq("circle_id", circleId).eq("published", true)
      .inSql("member_id", currentMembers);
    if (cursor != null) query.lt("id", cursor);
    var rows = introductions.selectList(query.orderByDesc("id").last("LIMIT 21"));
    var page = rows.subList(0, Math.min(20, rows.size()));
    return new IntroductionPage(page.stream().map(row -> card(row, userId)).toList(),
      rows.size() > 20 ? page.getLast().id : null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public MyIntroduction introduce(Long circleId, Long userId, UpdateIntroduction input) {
    if (circles.lockById(circleId) == null) throw ApiException.notFound();
    access.requireActive(circleId, userId);
    var member = member(circleId, userId);
    var row = mine(member.id);
    version(input.revision(), row == null ? 0L : row.revision);
    if (!Boolean.TRUE.equals(input.consent())) throw ApiException.bad("请确认愿意将介绍展示给圈内成员");
    text(input.name(), 40, true); text(input.relationship(), 150, false);
    text(input.about(), 600, false); text(input.interests(), 200, false);
    boolean creating = row == null;
    if (creating) { row = new CircleIntroduction(); row.circleId = circleId; row.memberId = member.id; row.revision = 0L; }
    row.name = input.name().strip(); row.relationship = input.relationship().strip();
    row.about = input.about().strip(); row.interests = input.interests().strip();
    row.published = true; row.revision++; row.updatedAt = now();
    if (creating) introductions.insert(row);
    else {
      int updated = introductions.update(row, new QueryWrapper<CircleIntroduction>()
        .eq("id", row.id).eq("member_id", member.id).eq("revision", input.revision()));
      if (updated != 1) throw new ApiException(HttpStatus.CONFLICT, "WELCOME_CONFLICT",
        "内容已被更新，请重新载入最新内容后再编辑");
    }
    return new MyIntroduction(card(row, userId), row.revision);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public MyIntroduction withdraw(Long circleId, Long userId, Long revision) {
    if (circles.lockById(circleId) == null) throw ApiException.notFound();
    access.requireActive(circleId, userId);
    var member = member(circleId, userId); var row = mine(member.id);
    version(revision, row == null ? 0L : row.revision);
    if (row == null) return new MyIntroduction(null, 0L);
    row.name = row.relationship = row.about = row.interests = "";
    row.published = false; row.revision++; row.updatedAt = now();
    int updated = introductions.update(row, new QueryWrapper<CircleIntroduction>()
      .eq("id", row.id).eq("member_id", member.id).eq("revision", revision));
    if (updated != 1) throw new ApiException(HttpStatus.CONFLICT, "WELCOME_CONFLICT",
      "内容已被更新，请重新载入最新内容后再编辑");
    return new MyIntroduction(null, row.revision);
  }

  private WelcomeView view(Circle circle, Long userId) {
    var page = pages.selectById(circle.id); boolean manager = access.isManager(circle.id, userId);
    var selected = new ArrayList<FeatureView>();
    for (var row : featureRows(circle.id)) {
      var post = posts.selectById(row.postId);
      if (readable(post, circle.id, userId)) selected.add(feature(post, row.note));
      else if (manager) selected.add(new FeatureView(row.postId, "记录暂不可查看", "", row.note, false));
    }
    var currentMember = member(circle.id, userId);
    var mine = mine(currentMember.id);
    return new WelcomeView(circle.id, circle.name, circle.description, circle.status, manager,
      page == null ? "欢迎来到这里" : page.title, page == null ? circle.description : page.introduction,
      page == null ? "" : page.relationships, page == null ? "" : page.conventions,
      page == null ? 0L : page.revision, selected,
      mine != null && Boolean.TRUE.equals(mine.published) ? card(mine, userId) : null, mine == null ? 0L : mine.revision);
  }
  private List<CircleWelcomeFeature> featureRows(Long circleId) {
    return features.selectList(new QueryWrapper<CircleWelcomeFeature>().eq("circle_id", circleId).orderByAsc("position_index"));
  }
  private boolean readable(Post post, Long circleId, Long userId) {
    return post != null && circleId.equals(post.circleId) && "CIRCLE".equals(post.visibility) && access.canRead(post, userId);
  }
  private FeatureView feature(Post post, String note) {
    String title = post.title == null || post.title.isBlank() ? excerpt(post.body, 60) : post.title;
    return new FeatureView(post.id, title.isBlank() ? "一条圈内记录" : title, excerpt(post.body, 180), note, true);
  }
  private String excerpt(String value, int max) {
    if (value == null) return "";
    int count = value.codePointCount(0, value.length());
    return count > max ? value.substring(0, value.offsetByCodePoints(0, max)) + "…" : value;
  }
  private CircleMember member(Long circleId, Long userId) {
    var row = members.selectOne(new QueryWrapper<CircleMember>().eq("circle_id", circleId).eq("user_id", userId));
    if (row == null) throw ApiException.notFound();
    return row;
  }
  private CircleIntroduction mine(Long memberId) {
    return introductions.selectOne(new QueryWrapper<CircleIntroduction>().eq("member_id", memberId));
  }
  private IntroductionView card(CircleIntroduction row, Long viewerId) {
    var member = members.selectById(row.memberId);
    if (member == null || !row.circleId.equals(member.circleId)) throw ApiException.notFound();
    var user = users.selectById(member.userId);
    return new IntroductionView(row.id, access.userView(user, viewerId), row.name, row.relationship,
      row.about, row.interests, row.revision, row.updatedAt);
  }
  private void version(Long expected, Long current) {
    if (expected == null || expected < 0) throw ApiException.bad("请提供有效的编辑版本");
    if (!expected.equals(current)) throw new ApiException(HttpStatus.CONFLICT, "WELCOME_CONFLICT",
      "内容已被更新，请重新载入最新内容后再编辑");
  }
  private void text(String value, int max, boolean required) {
    if (value == null || value.length() > max || required && value.isBlank())
      throw ApiException.bad("请填写有效内容，并留意字数限制");
  }
  private void cursor(Long value) { if (value != null && value <= 0) throw ApiException.bad("分页位置无效"); }
  private LocalDateTime now() { return LocalDateTime.now(Clock.systemUTC()); }
}
