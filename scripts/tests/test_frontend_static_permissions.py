"""在 Linux 镜像中复现受限公开素材的 403，再核对真实 Dockerfile 修复。"""
import io
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import unittest
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
IMAGE = os.environ.get('FRONTEND_STATIC_TEST_IMAGE', 'zhijian-web:local')


def run(*args, **kwargs):
    return subprocess.run(args, capture_output=True, **kwargs)


class StaticPermissionsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not shutil.which('docker') or run('docker', 'image', 'inspect', IMAGE).returncode:
            raise unittest.SkipTest('需要本地 Docker 和已有 Nginx 前端镜像')

    def test_restricted_public_files_and_retained_assets(self):
        final = (ROOT / 'frontend/Dockerfile').read_text(encoding='utf-8').split('FROM ${NGINX_IMAGE}', 1)[1]
        updater = (ROOT / 'scripts/update-frontend-clarity.sh').read_text(encoding='utf-8')
        smoke = re.search(r"exec -T frontend sh -ec '([^']*)'", updater).group(1)
        old = final
        # 按完整 RUN 段移除修复，保持其余镜像配置相同。
        start, end = old.find('RUN find /usr/share/nginx/html'), old.find('COPY frontend/deploy/20-retain-assets.sh')
        if start >= 0:
            old = old[:start] + old[end:]
        tag = 'between-static-permissions:' + uuid4().hex
        tags = [tag + '-before', tag + '-after']
        try:
            for fixed, suffix, tail in ((False, '-before', old), (True, '-after', final)):
                archive = io.BytesIO()
                with tarfile.open(fileobj=archive, mode='w') as context:
                    entries = {
                        'frontend/deploy/nginx.conf': (ROOT / 'frontend/deploy/nginx.conf').read_bytes(),
                        'frontend/deploy/20-retain-assets.sh': ((ROOT / 'frontend/deploy/20-retain-assets.sh').read_bytes() if fixed else b'#!/bin/sh\nset -eu\nmkdir -p /var/lib/between-assets\ncp -R /usr/share/nginx/html/assets/. /var/lib/between-assets/\n'),
                        'dist/index.html': b'<!doctype html><title>permission-check</title>',
                        'dist/brand-mark.svg': b'<svg xmlns="http://www.w3.org/2000/svg"/>',
                        'dist/favicon.svg': b'<svg xmlns="http://www.w3.org/2000/svg"/>',
                        'dist/images/forest.jpg': b'public-image-fixture',
                        'dist/images/responsive/mountain-640.jpg': b'public-image-fixture',
                        'dist/assets/current.js': b'/* current public module */',
                        'Dockerfile': ('FROM ' + IMAGE + ' AS build\nCOPY dist/ /source/frontend/dist/\nFROM ' + IMAGE + '\n' + tail).encode(),
                    }
                    directories = sorted({str(parent).replace(chr(92), '/') for name in entries for parent in Path(name).parents if str(parent) != '.'}, key=lambda name: (name.count('/'), name))
                    for name in directories:
                        member = tarfile.TarInfo(name)
                        member.type, member.mode = tarfile.DIRTYPE, 0o700
                        context.addfile(member)
                    for name, data in entries.items():
                        data = data.replace(b'\r\n', b'\n') if name.endswith('.sh') else data
                        member = tarfile.TarInfo(name)
                        member.mode, member.size = 0o600, len(data)
                        context.addfile(member, io.BytesIO(data))
                built = run('docker', 'build', '--network', 'none', '-t', tag + suffix, '-', input=archive.getvalue(), timeout=90)
                self.assertEqual(built.returncode, 0, built.stderr.decode(errors='replace'))
                container = run('docker', 'run', '-d', '--network', 'none', '--add-host', 'backend:127.0.0.1', '--entrypoint', 'sh', tag + suffix, '-ec',
                    'mkdir -p /var/lib/between-assets/old; printf old > /var/lib/between-assets/old/module.js; chmod 700 /var/lib/between-assets/old; chmod 600 /var/lib/between-assets/old/module.js; '
                        '/docker-entrypoint.d/20-retain-assets.sh; nginx -t; exec nginx -g "daemon off;"', timeout=20)
                self.assertEqual(container.returncode, 0, container.stderr.decode(errors='replace'))
                identifier = container.stdout.decode().strip()
                try:
                    checked = run('docker', 'exec', identifier, 'sh', '-c',
                        'for attempt in 1 2 3 4 5 6 7 8 9 10; do '
                        'wget -S -O /dev/null http://127.0.0.1/index.html 2>/tmp/permission-probe; '
                        'grep -q "HTTP/1.1" /tmp/permission-probe && break; sleep 0.1; done; '
                        'for path in /brand-mark.svg /images/responsive/mountain-640.jpg /assets/current.js /assets/old/module.js; do '
                        'wget -S -O /dev/null "http://127.0.0.1$path" 2>&1 | head -n 2; done', timeout=15)
                    self.assertEqual(checked.returncode, 0, checked.stderr.decode(errors='replace'))
                    statuses = checked.stdout.decode(errors='replace')
                    if fixed:
                        self.assertEqual(statuses.count('200 OK'), 4, statuses)
                        smoke_result = run('docker', 'exec', identifier, 'sh', '-ec', smoke, timeout=20)
                        self.assertEqual(smoke_result.returncode, 0, smoke_result.stderr.decode(errors='replace'))
                    else:
                        self.assertEqual(statuses.count('403 Forbidden'), 3, statuses)
                        self.assertEqual(statuses.count('404 Not Found'), 1, statuses)
                    print(('修复后 4/4 返回 200' if fixed else '修复前公开素材 3 项 403，旧模块 1 项 404'))
                finally:
                    run('docker', 'rm', '-f', identifier, timeout=20)
        finally:
            run('docker', 'image', 'rm', *tags, timeout=20)


if __name__ == '__main__':
    unittest.main()
