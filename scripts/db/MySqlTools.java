import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.flywaydb.core.Flyway;

public class MySqlTools {
    private static final List<String> TABLES = List.of("app_user", "circle", "circle_member", "circle_invite", "post", "contribution", "media_asset", "comment_entry", "post_reaction", "bookmark", "notification_entry");
    private static final Path ROOT = Path.of(System.getProperty("user.dir")).toAbsolutePath().normalize();
    private static final String URL = required("DB_URL");
    private record Summary(long rows, String sha256) {}

    public static void main(String[] args) throws Exception {
        if (args.length != 1 || !Set.of("prepare", "inspect-source", "migrate", "verify", "permissions", "repair-comments", "comments").contains(args[0])) throw new IllegalArgumentException("请选择数据库工具操作");
        if (!URL.startsWith("jdbc:mysql://127.0.0.1:3306/zhijian_db?")) throw new IllegalArgumentException("拒绝连接非项目主库");
        switch (args[0]) {
            case "prepare" -> prepare();
            case "repair-comments" -> repairComments();
            case "comments" -> comments();
            case "inspect-source" -> { try (var source = source()) { for (var table : TABLES) System.out.println(table + " " + summary(source, table)); } }
            case "migrate" -> migrate();
            case "verify" -> { try (var source = source(); var target = target(false)) { compare(source, target); } }
            case "permissions" -> permissions();
        }
    }

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("缺少配置 " + name);
        return value;
    }
    private static Connection target(boolean migration) throws Exception {
        var connection = DriverManager.getConnection(URL, required(migration ? "DB_MIGRATION_USERNAME" : "DB_USERNAME"), required(migration ? "DB_MIGRATION_PASSWORD" : "DB_PASSWORD"));
        try { check(connection, "zhijian_db", migration ? "zhijian_migrate" : "zhijian_app"); return connection; }
        catch (Exception e) { connection.close(); throw e; }
    }
    private static void check(Connection connection, String database, String username) throws Exception {
        if (!"MySQL".equals(connection.getMetaData().getDatabaseProductName())) throw new IllegalStateException("要求真实 MySQL");
        try (var statement = connection.createStatement(); var result = statement.executeQuery("SELECT DATABASE(), CURRENT_USER()")) {
            if (!result.next() || !database.equals(result.getString(1)) || !result.getString(2).startsWith(username + "@")) throw new IllegalStateException("数据库或专用账号不匹配，停止操作");
        }
    }
    private static Connection source() throws Exception {
        String pathText = System.getenv("H2_SOURCE_PATH");
        Path path = pathText == null ? ROOT.resolve("backend/data/between-dev") : Path.of(pathText).toAbsolutePath().normalize();
        if (!path.startsWith(ROOT) || !Files.exists(Path.of(path + ".mv.db"))) throw new IllegalStateException("只允许读取本项目已存在的 H2 数据文件");
        return DriverManager.getConnection("jdbc:h2:file:" + path.toString().replace((char)92, '/') + ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;IFEXISTS=TRUE;ACCESS_MODE_DATA=r", "sa", "");
    }
    private static void prepare() throws Exception {
        try (var connection = target(true)) { System.out.println("目标库身份检查通过：zhijian_db / zhijian_migrate"); }
        // 独立版本目录保留 H2 的历史迁移文件，不对任何其他库执行迁移。
        Flyway.configure().dataSource(URL, required("DB_MIGRATION_USERNAME"), required("DB_MIGRATION_PASSWORD"))
            .locations("filesystem:" + ROOT.resolve("backend/src/main/resources/db/mysql").toString().replace((char)92, '/'))
            .cleanDisabled(true).createSchemas(false).load().migrate();
    }
    private static void repairComments() throws Exception {
        try (var connection = target(true)) { System.out.println("仅检查本项目失败的注释迁移"); }
        var flyway = Flyway.configure().dataSource(URL, required("DB_MIGRATION_USERNAME"), required("DB_MIGRATION_PASSWORD"))
            .locations("filesystem:" + ROOT.resolve("backend/src/main/resources/db/mysql").toString().replace((char)92, '/')).cleanDisabled(true).createSchemas(false).load();
        var validation = flyway.validateWithResult();
        if (validation.validationSuccessful || validation.invalidMigrations.isEmpty()) throw new IllegalStateException("没有需要修复的失败注释迁移");
        for (var invalid : validation.invalidMigrations) if (!"3".equals(invalid.version) || !"FAILED_VERSIONED_MIGRATION".equals(invalid.errorDetails.errorCode.toString())) throw new IllegalStateException("存在非注释迁移问题，拒绝自动修复");
        flyway.repair();
    }
    private static Object value(ResultSet result, int index) throws SQLException {
        var metadata = result.getMetaData();
        if (result.getObject(index) == null) return null;
        if ("revoked".equalsIgnoreCase(metadata.getColumnName(index))) return result.getBoolean(index);
        return switch (metadata.getColumnType(index)) {
            case Types.TIMESTAMP, Types.TIMESTAMP_WITH_TIMEZONE -> result.getObject(index, LocalDateTime.class);
            case Types.DATE -> result.getObject(index, LocalDate.class);
            case Types.CLOB, Types.NCLOB, Types.LONGVARCHAR, Types.LONGNVARCHAR -> result.getString(index);
            default -> result.getObject(index);
        };
    }
    private static Summary summary(Connection connection, String table) throws Exception {
        if (!TABLES.contains(table)) throw new IllegalArgumentException("未知表");
        var digest = MessageDigest.getInstance("SHA-256");
        long rows = 0;
        try (var statement = connection.createStatement(); var result = statement.executeQuery("SELECT * FROM " + table + " ORDER BY id")) {
            var metadata = result.getMetaData();
            while (result.next()) {
                rows++;
                for (int i=1; i<=metadata.getColumnCount(); i++) {
                    Object value = value(result, i);
                    String canonical = value == null ? "NULL" : value instanceof Boolean b ? "B:" + b : "V:" + value;
                    byte[] data = canonical.getBytes(StandardCharsets.UTF_8);
                    digest.update(Integer.toString(data.length).getBytes(StandardCharsets.UTF_8)); digest.update((byte)':'); digest.update(data);
                }
            }
        }
        return new Summary(rows, HexFormat.of().formatHex(digest.digest()));
    }
    private static void compare(Connection source, Connection target) throws Exception {
        for (String table : TABLES) {
            var before = summary(source, table); var after = summary(target, table);
            if (!before.equals(after)) throw new IllegalStateException("迁移校验不一致：" + table + "，停止提交");
            System.out.println(table + " rows=" + after.rows + " sha256=" + after.sha256 + " MATCH");
        }
    }
    private static void migrate() throws Exception {
        try (var source = source(); var target = target(false)) {
            for (String table : TABLES) if (summary(target, table).rows != 0) throw new IllegalStateException("目标库已有业务数据，禁止覆盖或合并：" + table);
            target.setAutoCommit(false);
            try {
                for (String table : TABLES) copy(source, target, table);
                compare(source, target);
                target.commit();
                System.out.println("数据迁移已提交，原 H2 数据未修改。");
            } catch (Exception e) { target.rollback(); throw e; }
        }
    }
    private static void copy(Connection source, Connection target, String table) throws Exception {
        try (var statement = source.createStatement(); var result = statement.executeQuery("SELECT * FROM " + table + " ORDER BY id")) {
            int count = result.getMetaData().getColumnCount();
            List<String> columns = new ArrayList<>();
            for (int i=1; i<=count; i++) columns.add(result.getMetaData().getColumnName(i));
            String sql = "INSERT INTO " + table + " (" + String.join(",", columns) + ") VALUES (" + String.join(",", Collections.nCopies(count,"?")) + ")";
            try (var insert = target.prepareStatement(sql)) {
                while (result.next()) {
                    for (int i=1; i<=count; i++) insert.setObject(i, value(result, i));
                    insert.executeUpdate();
                }
            }
        }
    }
    private static void permissions() throws Exception {
        try (var connection = target(false); var statement = connection.createStatement()) {
            try (var result = statement.executeQuery("SHOW GRANTS")) { while (result.next()) System.out.println(result.getString(1)); }
            Set<String> schemas = new TreeSet<>();
            try (var result = statement.executeQuery("SHOW DATABASES")) { while (result.next()) schemas.add(result.getString(1)); }
            if (!Set.of("information_schema", "performance_schema", "zhijian_db").containsAll(schemas)) throw new IllegalStateException("应用账号有超出项目范围的库可见性");
            System.out.println("应用账号可见库：" + schemas);
            try (var result = statement.executeQuery("SHOW SESSION STATUS LIKE 'Ssl_cipher'")) { if (!result.next() || result.getString(2).isBlank()) throw new IllegalStateException("连接未加密"); System.out.println("MySQL TLS=" + result.getString(2)); }
        }
    }
    private static void comments() throws Exception {
        try (var connection = target(false); var statement = connection.createStatement()) {
            try (var tables = statement.executeQuery("SELECT TABLE_NAME, TABLE_COMMENT FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME")) {
                while (tables.next()) { if (tables.getString(2).isBlank()) throw new IllegalStateException("存在未注释的表：" + tables.getString(1)); System.out.println(tables.getString(1) + " : " + tables.getString(2)); }
            }
            try (var fields = statement.executeQuery("SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'flyway_schema_history' AND COLUMN_COMMENT = ''")) {
                fields.next(); if (fields.getInt(1) != 0) throw new IllegalStateException("仍有业务字段缺少注释");
                System.out.println("All business columns are documented.");
            }
        }
    }
}
