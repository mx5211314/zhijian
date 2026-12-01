import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const jar = process.env.BETWEEN_TOUCH_VALIDATION_JAR
  ? resolve(root, process.env.BETWEEN_TOUCH_VALIDATION_JAR)
  : join(root, "backend/target/zhijian-api.jar");
if (!existsSync(jar))
  throw new Error(
    "请先构建后端，并用 BETWEEN_TOUCH_VALIDATION_JAR 指定隔离验证 JAR",
  );
const binary = process.platform === "win32" ? "java.exe" : "java";
const jdk =
  process.env.JAVA_HOME ??
  readdirSync(join(homedir(), ".jdks"))
    .map((name) => join(homedir(), ".jdks", name))
    .find(
      (path) => path.includes("21") && existsSync(join(path, "bin", binary)),
    );
const directory = join(root, "runtime/touch-20261127");
await mkdir(directory, { recursive: true });
const env = { ...process.env };
// 仅使用独立内存库和本地测试附件，拒绝继承真实数据库和邮件配置。
for (const key of Object.keys(env))
  if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key];
const child = spawn(
  jdk ? join(jdk, "bin", binary) : binary,
  [
    "-jar",
    jar,
    "--server.port=18129",
    "--spring.profiles.active=demo",
    "--spring.datasource.url=jdbc:h2:mem:touch-" +
      randomUUID() +
      ";MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "--between.media-directory=" + join(directory, "uploads"),
    "--between.email.enabled=false",
    "--between.admin.mail-config-file=",
    "--between.notifications.scheduling-enabled=false",
    "--between.occasion.scheduling-enabled=false",
  ],
  { cwd: directory, env, windowsHide: true, stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill());
child.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 0;
});
