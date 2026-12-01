package cn.between;

import static org.assertj.core.api.Assertions.*;

import java.sql.DriverManager;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

class SingleUseInviteMigrationTest {

  @Test
  void v14PreservesUnusedLinksAndRevokesPreviouslyUsedLegacyLinks()
    throws Exception {
    String url =
      "jdbc:h2:mem:single_migration_" +
      UUID.randomUUID() +
      ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1";
    try (var connection = DriverManager.getConnection(url, "sa", "")) {
      Flyway.configure()
        .dataSource(url, "sa", "")
        .locations("classpath:db/migration")
        .target("13")
        .load()
        .migrate();
      try (var statement = connection.createStatement()) {
        statement.executeUpdate(
          "INSERT INTO app_user(id, username, password_hash, display_name, bio, avatar_color, created_at) VALUES(1, 'migration_owner', 'test-hash', '测试圈主', '', 'sage', CURRENT_TIMESTAMP)"
        );
        statement.executeUpdate(
          "INSERT INTO circle(id, owner_id, name, description, cover_key, created_at) VALUES(1, 1, '迁移测试', '', 'mountain', CURRENT_TIMESTAMP)"
        );
        for (int used : new int[] { 0, 1, 4 }) {
          statement.executeUpdate(
            "INSERT INTO circle_invite(circle_id, created_by, token_hash, expires_at, max_uses, use_count, revoked) VALUES(1, 1, '" +
              String.valueOf(used).repeat(64) +
              "', TIMESTAMP '2030-01-01 00:00:00', 20, " +
              used +
              ", FALSE)"
          );
        }
      }
      Flyway.configure()
        .dataSource(url, "sa", "")
        .locations("classpath:db/migration")
        .load()
        .migrate();
      try (
        var statement = connection.createStatement();
        var rows = statement.executeQuery(
          "SELECT max_uses, use_count, revoked, used_by FROM circle_invite ORDER BY id"
        )
      ) {
        for (int used : new int[] { 0, 1, 4 }) {
          assertThat(rows.next()).isTrue();
          assertThat(rows.getInt("max_uses")).isEqualTo(1);
          assertThat(rows.getInt("use_count")).isEqualTo(used);
          assertThat(rows.getBoolean("revoked")).isEqualTo(used > 0);
          assertThat(rows.getObject("used_by")).isNull();
        }
        assertThat(rows.next()).isFalse();
      }
    }
  }
}
