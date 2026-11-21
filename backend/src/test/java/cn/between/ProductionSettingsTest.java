package cn.between;

import static org.assertj.core.api.Assertions.*;

import cn.between.config.ProductionSettings;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

class ProductionSettingsTest {

  private MockEnvironment valid() {
    return new MockEnvironment()
      .withProperty("between.demo", "false")
      .withProperty("spring.datasource.username", "zhijian_app")
      .withProperty("spring.flyway.user", "zhijian_migrate")
      .withProperty("spring.datasource.password", "A".repeat(32))
      .withProperty("spring.flyway.password", "B".repeat(32));
  }

  @Test
  void acceptsSeparateProductionRoles() {
    assertThatCode(() ->
      ProductionSettings.validate(valid())
    ).doesNotThrowAnyException();
  }

  @Test
  void rejectsDemoAndRuntimeDdlRole() {
    assertThatThrownBy(() ->
      ProductionSettings.validate(valid().withProperty("between.demo", "true"))
    ).isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() ->
      ProductionSettings.validate(
        valid().withProperty("spring.datasource.username", "zhijian_migrate")
      )
    ).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void rejectsMissingExampleOrReusedPasswordsWithoutEchoingThem() {
    for (var value : new String[] {
      "",
      "replace-with-a-long-random-password",
      "A".repeat(32),
    }) {
      assertThatThrownBy(() ->
        ProductionSettings.validate(
          valid().withProperty("spring.flyway.password", value)
        )
      )
        .isInstanceOf(IllegalStateException.class)
        .hasMessage(
          "生产数据库需要两个不同的至少 24 位随机密码，不能使用示例值"
        );
    }
  }
}
