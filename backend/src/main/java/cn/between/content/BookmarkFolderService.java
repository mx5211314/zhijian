package cn.between.content;

import cn.between.common.ApiException;
import cn.between.domain.BookmarkFolder;
import cn.between.persistence.AppUserMapper;
import cn.between.persistence.BookmarkFolderMapper;
import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.time.*;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BookmarkFolderService {
  private final BookmarkFolderMapper folders;
  private final AppUserMapper users;

  public BookmarkFolderService(BookmarkFolderMapper folders, AppUserMapper users) {
    this.folders = folders;
    this.users = users;
  }

  public record FolderView(Long id, String name, LocalDateTime createdAt) {}

  public List<FolderView> list(Long userId) {
    return folders.selectList(new QueryWrapper<BookmarkFolder>()
      .eq("user_id", userId).orderByAsc("id")).stream().map(this::view).toList();
  }

  public BookmarkFolder owned(Long id, Long userId) {
    var folder = folders.selectOne(new QueryWrapper<BookmarkFolder>()
      .eq("id", id).eq("user_id", userId));
    if (folder == null) throw ApiException.notFound();
    return folder;
  }

  @Transactional
  public FolderView create(Long userId, String name) {
    users.lockById(userId);
    if (folders.selectCount(new QueryWrapper<BookmarkFolder>().eq("user_id", userId)) >= 50)
      throw ApiException.bad("最多创建 50 个收藏夹");
    var folder = new BookmarkFolder();
    folder.userId = userId;
    folder.name = name(userId, null, name);
    folder.createdAt = LocalDateTime.now(Clock.systemUTC());
    folders.insert(folder);
    return view(folder);
  }

  @Transactional
  public FolderView rename(Long id, Long userId, String name) {
    users.lockById(userId);
    var folder = owned(id, userId);
    folder.name = name(userId, id, name);
    folders.updateById(folder);
    return view(folder);
  }

  @Transactional
  public void delete(Long id, Long userId) {
    users.lockById(userId);
    owned(id, userId);
    // 外键将收藏移回默认收藏，保留原收藏时间与关系。
    folders.deleteById(id);
  }

  private String name(Long userId, Long id, String value) {
    var name = value == null ? "" : value.strip();
    if (name.isBlank() || name.length() > 40) throw ApiException.bad("收藏夹名称为 1–40 个字符");
    var q = new QueryWrapper<BookmarkFolder>().eq("user_id", userId).eq("name", name);
    if (id != null) q.ne("id", id);
    if (folders.selectCount(q) > 0) throw ApiException.bad("已经有同名收藏夹了");
    return name;
  }

  private FolderView view(BookmarkFolder folder) {
    return new FolderView(folder.id, folder.name, folder.createdAt);
  }
}
