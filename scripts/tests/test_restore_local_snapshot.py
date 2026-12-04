import argparse
import contextlib
import importlib.util
import io
import json
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path, PurePosixPath
from unittest.mock import patch


sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location(
    'restore_local_snapshot', Path(__file__).resolve().parents[1] / 'restore-local-snapshot.py'
)
restore = importlib.util.module_from_spec(spec)
spec.loader.exec_module(restore)


class RestoreRollbackTest(unittest.TestCase):
    def test_sql_row_count_ignores_quoted_parentheses(self):
        self.assertEqual(restore.row_count("(1,'(内容)'),(2,'转义\\\"引号'),(3,NULL)"), 3)
        for invalid in ("(1,'未闭合)", '(1)),(2)', '(1,(2)'):
            with self.subTest(invalid=invalid), self.assertRaises(restore.MigrationError):
                restore.row_count(invalid)

    def test_atomic_env_write_failure_keeps_original(self):
        with tempfile.TemporaryDirectory(prefix='between-restore-test-') as directory:
            env = Path(directory) / '.env'
            original = b'DB_PASSWORD=test-only\nCOMPOSE_FILE=/app/old.yml\n'
            env.write_bytes(original)
            with patch.object(restore.os, 'chown', create=True), \
                    patch.object(restore.os, 'replace', side_effect=OSError('模拟原子替换失败')):
                with self.assertRaises(OSError):
                    restore.persist_compose(env, [PurePosixPath('/app/compose.yml'), PurePosixPath('/app/new.yml')])
            self.assertEqual(env.read_bytes(), original)
            self.assertEqual(list(Path(directory).glob('.env.migrate-*')), [])

    def test_env_write_failure_restores_original_before_rollback(self):
        # 两个边界都必须回退：配置尚未替换，以及已替换但后续步骤报错。
        for replace_first in (False, True):
            with self.subTest(replace_first=replace_first):
                self.check_env_write_failure(replace_first)

    def check_env_write_failure(self, replace_first):
        with tempfile.TemporaryDirectory(prefix='between-restore-test-') as directory:
            root = Path(directory)
            env = root / '.env'
            original = b'DB_PASSWORD=test-only\n'
            env.write_bytes(original)
            compose = root / 'compose.yml'
            compose.write_text('{}', encoding='utf-8')
            init = root / 'init.sh'
            init.write_text('#!/bin/sh\nexit 0\n', encoding='utf-8')
            counts = dict.fromkeys(
                ['app_user', 'circle', 'post', 'media_asset', 'circle_file_version', 'shared_item_photo'], 0
            )
            counts.update(app_user=35, circle=23, post=25)
            old_counts = {'app_user': 1, 'circle': 0, 'post': 0}
            config = {
                'services': {
                    'database': {'image': 'test-db', 'volumes': [
                        {'target': '/var/lib/mysql', 'type': 'volume', 'source': 'mysql-data'}]},
                    'backend': {'image': 'test-api', 'volumes': [
                        {'target': '/app/data/uploads', 'type': 'volume', 'source': 'media-data'}]},
                },
                'volumes': {'mysql-data': {'name': 'original-db'}, 'media-data': {'name': 'original-media'}},
            }
            archive = io.BytesIO()
            with tarfile.open(fileobj=archive, mode='w:gz'):
                pass
            calls, rollback_services = [], []

            class FakeDocker:
                log = None

                def inspect(self, name):
                    service = name.removeprefix('test-').removesuffix('-1')
                    result = {
                        'Config': {'Labels': {'com.docker.compose.project': 'test',
                            'com.docker.compose.service': service,
                            'com.docker.compose.project.config_files': str(compose)},
                            'Env': [key + '=test-only' for key in ['MYSQL_USER', 'MYSQL_PASSWORD',
                                'MYSQL_ROOT_PASSWORD', 'DB_MIGRATION_PASSWORD']] + ['MYSQL_DATABASE=zhijian_db']},
                        'State': {'Running': True}, 'Image': 'test-image-id', 'Mounts': [],
                    }
                    if service == 'database':
                        result['Mounts'] = [
                            {'Destination': '/var/lib/mysql', 'Type': 'volume', 'Name': 'original-db'},
                            {'Destination': '/docker-entrypoint-initdb.d/init.sh', 'Type': 'bind', 'Source': str(init)}]
                    elif service == 'backend':
                        result['Mounts'] = [{'Destination': '/app/data/uploads', 'Type': 'volume', 'Name': 'original-media'}]
                    else:
                        result['NetworkSettings'] = {'Ports': {'80/tcp': [{'HostIp': '127.0.0.1', 'HostPort': '19888'}]}}
                    return result

                def run(self, *args, **kwargs):
                    calls.append(args)
                    if args[0] == 'image':
                        return b'[{"Id":"test-image-id"}]'
                    if args[0] == 'compose' and 'config' in args:
                        if any(str(arg).endswith('data-volumes.yml') for arg in args):
                            return next((root / 'runtime/cloud-imports').glob('*/data-volumes.yml')).read_bytes()
                        return json.dumps(config).encode()
                    if args[0] == 'exec' and args[-1] in ('-u', '-g'):
                        return b'1000'
                    if args[0] == 'exec' and 'mysqldump' in args[-1]:
                        return b'CREATE TABLE test_only (id int);'
                    if '--entrypoint' in args and '/bin/tar' in args:
                        return archive.getvalue()
                    if args[0] == 'ps':
                        return b'test-container-id'
                    if args[0] == 'compose' and 'up' in args and failure_reached[0]:
                        if env.read_bytes() != original:
                            raise AssertionError('回退容器前未恢复原环境文件')
                        rollback_services.append(args[-1])
                    return b''

                def query(self, container, sql):
                    if 'SELECT version' in sql:
                        return '101'
                    if 'SELECT table_name' in sql:
                        return '\n'.join(counts)
                    if 'information_schema.tables' in sql:
                        return '0'
                    if 'storage_key' in sql:
                        return ''
                    return '1'

                def wait_healthy(self, *args, **kwargs):
                    pass

                def import_sql(self, *args, **kwargs):
                    pass

            failure_reached = [False]

            def fail_persist(path, files):
                failure_reached[0] = True
                if replace_first:
                    path.write_text('COMPOSE_FILE=wrong-new-config\n', encoding='utf-8')
                raise restore.MigrationError('模拟配置持久化失败')

            def table_counts(docker, container, tables):
                if failure_reached[0] or container == 'test-database-1' and set(tables) == set(old_counts):
                    return old_counts
                return counts

            class HealthyResponse(io.BytesIO):
                status = 200

            args = argparse.Namespace(app_dir=str(root), backup=str(root), project='test',
                                      verify_only=False, prepare_only=False)
            with contextlib.ExitStack() as stack:
                stack.enter_context(patch.object(restore.sys, 'platform', 'linux'))
                stack.enter_context(patch.object(restore.os, 'geteuid', return_value=0, create=True))
                stack.enter_context(patch.object(restore, 'Docker', FakeDocker))
                stack.enter_context(patch.object(restore, 'snapshot_info', return_value={
                    'directory': root, 'version': '101', 'counts': counts, 'files': {}}))
                stack.enter_context(patch.object(restore, 'table_counts', side_effect=table_counts))
                stack.enter_context(patch.object(restore, 'history', return_value='101\t123'))
                stack.enter_context(patch.object(restore, 'extract_uploads'))
                stack.enter_context(patch.object(restore, 'persist_compose', side_effect=fail_persist))
                stack.enter_context(patch.object(restore.urllib.request, 'urlopen',
                    side_effect=lambda *a, **kw: HealthyResponse(b'{"status":"UP"}')))
                stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
                stack.enter_context(contextlib.redirect_stderr(io.StringIO()))
                with self.assertRaisesRegex(restore.MigrationError, '模拟配置持久化失败'):
                    restore.migrate(args)
            self.assertTrue(failure_reached[0], '没有执行到配置持久化阶段')
            self.assertEqual(env.read_bytes(), original)
            self.assertEqual(rollback_services, ['database', 'backend'])
            states = list((root / 'runtime/cloud-imports').glob('*/status.json'))
            self.assertEqual(len(states), 1)
            self.assertEqual(json.loads(states[0].read_text(encoding='utf-8'))['phase'], 'rolled-back')
            self.assertFalse(any(call[:2] == ('volume', 'rm') for call in calls))


if __name__ == '__main__':
    unittest.main()
