import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { copyFile, mkdir, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createTestMailbox } from "./test-mailbox.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const javaName = process.platform === "win32" ? "java.exe" : "java";
let java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, "bin", javaName)
  : javaName;
const jdks = join(homedir(), ".jdks");
if (!process.env.JAVA_HOME && existsSync(jdks)) {
  const candidate = readdirSync(jdks).find(
    (name) =>
      name.includes("21") && existsSync(join(jdks, name, "bin", javaName)),
  );
  if (candidate) java = join(jdks, candidate, "bin", javaName);
}
const jar = join(root, "backend", "target", "zhijian-api.jar");
if (!existsSync(jar)) throw new Error("请先在 backend 运行 ./mvnw package");
// Windows 不允许重打包正在运行的 JAR；每轮独立副本也避免测试读到半写入的构建。
const jarDirectory = join(root, "runtime", "e2e", "server-jars");
await mkdir(jarDirectory, { recursive: true });
const runtimeJar = join(jarDirectory, "api-" + randomUUID() + ".jar");
await copyFile(jar, runtimeJar);
const mailbox = await createTestMailbox();
const isolatedEnv = { ...process.env };
isolatedEnv.BETWEEN_WEBAUTHN_RP_ID = "localhost";
isolatedEnv.BETWEEN_WEBAUTHN_ORIGINS = "http://localhost:5174";
for (const key of Object.keys(isolatedEnv)) {
  if (
    /^(SMTP_|EMAIL_|SPRING_MAIL_|BETWEEN_ADMIN_IDS$|BETWEEN_MAIL_CONFIG_FILE$)/.test(
      key,
    )
  )
    delete isolatedEnv[key];
}
// E2E 独立内存数据库，不污染用户正在预览的本地文件数据库。
const child = spawn(
  java,
  [
    "-jar",
    runtimeJar,
    "--server.port=18081",
    "--spring.profiles.active=demo",
    "--spring.datasource.url=jdbc:h2:mem:between-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "--between.media-directory=../runtime/e2e/uploads",
    // 内存库中新建的第二位示例账号小林用于审核流程测试。
    "--between.moderation.reviewer-ids=2",
    "--between.admin.ids=1",
    "--between.admin.mail-config-file=",
    "--between.email.enabled=true",
    "--between.email.host=127.0.0.1",
    "--between.email.port=" + mailbox.smtpPort,
    "--between.email.username=",
    "--between.email.password=",
    "--between.email.from=between@example.test",
    "--between.email.security=NONE",
  ],
  {
    cwd: join(root, "backend"),
    stdio: "inherit",
    windowsHide: true,
    env: isolatedEnv,
  },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill());
child.on("error", async (error) => {
  mailbox.close();
  await unlink(runtimeJar).catch(() => {});
  process.stderr.write(error.message);
  process.exitCode = 1;
});
child.on("exit", async (code) => {
  mailbox.close();
  await unlink(runtimeJar).catch(() => {});
  process.exitCode = code ?? 0;
});
