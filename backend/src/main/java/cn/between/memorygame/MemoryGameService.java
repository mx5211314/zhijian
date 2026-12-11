package cn.between.memorygame;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.common.Views.MediaView;
import cn.between.common.Views.UserView;
import cn.between.content.PostService;
import cn.between.domain.AppUser;
import cn.between.domain.MediaAsset;
import cn.between.domain.MemoryGame;
import cn.between.domain.MemoryGameItem;
import cn.between.domain.MemoryGameSubmission;
import cn.between.domain.Post;
import cn.between.media.MediaService;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.MediaAssetMapper;
import cn.between.persistence.MemoryGameItemMapper;
import cn.between.persistence.MemoryGameMapper;
import cn.between.persistence.MemoryGameSubmissionMapper;
import cn.between.persistence.PostMapper;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MemoryGameService {
  public record Page(List<GameView> items, Long nextCursor) {}

  public record Detail(
    GameView game,
    List<ItemView> items,
    SubmissionView mySubmission,
    List<SubmissionView> submissions,
    Long nextCursor
  ) {}

  public record GameView(
    Long id,
    Long circleId,
    UserView creator,
    String kind,
    String title,
    String prompt,
    Instant revealAt,
    String status,
    Long revision,
    Long itemCount,
    LocalDateTime revealedAt,
    boolean canEdit,
    boolean canSubmit,
    boolean canReveal
  ) {}

  public record ItemView(
    Long id,
    Integer position,
    Long sourcePostId,
    MediaView media,
    String clue,
    String target,
    String answer,
    String story,
    Integer previewPercent
  ) {}

  public record SubmissionView(
    Long id,
    UserView user,
    Long revision,
    List<String> answers,
    Integer score,
    LocalDateTime updatedAt
  ) {}

  private final MemoryGameMapper games;
  private final MemoryGameItemMapper items;
  private final MemoryGameSubmissionMapper submissions;
  private final AppUserMapper users;
  private final MediaAssetMapper assets;
  private final AccessPolicy access;
  private final BlockPolicy blocks;
  private final MediaService media;
  private final PostMapper posts;
  private final ObjectMapper json;
  private final Clock clock = Clock.systemUTC();

  public MemoryGameService(
    MemoryGameMapper games,
    MemoryGameItemMapper items,
    MemoryGameSubmissionMapper submissions,
    AppUserMapper users,
    MediaAssetMapper assets,
    AccessPolicy access,
    BlockPolicy blocks,
    MediaService media,
    PostMapper posts,
    ObjectMapper json
  ) {
    this.games = games;
    this.items = items;
    this.submissions = submissions;
    this.users = users;
    this.assets = assets;
    this.access = access;
    this.blocks = blocks;
    this.media = media;
    this.posts = posts;
    this.json = json;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Page list(Long circleId, Long userId, Long cursor) {
    access.requireCircle(circleId, userId);
    var query = new QueryWrapper<MemoryGame>()
      .eq("circle_id", circleId)
      .notInSql("creator_id", blocks.excludedSql(userId))
      .orderByDesc("id")
      .last("LIMIT 21");
    if (cursor != null) query.lt("id", cursor);
    var rows = games.selectList(query);
    var page = rows.stream().limit(20).toList();
    return new Page(
      page.stream().map(game -> gameView(game, userId)).toList(),
      rows.size() > 20 ? page.getLast().id : null
    );
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Detail detail(Long circleId, Long id, Long userId, Long cursor) {
    var game = readable(circleId, id, userId);
    boolean revealed = game.revealedAt != null;
    var allItems = itemRows(id);
    var itemViews = allItems.stream()
      .map(item -> itemView(item, userId, revealed))
      .toList();
    var mine = submissions.selectOne(
      new QueryWrapper<MemoryGameSubmission>()
        .eq("game_id", id)
        .eq("user_id", userId)
    );
    var query = new QueryWrapper<MemoryGameSubmission>()
      .eq("game_id", id)
      .orderByAsc("id")
      .last("LIMIT 21");
    if (cursor != null) query.gt("id", cursor);
    var rows = submissions.selectList(query);
    var page = rows.stream().limit(20).toList();
    return new Detail(
      gameView(game, userId),
      itemViews,
      mine == null ? null : submissionView(mine, userId, revealed),
      revealed
        ? page.stream()
          .filter(row -> visibleSubmission(row, game, userId))
          .map(row -> submissionView(row, userId, true))
          .toList()
        : List.of(),
      rows.size() > 20 ? page.getLast().id : null
    );
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Detail editing(Long circleId, Long id, Long userId) {
    var game = readable(circleId, id, userId);
    requireCreator(game, userId);
    var view = gameView(game, userId);
    if (!view.canEdit()) throw ApiException.bad("当前小游戏已经不能修改题目");
    return new Detail(view, itemRows(id).stream().map(item -> itemView(item, userId, true)).toList(),
      null, List.of(), null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail create(Long circleId, Long userId, MemoryGameInputs.Create input) {
    access.requireActive(circleId, userId);
    validateCommon(input.kind(), input.title(), input.prompt(), input.revealAt(), input.items());
    var game = new MemoryGame();
    game.circleId = circleId;
    game.creatorId = userId;
    game.kind = input.kind();
    game.title = input.title().strip();
    game.prompt = input.prompt().strip();
    game.revealAt = utc(input.revealAt());
    game.revision = 0L;
    game.createdAt = now();
    game.updatedAt = game.createdAt;
    games.insert(game);
    saveItems(game, userId, input.items());
    return detail(circleId, game.id, userId, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail update(Long circleId, Long id, Long userId, MemoryGameInputs.Update input) {
    var game = writable(circleId, id, userId);
    requireCreator(game, userId);
    version(game.revision, input.revision());
    if (game.revealedAt != null || !now().isBefore(game.revealAt)) {
      throw ApiException.bad("揭晓时间已到或游戏已经揭晓，不能修改");
    }
    if (submissions.selectCount(new QueryWrapper<MemoryGameSubmission>().eq("game_id", id)) > 0) {
      throw ApiException.bad("已有圈友提交答案，不能修改题目");
    }
    validateCommon(input.kind(), input.title(), input.prompt(), input.revealAt(), input.items());
    items.delete(new QueryWrapper<MemoryGameItem>().eq("game_id", id));
    game.kind = input.kind();
    game.title = input.title().strip();
    game.prompt = input.prompt().strip();
    game.revealAt = utc(input.revealAt());
    game.revision++;
    game.updatedAt = now();
    games.updateById(game);
    saveItems(game, userId, input.items());
    return detail(circleId, id, userId, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail submit(Long circleId, Long id, Long userId, MemoryGameInputs.Submission input) {
    var game = writable(circleId, id, userId);
    if (game.revealedAt != null || !now().isBefore(game.revealAt)) {
      throw ApiException.bad("游戏已到揭晓时间，不能再提交答案");
    }
    var rows = itemRows(id);
    if (input.answers() == null || input.answers().size() != rows.size()) {
      throw ApiException.bad("答案数量必须与题目数量一致");
    }
    if (input.answers().stream().anyMatch(answer -> answer == null || answer.length() > 500)) {
      throw ApiException.bad("每个答案最多 500 个字符");
    }
    var existing = submissions.selectOne(
      new QueryWrapper<MemoryGameSubmission>().eq("game_id", id).eq("user_id", userId)
    );
    if (existing == null) {
      version(0L, input.revision());
      existing = new MemoryGameSubmission();
      existing.gameId = id;
      existing.userId = userId;
      existing.revision = 1L;
      existing.createdAt = now();
    } else {
      version(existing.revision, input.revision());
      existing.revision++;
    }
    existing.answers = encode(input.answers());
    existing.updatedAt = now();
    if (existing.id == null) submissions.insert(existing); else submissions.updateById(existing);
    return detail(circleId, id, userId, null);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Detail reveal(Long circleId, Long id, Long userId, MemoryGameInputs.Reveal input) {
    var game = writable(circleId, id, userId);
    requireCreator(game, userId);
    version(game.revision, input.revision());
    if (!input.confirmed()) throw ApiException.bad("请确认揭晓答案");
    if (game.revealedAt != null) throw conflict("游戏已经揭晓，请刷新查看");
    if (now().isBefore(game.revealAt)) throw ApiException.bad("请等待揭晓时间");
    var rows = itemRows(id);
    var all = submissions.selectList(new QueryWrapper<MemoryGameSubmission>().eq("game_id", id));
    for (var row : all) {
      row.score = score(rows, decode(row.answers));
      submissions.updateById(row);
    }
    game.revealedAt = now();
    game.revision++;
    game.updatedAt = game.revealedAt;
    games.updateById(game);
    return detail(circleId, id, userId, null);
  }

  private MemoryGame readable(Long circleId, Long id, Long userId) {
    access.requireCircle(circleId, userId);
    var game = games.selectById(id);
    if (game == null || !circleId.equals(game.circleId) || !blocks.visible(userId, game.creatorId)) {
      throw ApiException.notFound();
    }
    return game;
  }

  private MemoryGame writable(Long circleId, Long id, Long userId) {
    access.requireActive(circleId, userId);
    var snapshot = readable(circleId, id, userId);
    var game = games.lockById(snapshot.id);
    if (game == null || !circleId.equals(game.circleId) || !blocks.visible(userId, game.creatorId)) {
      throw ApiException.notFound();
    }
    return game;
  }

  private void saveItems(MemoryGame game, Long userId, List<MemoryGameInputs.Item> input) {
    for (int i = 0; i < input.size(); i++) {
      var itemInput = input.get(i);
      validateSource(game.circleId, userId, game.kind, itemInput);
      var item = new MemoryGameItem();
      item.gameId = game.id;
      item.position = i;
      item.sourcePostId = itemInput.sourcePostId();
      item.mediaId = blankToNull(itemInput.mediaId());
      item.clue = itemInput.clue().strip();
      item.target = blankToNull(itemInput.target());
      item.answer = itemInput.answer().strip();
      item.story = itemInput.story().strip();
      item.previewPercent = itemInput.previewPercent() == null ? 28 : itemInput.previewPercent();
      items.insert(item);
    }
  }

  private void validateSource(Long circleId, Long userId, String kind, MemoryGameInputs.Item input) {
    Post source = posts.lockById(input.sourcePostId());
    if (!access.canRead(source, userId)) throw ApiException.notFound();
    if (!circleId.equals(source.circleId) || !"CIRCLE".equals(source.visibility)) {
      throw ApiException.bad("题目来源必须是当前圈子内可读的已发布故事");
    }
    if ("PHOTO_GUESS".equals(kind)) {
      if (input.mediaId() == null || input.mediaId().isBlank()) throw ApiException.bad("猜照片题必须选择照片");
      MediaAsset asset = assets.lockById(input.mediaId());
      if (asset == null || !input.sourcePostId().equals(asset.postId)) throw ApiException.bad("照片必须来自所选故事");
      media.readable(input.mediaId(), userId);
    } else if (input.mediaId() != null && !input.mediaId().isBlank()) {
      throw ApiException.bad("故事配对题不能附带照片");
    }
  }

  private List<MemoryGameItem> itemRows(Long gameId) {
    return items.selectList(new QueryWrapper<MemoryGameItem>().eq("game_id", gameId).orderByAsc("position", "id"));
  }

  private ItemView itemView(MemoryGameItem item, Long userId, boolean revealed) {
    MediaView photo = null;
    if (item.mediaId != null) {
      try { photo = media.view(media.readable(item.mediaId, userId)); } catch (ApiException ignored) {}
    }
    return new ItemView(item.id, item.position, item.sourcePostId, photo, item.clue, item.target,
      revealed ? item.answer : null, revealed ? item.story : null, item.previewPercent);
  }

  private SubmissionView submissionView(MemoryGameSubmission row, Long userId, boolean revealed) {
    return new SubmissionView(row.id, userView(row.userId, userId), row.revision,
      decode(row.answers), revealed ? row.score : null, row.updatedAt);
  }

  private boolean visibleSubmission(MemoryGameSubmission row, MemoryGame game, Long userId) {
    return access.isMember(game.circleId, row.userId) && blocks.visible(userId, row.userId);
  }

  private GameView gameView(MemoryGame game, Long userId) {
    boolean archived = !"ACTIVE".equals(access.requireCircle(game.circleId, userId).status);
    String status = game.revealedAt != null ? "REVEALED" : archived ? "ARCHIVED" :
      now().isBefore(game.revealAt) ? "WAITING" : "READY";
    boolean owner = game.creatorId.equals(userId);
    return new GameView(game.id, game.circleId, userView(game.creatorId, userId), game.kind, game.title, game.prompt,
      game.revealAt.toInstant(ZoneOffset.UTC), status, game.revision,
      (long) itemRows(game.id).size(), game.revealedAt,
      owner && !archived && game.revealedAt == null && now().isBefore(game.revealAt)
        && submissions.selectCount(new QueryWrapper<MemoryGameSubmission>().eq("game_id", game.id)) == 0,
      !archived && game.revealedAt == null && now().isBefore(game.revealAt),
      owner && !archived && game.revealedAt == null && !now().isBefore(game.revealAt));
  }

  private UserView userView(Long id, Long viewerId) {
    AppUser user = users.selectById(id);
    return user == null ? null : access.userView(user, viewerId);
  }

  private int score(List<MemoryGameItem> rows, List<String> answers) {
    int score = 0;
    for (int i = 0; i < rows.size() && i < answers.size(); i++) {
      String expected = normalize(rows.get(i).answer);
      String actual = normalize(answers.get(i));
      if (!expected.isEmpty() && expected.equals(actual)) score++;
    }
    return score;
  }

  private void validateCommon(String kind, String title, String prompt, Instant revealAt, List<MemoryGameInputs.Item> input) {
    if (!Set.of("PHOTO_GUESS", "STORY_MATCH").contains(kind)) throw ApiException.bad("玩法类型无效");
    if (title == null || title.isBlank() || prompt == null || prompt.isBlank() || revealAt == null || input == null || input.isEmpty() || input.size() > 20) {
      throw ApiException.bad("请填写标题、提示、未来揭晓时间和 1 至 20 道题");
    }
    Instant current = clock.instant();
    if (!revealAt.isAfter(current) || revealAt.isAfter(current.plus(Duration.ofDays(366)))) throw ApiException.bad("揭晓时间必须在未来一年内");
    if (input.stream().anyMatch(item -> item == null || item.sourcePostId() == null || item.clue() == null || item.clue().isBlank() || item.answer() == null || item.answer().isBlank())) {
      throw ApiException.bad("题目来源、线索和答案不能为空");
    }
  }

  private void requireCreator(MemoryGame game, Long userId) { if (!game.creatorId.equals(userId)) throw ApiException.forbidden(); }
  private void version(Long expected, Long actual) { if (!Objects.equals(expected, actual)) throw conflict("内容已更新，请刷新后重试"); }
  private ApiException conflict(String message) { return new ApiException(HttpStatus.CONFLICT, "MEMORY_GAME_CONFLICT", message); }
  private LocalDateTime now() { return LocalDateTime.ofInstant(clock.instant(), ZoneOffset.UTC); }
  private LocalDateTime utc(Instant time) { return LocalDateTime.ofInstant(time, ZoneOffset.UTC); }
  private String blankToNull(String value) { return value == null || value.isBlank() ? null : value.strip(); }
  private String normalize(String value) { return value == null ? "" : value.strip().toLowerCase(Locale.ROOT); }
  private String encode(List<String> answers) { try { return json.writeValueAsString(answers); } catch (JsonProcessingException e) { throw new IllegalStateException(e); } }
  private List<String> decode(String answers) { try { return json.readValue(answers == null ? "[]" : answers, new TypeReference<List<String>>() {}); } catch (JsonProcessingException e) { throw new IllegalStateException("答案数据损坏", e); } }
}
