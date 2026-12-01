import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { copyFile, mkdir, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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
const backend = join(root, "runtime", "social-e2e", randomUUID());
const sourceJar = process.env.BETWEEN_SOCIAL_BACKEND_JAR
  ? resolve(process.env.BETWEEN_SOCIAL_BACKEND_JAR)
  : join(root, "backend", "target", "zhijian-api.jar");
if (!existsSync(sourceJar))
  throw new Error(
    "请先打包后端，或通过 BETWEEN_SOCIAL_BACKEND_JAR 指定待验证的 JAR",
  );
await mkdir(backend, { recursive: true });
const jar = join(backend, "zhijian-api.jar");
await copyFile(sourceJar, jar);
const env = { ...process.env };
for (const key of Object.keys(env))
  if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key];
const child = spawn(
  java,
  [
    "-jar",
    jar,
    "--server.port=18086",
    "--spring.profiles.active=demo",
    "--spring.datasource.url=jdbc:h2:mem:social-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "--between.media-directory=./uploads",
    "--between.email.enabled=false",
    "--between.admin.ids=",
    "--between.admin.mail-config-file=",
    "--between.registration.mode=OPEN",
    "--between.moderation.reviewer-ids=2",
  ],
  { cwd: backend, env, windowsHide: true, stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill());
child.on("error", async (error) => {
  await unlink(jar).catch(() => {});
  process.stderr.write(error.message);
  process.exitCode = 1;
});
child.on("exit", async (code) => {
  await unlink(jar).catch(() => {});
  process.exitCode = code ?? 0;
});
