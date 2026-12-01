package cn.between.operations;

import cn.between.config.AppProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.zip.*;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.springframework.stereotype.Component;

/** 数据仅写入受限的本机归档；清单与逐表摘要用于真实恢复比对。 */
@Component
public class OperationsArchive {

  public record Column(String name, String kind) {}

  public record Entry(String name, long bytes, String sha256) {}

  public record Table(
    String name,
    List<Column> columns,
    List<String> keys,
    long rows
  ) {}

  public record Manifest(
    int format,
    String schemaVersion,
    Instant createdAt,
    List<Table> tables,
    List<Entry> entries
  ) {}

  public record Result(int tables, long rows, long files, long bytes) {}

  private final DataSource source;
  private final ObjectMapper json;
  private final Path media;
  private final Path root;

  public OperationsArchive(
    DataSource source,
    ObjectMapper json,
    AppProperties app,
    OperationsProperties properties
  ) throws IOException {
    this.source = source;
    this.json = json;
    media = Path.of(app.mediaDirectory()).toAbsolutePath().normalize();
    root = Path.of(properties.getDirectory()).toAbsolutePath().normalize();
    if (
      root.startsWith(media) || media.startsWith(root)
    ) throw new IllegalArgumentException("运维目录与私有媒体目录必须分离");
    Files.createDirectories(root);
    Files.createDirectories(media);
    if (
      Files.isSymbolicLink(root) ||
      Files.isSymbolicLink(media) ||
      root.toRealPath().startsWith(media.toRealPath()) ||
      media.toRealPath().startsWith(root.toRealPath())
    ) throw new IOException("运维目录存在不安全链接");
    Files.createDirectories(root.resolve("backups"));
    Files.createDirectories(root.resolve("drills"));
    restrict(root);
  }

  private static void restrict(Path path) throws IOException {
    try {
      Files.setPosixFilePermissions(
        path,
        java.nio.file.attribute.PosixFilePermissions.fromString(
          Files.isDirectory(path) ? "rwx------" : "rw-------"
        )
      );
    } catch (UnsupportedOperationException ignored) {
      /* Windows 继承用户目录 ACL。 */
    }
  }

  Path root() {
    return root;
  }

  Path media() {
    return media;
  }

  public Path backupPath(String id) {
    uuid(id);
    return root.resolve("backups").resolve(id + ".zip");
  }

  Path drillPath(String id) {
    uuid(id);
    return root.resolve("drills").resolve(id);
  }

  private static void uuid(String id) {
    if (
      id == null ||
      !id.matches(
        "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
      )
    ) throw cn.between.common.ApiException.notFound();
  }

  private static String identifier(String value) throws IOException {
    if (!value.matches("[a-z][a-z0-9_]*")) throw new IOException(
      "数据库标识不符合约定"
    );
    return value;
  }

  private static String quoted(String value) throws IOException {
    return "`" + identifier(value) + "`";
  }

  private static MessageDigest digest() {
    try {
      return MessageDigest.getInstance("SHA-256");
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static String hash(MessageDigest d) {
    return HexFormat.of().formatHex(d.digest());
  }

  private static boolean fileName(String name) {
    return name.matches("files/(?:library/)?[a-zA-Z0-9-]+[.](?:jpg|png|bin)");
  }

  private static boolean entryName(String name) {
    return name.matches("tables/[a-z][a-z0-9_]*[.]jsonl") || fileName(name);
  }

  private static List<String> tableNames(Connection c) throws SQLException {
    var names = new ArrayList<String>();
    try (
      var rows = c
        .getMetaData()
        .getTables(c.getCatalog(), c.getSchema(), "%", new String[] { "TABLE" })
    ) {
      while (rows.next()) {
        String name = rows.getString("TABLE_NAME").toLowerCase(Locale.ROOT);
        if (!name.equals("flyway_schema_history")) names.add(name);
      }
    }
    Collections.sort(names);
    return names;
  }

  private static String kind(ResultSetMetaData m, int i) throws SQLException {
    if (m.getColumnClassName(i).equals("java.lang.Boolean")) return "boolean";
    return switch (m.getColumnType(i)) {
      case
        Types.BINARY,
        Types.VARBINARY,
        Types.LONGVARBINARY,
        Types.BLOB -> "bytes";
      case Types.BOOLEAN, Types.BIT -> "boolean";
      case Types.TIMESTAMP, Types.TIMESTAMP_WITH_TIMEZONE -> "timestamp";
      case Types.DATE -> "date";
      case Types.TIME -> "time";
      case
        Types.TINYINT,
        Types.SMALLINT,
        Types.INTEGER,
        Types.BIGINT,
        Types.NUMERIC,
        Types.DECIMAL,
        Types.FLOAT,
        Types.REAL,
        Types.DOUBLE -> "number";
      default -> "text";
    };
  }

  private static List<String> values(ResultSet r, List<Column> columns)
    throws SQLException {
    var row = new ArrayList<String>();
    for (int i = 0; i < columns.size(); i++) {
      if (r.getObject(i + 1) == null) {
        row.add(null);
        continue;
      }
      row.add(
        switch (columns.get(i).kind()) {
          case "bytes" -> Base64.getEncoder().encodeToString(r.getBytes(i + 1));
          case "boolean" -> Boolean.toString(r.getBoolean(i + 1));
          case "timestamp" -> r.getTimestamp(i + 1)
            .toLocalDateTime()
            .toString();
          case "date" -> r.getDate(i + 1)
            .toLocalDate()
            .toString();
          case "time" -> r.getTime(i + 1)
            .toLocalTime()
            .toString();
          case "number" -> new BigDecimal(r.getString(i + 1))
            .stripTrailingZeros()
            .toPlainString();
          default -> r.getString(i + 1);
        }
      );
    }
    return row;
  }

  private static String select(Table t) throws IOException {
    var cols = new ArrayList<String>();
    for (var c : t.columns()) cols.add(quoted(c.name()));
    var keys = new ArrayList<String>();
    for (var k : t.keys()) keys.add(quoted(k));
    return (
      "SELECT " +
      String.join(",", cols) +
      " FROM " +
      quoted(t.name()) +
      (keys.isEmpty() ? "" : " ORDER BY " + String.join(",", keys))
    );
  }

  private Entry copy(ZipOutputStream zip, String name, InputStream input)
    throws IOException {
    zip.putNextEntry(new ZipEntry(name));
    var d = digest();
    long size = 0;
    byte[] buffer = new byte[65536];
    int count;
    while ((count = input.read(buffer)) != -1) {
      zip.write(buffer, 0, count);
      d.update(buffer, 0, count);
      size += count;
    }
    zip.closeEntry();
    return new Entry(name, size, hash(d));
  }

  public Result create(String id) throws Exception {
    Path path = backupPath(id),
      temporary = path.resolveSibling(id + ".part");
    var entries = new ArrayList<Entry>();
    var tables = new ArrayList<Table>();
    String version;
    try (
      var c = source.getConnection();
      var out = Files.newOutputStream(temporary, StandardOpenOption.CREATE_NEW);
      var zip = new ZipOutputStream(
        new BufferedOutputStream(out),
        StandardCharsets.UTF_8
      )
    ) {
      restrict(temporary);
      c.setTransactionIsolation(Connection.TRANSACTION_REPEATABLE_READ);
      c.setReadOnly(true);
      c.setAutoCommit(false);
      try (
        var statement = c.createStatement();
        var r = statement.executeQuery(
          "SELECT version FROM flyway_schema_history WHERE success=TRUE AND version IS NOT NULL ORDER BY installed_rank DESC LIMIT 1"
        )
      ) {
        if (!r.next()) throw new IOException("无法读取迁移版本");
        version = r.getString(1);
      }
      for (String name : tableNames(c)) {
        var keys = new TreeMap<Short, String>();
        try (
          var pk = c
            .getMetaData()
            .getPrimaryKeys(c.getCatalog(), c.getSchema(), name)
        ) {
          while (pk.next())
            keys.put(
              pk.getShort("KEY_SEQ"),
              pk.getString("COLUMN_NAME").toLowerCase(Locale.ROOT)
            );
        }
        var columns = new ArrayList<Column>();
        try (
          var statement = c.createStatement();
          var r = statement.executeQuery(
            "SELECT * FROM " + quoted(name) + " WHERE 1=0"
          )
        ) {
          var m = r.getMetaData();
          for (int i = 1; i <= m.getColumnCount(); i++) columns.add(
            new Column(
              identifier(m.getColumnName(i).toLowerCase(Locale.ROOT)),
              kind(m, i)
            )
          );
        }
        Table descriptor = new Table(
          name,
          columns,
          new ArrayList<>(keys.values()),
          0
        );
        String entry = "tables/" + name + ".jsonl";
        zip.putNextEntry(new ZipEntry(entry));
        var d = digest();
        long bytes = 0,
          count = 0;
        try (
          var statement = c.createStatement(
            ResultSet.TYPE_FORWARD_ONLY,
            ResultSet.CONCUR_READ_ONLY
          )
        ) {
          statement.setFetchSize(
            c.getMetaData().getDatabaseProductName().equals("MySQL")
              ? Integer.MIN_VALUE
              : 256
          );
          try (var r = statement.executeQuery(select(descriptor))) {
            while (r.next()) {
              byte[] line = (
                json.writeValueAsString(values(r, columns)) + "\n"
              ).getBytes(StandardCharsets.UTF_8);
              zip.write(line);
              d.update(line);
              bytes += line.length;
              count++;
            }
          }
        }
        zip.closeEntry();
        entries.add(new Entry(entry, bytes, hash(d)));
        tables.add(new Table(name, columns, descriptor.keys(), count));
      }
      try (var paths = Files.walk(media)) {
        for (Path file : paths
          .filter(p -> !p.equals(media))
          .sorted()
          .toList()) {
          if (Files.isSymbolicLink(file)) throw new IOException(
            "拒绝备份媒体符号链接"
          );
          if (Files.isDirectory(file)) continue;
          if (
            !Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)
          ) throw new IOException("不支持的媒体文件类型");
          String name =
            "files/" + media.relativize(file).toString().replace('\\', '/');
          if (!fileName(name)) throw new IOException(
            "媒体文件不符合私有存储约定"
          );
          try (var input = Files.newInputStream(file)) {
            entries.add(copy(zip, name, input));
          }
        }
      }
      // 数据库引用的文件必须都在快照中，缺失不能显示成功。
      Set<String> included = new HashSet<>();
      entries.forEach(e -> included.add(e.name()));
      for (String query : List.of(
        "SELECT storage_key FROM media_asset",
        "SELECT CONCAT('library/',storage_key) FROM circle_file_version"
      )) {
        try (var s = c.createStatement(); var r = s.executeQuery(query)) {
          while (r.next())
            if (
              !included.contains("files/" + r.getString(1))
            ) throw new IOException("数据库引用的私有文件缺失");
        }
      }
      var manifest = new Manifest(1, version, Instant.now(), tables, entries);
      zip.putNextEntry(new ZipEntry("manifest.json"));
      zip.write(json.writeValueAsBytes(manifest));
      zip.closeEntry();
      c.rollback();
    } catch (Exception failure) {
      Files.deleteIfExists(temporary);
      throw failure;
    }
    Files.move(temporary, path);
    verify(id);
    return new Result(
      tables.size(),
      tables.stream().mapToLong(Table::rows).sum(),
      entries
        .stream()
        .filter(e -> e.name().startsWith("files/"))
        .count(),
      Files.size(path)
    );
  }

  public Manifest verify(String id) throws Exception {
    Path path = backupPath(id);
    if (
      !Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)
    ) throw new IOException("备份文件不可用");
    try (var zip = new ZipFile(path.toFile(), StandardCharsets.UTF_8)) {
      var entry = zip.getEntry("manifest.json");
      if (
        entry == null || entry.getSize() > 16 * 1024 * 1024
      ) throw new IOException("备份清单缺失或过大");
      Manifest m;
      try (var in = zip.getInputStream(entry)) {
        m = json.readValue(in, Manifest.class);
      }
      if (
        m.format() != 1 ||
        m.tables() == null ||
        m.entries() == null ||
        m.tables().isEmpty()
      ) throw new IOException("备份格式无效");
      var expected = new HashMap<String, Entry>();
      for (var e : m.entries()) {
        if (
          !entryName(e.name()) ||
          e.bytes() < 0 ||
          !e.sha256().matches("[0-9a-f]{64}") ||
          expected.put(e.name(), e) != null
        ) throw new IOException("备份清单条目无效");
      }
      var seen = new HashSet<String>();
      var all = zip.entries();
      while (all.hasMoreElements()) {
        var z = all.nextElement();
        if (!seen.add(z.getName())) throw new IOException("备份含重复条目");
        if (z.getName().equals("manifest.json")) continue;
        var want = expected.get(z.getName());
        if (want == null || z.getSize() != want.bytes()) throw new IOException(
          "备份条目不一致"
        );
        var d = digest();
        long bytes = 0;
        try (var in = zip.getInputStream(z)) {
          byte[] buffer = new byte[65536];
          int n;
          while ((n = in.read(buffer)) != -1) {
            bytes += n;
            if (bytes > want.bytes()) throw new IOException("备份大小不一致");
            d.update(buffer, 0, n);
          }
        }
        if (
          bytes != want.bytes() || !hash(d).equals(want.sha256())
        ) throw new IOException("备份 SHA-256 校验失败");
      }
      if (seen.size() != expected.size() + 1) throw new IOException(
        "备份条目缺失"
      );
      var names = new HashSet<String>();
      for (var t : m.tables()) {
        identifier(t.name());
        if (
          !names.add(t.name()) ||
          !expected.containsKey("tables/" + t.name() + ".jsonl") ||
          t.rows() < 0
        ) throw new IOException("备份表清单无效");
        for (var col : t.columns()) {
          identifier(col.name());
          if (
            !Set.of(
              "bytes",
              "boolean",
              "timestamp",
              "date",
              "time",
              "number",
              "text"
            ).contains(col.kind())
          ) throw new IOException("备份字段类型无效");
        }
        for (var k : t.keys()) identifier(k);
      }
      return m;
    }
  }

  public Result restore(String backupId, String drillId) throws Exception {
    var m = verify(backupId);
    Path target = drillPath(drillId);
    Files.createDirectory(target);
    restrict(target);
    Files.createDirectory(target.resolve("media"));
    String password = UUID.randomUUID().toString() + UUID.randomUUID();
    String url =
      "jdbc:h2:file:" +
      target.resolve("database").toString().replace('\\', '/') +
      ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_ON_EXIT=FALSE";
    Flyway.configure()
      .dataSource(url, "drill", password)
      .locations("classpath:db/migration")
      .load()
      .migrate();
    try (
      var c = DriverManager.getConnection(url, "drill", password);
      var zip = new ZipFile(
        backupPath(backupId).toFile(),
        StandardCharsets.UTF_8
      )
    ) {
      var actual = tableNames(c);
      if (
        !new HashSet<>(actual).equals(
          m
            .tables()
            .stream()
            .map(Table::name)
            .collect(java.util.stream.Collectors.toSet())
        )
      ) throw new IOException("备份表结构与当前版本不一致");
      try (var s = c.createStatement()) {
        s.execute("SET REFERENTIAL_INTEGRITY FALSE");
        for (var name : actual) s.executeUpdate("DELETE FROM " + quoted(name));
      }
      c.setAutoCommit(false);
      for (var t : m.tables()) {
        var cols = new ArrayList<String>();
        for (var col : t.columns()) cols.add(quoted(col.name()));
        String sql =
          "INSERT INTO " +
          quoted(t.name()) +
          " (" +
          String.join(",", cols) +
          ") VALUES (" +
          String.join(",", Collections.nCopies(cols.size(), "?")) +
          ")";
        long count = 0;
        try (
          var r = new BufferedReader(
            new InputStreamReader(
              zip.getInputStream(zip.getEntry("tables/" + t.name() + ".jsonl")),
              StandardCharsets.UTF_8
            )
          );
          var statement = c.prepareStatement(sql)
        ) {
          String line;
          while ((line = r.readLine()) != null) {
            var values = json.readValue(line, String[].class);
            if (values.length != cols.size()) throw new IOException(
              "备份行字段数不一致"
            );
            for (int i = 0; i < values.length; i++) {
              String v = values[i];
              if (v == null) statement.setObject(i + 1, null);
              else switch (t.columns().get(i).kind()) {
                case "bytes" -> statement.setBytes(
                  i + 1,
                  Base64.getDecoder().decode(v)
                );
                case "boolean" -> statement.setBoolean(
                  i + 1,
                  Boolean.parseBoolean(v)
                );
                case "timestamp" -> statement.setTimestamp(
                  i + 1,
                  Timestamp.valueOf(LocalDateTime.parse(v))
                );
                case "date" -> statement.setDate(
                  i + 1,
                  java.sql.Date.valueOf(v)
                );
                case "time" -> statement.setTime(i + 1, Time.valueOf(v));
                case "number" -> statement.setBigDecimal(
                  i + 1,
                  new BigDecimal(v)
                );
                default -> statement.setString(i + 1, v);
              }
            }
            statement.addBatch();
            count++;
            if (count % 256 == 0) statement.executeBatch();
          }
          statement.executeBatch();
        }
        if (count != t.rows()) throw new IOException("恢复行数不一致");
      }
      c.commit();
      try (var s = c.createStatement()) {
        for (String name : actual)
          s.execute(
            "ALTER TABLE " +
              quoted(name) +
              " SET REFERENTIAL_INTEGRITY TRUE CHECK"
          );
        s.execute("SET REFERENTIAL_INTEGRITY TRUE");
      }
      for (var t : m.tables()) {
        var d = digest();
        long count = 0;
        try (
          var statement = c.createStatement();
          var r = statement.executeQuery(select(t))
        ) {
          while (r.next()) {
            d.update(
              (json.writeValueAsString(values(r, t.columns())) + "\n").getBytes(
                StandardCharsets.UTF_8
              )
            );
            count++;
          }
        }
        var entry = m
          .entries()
          .stream()
          .filter(e -> e.name().equals("tables/" + t.name() + ".jsonl"))
          .findFirst()
          .orElseThrow();
        if (
          count != t.rows() || !hash(d).equals(entry.sha256())
        ) throw new IOException("恢复后逐表数据摘要不一致");
      }
      long files = 0;
      for (var e : m.entries()) {
        if (!e.name().startsWith("files/")) continue;
        Path dest = target
          .resolve("media")
          .resolve(e.name().substring(6))
          .normalize();
        if (!dest.startsWith(target.resolve("media"))) throw new IOException(
          "恢复路径越界"
        );
        Files.createDirectories(dest.getParent());
        var d = digest();
        try (
          var in = zip.getInputStream(zip.getEntry(e.name()));
          var out = Files.newOutputStream(dest, StandardOpenOption.CREATE_NEW)
        ) {
          byte[] buffer = new byte[65536];
          int n;
          while ((n = in.read(buffer)) != -1) {
            out.write(buffer, 0, n);
            d.update(buffer, 0, n);
          }
        }
        restrict(dest);
        if (
          Files.size(dest) != e.bytes() || !hash(d).equals(e.sha256())
        ) throw new IOException("恢复文件校验失败");
        files++;
      }
      var result = new Result(
        m.tables().size(),
        m.tables().stream().mapToLong(Table::rows).sum(),
        files,
        Files.size(backupPath(backupId))
      );
      Files.writeString(
        target.resolve("validation.json"),
        json.writeValueAsString(
          Map.of(
            "backupId",
            backupId,
            "completedAt",
            Instant.now(),
            "result",
            result,
            "validation",
            "ROWS_HASHES_FOREIGN_KEYS_FILES"
          )
        ),
        StandardOpenOption.CREATE_NEW
      );
      return result;
    }
  }

  public void deleteDrill(String id) throws IOException {
    Path path = drillPath(id);
    if (!Files.exists(path, LinkOption.NOFOLLOW_LINKS)) return;
    if (Files.isSymbolicLink(path)) throw new IOException("拒绝清理链接目录");
    try (var paths = Files.walk(path)) {
      for (var p : paths.sorted(Comparator.reverseOrder()).toList())
        Files.delete(p);
    }
  }
}
