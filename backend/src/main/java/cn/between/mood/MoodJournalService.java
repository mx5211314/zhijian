package cn.between.mood;

import static cn.between.mood.MoodJournalContracts.*;

import cn.between.circle.AccessPolicy;
import cn.between.common.ApiException;
import cn.between.content.PostService;
import cn.between.domain.MoodJournal;
import cn.between.domain.MoodJournalShare;
import cn.between.domain.Post;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.MoodJournalMapper;
import cn.between.persistence.MoodJournalShareMapper;
import cn.between.persistence.PostMapper;
import cn.between.safety.BlockPolicy;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MoodJournalService {

  private final MoodJournalMapper journals;
  private final MoodJournalShareMapper shares;
  private final AppUserMapper users;
  private final PostMapper posts;
  private final PostService postService;
  private final AccessPolicy access;
  private final BlockPolicy blocks;

  public MoodJournalService(MoodJournalMapper journals, MoodJournalShareMapper shares, AppUserMapper users,
      PostMapper posts, PostService postService, AccessPolicy access, BlockPolicy blocks) {
    this.journals = journals;
    this.shares = shares;
    this.users = users;
    this.posts = posts;
    this.postService = postService;
    this.access = access;
    this.blocks = blocks;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public List<JournalView> ownMonth(Long userId, String month) {
    var range = range(month);
    return journals.selectList(new QueryWrapper<MoodJournal>().eq("user_id", userId)
        .ge("entry_date", range.atDay(1)).lt("entry_date", range.plusMonths(1).atDay(1))
        .orderByAsc("entry_date")).stream().map(j -> ownView(j, userId)).toList();
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public List<CircleJournalView> circleMonth(Long circleId, Long viewerId, String month) {
    var range = range(month);
    access.requireCircle(circleId, viewerId);
    String currentMembers = "SELECT user_id FROM circle_member WHERE circle_id = " + circleId.longValue();
    var query = new QueryWrapper<MoodJournal>()
        .inSql("id", "SELECT journal_id FROM mood_journal_share WHERE circle_id = " + circleId.longValue() +
            " AND author_id IN (" + currentMembers + ") AND (author_id = " + viewerId.longValue() +
            " OR author_id NOT IN (" + blocks.excludedSql(viewerId) + "))")
        .inSql("user_id", currentMembers)
        .notInSql("user_id", blocks.excludedSql(viewerId))
        .ge("entry_date", range.atDay(1)).lt("entry_date", range.plusMonths(1).atDay(1))
        .orderByAsc("entry_date");
    var readable = journals.selectList(query);
    var visibleShares = readable.isEmpty() ? List.<MoodJournalShare>of() : shares.selectList(
        new QueryWrapper<MoodJournalShare>().eq("circle_id", circleId)
            .in("journal_id", readable.stream().map(j -> j.id).toList()));
    var settings = visibleShares.stream().collect(java.util.stream.Collectors.toMap(s -> s.journalId, s -> s));
    var visibleAuthors = readable.isEmpty() ? List.<cn.between.domain.AppUser>of() : users.selectList(
        new QueryWrapper<cn.between.domain.AppUser>().in("id", readable.stream().map(j -> j.userId).distinct().toList()));
    var authors = visibleAuthors.stream().collect(java.util.stream.Collectors.toMap(u -> u.id, u -> u));
    return readable.stream().map(j -> {
      var share = settings.get(j.id);
      var author = authors.get(j.userId);
      if (share == null || author == null) throw ApiException.notFound();
      return new CircleJournalView(j.entryDate, j.mood, Boolean.TRUE.equals(share.includeReason) ? j.reason : "",
          Boolean.TRUE.equals(share.includeActivity) ? j.activity : "",
          Boolean.TRUE.equals(share.includeSong) ? j.song : "",
          Boolean.TRUE.equals(share.includeBook) ? j.book : "", author.displayName);
    }).toList();
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public JournalView create(Long userId, JournalInput input) {
    validateStory(userId, input.storyPostId());
    var now = now();
    var journal = new MoodJournal();
    journal.userId = userId;
    journal.createdAt = now;
    journal.revision = 0L;
    apply(journal, input, now);
    journals.insert(journal);
    return ownView(journal, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public JournalView edit(Long userId, Long id, JournalInput input) {
    users.lockById(userId);
    var journal = journals.selectOne(new QueryWrapper<MoodJournal>().eq("id", id).eq("user_id", userId));
    if (journal == null) throw ApiException.notFound();
    journal = journals.lockById(journal.id);
    if (journal == null || !userId.equals(journal.userId)) throw ApiException.notFound();
    if (!journal.revision.equals(input.revision())) throw ApiException.bad("这篇手记已在别处更新，请刷新后重试");
    validateStory(userId, input.storyPostId());
    apply(journal, input, now());
    journal.revision++;
    journals.updateById(journal);
    return ownView(journal, userId);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void delete(Long userId, Long id) {
    users.lockById(userId);
    var journal = owned(id, userId);
    journals.deleteById(journal.id);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public ShareSettings setShare(Long userId, Long id, Long circleId, ShareInput input) {
    access.requireActive(circleId, userId);
    users.lockById(userId);
    var snapshot = owned(id, userId);
    var journal = journals.lockById(snapshot.id);
    if (journal == null || !userId.equals(journal.userId)) throw ApiException.notFound();
    var current = share(journal.id, circleId);
    var now = now();
    if (current == null) {
      current = new MoodJournalShare();
      current.journalId = journal.id;
      current.circleId = circleId;
      current.authorId = userId;
      current.createdAt = now;
    }
    current.includeReason = input.includeReason();
    current.includeActivity = input.includeActivity();
    current.includeSong = input.includeSong();
    current.includeBook = input.includeBook();
    current.updatedAt = now;
    if (current.id == null) shares.insert(current); else shares.updateById(current);
    return shareView(current);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void revokeShare(Long userId, Long id, Long circleId) {
    access.requireCircle(circleId, userId);
    users.lockById(userId);
    var snapshot = owned(id, userId);
    var journal = journals.lockById(snapshot.id);
    if (journal == null || !userId.equals(journal.userId)) throw ApiException.notFound();
    shares.delete(new QueryWrapper<MoodJournalShare>().eq("journal_id", journal.id).eq("circle_id", circleId));
  }

  private MoodJournal owned(Long id, Long userId) {
    var journal = journals.selectOne(new QueryWrapper<MoodJournal>().eq("id", id).eq("user_id", userId));
    if (journal == null) throw ApiException.notFound();
    return journal;
  }

  private MoodJournalShare share(Long journalId, Long circleId) {
    return shares.selectOne(new QueryWrapper<MoodJournalShare>().eq("journal_id", journalId).eq("circle_id", circleId));
  }

  private JournalView ownView(MoodJournal journal, Long userId) {
    String title = null;
    if (journal.storyPostId != null) {
      var story = posts.selectById(journal.storyPostId);
      if (story != null && access.canRead(story, userId)) title = story.title;
    }
    var settings = shares.selectList(new QueryWrapper<MoodJournalShare>().eq("journal_id", journal.id).orderByAsc("circle_id"))
        .stream().map(this::shareView).toList();
    return new JournalView(journal.id, journal.entryDate, journal.mood, journal.reason, journal.activity,
        journal.song, journal.book, journal.storyPostId, title, journal.revision, journal.createdAt, journal.updatedAt, settings);
  }

  private ShareSettings shareView(MoodJournalShare share) {
    return new ShareSettings(share.circleId, Boolean.TRUE.equals(share.includeReason), Boolean.TRUE.equals(share.includeActivity),
        Boolean.TRUE.equals(share.includeSong), Boolean.TRUE.equals(share.includeBook));
  }

  private void validateStory(Long userId, Long storyId) {
    if (storyId == null) return;
    Post story = posts.selectById(storyId);
    if (story == null || !userId.equals(story.authorId) ||
        posts.selectCount(postService.readableQuery(userId, null).eq("id", storyId)) == 0)
      throw ApiException.notFound();
  }

  private void apply(MoodJournal journal, JournalInput input, LocalDateTime now) {
    journal.entryDate = input.entryDate();
    journal.mood = input.mood();
    journal.reason = input.reason().strip();
    journal.activity = input.activity().strip();
    journal.song = input.song().strip();
    journal.book = input.book().strip();
    journal.storyPostId = input.storyPostId();
    journal.updatedAt = now;
  }

  private YearMonth range(String value) {
    try {
      if (value == null || !value.matches("\\d{4}-\\d{2}")) throw new DateTimeParseException("invalid month", value == null ? "" : value, 0);
      var month = YearMonth.parse(value);
      if (month.getYear() > 9998) throw new DateTimeParseException("month is outside supported range", value, 0);
      return month;
    } catch (DateTimeParseException invalid) {
      throw ApiException.bad("月份格式应为 YYYY-MM");
    }
  }

  private LocalDateTime now() {
    return LocalDateTime.now(Clock.systemUTC());
  }
}
