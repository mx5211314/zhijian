package cn.between.operations;

import static cn.between.operations.OperationsContracts.*;

import cn.between.admin.AdminPolicy;
import cn.between.common.ApiException;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.*;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.*;
import org.springframework.stereotype.Service;

@Service
@EnableScheduling
public class OperationsService {

  private static final Logger log = LoggerFactory.getLogger(
    OperationsService.class
  );
  private final OperationsRepository rows;
  private final OperationsArchive archive;
  private final OperationsProperties properties;
  private final OperationsGate gate;
  private final AdminPolicy admin;
  private final AtomicBoolean busy = new AtomicBoolean();
  private final ExecutorService executor = Executors.newSingleThreadExecutor(
    task -> {
      var t = new Thread(task, "between-operations");
      t.setDaemon(true);
      return t;
    }
  );

  public OperationsService(
    OperationsRepository rows,
    OperationsArchive archive,
    OperationsProperties properties,
    OperationsGate gate,
    AdminPolicy admin
  ) {
    this.rows = rows;
    this.archive = archive;
    this.properties = properties;
    this.gate = gate;
    this.admin = admin;
  }

  @EventListener(ApplicationReadyEvent.class)
  public void recoverInterrupted() {
    rows
      .jdbc()
      .update(
        "UPDATE site_operations_backup SET status='FAILED',completed_at=?,result='进程中断，请重新创建备份' WHERE status IN ('QUEUED','RUNNING')",
        OperationsRepository.time(Instant.now())
      );
    rows
      .jdbc()
      .update(
        "UPDATE site_operations_backup SET status='SUCCEEDED',verification='FAILED',result='上次校验中断，请重新校验' WHERE status='VERIFYING'"
      );
    rows
      .jdbc()
      .update(
        "UPDATE site_operations_drill SET status='FAILED',completed_at=?,result='进程中断，请重新发起隔离演练' WHERE status IN ('QUEUED','RUNNING')",
        OperationsRepository.time(Instant.now())
      );
  }

  public boolean busy() {
    return busy.get();
  }

  public Overview overview(Long actor) throws IOException {
    admin.require(actor);
    return new Overview(
      storage(),
      rows.maintenance(),
      rows.backups(),
      rows.drills(),
      rows.faultSummary(),
      busy()
    );
  }

  public Map<String, Object> status() {
    var state = rows.maintenance();
    return Map.of(
      "enabled",
      state.enabled(),
      "mode",
      state.mode(),
      "message",
      state.enabled() ? state.message() : ""
    );
  }

  public synchronized Maintenance update(Long actor, MaintenanceInput input) {
    admin.require(actor);
    if (
      busy() && (!input.enabled() || input.mode() == Mode.PAUSE_UPLOADS)
    ) throw conflict("运维作业正在运行，暂不能解除只读维护");
    return rows.update(actor, input);
  }

  public Storage storage() throws IOException {
    long images = 0,
      imageCount = 0,
      attachments = 0,
      attachmentCount = 0,
      other = 0;
    try (var paths = Files.walk(archive.media())) {
      for (var path : paths.toList()) {
        if (!Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) continue;
        long bytes = Files.size(path);
        String name = archive
          .media()
          .relativize(path)
          .toString()
          .replace('\\', '/');
        if (name.startsWith("library/")) {
          attachments += bytes;
          attachmentCount++;
        } else if (name.matches("[^/]+[.](jpg|png)")) {
          images += bytes;
          imageCount++;
        } else other += bytes;
      }
    }
    long used = images + attachments + other,
      available = Files.getFileStore(archive.media()).getUsableSpace(),
      quota = properties.getStorageQuotaBytes();
    return new Storage(
      images,
      imageCount,
      attachments,
      attachmentCount,
      other,
      used,
      quota > 0 ? Math.min(Math.max(0, quota - used), available) : available,
      quota > 0 ? quota : Files.getFileStore(archive.media()).getTotalSpace(),
      quota > 0 ? "SITE_QUOTA" : "DISK",
      Instant.now()
    );
  }

  private static ApiException conflict(String message) {
    return new ApiException(HttpStatus.CONFLICT, "OPERATIONS_BUSY", message);
  }

  private void claim() {
    if (!busy.compareAndSet(false, true)) throw conflict(
      "已有备份、校验或恢复演练正在运行"
    );
  }

  @FunctionalInterface
  private interface Work {
    void run() throws Exception;
  }

  private void enqueue(Work work) {
    try {
      executor.submit(() -> {
        try {
          work.run();
        } catch (Exception e) {
          log.error("运维作业状态保存失败", e);
        } finally {
          gate.unfreeze();
          busy.set(false);
        }
      });
    } catch (RuntimeException failure) {
      busy.set(false);
      throw failure;
    }
  }

  public synchronized String backup(Long actor) {
    admin.require(actor);
    var state = rows.maintenance();
    if (
      !state.enabled() || state.mode() == Mode.PAUSE_UPLOADS
    ) throw new ApiException(
      HttpStatus.CONFLICT,
      "BACKUP_NEEDS_MAINTENANCE",
      "请先开启只读或暂停访问维护，再创建备份"
    );
    claim();
    String id = UUID.randomUUID().toString();
    Instant now = Instant.now();
    try {
      rows
        .jdbc()
        .update(
          "INSERT INTO site_operations_backup(id,actor_id,status,created_at,expires_at) VALUES(?,?,'QUEUED',?,?)",
          id,
          actor,
          OperationsRepository.time(now),
          OperationsRepository.time(
            now.plus(Duration.ofDays(state.retentionDays()))
          )
        );
      rows.audit(actor, "OPERATIONS_BACKUP", id);
      enqueue(() -> runBackup(id, actor));
      return id;
    } catch (RuntimeException failure) {
      busy.set(false);
      throw failure;
    }
  }

  private void runBackup(String id, Long actor) {
    try {
      admin.require(actor);
      rows
        .jdbc()
        .update(
          "UPDATE site_operations_backup SET status='RUNNING' WHERE id=?",
          id
        );
      gate.freeze();
      var result = archive.create(id);
      rows
        .jdbc()
        .update(
          "UPDATE site_operations_backup SET status='SUCCEEDED',verification='PASSED',bytes=?,table_count=?,row_count=?,file_count=?,completed_at=?,verified_at=?,result='数据库、图片与附件已备份，SHA-256 校验通过' WHERE id=?",
          result.bytes(),
          result.tables(),
          result.rows(),
          result.files(),
          OperationsRepository.time(Instant.now()),
          OperationsRepository.time(Instant.now()),
          id
        );
    } catch (Exception failure) {
      log.warn("备份作业失败：{}", id, failure);
      rows
        .jdbc()
        .update(
          "UPDATE site_operations_backup SET status='FAILED',verification='FAILED',completed_at=?,result='备份未完成，请检查磁盘、文件完整性和服务日志后重试' WHERE id=?",
          OperationsRepository.time(Instant.now()),
          id
        );
    }
  }

  private Backup available(String id) {
    var row = rows.backup(id);
    if (
      !row.status().equals("SUCCEEDED") ||
      !row.expiresAt().isAfter(Instant.now())
    ) throw conflict("仅未到期且成功的备份可执行此操作");
    return row;
  }

  public synchronized void verify(Long actor, String id) {
    admin.require(actor);
    available(id);
    claim();
    try {
      rows
        .jdbc()
        .update(
          "UPDATE site_operations_backup SET status='VERIFYING',verification='PENDING' WHERE id=?",
          id
        );
      rows.audit(actor, "OPERATIONS_VERIFY", id);
      enqueue(() -> {
        try {
          archive.verify(id);
          rows
            .jdbc()
            .update(
              "UPDATE site_operations_backup SET status='SUCCEEDED',verification='PASSED',verified_at=?,result='已重新完整读取备份，SHA-256 校验通过' WHERE id=?",
              OperationsRepository.time(Instant.now()),
              id
            );
        } catch (Exception failure) {
          rows
            .jdbc()
            .update(
              "UPDATE site_operations_backup SET status='SUCCEEDED',verification='FAILED',verified_at=?,result='校验失败，禁止恢复；请检查归档是否缺失或损坏' WHERE id=?",
              OperationsRepository.time(Instant.now()),
              id
            );
        }
      });
    } catch (RuntimeException e) {
      busy.set(false);
      throw e;
    }
  }

  public synchronized String drill(Long actor, String backupId) {
    admin.require(actor);
    var backup = available(backupId);
    if (!backup.verification().equals("PASSED")) throw conflict(
      "请先完整校验此备份"
    );
    claim();
    String id = UUID.randomUUID().toString();
    Instant now = Instant.now();
    try {
      rows
        .jdbc()
        .update(
          "INSERT INTO site_operations_drill(id,backup_id,actor_id,status,created_at,expires_at) VALUES(?,?,?,'QUEUED',?,?)",
          id,
          backupId,
          actor,
          OperationsRepository.time(now),
          OperationsRepository.time(
            now.plus(Duration.ofDays(rows.maintenance().retentionDays()))
          )
        );
      rows.audit(actor, "OPERATIONS_RESTORE_DRILL", id);
      enqueue(() -> runDrill(id, backupId, actor));
      return id;
    } catch (RuntimeException failure) {
      busy.set(false);
      throw failure;
    }
  }

  private void runDrill(String id, String backupId, Long actor) {
    try {
      admin.require(actor);
      rows
        .jdbc()
        .update(
          "UPDATE site_operations_drill SET status='RUNNING' WHERE id=?",
          id
        );
      var result = archive.restore(backupId, id);
      rows
        .jdbc()
        .update(
          "UPDATE site_operations_drill SET status='SUCCEEDED',table_count=?,row_count=?,file_count=?,completed_at=?,result='隔离 H2 恢复完成；逐表数据摘要、外键与全部文件校验通过' WHERE id=?",
          result.tables(),
          result.rows(),
          result.files(),
          OperationsRepository.time(Instant.now()),
          id
        );
    } catch (Exception failure) {
      log.warn("隔离恢复演练失败：{}", id, failure);
      rows
        .jdbc()
        .update(
          "UPDATE site_operations_drill SET status='FAILED',completed_at=?,result='隔离恢复未通过，请检查备份完整性、迁移版本和服务日志' WHERE id=?",
          OperationsRepository.time(Instant.now()),
          id
        );
    }
  }

  @Scheduled(
    fixedDelayString = "${between.operations.cleanup-interval-ms:3600000}",
    initialDelayString = "${between.operations.cleanup-interval-ms:3600000}"
  )
  public synchronized void cleanup() {
    if (!busy.compareAndSet(false, true)) return;
    try {
      var now = OperationsRepository.time(Instant.now());
      var ids = rows
        .jdbc()
        .queryForList(
          "SELECT id FROM site_operations_backup WHERE expires_at<=? AND status NOT IN ('QUEUED','RUNNING','VERIFYING','EXPIRED')",
          String.class,
          now
        );
      for (String id : ids) {
        try {
          Files.deleteIfExists(archive.backupPath(id));
          Files.deleteIfExists(
            archive.backupPath(id).resolveSibling(id + ".part")
          );
          rows
            .jdbc()
            .update(
              "UPDATE site_operations_backup SET status='EXPIRED',result='已按保留期限清理归档，保留执行记录' WHERE id=?",
              id
            );
        } catch (IOException failure) {
          log.warn("到期备份清理失败：{}", id);
        }
      }
      var drills = rows
        .jdbc()
        .queryForList(
          "SELECT id FROM site_operations_drill WHERE expires_at<=? AND status NOT IN ('QUEUED','RUNNING','EXPIRED')",
          String.class,
          now
        );
      for (String id : drills) {
        try {
          archive.deleteDrill(id);
          rows
            .jdbc()
            .update(
              "UPDATE site_operations_drill SET status='EXPIRED',result='隔离环境已到期清理，保留演练记录' WHERE id=?",
              id
            );
        } catch (IOException failure) {
          log.warn("到期演练环境清理失败：{}", id);
        }
      }
      rows
        .jdbc()
        .update(
          "DELETE FROM site_operations_fault WHERE created_at<?",
          OperationsRepository.time(Instant.now().minus(Duration.ofDays(30)))
        );
    } finally {
      busy.set(false);
    }
  }

  @PreDestroy
  public void close() {
    executor.shutdownNow();
  }
}
