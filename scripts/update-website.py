#!/usr/bin/env python3
"""更新已有 Linux Compose 站点；沿用运行配置，备份后切换前后端。"""

import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
from datetime import datetime, timezone
from uuid import uuid4


class UpdateError(RuntimeError):
    pass


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def allowed_path(name):
    path = PurePosixPath(name)
    if path.is_absolute() or not path.parts or any(part in {".", ".."} for part in name.split("/")):
        return False
    if chr(92) in name or ":" in name or name != str(path):
        return False
    if any(part in {"node_modules", "runtime", "target", "dist", "data", "uploads", "test-results", "__pycache__"} for part in path.parts):
        return False
    if any(part.startswith(".env") for part in path.parts) or path.suffix in {".env", ".log", ".pyc", ".tsbuildinfo"}:
        return False
    if name.startswith(("backend/src/", "frontend/src/", "frontend/tests/", "frontend/public/", "frontend/deploy/")):
        return not name.startswith("frontend/public/ocr/v7/")
    if re.fullmatch(r"frontend/playwright(?:[.][a-z0-9-]+)*[.]config[.]ts", name):
        return True
    return name in {
        "backend/Dockerfile", "backend/.dockerignore", "backend/pom.xml", "backend/maven-settings.xml",
        "backend/mvnw", "backend/mvnw.cmd", "backend/.mvn/wrapper/maven-wrapper.properties",
        "frontend/Dockerfile", "frontend/Dockerfile.dockerignore", "frontend/.dockerignore", "frontend/.prettierrc.json",
        "frontend/index.html", "frontend/package.json", "frontend/package-lock.json", "frontend/tsconfig.json",
        "frontend/vite.config.ts", "frontend/prepare-ocr-assets.mjs", "frontend/pwa-plugin.ts", "frontend/pwa-worker.js",
        "frontend/start-tunnel-server.mjs", "frontend/tunnel-proxy.mjs",
        "docs/announcement-history.json", "scripts/build-frontend.mjs", "scripts/frontend-release.mjs",
    }


def unpack_package(archive, destination):
    checksum = archive.with_name(archive.name.removesuffix(".tar.gz") + ".sha256")
    parts = checksum.read_text(encoding="utf-8-sig").strip().split()
    if len(parts) != 2 or parts[1] != archive.name or digest(archive) != parts[0].lower():
        raise UpdateError("更新包 SHA-256 校验失败，请重新上传完整文件夹")
    destination.mkdir(mode=0o700)
    seen, size = set(), 0
    with tarfile.open(archive, "r:gz") as source:
        for member in source:
            name = member.name
            if name in seen or not member.isfile() or not (allowed_path(name) or name == "release-manifest.json"):
                raise UpdateError("更新包包含重复、越界或不允许的文件")
            seen.add(name)
            size += member.size
            if len(seen) > 8000 or size > 256 * 1024 * 1024:
                raise UpdateError("更新包超过支持的大小")
            target = destination / name
            target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            with source.extractfile(member) as content, target.open("xb") as output:
                shutil.copyfileobj(content, output)
            os.chmod(target, 0o755 if name.endswith(".sh") or name.endswith("/mvnw") else 0o644)
    manifest = json.loads((destination / "release-manifest.json").read_text(encoding="utf-8"))
    entries = manifest.get("files", [])
    names = [entry["path"] for entry in entries]
    if manifest.get("format") != 1 or len(names) != len(set(names)) or set(names) != seen - {"release-manifest.json"}:
        raise UpdateError("更新包文件清单不完整")
    required = {"backend/Dockerfile", "backend/pom.xml", "backend/maven-settings.xml", "frontend/Dockerfile",
                "frontend/Dockerfile.dockerignore", "frontend/src/views/MessagesView.vue", "docs/announcement-history.json"}
    if not required <= set(names):
        raise UpdateError("更新包缺少构建必需文件")
    for entry in entries:
        path = destination / entry["path"]
        if not allowed_path(entry["path"]) or path.stat().st_size != entry["bytes"] or digest(path) != entry["sha256"]:
            raise UpdateError("更新包内文件校验失败：" + entry["path"])
    return manifest


class Docker:
    def __init__(self, directory, log):
        self.directory, self.log = directory, log

    def run(self, *args, live=False, timeout=180):
        with self.log.open("ab") as log:
            try:
                if live:
                    with subprocess.Popen(["docker", *args], cwd=self.directory, stdout=subprocess.PIPE, stderr=subprocess.STDOUT) as child:
                        for line in child.stdout:
                            log.write(line)
                            log.flush()
                            print(line.decode("utf-8", errors="replace"), end="", flush=True)
                        code = child.wait(timeout=timeout)
                    output = b""
                else:
                    result = subprocess.run(["docker", *args], cwd=self.directory, capture_output=True, timeout=timeout, check=False)
                    log.write(result.stderr)
                    code, output = result.returncode, result.stdout
            except (OSError, subprocess.TimeoutExpired) as error:
                raise UpdateError("Docker 调用失败或超时：" + args[0]) from error
        if code:
            raise UpdateError("Docker 步骤失败：" + args[0] + "；详情保存在服务器的私有 update.log")
        return output

    def inspect(self, value):
        return json.loads(self.run("inspect", value))[0]

    def image(self, value):
        return json.loads(self.run("image", "inspect", value))[0]["Id"]

    def save_stream(self, args, destination, compress=False):
        with self.log.open("ab") as log, destination.open("xb") as output:
            child = subprocess.Popen(["docker", *args], cwd=self.directory, stdout=subprocess.PIPE, stderr=log)
            try:
                if compress:
                    with gzip.GzipFile(fileobj=output, mode="wb") as zipped:
                        shutil.copyfileobj(child.stdout, zipped)
                else:
                    shutil.copyfileobj(child.stdout, output)
                if child.wait() != 0:
                    raise UpdateError("备份未完成，停止更新；详情保存在服务器的私有 update.log")
            finally:
                child.stdout.close()
                if child.poll() is None:
                    child.kill()
                    child.wait()


def checked_path(app, name):
    path = app / name
    if not path.resolve().is_relative_to(app) or path.is_symlink():
        raise UpdateError("服务器源码路径包含越界或符号链接：" + name)
    return path


def replace_file(source, destination, mode):
    destination.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=".website-update-", dir=destination.parent)
    try:
        with os.fdopen(descriptor, "wb") as output, source.open("rb") as content:
            shutil.copyfileobj(content, output)
            output.flush()
            os.fsync(output.fileno())
        os.chmod(temporary, mode)
        if destination.exists():
            original = destination.stat()
            os.chown(temporary, original.st_uid, original.st_gid)
        else:
            parent = destination.parent.stat()
            os.chown(temporary, parent.st_uid, parent.st_gid)
        os.replace(temporary, destination)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def source_plan(app, payload, manifest, backup):
    result = []
    for entry in manifest["files"]:
        name = entry["path"]
        target = checked_path(app, name)
        old = None
        if target.exists():
            if not target.is_file():
                raise UpdateError("服务器源码目标不是普通文件：" + name)
            old = target.stat()
            saved = backup / name
            saved.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(target, saved)
        result.append({"path": name, "existed": old is not None, "mode": old.st_mode & 0o777 if old else 0o644})
    return result


def install_sources(app, payload, plan):
    for entry in plan:
        name = entry["path"]
        mode = 0o755 if name.endswith(".sh") or name.endswith("/mvnw") else entry["mode"]
        replace_file(payload / name, checked_path(app, name), mode)


def restore_sources(app, backup, plan):
    for entry in reversed(plan):
        destination = checked_path(app, entry["path"])
        if entry["existed"]:
            replace_file(backup / entry["path"], destination, entry["mode"])
        elif destination.exists():
            destination.unlink()


def mount_signature(container):
    return sorted((mount["Destination"], mount["Type"], mount.get("Name", mount.get("Source", "")), mount.get("RW", True))
                  for mount in container.get("Mounts", []) if mount["Type"] != "tmpfs")


def verify_migrations(payload, rows):
    expected = {(str(int(path.name.split("__", 1)[0][1:])), path.name)
                for path in (payload / "backend/src/main/resources/db/mysql").glob("V*__*.sql")}
    actual = {tuple(line.split(chr(9))) for line in rows.strip().splitlines() if line.strip()}
    if not expected or actual != expected:
        raise UpdateError("服务器数据库迁移版本与本次程序不一致，已停止；本更新流程只处理无需新增迁移的现有站点")


def get_site(docker, app, project):
    containers = {}
    config_files = []
    for service in ("database", "backend", "frontend"):
        ids = docker.run("ps", "-q", "--filter", "label=com.docker.compose.project=" + project,
                         "--filter", "label=com.docker.compose.service=" + service).decode().split()
        if len(ids) != 1:
            raise UpdateError("找不到唯一的运行中 " + service + "，请核对项目名；未操作任何容器")
        item = docker.inspect(ids[0])
        labels = item["Config"].get("Labels", {})
        if labels.get("com.docker.compose.project") != project or labels.get("com.docker.compose.service") != service:
            raise UpdateError("运行中容器的项目标签不符")
        if Path(labels.get("com.docker.compose.project.working_dir", "")).resolve() != app:
            raise UpdateError("容器所属项目目录与 --app-dir 不符，已停止")
        for value in labels.get("com.docker.compose.project.config_files", "").split(","):
            path = Path(value)
            if not value or not path.is_absolute() or not path.is_file() or not path.resolve().is_relative_to(app):
                raise UpdateError("原站点 Compose 配置文件缺失或不在原项目内")
            if path not in config_files:
                config_files.append(path)
        env_files = labels.get("com.docker.compose.project.environment_file", "")
        if env_files and env_files != str(app / ".env"):
            raise UpdateError("原站点使用了自定义环境文件，请先核对更新参数")
        containers[service] = item
    if not (app / ".env").is_file():
        raise UpdateError("原站点缺少 .env，已停止；不要重新生成环境密码")
    base = ["compose", "--env-file", str(app / ".env"), "-p", project]
    for path in config_files:
        base.extend(["-f", str(path)])
    config = json.loads(docker.run(*base, "config", "--format", "json"))
    for service, item in containers.items():
        settings = config["services"][service]
        if docker.image(settings["image"]) != item["Image"]:
            raise UpdateError("当前镜像标签与运行中版本不同，请先核对未完成的其他更新")
        desired = []
        for mount in settings.get("volumes", []):
            kind = mount["type"]
            if kind == "tmpfs":
                continue
            source = mount["source"]
            if kind == "volume":
                source = config["volumes"][source]["name"]
            desired.append((mount["target"], kind, source, not mount.get("read_only", False)))
        if sorted(desired) != mount_signature(item):
            raise UpdateError("原配置的数据卷与运行中容器不符，已停止：" + service)
    ports = containers["frontend"].get("NetworkSettings", {}).get("Ports", {}).get("80/tcp") or []
    if len(ports) != 1 or ports[0]["HostIp"] not in {"127.0.0.1", "0.0.0.0"}:
        raise UpdateError("无法确定原网站的本机健康检查端口")
    return containers, config, config_files, base, "http://127.0.0.1:" + ports[0]["HostPort"]


def static_assets_ready(docker, base):
    docker.run(*base, "exec", "-T", "frontend", "sh", "-ec",
               'for asset in /brand-mark.svg /favicon.svg /images/forest.jpg /images/responsive/mountain-640.jpg; do '
               'attempt=0; until wget -q -T 2 -O /dev/null "http://127.0.0.1$asset"; do '
               'attempt=$((attempt + 1)); if [ "$attempt" -ge 5 ]; then '
               'printf "公开素材读取失败：%s\n" "$asset" >&2; exit 1; fi; sleep 1; done; done')


def ready(url, timeout=40):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url + "/api/health/ready", timeout=3) as response:
                if response.status == 200 and json.load(response).get("status") == "UP":
                    return
        except (OSError, ValueError):
            pass
        time.sleep(2)
    raise UpdateError("网站健康检查未通过")


def update(args):
    app = Path(args.app_dir).expanduser().resolve(strict=True)
    archive = Path(args.package).expanduser().resolve(strict=True)
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", args.project):
        raise UpdateError("Compose 项目名格式不正确")
    if not args.check_only and (sys.platform != "linux" or os.geteuid() != 0):
        raise UpdateError("请在 Ubuntu 服务器使用 sudo python3 执行本脚本")
    os.umask(0o077)
    work = app / "runtime/website-updates" / (datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ-") + uuid4().hex[:8])
    work.mkdir(parents=True, mode=0o700)
    print("本次工作与备份目录：" + str(work), flush=True)
    payload, backup = work / "payload", work / "backup"
    manifest = unpack_package(archive, payload)
    docker = Docker(app, work / "update.log")
    containers, config, files, base, url = get_site(docker, app, args.project)
    database, backend = containers["database"], containers["backend"]
    rows = docker.run("exec", database["Id"], "sh", "-c",
                      'MYSQL_PWD="$DB_MIGRATION_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -uzhijian_migrate --database=zhijian_db --batch --skip-column-names -e "$1"',
                      "query", "SELECT version,script FROM flyway_schema_history WHERE success=1 AND version IS NOT NULL ORDER BY installed_rank").decode()
    verify_migrations(payload, rows)
    ready(url)
    volumes = []
    for mount in backend.get("Mounts", []):
        if mount["Type"] == "volume":
            volumes.append(mount)
        elif mount["Type"] == "bind" and mount.get("RW", True):
            raise UpdateError("后端存在可写宿主目录，需先安排对应备份，已停止")
    if not any(item["Destination"] == "/app/data/uploads" for item in volumes):
        raise UpdateError("未找到原上传数据卷，已停止")
    print("检查通过：沿用项目 " + args.project + "、" + str(len(files)) + " 个原配置文件和原数据卷；数据库无需新增迁移。", flush=True)
    if args.check_only:
        print("只检查已完成，未构建镜像、停止容器或修改服务器源码。")
        return work
    docker.run("run", "--rm", "--network", "none", "--read-only", "--user", "0:0",
               "--entrypoint", "tar", backend["Image"], "--version")
    backup.mkdir(mode=0o700)
    source_backup = backup / "source"
    plan = source_plan(app, payload, manifest, source_backup)
    stamp = work.name.lower()
    images = {}
    for service in ("backend", "frontend"):
        item = containers[service]
        images[service] = {"image": config["services"][service]["image"], "previous": item["Image"],
                           "backupTag": "between-previous-" + service + ":" + stamp}
        docker.run("image", "tag", item["Image"], images[service]["backupTag"])
    state = {"format": 1, "project": args.project, "files": [str(path) for path in files], "images": images,
             "sourceFiles": plan, "schema": rows, "stage": "prepared"}

    def save(stage):
        state["stage"] = stage
        (work / "state.json").write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    build = work / "build.yml"
    build.write_text(json.dumps({"services": {
        "backend": {"build": {"context": str(payload / "backend"), "dockerfile": "Dockerfile"}},
        "frontend": {"build": {"context": str(payload), "dockerfile": "frontend/Dockerfile"}},
    }}), encoding="utf-8")
    save("prepared")
    stopped = switched = sources_changed = False
    try:
        print("1/4 依次构建后端、前端镜像，原站点继续运行；首次下载依赖可能需要数分钟。", flush=True)
        for service in ("backend", "frontend"):
            print("正在构建：" + service, flush=True)
            docker.run(*base, "-f", str(build), "--progress=plain", "build", service, live=True, timeout=3600)
        for item in images.values():
            item["new"] = docker.image(item["image"])
        save("built")
        print("2/4 暂停后端，备份数据库、上传卷及运维卷；这期间网站暂时无法读写。", flush=True)
        stopped = True
        docker.run(*base, "stop", "backend")
        docker.save_stream(["exec", database["Id"], "sh", "-c",
                            'MYSQL_PWD="$DB_MIGRATION_PASSWORD" exec mysqldump --protocol=TCP -h127.0.0.1 -uzhijian_migrate --single-transaction --no-tablespaces --set-gtid-purged=OFF --skip-add-locks --skip-lock-tables --databases zhijian_db'],
                           backup / "database.sql.gz", compress=True)
        backups = [backup / "database.sql.gz"]
        for index, mount in enumerate(volumes):
            output = backup / ("backend-volume-" + str(index) + ".tar.gz")
            docker.save_stream(["run", "--rm", "--network", "none", "--read-only", "--user", "0:0",
                                "--entrypoint", "tar", "--mount", "type=volume,source=" + mount["Name"] + ",target=/backup,readonly,volume-nocopy",
                                backend["Image"], "-C", "/backup", "-czf", "-", "."], output)
            backups.append(output)
        state["backups"] = [{"file": str(path.relative_to(work)), "bytes": path.stat().st_size, "sha256": digest(path)} for path in backups]
        state["volumes"] = [{"name": item["Name"], "target": item["Destination"], "backup": backups[index + 1].name} for index, item in enumerate(volumes)]
        for path in backups:
            with gzip.open(path, "rb") as content:
                while content.read(1024 * 1024):
                    pass
        save("backed-up")
        sources_changed = True
        install_sources(app, payload, plan)
        print("3/4 先启动新后端，健康后再切换前端。", flush=True)
        switched = True
        for service in ("backend", "frontend"):
            docker.run(*base, "up", "-d", "--no-deps", "--no-build", "--force-recreate", "--pull", "never", "--wait", "--wait-timeout", "240", service, timeout=300)
            current_id = docker.run(*base, "ps", "-q", service).decode().strip()
            current = docker.inspect(current_id)
            if current["Image"] != images[service]["new"] or mount_signature(current) != mount_signature(containers[service]):
                raise UpdateError("更新后镜像或数据卷与预期不一致：" + service)
        print("4/4 检查 Nginx、网站就绪状态和数据库容器。", flush=True)
        docker.run(*base, "exec", "-T", "frontend", "nginx", "-t")
        static_assets_ready(docker, base)
        ready(url)
        database_id = docker.run(*base, "ps", "-q", "database").decode().strip()
        if docker.inspect(database_id)["Id"] != database["Id"]:
            raise UpdateError("数据库容器与更新前不一致")
        save("complete")
        print("更新成功：前端、后端及网站健康检查通过。请刷新平时访问的网址，并检查登录、私信和上传。")
        print("备份及旧镜像已保留：" + str(work))
        return work
    except (Exception, KeyboardInterrupt) as error:
        print("更新未完成，正在恢复原源码和旧镜像……", flush=True)
        recovery_errors = []
        if sources_changed:
            try:
                restore_sources(app, source_backup, plan)
            except Exception:
                recovery_errors.append("源码恢复失败")
        for item in images.values():
            try:
                docker.run("image", "tag", item["previous"], item["image"])
            except Exception:
                recovery_errors.append("旧镜像标签恢复失败")
        if switched:
            for service in ("backend", "frontend"):
                try:
                    docker.run(*base, "up", "-d", "--no-deps", "--no-build", "--force-recreate", "--pull", "never", "--wait", "--wait-timeout", "240", service, timeout=300)
                except Exception:
                    recovery_errors.append(service + " 回退启动失败")
        elif stopped:
            try:
                docker.run("start", backend["Id"])
            except Exception:
                recovery_errors.append("原后端重启失败")
        try:
            ready(url)
        except Exception:
            recovery_errors.append("原站点健康检查失败")
        save("rollback-failed" if recovery_errors else "rolled-back")
        if recovery_errors:
            raise UpdateError("；".join(recovery_errors) + "。保留现场，私有状态目录：" + str(work)) from error
        raise UpdateError("本次更新已停止，原站点已恢复。原因：" + str(error) + "；状态目录：" + str(work)) from error


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    default_home = Path("/home") / os.environ["SUDO_USER"] if os.environ.get("SUDO_USER") else Path.home()
    parser.add_argument("--app-dir", default=str(default_home / "between/app"))
    parser.add_argument("--project", default="app")
    parser.add_argument("--package", default=str(Path(__file__).resolve().with_name("zhijian-update-20261204.tar.gz")))
    parser.add_argument("--check-only", action="store_true")
    args = parser.parse_args()
    try:
        update(args)
    except (UpdateError, OSError, ValueError, KeyError) as error:
        print("停止：" + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
