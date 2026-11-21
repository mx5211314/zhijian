package cn.between.config;

import org.springframework.core.env.Environment;

/** 在生产 Flyway 执行前拒绝演示数据、角色混用及示例密码。 */
public final class ProductionSettings {

  private ProductionSettings() {}

  public static void validate(Environment env) {
    if (
      env.getProperty("between.demo", Boolean.class, false)
    ) throw new IllegalStateException("生产模式不能启用示例数据");
    if (
      !"zhijian_app".equals(env.getProperty("spring.datasource.username")) ||
      !"zhijian_migrate".equals(env.getProperty("spring.flyway.user"))
    ) throw new IllegalStateException("生产应用与迁移必须使用各自的专用账号");
    var app = env.getProperty("spring.datasource.password", "");
    var migration = env.getProperty("spring.flyway.password", "");
    if (
      !strong(app) || !strong(migration) || app.equals(migration)
    ) throw new IllegalStateException(
      "生产数据库需要两个不同的至少 24 位随机密码，不能使用示例值"
    );
  }

  private static boolean strong(String value) {
    return (
      value.length() >= 24 &&
      !value.toLowerCase(java.util.Locale.ROOT).contains("replace-with")
    );
  }
}
