import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  readdir,
  stat,
  writeFile,
  rename,
} from "node:fs/promises";
import { dirname, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { validateRelease, withPublicationLock } from './frontend-release.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const frontend = resolve(root, "frontend");
const staged = resolve(
  root,
  "runtime/frontend-builds",
  new Date().toISOString().replaceAll(":", "-") + "-" + randomUUID(),
  "dist",
);
const live = resolve(frontend, "dist");
const tsc = resolve(frontend, "node_modules/vue-tsc/bin/vue-tsc.js");
const vite = resolve(frontend, "node_modules/vite/bin/vite.js");
async function run(script, args) {
  await new Promise((done, fail) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: frontend,
      stdio: "inherit",
      windowsHide: true,
    });
    child.once("error", fail);
    child.once("exit", (code) =>
      code === 0
        ? done()
        : fail(new Error("前端构建未通过，现有网站文件未动。")),
    );
  });
}
async function files(path) {
  const result = [];
  for (const item of await readdir(path, { withFileTypes: true })) {
    const full = resolve(path, item.name);
    if (item.isSymbolicLink()) throw new Error("不发布符号链接");
    if (item.isDirectory()) result.push(...(await files(full)));
    else if (item.isFile()) result.push(full);
  }
  return result;
}
async function publish(path) {
  const name = relative(staged, path);
  if (
    name.startsWith(".." + sep) ||
    name === ".." ||
    resolve(live, name) === live
  )
    throw new Error("构建文件超出发布目录");
  const dest = resolve(live, name),
    temp = dest + "." + randomUUID() + ".tmp";
  await mkdir(dirname(dest), { recursive: true });
  await writeFile(temp, await readFile(path), { flag: "wx" });
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      await rename(temp, dest);
      return;
    } catch (error) {
      if (attempt === 9) throw error;
      await new Promise((done) => setTimeout(done, 100));
    }
  }
}
await run(tsc, ["-b"]);
await mkdir(staged, { recursive: true });
await run(vite, ["build", "--outDir", staged]);
const index = await readFile(resolve(staged, "index.html"), "utf8");
for (const match of index.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g))
  if (!(await stat(resolve(staged, "." + match[1]))).isFile())
    throw new Error("新入口资产不完整，未发布");
const built = await files(staged);
await validateRelease(staged);
if (process.argv.includes("--stage-only")) {
  await writeFile(resolve(root, "runtime/frontend-build-latest.json"), JSON.stringify({ staged, builtAt: new Date().toISOString() }) + "\n");
  console.log("前端已构建并校验，暂不替换网站：" + staged);
  process.exit(0);
}
// 不删除旧哈希文件：已打开的页面仍能取得旧模块，避免更新后退出和跳转失败。
await withPublicationLock(live, async () => {
for (const file of built.filter(
  (path) => path !== resolve(staged, "index.html") && path !== resolve(staged, "sw.js"),
))
  await publish(file);
await publish(resolve(staged, "index.html"));
await writeFile(
  resolve(staged, "build-version.json"),
  JSON.stringify({
    version: relative(root, staged),
    builtAt: new Date().toISOString(),
  }) + "\n",
);
await publish(resolve(staged, 'build-version.json'));
// worker 最后发布，安装时不会读到尚未切换的新入口。
await publish(resolve(staged, 'sw.js'));
});
await writeFile(
  resolve(root, "runtime/frontend-build-latest.json"),
  JSON.stringify({ staged, builtAt: new Date().toISOString() }) + "\n",
);
console.log(
  "前端已安全发布：入口最后替换，旧哈希资源保留，不清空正在使用的网站。",
);
