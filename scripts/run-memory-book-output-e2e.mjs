import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const backend = resolve(
  root,
  process.env.MEMORY_BOOK_OUTPUT_BACKEND_DIR ?? "backend",
);
const port = process.env.MEMORY_BOOK_OUTPUT_BACKEND_PORT ?? "18237";
const javaName = process.platform === "win32" ? "java.exe" : "java";
const jdks = join(homedir(), ".jdks");
const jdk =
  process.env.JAVA_HOME ??
  (existsSync(jdks)
    ? readdirSync(jdks)
        .map((name) => join(jdks, name))
        .find(
          (path) =>
            path.includes("21") && existsSync(join(path, "bin", javaName)),
        )
    : undefined);
const jar = join(backend, "target/zhijian-api.jar");
if (!existsSync(jar))
  throw new Error("请先完成后端 package，再运行实体回忆册浏览器验收");
const isolated = { ...process.env };
for (const key of Object.keys(isolated))
  if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key))
    delete isolated[key];
const child = spawn(
  jdk ? join(jdk, "bin", javaName) : javaName,
  [
    "-jar",
    jar,
    "--server.port=" + port,
    "--spring.profiles.active=demo",
    "--spring.datasource.url=jdbc:h2:mem:memory-book-output-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "--between.media-directory=" +
      join(root, "runtime/memory-book-output/browser-uploads"),
    "--between.email.enabled=false",
    "--between.admin.ids=",
    "--between.moderation.reviewer-ids=",
    "--between.notifications.scheduling-enabled=false",
    "--between.occasion.scheduling-enabled=false",
  ],
  { cwd: backend, env: isolated, windowsHide: true, stdio: "inherit" },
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
