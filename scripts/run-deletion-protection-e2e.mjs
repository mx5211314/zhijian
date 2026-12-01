import { spawn } from "node:child_process";
import { copyFile, mkdir, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const directory = join(root, "runtime", "deletion-protection-e2e");
await mkdir(directory, { recursive: true });
const jar = join(directory, "server-" + randomUUID() + ".jar");
const source = process.env.BETWEEN_DELETION_PROTECTION_JAR
  ? resolve(root, process.env.BETWEEN_DELETION_PROTECTION_JAR)
  : join(root, "backend", "target", "zhijian-api.jar");
await copyFile(source, jar);
const environment = { ...process.env };
for (const key of Object.keys(environment))
  if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key))
    delete environment[key];
const java = process.env.JAVA_HOME
  ? join(
      process.env.JAVA_HOME,
      "bin",
      process.platform === "win32" ? "java.exe" : "java",
    )
  : "java";
const child = spawn(
  java,
  [
    "-jar",
    jar,
    "--server.port=18157",
    "--spring.profiles.active=demo",
    "--spring.datasource.url=jdbc:h2:mem:deletion-protection-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "--between.media-directory=" + join(directory, "uploads"),
    "--between.email.enabled=false",
    "--between.record-protection.scheduling-enabled=false",
    "--between.admin.ids=",
    "--between.admin.mail-config-file=",
  ],
  {
    cwd: join(root, "backend"),
    stdio: "inherit",
    windowsHide: true,
    env: environment,
  },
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
