import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const validation = join(root, "runtime/image-loading-validation-20261127");
const backend = join(validation, "backend");
const executable = process.platform === "win32" ? "java.exe" : "java";
const jdk = readdirSync(join(homedir(), ".jdks")).find(
  (name) =>
    name.includes("21") &&
    existsSync(join(homedir(), ".jdks", name, "bin", executable)),
);
const java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, "bin", executable)
  : jdk
    ? join(homedir(), ".jdks", jdk, "bin", executable)
    : executable;
const jar = join(backend, "target/zhijian-api.jar");
if (!existsSync(jar))
  throw new Error("请先在图片加载隔离后端完成 Maven verify");
const env = { ...process.env };
for (const key of Object.keys(env))
  if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_|REGISTRATION_)/.test(key))
    delete env[key];
const child = spawn(
  java,
  [
    "-jar",
    jar,
    "--server.port=18173",
    "--spring.profiles.active=demo",
    "--spring.datasource.url=jdbc:h2:mem:image-loading-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "--between.media-directory=" + join(validation, "browser-uploads"),
    "--between.demo=false",
    "--between.email.enabled=false",
    "--between.admin.ids=",
    "--between.moderation.reviewer-ids=",
    "--between.notifications.scheduling-enabled=false",
    "--between.occasion.scheduling-enabled=false",
  ],
  { cwd: backend, env, windowsHide: true, stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => child.kill());
child.on("error", (error) => {
  process.stderr.write(error.message);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code ?? 0;
});
