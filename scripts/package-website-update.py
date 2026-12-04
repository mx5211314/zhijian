#!/usr/bin/env python3
"""生成已有站点的前后端源码更新包和单命令更新脚本。"""

import argparse
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import shutil
import sys
import tarfile
from datetime import datetime, timezone

sys.dont_write_bytecode = True
root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("website_update", root / "scripts/update-website.py")
updater = importlib.util.module_from_spec(spec)
spec.loader.exec_module(updater)


def package(directory):
    directory = Path(directory).resolve()
    directory.mkdir(parents=True, exist_ok=False)
    filename = "zhijian-update-20261204.tar.gz"
    candidates = ["backend/Dockerfile", "backend/.dockerignore", "backend/pom.xml", "backend/maven-settings.xml",
                  "backend/mvnw", "backend/mvnw.cmd", "backend/.mvn/wrapper/maven-wrapper.properties",
                  "docs/announcement-history.json", "scripts/build-frontend.mjs", "scripts/frontend-release.mjs"]
    for path in (root / "frontend").iterdir():
        if path.is_file() and updater.allowed_path(path.relative_to(root).as_posix()):
            candidates.append(path.relative_to(root).as_posix())
    for name in ("backend/src", "frontend/src", "frontend/tests", "frontend/public", "frontend/deploy"):
        for path in (root / name).rglob("*"):
            if path.is_symlink():
                raise updater.UpdateError("不打包符号链接：" + str(path))
            if path.is_file():
                relative = path.relative_to(root).as_posix()
                if relative.startswith("frontend/public/ocr/v7/"):
                    continue
                if not updater.allowed_path(relative):
                    raise updater.UpdateError("源码目录出现不应交付的文件：" + relative)
                candidates.append(relative)
    manifest = {"format": 1, "version": "2026-12-04", "builtAt": datetime.now(timezone.utc).isoformat(),
                "scope": "当前前后端工作区源码，含此前界面修改和私信修复；不含运行配置、密码或业务数据", "files": []}
    archive_path = directory / filename
    with tarfile.open(archive_path, "w:gz", format=tarfile.PAX_FORMAT) as archive:
        for name in sorted(set(candidates)):
            path = root / name
            if not updater.allowed_path(name) or not path.is_file() or path.is_symlink():
                raise updater.UpdateError("交付文件不符合白名单：" + name)
            data = path.read_bytes()
            # Java 文本保持原始字节，避免改变已应用的 Flyway 校验值；shell 统一 LF。
            if name.endswith(".sh") or name.endswith("/mvnw"):
                data = data.replace(b"\r\n", b"\n")
            member = tarfile.TarInfo(name)
            member.size = len(data)
            member.mode = 0o755 if name.endswith(".sh") or name.endswith("/mvnw") else 0o644
            archive.addfile(member, io.BytesIO(data))
            manifest["files"].append({"path": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
        data = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        member = tarfile.TarInfo("release-manifest.json")
        member.size, member.mode = len(data), 0o644
        archive.addfile(member, io.BytesIO(data))
    checksum = updater.digest(archive_path)
    (directory / "zhijian-update-20261204.sha256").write_text(checksum + "  " + filename + "\n", encoding="utf-8")
    shutil.copyfile(root / "scripts/update-website.py", directory / "update-website.py")
    (directory / "README.txt").write_text(
        "这是 2026-12-04 前后端更新包。包含当前本机全部前后端源码修改。\n\n"
        "1. 将整个 zhijian-update-20261204 文件夹上传到 Ubuntu 用户的主目录。\n"
        "2. 在 Ubuntu 终端运行下面这一整行命令：\n\n"
        "sudo python3 ~/zhijian-update-20261204/update-website.py --app-dir ~/between/app --project app\n\n"
        "脚本校验归档、项目、原配置文件、数据卷和数据库迁移版本，然后构建镜像，\n"
        "短暂停止后端并备份数据库、上传卷和运维卷，先更新后端、健康后更新前端。\n"
        "失败时尝试恢复原源码和旧镜像。服务器 .env、Compose 文件及隧道沿用原设置。\n"
        "看到“更新成功”后，刷新平时访问的网址，检查登录、私信、记录和上传。\n"
        "备份和状态保存在服务器 ~/between/app/runtime/website-updates/ 下，请保留。\n\n"
        "可在命令末尾添加 --check-only，仅校验和解包到私有工作目录。\n"
        "若出现“停止”，把终端最后一屏发给 Codex；不要反复重试或另行清卷。\n", encoding="utf-8")
    with tarfile.open(archive_path, "r:gz") as archive:
        assert set(archive.getnames()) == {entry["path"] for entry in manifest["files"]} | {"release-manifest.json"}
    result = {"directory": str(directory), "archive": str(archive_path), "bytes": archive_path.stat().st_size,
              "sha256": checksum, "files": len(manifest["files"])}
    print(json.dumps(result, ensure_ascii=False))
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", default=str(root / "runtime/zhijian-update-20261204"))
    package(parser.parse_args().output)
