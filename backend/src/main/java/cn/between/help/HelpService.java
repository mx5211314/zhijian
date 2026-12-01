package cn.between.help;

import cn.between.admin.AdminPolicy;
import cn.between.common.ApiException;
import cn.between.domain.HelpArticle;
import cn.between.help.HelpContracts.*;
import cn.between.persistence.HelpArticleMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.UpdateWrapper;
import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class HelpService {
  private static final Set<String> CATEGORIES = Set.of("ACCOUNT", "CIRCLES", "RECORDS", "UPLOADS", "PRIVACY", "FEEDBACK");
  private final HelpArticleMapper articles;
  private final AdminPolicy admin;

  public HelpService(HelpArticleMapper articles, AdminPolicy admin) {
    this.articles = articles;
    this.admin = admin;
  }

  @Transactional(readOnly = true)
  public List<Summary> list(String query, String kind, String category) {
    if (query == null || query.length() > 100 ||
        !Set.of("all", "FAQ", "GUIDE").contains(kind) ||
        !("all".equals(category) || CATEGORIES.contains(category))) throw ApiException.bad("帮助筛选条件无效");
    var filter = new QueryWrapper<HelpArticle>().eq("status", "PUBLISHED");
    if (!kind.equals("all")) filter.eq("kind", kind);
    if (!category.equals("all")) filter.eq("category", category);
    if (!query.isBlank()) {
      String keyword = query.strip();
      filter.and(q -> q.like("title", keyword).or().like("summary", keyword).or().like("body", keyword));
    }
    return articles.selectList(filter.orderByDesc("updated_at", "id").last("LIMIT 100"))
      .stream().map(row -> new Summary(row.id, row.slug, row.title, row.summary, row.kind, row.category, utc(row.updatedAt))).toList();
  }

  @Transactional(readOnly = true)
  public Detail detail(String slug) {
    if (slug == null || slug.length() > 80 || !slug.matches("[a-z0-9]+(?:-[a-z0-9]+)*")) throw ApiException.notFound();
    var row = articles.selectOne(new QueryWrapper<HelpArticle>().eq("slug", slug).eq("status", "PUBLISHED"));
    if (row == null) throw ApiException.notFound();
    return new Detail(row.id, row.slug, row.title, row.summary, row.kind, row.category, row.body, utc(row.updatedAt));
  }

  @Transactional(readOnly = true)
  public List<Managed> managed(Long userId) {
    admin.require(userId);
    return articles.selectList(new QueryWrapper<HelpArticle>().orderByDesc("updated_at", "id")).stream().map(this::managed).toList();
  }

  @Transactional
  public Managed save(Long userId, Long id, Input input) {
    admin.requireLocked(userId);
    validate(input);
    HelpArticle row;
    if (id == null) {
      row = new HelpArticle();
      row.createdAt = LocalDateTime.now(Clock.systemUTC());
      row.revision = 0L;
    } else {
      row = articles.selectById(id);
      if (row == null) throw ApiException.notFound();
      if (!row.revision.equals(input.revision())) throw new ApiException(HttpStatus.CONFLICT, "HELP_CHANGED", "文档已被更新，请重新打开后编辑");
      if (!row.slug.equals(input.slug())) throw ApiException.bad("文档地址创建后不能更改");
    }
    row.slug = input.slug(); row.title = input.title().strip(); row.summary = input.summary().strip();
    row.body = input.body().strip(); row.kind = input.kind(); row.category = input.category(); row.status = input.status();
    row.updatedAt = LocalDateTime.now(Clock.systemUTC());
    if (id == null) articles.insert(row);
    else {
      row.revision++;
      if (articles.update(row, new UpdateWrapper<HelpArticle>().eq("id", id).eq("revision", input.revision())) != 1)
        throw new ApiException(HttpStatus.CONFLICT, "HELP_CHANGED", "文档已被更新，请重新打开后编辑");
    }
    return managed(row);
  }

  public void requirePublished(Long id) {
    if (id != null && publicLink(id) == null) throw ApiException.bad("请选择已发布的帮助文档");
  }

  public Link publicLink(Long id) {
    if (id == null) return null;
    var row = articles.selectById(id);
    return row != null && "PUBLISHED".equals(row.status) ? new Link(row.id, row.slug, row.title) : null;
  }

  private Managed managed(HelpArticle row) {
    return new Managed(row.id, row.slug, row.title, row.summary, row.kind, row.category, row.body, row.status, row.revision, utc(row.updatedAt));
  }

  private static OffsetDateTime utc(LocalDateTime value) { return value.atOffset(ZoneOffset.UTC); }

  private static void validate(Input input) {
    if (input == null || input.slug() == null || input.slug().length() > 80 || !input.slug().matches("[a-z0-9]+(?:-[a-z0-9]+)*") ||
        input.title() == null || input.title().isBlank() || input.title().length() > 100 ||
        input.summary() == null || input.summary().isBlank() || input.summary().length() > 240 ||
        input.body() == null || input.body().isBlank() || input.body().length() > 20000 ||
        !Set.of("FAQ", "GUIDE").contains(Objects.toString(input.kind(), "")) ||
        !CATEGORIES.contains(Objects.toString(input.category(), "")) ||
        !Set.of("DRAFT", "PUBLISHED").contains(Objects.toString(input.status(), ""))) throw ApiException.bad("请填写完整的帮助文档");
  }
}
