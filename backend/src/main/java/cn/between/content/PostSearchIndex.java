package cn.between.content;

import cn.between.domain.Post;
import cn.between.persistence.PostMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.ZoneOffset;
import java.time.ZoneId;
import java.util.*;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** 索引仅缩小候选范围，不能代替主记录的权限及字面匹配。 */
@Service
public class PostSearchIndex implements ApplicationRunner {
  private final JdbcTemplate db;
  private final PostMapper posts;
  private final TransactionTemplate transaction;

  public PostSearchIndex(JdbcTemplate db, PostMapper posts, PlatformTransactionManager manager) {
    this.db = db;
    this.posts = posts;
    this.transaction = new TransactionTemplate(manager);
  }

  public void refresh(Post post) {
    db.update("DELETE FROM post_search_term WHERE post_id = ?", post.id);
    var values = new LinkedHashSet<String>();
    for (var field : fields(post)) values.addAll(terms(field));
    db.batchUpdate("INSERT INTO post_search_term(term, post_id) VALUES (?, ?)", values, 300,
        (statement, term) -> { statement.setString(1, term); statement.setLong(2, post.id); });
    db.update("DELETE FROM post_search_document WHERE post_id = ?", post.id);
    db.update("INSERT INTO post_search_document(post_id, source_revision) VALUES (?, ?)",
        post.id, post.revision == null ? 0 : post.revision);
  }

  private static List<String> fields(Post post) {
    var date = post.occurredOn;
    var created = post.createdAt == null ? null : post.createdAt.atOffset(ZoneOffset.UTC)
        .atZoneSameInstant(ZoneId.of("Asia/Shanghai")).toLocalDate();
    return Arrays.asList(post.title, post.body, post.location, post.timeLabel,
        date == null ? "" : date.toString(), date == null ? "" : chineseDate(date),
        created == null ? "" : created.toString(), created == null ? "" : chineseDate(created));
  }

  private static String chineseDate(java.time.LocalDate date) {
    return date.getYear() + "年" + date.getMonthValue() + "月" + date.getDayOfMonth() + "日";
  }

  public static Set<String> terms(String value) {
    var result = new LinkedHashSet<String>();
    if (value == null) return result;
    int[] points = value.toLowerCase(Locale.ROOT).codePoints().toArray();
    for (int i = 0; i + 1 < points.length; i++) result.add(new String(points, i, 2));
    return result;
  }

  public static void search(QueryWrapper<Post> query, String search) {
    var keyword = search.strip();
    var grams = terms(keyword);
    if (!grams.isEmpty()) {
      var gram = grams.iterator().next();
      query.apply("(EXISTS (SELECT 1 FROM post_search_term st WHERE st.post_id = post.id AND st.term = {0}) "
          + "OR NOT EXISTS (SELECT 1 FROM post_search_document sd WHERE sd.post_id = post.id "
          + "AND sd.source_revision = post.revision))", gram);
    }
    var pattern = "%" + keyword.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
    var occurred = "CAST(occurred_on AS CHAR(10))";
    var created = "CAST(CAST(TIMESTAMPADD(HOUR, 8, created_at) AS DATE) AS CHAR(10))";
    var clauses = new ArrayList<String>();
    for (var field : List.of("title", "body", "location", "time_label", occurred, created,
        dateExpression("occurred_on"), dateExpression("CAST(TIMESTAMPADD(HOUR, 8, created_at) AS DATE)"))) {
      clauses.add("LOWER(" + field + ") LIKE LOWER({0}) ESCAPE '!'");
    }
    query.apply("(" + String.join(" OR ", clauses) + ")", pattern);
  }

  private static String dateExpression(String column) {
    return "CONCAT(YEAR(" + column + "), '年', MONTH(" + column + "), '月', DAY(" + column + "), '日')";
  }

  @Override
  public void run(ApplicationArguments args) {
    long after = 0;
    while (true) {
      var batch = posts.selectList(new QueryWrapper<Post>().gt("id", after).orderByAsc("id").last("LIMIT 50"));
      if (batch.isEmpty()) return;
      for (var item : batch) transaction.executeWithoutResult(status -> {
        var current = posts.lockById(item.id);
        if (current != null && db.queryForObject("SELECT COUNT(*) FROM post_search_document WHERE post_id = ? AND source_revision = ?",
            Integer.class, current.id, current.revision) == 0) refresh(current);
      });
      after = batch.getLast().id;
    }
  }
}
