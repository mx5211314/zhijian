import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const validation = join(root, "runtime", "shared-items-validation-20261126");
const backend = resolve(
  root,
  process.env.SHARED_ITEMS_E2E_BACKEND_DIR ?? join(validation, "backend"),
);
const executable = process.platform === "win32" ? "java.exe" : "java";
let java = process.env.JAVA_HOME
  ? join(process.env.JAVA_HOME, "bin", executable)
  : executable;
if (!process.env.JAVA_HOME && existsSync(join(homedir(), ".jdks"))) {
  const candidate = readdirSync(join(homedir(), ".jdks")).find(
    (name) =>
      name.includes("21") &&
      existsSync(join(homedir(), ".jdks", name, "bin", executable)),
  );
  if (candidate) java = join(homedir(), ".jdks", candidate, "bin", executable);
}
const jar = join(backend, "target", "zhijian-api.jar");
if (!existsSync(jar))
  throw new Error("请先在隔离副本完成后端 verify，再运行共享物品浏览器验收");
const env = { ...process.env };
for (const name of Object.keys(env))
  if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(name))
    delete env[name];
const child = spawn(
  java,
  [
    "-jar",
    jar,
    "--server.port=18125",
    "--spring.profiles.active=demo",
    "--spring.datasource.url=jdbc:h2:mem:shared-items-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "--between.media-directory=" + join(validation, "browser-uploads"),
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
