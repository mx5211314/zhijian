import argparse
import contextlib
import copy
import gzip
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("website_update", Path(__file__).resolve().parents[1] / "update-website.py")
update = importlib.util.module_from_spec(spec)
spec.loader.exec_module(update)


class PackageTests(unittest.TestCase):
    def test_allowed_paths_exclude_configuration_data_and_escape(self):
        for name in (".env", "compose.yml", "compose.operations-volume.yml", "backend/data/uploads/a.jpg",
                     "frontend/src/../.env", "/frontend/src/a.ts", "frontend/src/../../outside",
                     "frontend/src/a/../../outside", "frontend/src/secret.log", "frontend/node_modules/vue/index.js",
                     "frontend/public/ocr/v7/eng.gz", "frontend/src/secret.env", "frontend/src//a.ts"):
            with self.subTest(name=name):
                self.assertFalse(update.allowed_path(name))
        self.assertTrue(update.allowed_path("backend/src/main/resources/db/mysql/V1__initial.sql"))
        self.assertTrue(update.allowed_path("frontend/src/views/MessagesView.vue"))

    def test_extract_rejects_symlink_and_path_traversal_even_with_matching_checksum(self):
        for name, symlink in (("../outside", False), ("frontend/src/a.ts", True)):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                archive = root / "test.tar.gz"
                with tarfile.open(archive, "w:gz") as output:
                    member = tarfile.TarInfo(name)
                    if symlink:
                        member.type, member.linkname = tarfile.SYMTYPE, "../../outside"
                    output.addfile(member, io.BytesIO())
                (root / "test.sha256").write_text(update.digest(archive) + "  test.tar.gz\n")
                with self.assertRaises(update.UpdateError):
                    update.unpack_package(archive, root / "payload")
                self.assertFalse((root.parent / "outside").exists())

    def test_migrations_require_exact_applied_versions_and_scripts(self):
        with tempfile.TemporaryDirectory() as temporary:
            payload = Path(temporary)
            folder = payload / "backend/src/main/resources/db/mysql"
            folder.mkdir(parents=True)
            (folder / "V1__initial.sql").write_text("SELECT 1;")
            update.verify_migrations(payload, "1\tV1__initial.sql\n")
            for value in ("", "1\tV1__initial.sql\n2\tV2__unknown.sql\n", "1\tV1__other.sql\n"):
                with self.assertRaises(update.UpdateError):
                    update.verify_migrations(payload, value)


class UpdateFailureTests(unittest.TestCase):
    def check_update(self, failure):
        with tempfile.TemporaryDirectory() as temporary:
            app = Path(temporary).resolve()
            env = app / ".env"
            env.write_text("test-only-environment\n")
            config_file = app / "compose.operations-volume.yml"
            config_file.write_text("original-compose-settings\n")
            archive = app / "test.tar.gz"
            archive.write_bytes(b"mock package")
            target = app / "frontend/src/views/MessagesView.vue"
            target.parent.mkdir(parents=True)
            target.write_bytes(b"old source")
            containers = {}
            for service in ("database", "backend", "frontend"):
                mounts = []
                if service == "backend":
                    mounts = [{"Destination": "/app/data/uploads", "Type": "volume", "Name": "test-existing-media", "RW": True},
                              {"Destination": "/app/data/operations", "Type": "volume", "Name": "test-existing-operations", "RW": True}]
                containers[service] = {"Id": "old-" + service, "Image": "old-" + service + "-image", "Mounts": mounts}
            config = {"services": {service: {"image": "test/" + service + ":local"} for service in containers}}
            base = ["compose", "--env-file", str(env), "-p", "test", "-f", str(config_file)]
            calls, saved, switches = [], [], []
            failed = False
            images = {"test/" + service + ":local": "old-" + service + "-image" for service in containers}
            current = copy.deepcopy(containers)

            def unpack(source, destination):
                path = destination / "frontend/src/views/MessagesView.vue"
                path.parent.mkdir(parents=True)
                path.write_bytes(b"new source")
                return {"files": [{"path": "frontend/src/views/MessagesView.vue"}]}

            class FakeDocker:
                def __init__(self, directory, log):
                    pass

                def run(self, *args, **kwargs):
                    nonlocal failed
                    calls.append(args)
                    if "build" in args:
                        # 单项构建可能先改了镜像标签再报错，回退仍需恢复两项原标签。
                        service = args[-1]
                        images["test/" + service + ":local"] = "new-" + service + "-image"
                        if failure == "build-" + service:
                            raise update.UpdateError("模拟" + service + "构建失败")
                    elif args[:2] == ("image", "tag"):
                        images[args[3]] = images.get(args[2], args[2])
                    elif args[:1] == ("exec",):
                        return b"unused migration rows"
                    elif "up" in args:
                        service = args[-1]
                        switches.append(service)
                        if failure == "switch" and not failed and service == "backend":
                            failed = True
                            raise update.UpdateError("模拟新后端启动失败")
                        current[service]["Id"] = "current-" + service
                        current[service]["Image"] = images["test/" + service + ":local"]
                    elif failure == "images" and "sh" in args and any("/brand-mark.svg" in str(arg) for arg in args):
                        raise update.UpdateError("模拟公开图片返回 403")
                    elif args[-3:-1] == ("ps", "-q"):
                        return current[args[-1]]["Id"].encode()
                    return b""

                def inspect(self, value):
                    return next(item for item in current.values() if item["Id"] == value)

                def image(self, value):
                    return images[value]

                def save_stream(self, args, destination, compress=False):
                    saved.append(args)
                    if failure == "backup":
                        raise update.UpdateError("模拟磁盘空间不足")
                    with gzip.open(destination, "wb") as output:
                        output.write(b"test-only backup")

            args = argparse.Namespace(app_dir=str(app), project="test", package=str(archive), check_only=False)
            with patch.object(update, "Docker", FakeDocker), \
                    patch.object(update, "unpack_package", side_effect=unpack), \
                    patch.object(update, "get_site", return_value=(containers, config, [config_file], base, "http://test")), \
                    patch.object(update, "verify_migrations"), patch.object(update, "ready"), \
                    patch.object(update.sys, "platform", "linux"), patch.object(update.os, "geteuid", return_value=0, create=True), \
                    patch.object(update.os, "chown", create=True), contextlib.redirect_stdout(io.StringIO()):
                if failure:
                    with self.assertRaisesRegex(update.UpdateError, "原站点已恢复"):
                        update.update(args)
                else:
                    update.update(args)
            self.assertEqual(env.read_text(), "test-only-environment\n")
            self.assertEqual(config_file.read_text(), "original-compose-settings\n")
            self.assertEqual(target.read_bytes(), b"old source" if failure else b"new source")
            state = json.loads(next((app / "runtime/website-updates").glob("*/state.json")).read_text(encoding="utf-8"))
            self.assertEqual(state["stage"], "rolled-back" if failure else "complete")
            for service in ("backend", "frontend"):
                self.assertEqual(images["test/" + service + ":local"], ("old-" if failure else "new-") + service + "-image")
            builds = [call for call in calls if "build" in call]
            expected = ["backend"] if failure == "build-backend" else ["backend", "frontend"]
            self.assertEqual([call[call.index("build") + 1:] for call in builds], [(service,) for service in expected])
            for call in calls:
                self.assertFalse("down" in call or "prune" in call)
                if "up" in call:
                    self.assertIn("--no-deps", call)
                    self.assertEqual(list(call[:len(base)]), base)
                    self.assertNotEqual(call[-1], "database")
            if failure in {"build-backend", "build-frontend"}:
                self.assertEqual(saved, [])
                self.assertEqual(switches, [])
                self.assertFalse(any("stop" in call or "start" in call for call in calls))
            elif failure == "backup":
                self.assertIn(("start", "old-backend"), calls)
                self.assertEqual(switches, [])
            else:
                self.assertEqual(len(saved), 3)
                for name in ("test-existing-media", "test-existing-operations"):
                    self.assertTrue(any("type=volume,source=" + name + ",target=/backup,readonly,volume-nocopy" in call for call in saved))
                self.assertEqual(switches[-2:], ["backend", "frontend"])

    def test_success_preserves_all_original_configuration_and_volumes(self):
        self.check_update(None)

    def test_backend_build_failure_restores_labels_without_building_frontend_or_stopping_services(self):
        self.check_update("build-backend")

    def test_frontend_build_failure_restores_both_labels_without_stopping_services(self):
        self.check_update("build-frontend")

    def test_backup_failure_restarts_original_backend_without_switching(self):
        self.check_update("backup")

    def test_failed_backend_switch_restores_sources_and_both_old_images(self):
        self.check_update("switch")

    def test_failed_image_read_restores_sources_and_both_old_images(self):
        self.check_update("images")


if __name__ == "__main__":
    unittest.main()
