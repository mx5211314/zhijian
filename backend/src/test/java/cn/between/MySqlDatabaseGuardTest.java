package cn.between;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import cn.between.config.MySqlDatabaseGuard;
import java.sql.*;
import javax.sql.DataSource;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.Test;

class MySqlDatabaseGuardTest {

  @Test
  void refusesUnapprovedDatabaseBeforeOpeningConnection() {
    var source = mock(DataSource.class);
    assertThatThrownBy(() ->
      MySqlDatabaseGuard.requireDatabase(source, "unrelated_db")
    ).isInstanceOf(FlywayException.class);
    verifyNoInteractions(source);
  }

  @Test
  void refusesWrongDatabaseBeforeAnyMigrationStatement() throws Exception {
    var source = mock(DataSource.class);
    var connection = mock(Connection.class);
    var metadata = mock(DatabaseMetaData.class);
    var statement = mock(Statement.class);
    var result = mock(ResultSet.class);
    when(source.getConnection()).thenReturn(connection);
    when(connection.getMetaData()).thenReturn(metadata);
    when(metadata.getDatabaseProductName()).thenReturn("MySQL");
    when(connection.createStatement()).thenReturn(statement);
    when(
      statement.executeQuery("SELECT DATABASE(), CURRENT_USER()")
    ).thenReturn(result);
    when(result.next()).thenReturn(true);
    when(result.getString(1)).thenReturn("unrelated_db");
    assertThatThrownBy(() ->
      MySqlDatabaseGuard.requireDatabase(source, "zhijian_db")
    )
      .isInstanceOf(FlywayException.class)
      .hasMessageContaining("拒绝");
    verify(statement, never()).executeUpdate(anyString());
  }

  @Test
  void refusesRootEvenWhenDatabaseNameMatches() throws Exception {
    var source = mock(DataSource.class);
    var connection = mock(Connection.class);
    var metadata = mock(DatabaseMetaData.class);
    var statement = mock(Statement.class);
    var result = mock(ResultSet.class);
    when(source.getConnection()).thenReturn(connection);
    when(connection.getMetaData()).thenReturn(metadata);
    when(metadata.getDatabaseProductName()).thenReturn("MySQL");
    when(connection.createStatement()).thenReturn(statement);
    when(
      statement.executeQuery("SELECT DATABASE(), CURRENT_USER()")
    ).thenReturn(result);
    when(result.next()).thenReturn(true);
    when(result.getString(1)).thenReturn("zhijian_db");
    when(result.getString(2)).thenReturn("root@localhost");
    assertThatThrownBy(() ->
      MySqlDatabaseGuard.requireDatabase(source, "zhijian_db")
    )
      .isInstanceOf(FlywayException.class)
      .hasMessageContaining("禁止");
  }
}
