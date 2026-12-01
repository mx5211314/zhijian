package cn.between;

import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.test.context.ActiveProfiles;

/** 在一次性 MySQL 测试库重复验证语音鉴权、二进制存储与级联契约。 */
@ActiveProfiles(profiles={"test", "mysqltest"}, inheritProfiles=false)
@EnabledIfEnvironmentVariable(named="BETWEEN_MYSQL_TEST", matches="true")
class MySqlMemoryVoiceMemoTest extends MemoryVoiceMemoIntegrationTest {}
