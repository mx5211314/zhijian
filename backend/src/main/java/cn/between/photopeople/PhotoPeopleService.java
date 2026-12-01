package cn.between.photopeople;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.*;
import cn.between.domain.*;
import cn.between.media.MediaService;
import cn.between.persistence.*;
import cn.between.photopeople.PhotoPeopleContracts.*;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.*;
import java.util.*;
import org.mybatis.spring.SqlSessionTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
public class PhotoPeopleService {

  private static final int PAGE_SIZE = 24;
  private final PhotoPersonTagMapper tags;
  private final PhotoGroupStoryMapper stories;
  private final MediaAssetMapper assets;
  private final CircleMemberMapper members;
  private final AppUserMapper users;
  private final PostMapper posts;
  private final ContributionMapper contributions;
  private final CircleMapper circles;
  private final MediaService media;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final SqlSessionTemplate sessions;

  public PhotoPeopleService(
    PhotoPersonTagMapper tags,
    PhotoGroupStoryMapper stories,
    MediaAssetMapper assets,
    CircleMemberMapper members,
    AppUserMapper users,
    PostMapper posts,
    ContributionMapper contributions,
    CircleMapper circles,
    MediaService media,
    AccessPolicy access,
    BlockPolicy blocks,
    SqlSessionTemplate sessions
  ) {
    this.tags = tags;
    this.stories = stories;
    this.assets = assets;
    this.members = members;
    this.users = users;
    this.posts = posts;
    this.contributions = contributions;
    this.circles = circles;
    this.media = media;
    this.access = access;
    this.blocks = blocks;
    this.sessions = sessions;
  }

  private record Context(MediaAsset asset, Post post, Circle circle) {}

  private Context readable(String mediaId, Long userId) {
    var asset = media.readable(mediaId, userId);
    if (
      asset.postId == null ||
      asset.coverCircleId != null ||
      asset.avatarUserId != null ||
      asset.profileCoverUserId != null ||
      asset.capsuleEntryId != null ||
      asset.memoryCallSubmissionId != null
    ) throw ApiException.notFound();
    var post = access.requirePost(asset.postId, userId);
    if (
      !"CIRCLE".equals(post.visibility) || post.circleId == null
    ) throw ApiException.notFound();
    return new Context(
      asset,
      post,
      access.requireCircle(post.circleId, userId)
    );
  }

  private Context locked(String mediaId, Long userId) {
    var snapshot = readable(mediaId, userId);
    // 与退圈、归档、记录编辑和媒体绑定保持相同锁顺序，等锁后重新检查权限。
    circles.lockById(snapshot.circle.id);
    posts.lockById(snapshot.post.id);
    if (snapshot.asset.contributionId != null) contributions.lockById(
      snapshot.asset.contributionId
    );
    assets.lockById(mediaId);
    // MyBatis 会话缓存可能保留拿锁前的成员和归档状态，重验权限前必须重新查询。
    sessions.clearCache();
    var current = readable(mediaId, userId);
    if (
      !snapshot.post.id.equals(current.post.id) ||
      !Objects.equals(
        snapshot.asset.contributionId,
        current.asset.contributionId
      ) ||
      !snapshot.circle.id.equals(current.circle.id)
    ) throw ApiException.notFound();
    // 同一图片解除后重新绑定时，不把旧故事中的人物和关系说明带到新内容。
    for (var tag : tags.selectList(
      new QueryWrapper<PhotoPersonTag>().eq("media_id", mediaId)
    )) {
      if (
        !sameAttachment(tag.postId, tag.contributionId, current)
      ) tags.deleteById(tag.id);
    }
    var story = stories.selectById(mediaId);
    if (
      story != null &&
      !sameAttachment(story.postId, story.contributionId, current)
    ) stories.deleteById(mediaId);
    return current;
  }

  private boolean sameAttachment(
    Long postId,
    Long contributionId,
    Context context
  ) {
    return (
      context.post.id.equals(postId) &&
      Objects.equals(context.asset.contributionId, contributionId)
    );
  }

  private void active(Context context) {
    if (!"ACTIVE".equals(context.circle.status)) throw ApiException.bad(
      "这个圈子已经归档，恢复后才能继续操作"
    );
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Detail get(String mediaId, Long userId) {
    return detail(readable(mediaId, userId), userId);
  }

  private Detail detail(Context context, Long userId) {
    var active = "ACTIVE".equals(context.circle.status);
    var list = tags
      .visibleTags(context.asset.id, context.circle.id, userId)
      .stream()
      .map(t -> {
        boolean self = userId.equals(t.userId());
        return new Tag(
          t.id(),
          t.userId(),
          t.name(),
          t.x(),
          t.y(),
          t.state(),
          active && self && "PENDING".equals(t.state()),
          self ||
            (active &&
              (userId.equals(t.creatorId()) ||
                userId.equals(context.asset.ownerId)))
        );
      })
      .toList();
    var story = stories.selectById(context.asset.id);
    if (
      story != null &&
      !sameAttachment(story.postId, story.contributionId, context)
    ) story = null;
    return new Detail(
      context.asset.id,
      context.circle.id,
      list,
      tags.members(context.circle.id, userId),
      story == null ? "" : story.story,
      story == null ? 0 : story.revision,
      active,
      active &&
        (userId.equals(context.asset.ownerId) ||
          userId.equals(context.post.authorId))
    );
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail add(String mediaId, Long userId, AddTag input) {
    var context = locked(mediaId, userId);
    active(context);
    if (
      input.x() == null ||
      input.y() == null ||
      input.x() < 0 ||
      input.x() > 10000 ||
      input.y() < 0 ||
      input.y() > 10000
    ) throw ApiException.bad("请选择照片范围内的位置");
    var name = input.name() == null ? "" : input.name().strip();
    if (
      (input.userId() == null) == name.isEmpty() || name.length() > 60
    ) throw ApiException.bad("请选择一位圈友，或填写 1 至 60 字的称呼");
    CircleMember member = null;
    if (input.userId() != null) {
      for (var id : new TreeSet<>(List.of(userId, input.userId()))) {
        if (users.lockById(id) == null) throw ApiException.notFound();
      }
      member = members.selectOne(
        new QueryWrapper<CircleMember>()
          .eq("circle_id", context.circle.id)
          .eq("user_id", input.userId())
      );
      if (
        member == null || !blocks.visible(userId, input.userId())
      ) throw ApiException.notFound();
    }
    var key = member == null ? nameKey(name) : "user:" + input.userId();
    if (
      tags.selectCount(
        new QueryWrapper<PhotoPersonTag>()
          .eq("media_id", mediaId)
          .eq("person_key", key)
      ) != 0
    ) throw ApiException.bad("这位朋友已在照片中标记");
    if (
      tags.selectCount(
        new QueryWrapper<PhotoPersonTag>().eq("media_id", mediaId)
      ) >= 50
    ) throw ApiException.bad("每张照片最多标记 50 位人物");
    var tag = new PhotoPersonTag();
    tag.mediaId = mediaId;
    tag.postId = context.post.id;
    tag.contributionId = context.asset.contributionId;
    tag.memberId = member == null ? null : member.id;
    tag.creatorId = userId;
    tag.personKey = key;
    tag.name = name;
    tag.positionX = input.x();
    tag.positionY = input.y();
    tag.state =
      member == null
        ? "NAMED"
        : userId.equals(input.userId())
          ? "CONFIRMED"
          : "PENDING";
    tag.createdAt = LocalDateTime.now(Clock.systemUTC());
    tags.insert(tag);
    return detail(context, userId);
  }

  private PhotoPersonTag target(String mediaId, Long tagId) {
    var row = tags.selectById(tagId);
    if (
      row == null || !mediaId.equals(row.mediaId)
    ) throw ApiException.notFound();
    return row;
  }

  private boolean self(PhotoPersonTag tag, Context context, Long userId) {
    if (tag.memberId == null) return false;
    var member = members.selectById(tag.memberId);
    return (
      member != null &&
      context.circle.id.equals(member.circleId) &&
      userId.equals(member.userId)
    );
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail confirm(String mediaId, Long tagId, Long userId) {
    var context = locked(mediaId, userId);
    active(context);
    var row = target(mediaId, tagId);
    if (!self(row, context, userId)) throw ApiException.forbidden();
    if (!"CONFIRMED".equals(row.state)) {
      row.state = "CONFIRMED";
      tags.updateById(row);
    }
    return detail(context, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail remove(String mediaId, Long tagId, Long userId) {
    var context = locked(mediaId, userId);
    var row = target(mediaId, tagId);
    boolean self = self(row, context, userId);
    if (!self) {
      active(context);
      if (
        !userId.equals(row.creatorId) && !userId.equals(context.asset.ownerId)
      ) throw ApiException.forbidden();
      if (
        tags
          .visibleTags(mediaId, context.circle.id, userId)
          .stream()
          .noneMatch(t -> t.id().equals(tagId))
      ) throw ApiException.notFound();
    }
    tags.deleteById(tagId);
    return detail(context, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail story(String mediaId, Long userId, UpdateStory input) {
    var context = locked(mediaId, userId);
    active(context);
    if (
      !userId.equals(context.asset.ownerId) &&
      !userId.equals(context.post.authorId)
    ) throw ApiException.forbidden();
    if (
      input.story() == null ||
      input.story().length() > 2000 ||
      input.revision() == null ||
      input.revision() < 0
    ) throw ApiException.bad("请填写 2000 字以内的合照说明");
    var row = stories.selectById(mediaId);
    long current = row == null ? 0 : row.revision;
    if (current != input.revision()) throw new ApiException(
      HttpStatus.CONFLICT,
      "PHOTO_STORY_CONFLICT",
      "合照说明已被更新，请重新载入后再编辑"
    );
    boolean creating = row == null;
    if (creating) {
      row = new PhotoGroupStory();
      row.mediaId = mediaId;
      row.postId = context.post.id;
      row.contributionId = context.asset.contributionId;
    }
    row.story = input.story().strip();
    row.revision = current + 1;
    row.updatedAt = LocalDateTime.now(Clock.systemUTC());
    if (creating) stories.insert(row);
    else stories.updateById(row);
    return detail(context, userId);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public List<Person> people(Long circleId, Long userId) {
    access.requireCircle(circleId, userId);
    return tags.people(circleId, userId);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public CirclePhotoPage photos(
    Long circleId,
    Long userId,
    Long personId,
    String name,
    boolean pendingMine,
    String month,
    String search,
    String cursor
  ) {
    access.requireCircle(circleId, userId);
    var filter = Filter.parse(personId, name, pendingMine, month, search);
    if (
      personId != null &&
      (!access.isMember(circleId, personId) ||
        !blocks.visible(userId, personId))
    ) throw ApiException.notFound();
    var scope = digest(userId + "|" + circleId + "|" + filter);
    var edge = cursor == null ? null : Cursor.decode(cursor, scope);
    var rows = tags.photos(
      circleId,
      userId,
      filter.personKey,
      pendingMine,
      filter.fromDate,
      filter.untilDate,
      filter.undated,
      filter.pattern(),
      edge == null ? null : edge.time,
      edge == null ? null : edge.id,
      PAGE_SIZE + 1
    );
    var items = rows
      .stream()
      .limit(PAGE_SIZE)
      .map(r ->
        new CirclePhoto(
          r.id(),
          "/api/media/" + r.id(),
          r.width(),
          r.height(),
          r.postId(),
          r.postTitle(),
          r.contributionId(),
          new PhotoUploader(r.uploaderId(), r.uploaderName()),
          r.createdAt(),
          r.occurredOn(),
          r.caption()
        )
      )
      .toList();
    var last = rows.size() > PAGE_SIZE ? rows.get(PAGE_SIZE - 1) : null;
    return new CirclePhotoPage(
      items,
      last == null
        ? null
        : new Cursor(last.createdAt(), last.id()).encode(scope)
    );
  }

  private record Filter(
    String personKey,
    boolean pending,
    String month,
    String search,
    LocalDate fromDate,
    LocalDate untilDate,
    boolean undated
  ) {
    static Filter parse(
      Long personId,
      String name,
      boolean pending,
      String month,
      String search
    ) {
      var label = name == null ? "" : name.strip();
      var period = month == null ? "" : month.strip();
      var keyword = search == null ? "" : search.strip();
      if (
        label.length() > 60 ||
        keyword.length() > 100 ||
        (personId != null && (personId <= 0 || !label.isEmpty()))
      ) throw ApiException.bad("人物筛选条件无效");
      String key =
        personId != null
          ? "user:" + personId
          : label.isEmpty()
            ? null
            : nameKey(label);
      if (key == null && !pending) throw ApiException.bad(
        "请选择照片人物或待我确认"
      );
      LocalDate from = null,
        until = null;
      if (!period.isEmpty() && !"undated".equals(period)) {
        try {
          if (!period.matches("[0-9]{4}-[0-9]{2}")) throw new DateTimeException(
            "format"
          );
          var parsed = YearMonth.parse(period);
          if (
            parsed.getYear() < 1000 || parsed.getYear() > 9998
          ) throw new DateTimeException("range");
          from = parsed.atDay(1);
          until = parsed.plusMonths(1).atDay(1);
        } catch (DateTimeException e) {
          throw ApiException.bad("请选择有效的事情发生月份");
        }
      }
      return new Filter(
        key,
        pending,
        period,
        keyword,
        from,
        until,
        "undated".equals(period)
      );
    }

    String pattern() {
      return search.isEmpty()
        ? null
        : "%" +
            search.replace("!", "!!").replace("%", "!%").replace("_", "!_") +
            "%";
    }
  }

  private static String nameKey(String name) {
    return "name:" + digest(name);
  }

  private static String digest(String value) {
    try {
      return HexFormat.of().formatHex(
        MessageDigest.getInstance("SHA-256").digest(
          value.getBytes(StandardCharsets.UTF_8)
        )
      );
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private record Cursor(LocalDateTime time, String id) {
    String encode(String scope) {
      return Base64.getUrlEncoder()
        .withoutPadding()
        .encodeToString(
          (scope + "|" + time + "|" + id).getBytes(StandardCharsets.US_ASCII)
        );
    }

    static Cursor decode(String encoded, String scope) {
      try {
        if (
          !encoded.matches("[A-Za-z0-9_-]{1,256}")
        ) throw new IllegalArgumentException();
        var parts = new String(
          Base64.getUrlDecoder().decode(encoded),
          StandardCharsets.US_ASCII
        ).split(java.util.regex.Pattern.quote("|"), -1);
        if (
          parts.length != 3 ||
          !scope.equals(parts[0]) ||
          !parts[2].matches("[A-Za-z0-9_-]{1,36}")
        ) throw new IllegalArgumentException();
        return new Cursor(LocalDateTime.parse(parts[1]), parts[2]);
      } catch (IllegalArgumentException | DateTimeException e) {
        throw ApiException.bad("照片分页已失效，请重新加载");
      }
    }
  }
}
