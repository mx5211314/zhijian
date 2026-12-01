package cn.between;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import static org.assertj.core.api.Assertions.assertThat;

@ActiveProfiles(profiles = {"test", "mysqltest"}, inheritProfiles = false)
@EnabledIfEnvironmentVariable(named = "BETWEEN_MYSQL_TEST", matches = "true")
class MySqlLedgerIntegrationTest extends LedgerIntegrationTest {
  @Autowired JdbcTemplate jdbc;
  @Test void indexMigrationRestoresLedgerIndexesOnExistingV43Schema() {
    for (var index : java.util.List.of("ix_ledger_circle", "ix_ledger_person_user", "ix_ledger_exp_date", "ix_ledger_share_ledger", "ix_ledger_settle_ledger"))
      assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND index_name = ?", Integer.class, index)).isGreaterThan(0);
  }
}
