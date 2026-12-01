package cn.between.preservation;

import cn.between.filelibrary.LibraryFileStorage;
import cn.between.media.MediaStorage;
import java.io.IOException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** 独占附件先从事务中登记，再以幂等删除和持久队列重试。 */
@Service
public class PreservationFileCleanupService {
  private static final int BATCH_SIZE = 100;
  private final JdbcTemplate db;
  private final MediaStorage images;
  private final LibraryFileStorage library;
  private final TransactionTemplate transaction;

  private record PendingFile(String kind, String key) {}

  public PreservationFileCleanupService(
    JdbcTemplate db,
    MediaStorage images,
    LibraryFileStorage library,
    PlatformTransactionManager transactionManager
  ) {
    this.db = db;
    this.images = images;
    this.library = library;
    this.transaction = new TransactionTemplate(transactionManager);
    this.transaction.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  /** 每个文件独立持锁和提交；故障只增加该项重试次数，不阻止后续附件。 */
  public int retryPending() {
    var pending = db.query(
      "SELECT storage_kind,storage_key FROM preservation_file_cleanup ORDER BY created_at,storage_kind,storage_key LIMIT ?",
      (row, index) -> new PendingFile(row.getString("storage_kind"), row.getString("storage_key")),
      BATCH_SIZE
    );
    int removed = 0;
    for (var file : pending) {
      try {
        Boolean done = transaction.execute(status -> deleteOne(file));
        if (Boolean.TRUE.equals(done)) removed++;
      } catch (RuntimeException ignored) {
        // 单项数据库故障回滚本项，下一轮继续重试。
      }
    }
    return removed;
  }

  private boolean deleteOne(PendingFile file) {
    var locked = db.query(
      "SELECT storage_kind,storage_key FROM preservation_file_cleanup WHERE storage_kind=? AND storage_key=? FOR UPDATE",
      (row, index) -> new PendingFile(row.getString("storage_kind"), row.getString("storage_key")),
      file.kind(), file.key()
    );
    if (locked.isEmpty()) return false;
    String references = switch (file.kind()) {
      case "IMAGE" -> "SELECT COUNT(*) FROM media_asset WHERE storage_key=?";
      case "LIBRARY" -> "SELECT COUNT(*) FROM circle_file_version WHERE storage_key=?";
      default -> null;
    };
    // 共享文件绝不物理删除；保留队列项供引用消失后继续重试。
    if (references != null && db.queryForObject(references, Long.class, file.key()) > 0) return false;
    try {
      switch (file.kind()) {
        case "IMAGE" -> images.delete(file.key());
        case "LIBRARY" -> library.delete(file.key());
        default -> throw new IOException("未知的附件存储类型");
      }
    } catch (IOException | IllegalArgumentException error) {
      db.update(
        "UPDATE preservation_file_cleanup SET attempts=attempts+1 WHERE storage_kind=? AND storage_key=?",
        file.kind(), file.key()
      );
      return false;
    }
    db.update(
      "DELETE FROM preservation_file_cleanup WHERE storage_kind=? AND storage_key=?",
      file.kind(), file.key()
    );
    return true;
  }
}
