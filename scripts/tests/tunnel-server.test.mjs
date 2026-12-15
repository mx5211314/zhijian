import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, request } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { root } from "../release-common.mjs";

let child, origin, backendFixture;
const proxiedRequests = [];
function withHost(host) {
  return new Promise((done, fail) => {
    const outgoing = request(
      origin,
      { headers: { Host: host } },
      (response) => {
        response.resume();
        response.on("end", () => done(response.statusCode));
      },
    );
    outgoing.on("error", fail);
    outgoing.end();
  });
}
before(async () => {
  // 仅检查转发行为，不依赖或启动本机真实网站和数据库。
  backendFixture = createServer((incoming, response) => {
    proxiedRequests.push({ path: incoming.url, cookie: incoming.headers.cookie });
    response.setHeader("Content-Type", "application/json");
    response.setHeader("Cache-Control", "no-store");
    if (incoming.url === "/api/auth/config") {
      response.end(JSON.stringify({ demo: false }));
    } else if (incoming.url === "/api/auth/csrf") {
      response.setHeader("Set-Cookie", "JSESSIONID=isolated-proxy-fixture; Path=/; HttpOnly");
      response.end(JSON.stringify({ token: "isolated-csrf-fixture" }));
    } else {
      response.writeHead(401);
      response.end(JSON.stringify({ message: "未登录" }));
    }
  });
  await new Promise((done, fail) => {
    const onError = (error) => fail(new Error("18082 被占用，未接触该服务", { cause: error }));
    backendFixture.once("error", onError);
    backendFixture.listen(18082, "127.0.0.1", () => {
      backendFixture.off("error", onError);
      done();
    });
  });
  child = spawn(
    process.execPath,
    [resolve(root, "frontend/start-tunnel-server.mjs")],
    {
      cwd: root,
      env: { ...process.env, BETWEEN_TUNNEL_PORT: "0" },
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  await new Promise((done, fail) => {
    const timer = setTimeout(() => {
      child.kill();
      fail(new Error("临时域名入口未启动"));
    }, 10000);
    child.once("error", (error) => {
      clearTimeout(timer);
      fail(error);
    });
    child.stdout.on("data", (chunk) => {
      const port = chunk.toString().match(/端口 (\d+)/)?.[1];
      if (port) {
        origin = "http://127.0.0.1:" + port;
        clearTimeout(timer);
        done();
      }
    });
    child.stderr.resume();
  });
});
after(async () => {
  if (child && child.exitCode === null) {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
  if (backendFixture?.listening) await new Promise((done, fail) => {
    backendFixture.close((error) => error ? fail(error) : done());
    backendFixture.closeAllConnections();
  });
});

test("域名入口只提供构建结果与 SPA 路由，保留安全响应头", async () => {
  const index = await readFile(
    resolve(root, "frontend/dist/index.html"),
    "utf8",
  );
  for (const path of ["/", "/login", "/profile", "/share/sample"]) {
    const response = await fetch(origin + path, {
      headers: { Host: "xin521.zh.kg" },
    });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), index);
    assert.ok(
      response.headers
        .get("content-security-policy")
        .includes("script-src 'self'"),
    );
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  const asset = index.match(/src="(\/assets\/[^" ]+\.js)"/)[1];
  const response = await fetch(origin + asset);
  assert.equal(response.status, 200);
  assert.ok(response.headers.get("cache-control").includes("immutable"));
  assert.ok(response.headers.get("content-security-policy"));
});
test("拒绝非本站 Host、源码、环境文件和越界路径", async () => {
  assert.equal(await withHost("xin521.zh.kg"), 200);
  assert.equal(await withHost("unrelated.example"), 403);
  for (const path of [
    "/src/main.ts",
    "/@vite/client",
    "/@fs/C:/Windows/win.ini",
    "/node_modules/vite/package.json",
    "/.env",
    "/%2eenv",
    "/missing-file.js",
    "/assets/%2e%2e/%2eenv",
  ]) {
    assert.equal((await fetch(origin + path)).status, 404, path);
  }
  assert.equal((await fetch(origin, { method: "POST" })).status, 405);
});
test("API 代理转发隔离 18082 桩的 Session 与鉴权响应", async () => {
  const config = await fetch(origin + "/api/auth/config");
  assert.equal(config.status, 200);
  assert.equal((await config.json()).demo, false);
  assert.equal((await fetch(origin + "/api/posts")).status, 401);
  const csrf = await fetch(origin + "/api/auth/csrf");
  assert.equal(csrf.status, 200);
  assert.ok(
    csrf.headers
      .getSetCookie()
      .some((value) => value.startsWith("JSESSIONID=")),
  );
  assert.ok((await csrf.json()).token);
  const authenticated = await fetch(origin + "/api/posts", {
    headers: { Cookie: "JSESSIONID=isolated-proxy-fixture" },
  });
  assert.equal(authenticated.status, 401);
  assert.ok(proxiedRequests.some((item) => item.path === "/api/posts" &&
    item.cookie === "JSESSIONID=isolated-proxy-fixture"));
  const head = await fetch(origin + "/login", { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
});
