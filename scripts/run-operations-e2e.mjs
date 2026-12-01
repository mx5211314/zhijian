import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const validation = join(root, "runtime/operations-validation-20261126");
const backend = resolve(
  root,
  process.env.OPERATIONS_E2E_BACKEND_DIR ?? join(validation, "backend"),
);
const jar = join(backend, "target/zhijian-api.jar");
if (!existsSync(jar)) throw new Error("请先在隔离副本完成后端 verify");
const executable = process.platform === "win32" ? "java.exe" : "java";
const jdks = join(homedir(), ".jdks");
const candidate = readdirSync(jdks).find(
  (name) =>
    name.includes("21") && existsSync(join(jdks, name, "bin", executable)),
);
const java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, "bin", executable)
  : join(jdks, candidate, "bin", executable);
const env = { ...process.env };
for (const key of Object.keys(env))
  if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key];
const child = spawn(
  java,
  [
    "-jar",
    jar,
    "--server.port=18160",
    "--spring.profiles.active=demo",
    "--spring.datasource.url=jdbc:h2:mem:operations-browser;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "--between.media-directory=" + join(validation, "browser-uploads"),
    "--between.operations.directory=" + join(validation, "browser-operations"),
    "--between.admin.ids=1",
    "--between.email.enabled=false",
    "--between.moderation.reviewer-ids=",
    "--between.notifications.scheduling-enabled=false",
    "--between.occasion.scheduling-enabled=false",
    "--between.capsules.scheduling-enabled=false",
    "--between.record-protection.scheduling-enabled=false",
    "--between.shared-items.scheduling-enabled=false",
  ],
  { cwd: backend, env, windowsHide: true, stdio: "inherit" },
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
