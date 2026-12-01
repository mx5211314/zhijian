package cn.between;

import org.springframework.test.context.ActiveProfiles;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;

/** 使用独立测试库运行相同的借还与权限契约。 */
@ActiveProfiles(profiles={"test","mysqltest"},inheritProfiles=false)
@EnabledIfEnvironmentVariable(named="BETWEEN_MYSQL_TEST",matches="true")
class MySqlSharedItemsTest extends SharedItemsIntegrationTest {}
