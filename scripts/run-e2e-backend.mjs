import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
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
const jar = join(root, "backend", "target", "zhijian-api.jar");
if (!existsSync(jar)) throw new Error("请先在 backend 运行 ./mvnw package");
// E2E 独立内存数据库，不污染用户正在预览的本地文件数据库。
const child = spawn(
  java,
  [
    "-jar",
    jar,
    "--server.port=18081",
    "--spring.profiles.active=demo",
    "--spring.datasource.url=jdbc:h2:mem:between-e2e;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
    "--between.media-directory=../runtime/e2e/uploads",
    // 内存库中新建的第二位示例账号小林用于审核流程测试。
    "--between.moderation.reviewer-ids=2",
  ],
  { cwd: join(root, "backend"), stdio: "inherit", windowsHide: true },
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
