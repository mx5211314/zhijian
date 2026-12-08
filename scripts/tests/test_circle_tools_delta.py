"""核对独立增量只改本轮文件，拒绝错误基线，并完整撤回新增文件。"""
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('circle_package', ROOT / 'scripts/package-circle-tools.py')
package = importlib.util.module_from_spec(spec)
spec.loader.exec_module(package)
delta = package.delta
BASELINE = ROOT / package.DEFAULT_BASELINE
PREVIOUS = ROOT / package.DEFAULT_PREVIOUS
RECENT = ROOT / package.DEFAULT_RECENT


class CircleToolsDelta(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix='circle-tools-delta-')
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.app, self.payload, self.backup = [self.root / name for name in ('app', 'payload', 'backup')]
        self.backup.mkdir()
        shutil.copytree(BASELINE, self.app)
        self.output = self.root / 'output'
        package.pack(BASELINE, self.output)
        self.archive = self.output / (package.NAME + '.tar.gz')
        delta.unpack(self.archive, self.payload)

    def previous_sources(self, destination, snapshot=PREVIOUS):
        rows = json.loads((snapshot / 'manifest.json').read_text(encoding='utf-8'))['files']
        for row in rows:
            target = destination / row['path']
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(snapshot / row['path'], target)

    def test_issued_22_file_package_updates_and_rolls_back(self):
        self.previous_sources(self.app, RECENT)
        original = {path.relative_to(self.app).as_posix(): path.read_bytes() for path in self.app.rglob('*') if path.is_file()}
        delta.apply(self.app, self.payload, self.backup)
        for name in delta.TARGETS:
            self.assertEqual((self.app / name).read_bytes(), delta.canonical((ROOT / name).read_bytes()))
        self.assertEqual(delta.load_changes(self.app, self.payload), [])
        delta.restore(self.app, self.backup)
        for name, content in original.items():
            self.assertEqual((self.app / name).read_bytes(), content, name)

    def test_previously_issued_18_file_package_updates_and_rolls_back(self):
        self.previous_sources(self.app)
        original = {path.relative_to(self.app).as_posix(): path.read_bytes() for path in self.app.rglob('*') if path.is_file()}
        delta.apply(self.app, self.payload, self.backup)
        for name in delta.TARGETS:
            self.assertEqual((self.app / name).read_bytes(), delta.canonical((ROOT / name).read_bytes()))
        self.assertEqual(delta.load_changes(self.app, self.payload), [])
        delta.restore(self.app, self.backup)
        for name, content in original.items():
            self.assertEqual((self.app / name).read_bytes(), content, name)

    def test_changed_issued_file_is_rejected_before_any_write(self):
        self.previous_sources(self.app)
        source = self.app / 'frontend/src/components/ComposerModal.vue'
        original = source.read_bytes() + b'\nindependent server edit\n'
        source.write_bytes(original)
        with self.assertRaisesRegex(ValueError, '文件已有其他改动'):
            delta.apply(self.app, self.payload, self.backup)
        self.assertEqual(source.read_bytes(), original)
        self.assertFalse((self.backup / 'changed.json').exists())

    def test_apply_matches_current_source_and_preserves_previous_batch(self):
        previous = {path.relative_to(self.app).as_posix(): path.read_bytes() for path in self.app.rglob('*') if path.is_file()}
        delta.apply(self.app, self.payload, self.backup)
        for name in delta.TARGETS:
            self.assertEqual((self.app / name).read_bytes(), delta.canonical((ROOT / name).read_bytes()))
        for name, content in previous.items():
            if name not in delta.TARGETS:
                self.assertEqual((self.app / name).read_bytes(), content, name)
        self.assertEqual(delta.load_changes(self.app, self.payload), [])
        delta.restore(self.app, self.backup)
        self.assertFalse((self.app / 'frontend/src/components/CircleTools.vue').exists())
        self.assertFalse((self.app / 'docs/CIRCLE-TOOLS-20261207.md').exists())
        for name, content in previous.items():
            self.assertEqual((self.app / name).read_bytes(), content, name)

    def test_different_source_and_corrupt_patch_are_rejected_before_write(self):
        source = self.app / 'frontend/src/views/CircleView.vue'
        original = source.read_bytes()
        source.write_bytes(original + b'\nserver change\n')
        with self.assertRaisesRegex(ValueError, '服务器尚未应用上一批更新'):
            delta.apply(self.app, self.payload, self.backup)
        self.assertFalse((self.app / 'frontend/src/components/CircleTools.vue').exists())
        source.write_bytes(original)
        patch = self.payload / 'patches/frontend/src/views/CircleView.vue.patch'
        patch.write_bytes(patch.read_bytes().replace(b'CircleTools', b'WrongTools'))
        with self.assertRaisesRegex(ValueError, '增量结果校验不匹配'):
            delta.apply(self.app, self.payload, self.backup)
        self.assertEqual(source.read_bytes(), original)
        self.assertFalse((self.backup / 'changed.json').exists())

    def test_wrong_path_in_archive_is_rejected(self):
        invalid = self.root / 'invalid.tar.gz'
        with tarfile.open(invalid, 'w:gz') as archive:
            info = tarfile.TarInfo('../outside')
            info.size = 1
            archive.addfile(info, io.BytesIO(b'x'))
        with self.assertRaisesRegex(ValueError, '增量归档文件不正确'):
            delta.unpack(invalid, self.root / 'invalid-output')

    def test_linux_update_success_and_failure_rollback(self):
        image = os.environ.get('CIRCLE_DELTA_TEST_IMAGE', 'between-circle-delta-test:local')
        if not shutil.which('docker'):
            self.skipTest('需要本地 Docker 验证 Linux 更新脚本')
        if subprocess.run(['docker', 'image', 'inspect', image], capture_output=True).returncode:
            self.skipTest('没有包含 Python 3 与 Bash 的本地验证镜像')
        for scenario, expected in [('none', 0), ('build', 41), ('switch', 42), ('images', 43), ('checksum', 1), ('base', 1)]:
            with self.subTest(scenario=scenario):
                self._linux_scenario(image, scenario, expected)
        for scenario, expected in [('none', 0), ('build', 41)]:
            with self.subTest(previous18=True, scenario=scenario):
                self._linux_scenario(image, scenario, expected, previous=True)
            with self.subTest(previous22=True, scenario=scenario):
                self._linux_scenario(image, scenario, expected, previous='recent')

    def _linux_scenario(self, image, scenario, expected, previous=False):
        label = 'previous22-' if previous == 'recent' else 'previous18-' if previous else ''
        source = self.root / (label + scenario)
        shutil.copytree(BASELINE, source)
        if previous:
            self.previous_sources(source, RECENT if previous == 'recent' else PREVIOUS)
        for name in ('compose.yml', 'compose.frontend-build.yml', 'compose.operations-volume.yml', '.env'):
            (source / name).write_text('original-config', encoding='utf-8')
        for name in (package.NAME + '.tar.gz', package.NAME + '.sha256', 'update-circle-tools.sh'):
            shutil.copyfile(self.output / name, source / name)
        (source / 'bin').mkdir()
        (source / 'bin/docker').write_text(MOCK_DOCKER, encoding='utf-8', newline='\n')
        if scenario == 'checksum':
            with (source / (package.NAME + '.tar.gz')).open('ab') as archive:
                archive.write(b'corrupt')
        if scenario == 'base':
            with (source / 'frontend/src/views/CircleView.vue').open('ab') as target:
                target.write(b'server change')
        before = {name: (source / name).read_bytes() for name in delta.TARGETS if (source / name).is_file()}
        command = 'chmod 755 /app/bin/docker; export PATH=/app/bin:$PATH MOCK_LOG=/app/docker.log MOCK_FAILURE=' + scenario + '; bash /app/update-circle-tools.sh'
        result = subprocess.run(['docker', 'run', '--rm', '--network', 'none', '--user', '0:0', '--mount', 'type=bind,source=' + str(source) + ',target=/app', '--workdir', '/app', '--entrypoint', '/bin/bash', image, '-c', command], capture_output=True, encoding='utf-8', errors='replace', timeout=45)
        self.assertEqual(result.returncode, expected, result.stdout + result.stderr)
        if expected == 0:
            for name in delta.TARGETS:
                self.assertEqual((source / name).read_bytes(), delta.canonical((ROOT / name).read_bytes()))
        else:
            for name, original in before.items():
                self.assertEqual((source / name).read_bytes(), original, name)
            self.assertEqual((source / 'frontend/src/components/CircleTools.vue').exists(), bool(previous))
            self.assertEqual((source / 'docs/CIRCLE-TOOLS-20261207.md').exists(), bool(previous))
        for name in ('.env', 'compose.yml', 'compose.frontend-build.yml', 'compose.operations-volume.yml'):
            self.assertEqual((source / name).read_text(), 'original-config')
        log = source / 'docker.log'
        if scenario in ('checksum', 'base'):
            self.assertFalse(log.exists())
        else:
            text = log.read_text()
            self.assertNotIn(' backend ', text)
            self.assertNotIn(' database ', text)
            expected_switches = {'none': 1, 'build': 0, 'switch': 2, 'images': 2}[scenario]
            self.assertEqual(sum(' up -d ' in line for line in text.splitlines()), expected_switches)


MOCK_DOCKER = r'''#!/usr/bin/env bash
set -eu
printf 'docker %s\n' "$*" >> "$MOCK_LOG"
case "$1" in
  inspect)
    case "$*" in
      *'{{.Config.Image}}'*) printf 'zhijian-web:local\n';;
      *'{{.Image}}'*) printf 'sha256:previous-image\n';;
      *) exit 95;;
    esac;;
  image) [[ "$2" == tag ]];;
  compose)
    case " $* " in
      *' ps -q frontend '*) printf 'existing-frontend\n';;
      *' build frontend '*) if [[ "$MOCK_FAILURE" == build ]]; then exit 41; fi;;
      *' up -d '*)
        if [[ "$MOCK_FAILURE" == switch && ! -e "$PWD/switch-failed" ]]; then touch "$PWD/switch-failed"; exit 42; fi;;
      *' exec -T frontend nginx -t '*) :;;
      *' exec -T frontend sh -ec '*) if [[ "$MOCK_FAILURE" == images ]]; then exit 43; fi;;
      *) exit 97;;
    esac;;
  *) exit 98;;
esac
'''


if __name__ == '__main__':
    unittest.main()
