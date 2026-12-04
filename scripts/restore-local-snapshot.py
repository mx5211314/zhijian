#!/usr/bin/env python3
"""将本机快照恢复到新卷，核对后切换初始云端，保留原卷供回退。"""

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


class MigrationError(RuntimeError):
    pass


def digest_file(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def row_count(values):
    """按 SQL 引号和转义识别元组，文本中的括号不参与计数。"""
    count, depth, quoted, escaped = 0, 0, None, False
    for char in values:
        if quoted:
            if escaped:
                escaped = False
            elif char == chr(92):
                escaped = True
            elif char == quoted:
                quoted = None
        elif char in ("'", '"', chr(96)):
            quoted = char
        elif char == '(':
            count += depth == 0
            depth += 1
        elif char == ')':
            depth -= 1
            if depth < 0:
                raise MigrationError('SQL 元组括号不匹配')
    if quoted or depth or not count:
        raise MigrationError('SQL 元组格式无法核对')
    return count


def snapshot_info(directory):
    directory = Path(directory).resolve(strict=True)
    manifest = json.loads((directory / 'manifest.json').read_text(encoding='utf-8'))
    version = str(manifest.get('flywayVersion', ''))
    if manifest.get('format') != 1 or manifest.get('database') != 'zhijian_db' or not re.fullmatch(r'[0-9]+', version):
        raise MigrationError('不是支持的本机 MySQL 快照')
    entries = manifest.get('files', [])
    if len(entries) != 2 or {entry.get('name') for entry in entries} != {'zhijian_db.sql.gz', 'uploads.tar.gz'}:
        raise MigrationError('快照文件清单不完整')
    for entry in entries:
        path = directory / entry['name']
        if path.is_symlink() or path.stat().st_size != entry['bytes'] or digest_file(path) != entry['sha256']:
            raise MigrationError('快照校验失败：' + entry['name'])
    with gzip.open(directory / 'zhijian_db.sql.gz', 'rb') as stream:
        data = stream.read(256 * 1024 * 1024 + 1)
    if len(data) > 256 * 1024 * 1024:
        raise MigrationError('快照 SQL 超过本工具支持的大小')
    sql = data.decode('utf-8')
    if re.search(r'^\s*(CREATE DATABASE|USE\s|GRANT\s|CREATE USER|SOURCE\s)', sql, re.M | re.I) or any(line.lstrip().startswith(chr(92) + '!') for line in sql.splitlines()):
        raise MigrationError('本机快照含跨数据库或账号操作，拒绝导入')
    tick = chr(96)
    tables = re.findall('^CREATE TABLE ' + tick + r'([A-Za-z0-9_]+)' + tick, sql, re.M)
    if not {'app_user', 'circle', 'post', 'media_asset', 'flyway_schema_history'} <= set(tables) or len(set(tables)) != len(tables):
        raise MigrationError('快照缺少核心表或含重复表')
    counts = dict.fromkeys(tables, 0)
    inserts = re.findall('^INSERT INTO ' + tick + r'([A-Za-z0-9_]+)' + tick + r' VALUES (.*);$', sql, re.M)
    if len(inserts) != len(re.findall(r'^INSERT INTO ', sql, re.M)):
        raise MigrationError('无法逐表核对快照中的 INSERT 格式')
    for name, values in inserts:
        if name not in counts:
            raise MigrationError('快照 INSERT 指向未声明的表')
        counts[name] += row_count(values)
    if not counts['app_user']:
        raise MigrationError('快照没有可登录的账号')
    if counts.get('account_auth_factor', 0) or counts.get('account_passkey', 0):
        raise MigrationError('快照包含高级认证凭据，需要先安排原加密密钥和 Passkey 域名迁移')
    files, seen = {}, set()
    prefix = 'backend/data/uploads'
    with tarfile.open(directory / 'uploads.tar.gz', 'r:gz') as archive:
        for member in archive:
            path = PurePosixPath(member.name)
            if path.is_absolute() or '..' in path.parts or chr(92) in member.name:
                raise MigrationError('上传归档含越界路径')
            normalized = str(path)
            if normalized in seen:
                raise MigrationError('上传归档含重复路径')
            seen.add(normalized)
            if normalized == prefix and member.isdir():
                continue
            if not normalized.startswith(prefix + '/'):
                raise MigrationError('上传归档不在约定目录内')
            relative = normalized[len(prefix) + 1:]
            if member.isdir() and relative in {'library', 'shared-items'}:
                continue
            valid = re.fullmatch(r'[A-Za-z0-9-]+[.](jpg|png)', relative) or re.fullmatch(r'library/[a-f0-9-]{36}[.]bin', relative) or re.fullmatch(r'shared-items/[A-Za-z0-9-]+[.](jpg|png)', relative)
            if not member.isfile() or not valid or member.size > 64 * 1024 * 1024:
                raise MigrationError('上传归档含链接、特殊文件或不支持的文件路径')
            with archive.extractfile(member) as source:
                digest = hashlib.sha256()
                for block in iter(lambda: source.read(1024 * 1024), b''):
                    digest.update(block)
            files[relative] = digest.hexdigest()
    return {'directory': directory, 'version': version, 'counts': counts, 'files': files}


def extract_uploads(info, destination):
    destination.mkdir(mode=0o700)
    with tarfile.open(info['directory'] / 'uploads.tar.gz', 'r:gz') as archive:
        for member in archive:
            if not member.isfile():
                continue
            relative = str(PurePosixPath(member.name))[len('backend/data/uploads/'):]
            if relative not in info['files']:
                raise MigrationError('归档在校验后发生变化')
            target = destination / relative
            target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            with archive.extractfile(member) as source, target.open('xb') as output:
                shutil.copyfileobj(source, output)
            if digest_file(target) != info['files'][relative]:
                raise MigrationError('归档解压后的文件哈希不符')


class Docker:
    def __init__(self):
        self.log = None

    def run(self, *args, input_data=None, timeout=180):
        try:
            result = subprocess.run(['docker', *args], input=input_data, capture_output=True, timeout=timeout, check=False)
        except (OSError, subprocess.TimeoutExpired) as error:
            raise MigrationError('Docker 调用失败或超时：' + args[0]) from error
        if result.returncode:
            if self.log:
                with self.log.open('ab') as output:
                    output.write(result.stderr)
            raise MigrationError('Docker 步骤失败：' + args[0] + '；详细错误仅保存在服务器私有工作目录')
        return result.stdout

    def inspect(self, name):
        return json.loads(self.run('inspect', name))[0]

    def query(self, container, sql):
        return self.run('exec', container, 'sh', '-c',
                        'MYSQL_PWD="$DB_MIGRATION_PASSWORD" exec mysql --protocol=TCP -h127.0.0.1 -uzhijian_migrate --database=zhijian_db --batch --skip-column-names -e "$1"',
                        'query', sql).decode('utf-8').strip()

    def import_sql(self, container, path):
        with gzip.open(path, 'rb') as stream:
            sql = stream.read()
        self.run('exec', '-i', container, 'sh', '-c',
                 'MYSQL_PWD="$DB_MIGRATION_PASSWORD" exec mysql --binary-mode=1 --local-infile=0 --protocol=TCP -h127.0.0.1 -uzhijian_migrate --database=zhijian_db', input_data=sql, timeout=600)

    def wait_healthy(self, container, timeout=600):
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            state = self.inspect(container)['State']
            if state.get('Health', {}).get('Status') == 'healthy':
                return
            if not state.get('Running'):
                break
            time.sleep(2)
        raise MigrationError('容器未能健康启动：' + container)


def table_counts(docker, container, tables):
    if any(not re.fullmatch(r'[A-Za-z0-9_]+', name) for name in tables):
        raise MigrationError('数据库表名不符合约定')
    tick = chr(96)
    sql = ' UNION ALL '.join("SELECT '%s',COUNT(*) FROM %s%s%s" % (name, tick, name, tick) for name in sorted(tables))
    return {name: int(count) for name, count in (line.split('\t') for line in docker.query(container, sql).splitlines())}


def history(docker, container):
    return docker.query(container, 'SELECT version,checksum FROM flyway_schema_history WHERE success=1 AND version IS NOT NULL ORDER BY installed_rank')


def volume_key(config, service, target):
    items = [volume for volume in config['services'][service]['volumes'] if volume['target'] == target]
    if len(items) != 1 or items[0]['type'] != 'volume':
        raise MigrationError('目标必须使用独立的 Docker 数据卷：' + target)
    return items[0]['source']


def private_write(path, text):
    with path.open('x', encoding='utf-8', newline='\n') as output:
        os.chmod(path, 0o600)
        output.write(text)


def persist_compose(env_path, files):
    original_stat = env_path.stat()
    text = env_path.read_text(encoding='utf-8')
    names = [str(path) for path in files]
    if any(re.search(r'[\s:$"]', name) or chr(92) in name for name in names):
        raise MigrationError('Compose 配置路径含不支持的字符')
    text = re.sub(r'^(?:export\s+)?COMPOSE_FILE=.*(?:\n|$)', '', text, flags=re.M).rstrip()
    text += '\nCOMPOSE_FILE=' + ':'.join(names) + '\n'
    descriptor, temporary = tempfile.mkstemp(prefix='.env.migrate-', dir=env_path.parent)
    try:
        with os.fdopen(descriptor, 'w', encoding='utf-8', newline='\n') as output:
            output.write(text)
            output.flush()
            os.fsync(output.fileno())
        os.chown(temporary, original_stat.st_uid, original_stat.st_gid)
        os.chmod(temporary, 0o600)
        os.replace(temporary, env_path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def migrate(args):
    info = snapshot_info(args.backup)
    print('快照校验通过：版本 %s，账号 %s，圈子 %s，记录 %s，上传文件 %s。' %
          (info['version'], info['counts']['app_user'], info['counts']['circle'], info['counts']['post'], len(info['files'])), flush=True)
    if args.verify_only:
        return
    if sys.platform != 'linux' or os.geteuid() != 0:
        raise MigrationError('迁移必须在 Linux 服务器上使用 sudo python3 执行')
    if not re.fullmatch(r'[a-z][a-z0-9-]{0,35}', args.project):
        raise MigrationError('Compose 项目名格式不支持')
    app = Path(args.app_dir).resolve(strict=True)
    env_path = app / '.env'
    if not env_path.is_file() or env_path.is_symlink():
        raise MigrationError('项目必须包含普通的 .env 文件')
    docker = Docker()
    backend_name, database_name, frontend_name = (args.project + '-' + name + '-1' for name in ('backend', 'database', 'frontend'))
    backend, database, frontend = (docker.inspect(name) for name in (backend_name, database_name, frontend_name))
    for service, item in (('backend', backend), ('database', database), ('frontend', frontend)):
        labels = item['Config'].get('Labels') or {}
        if labels.get('com.docker.compose.project') != args.project or labels.get('com.docker.compose.service') != service or not item['State']['Running']:
            raise MigrationError('容器项目、服务标签或运行状态不符')
    config_names = (backend['Config']['Labels'].get('com.docker.compose.project.config_files') or '').split(',')
    files = [Path(name).resolve(strict=True) for name in config_names if name]
    if not files or any(not path.is_relative_to(app) for path in files):
        raise MigrationError('无法核对项目目录内的原始 Compose 配置')
    base = ['compose', '--env-file', str(env_path), '-p', args.project]
    for path in files:
        base += ['-f', str(path)]
    config = json.loads(docker.run(*base, 'config', '--format', 'json'))
    db_key = volume_key(config, 'database', '/var/lib/mysql')
    media_key = volume_key(config, 'backend', '/app/data/uploads')
    old_volumes = {}
    for key, item, target in ((db_key, database, '/var/lib/mysql'), (media_key, backend, '/app/data/uploads')):
        mounts = [mount for mount in item['Mounts'] if mount['Destination'] == target]
        if len(mounts) != 1 or mounts[0]['Type'] != 'volume' or mounts[0]['Name'] != config['volumes'][key]['name']:
            raise MigrationError('原始配置与实际数据卷不一致')
        old_volumes[key] = mounts[0]['Name']
    for service, item in (('database', database), ('backend', backend)):
        declared = config['services'][service]['image']
        if json.loads(docker.run('image', 'inspect', declared))[0]['Id'] != item['Image']:
            raise MigrationError('当前镜像标签已变化，请先核对运行版本')
    old_counts = table_counts(docker, database_name, ['app_user', 'circle', 'post'])
    if old_counts['app_user'] > 1 or old_counts['circle'] or old_counts['post']:
        raise MigrationError('云端已有业务内容，本工具不合并或覆盖，请另行安排数据迁移')
    current_version = docker.query(database_name, 'SELECT version FROM flyway_schema_history WHERE success=1 ORDER BY installed_rank DESC LIMIT 1')
    if current_version != info['version']:
        raise MigrationError('云端数据库版本与快照不一致')
    ports = frontend['NetworkSettings']['Ports'].get('80/tcp') or []
    if len(ports) != 1 or ports[0]['HostIp'] != '127.0.0.1':
        raise MigrationError('无法确定仅本机可访问的站点健康检查端口')
    health_url = 'http://127.0.0.1:' + ports[0]['HostPort'] + '/api/health/ready'
    uid = docker.run('exec', backend_name, 'id', '-u').decode().strip()
    gid = docker.run('exec', backend_name, 'id', '-g').decode().strip()
    if not uid.isdigit() or not gid.isdigit():
        raise MigrationError('无法确定后端文件权限')
    init_mounts = [mount for mount in database['Mounts'] if mount['Destination'].startswith('/docker-entrypoint-initdb.d/') and mount['Type'] == 'bind']
    if not init_mounts or any(not Path(mount['Source']).is_file() for mount in init_mounts):
        raise MigrationError('数据库缺少原始项目账号初始化脚本')
    identity = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + os.urandom(3).hex()
    work_root = app / 'runtime' / 'cloud-imports'
    work_root.mkdir(parents=True, exist_ok=True, mode=0o700)
    work = work_root / identity
    work.mkdir(mode=0o700)
    docker.log = work / 'docker-errors.log'
    shutil.copy2(env_path, work / 'server.env.before')
    os.chmod(work / 'server.env.before', 0o600)
    stage = 'between-restore-db-' + identity.lower()
    new_volumes = {db_key: 'between-import-mysql-' + identity.lower(), media_key: 'between-import-media-' + identity.lower()}
    override = work / 'data-volumes.yml'
    private_write(override, json.dumps({'volumes': {key: {'external': True, 'name': value} for key, value in new_volumes.items()}}, indent=2) + '\n')
    switched = [*base, '-f', str(override)]
    switch_config = json.loads(docker.run(*switched, 'config', '--format', 'json'))
    if any(switch_config['volumes'][key]['name'] != name for key, name in new_volumes.items()):
        raise MigrationError('附加配置没有准确切换到新数据卷')
    state = {'source': str(info['directory']), 'schemaVersion': info['version'], 'project': args.project,
             'oldVolumes': old_volumes, 'newVolumes': new_volumes, 'originalComposeFiles': [str(path) for path in files], 'phase': 'checked'}

    def save(phase):
        state['phase'] = phase
        (work / 'status.json').write_text(json.dumps(state, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    def ready():
        docker.wait_healthy(backend_name)
        docker.run('restart', frontend_name)
        deadline = time.monotonic() + 90
        while time.monotonic() < deadline:
            try:
                with urllib.request.urlopen(health_url, timeout=5) as response:
                    if response.status == 200 and json.load(response).get('status') == 'UP':
                        return
            except (OSError, ValueError):
                pass
            time.sleep(2)
        raise MigrationError('通过前端访问的健康检查未通过')

    def stop_if_exists(name):
        found = docker.run('ps', '-a', '--filter', 'name=^/' + name + '$', '--format', '{{.ID}}').strip()
        if found:
            docker.run('stop', '--time', '45', name)

    stopped, stage_created, cutover, persisted = False, False, False, False
    try:
        save('backing-up')
        print('正在保存云端现状，网站进入短暂维护。', flush=True)
        stopped = True
        docker.run('stop', '--time', '45', backend_name)
        frozen_counts = table_counts(docker, database_name, ['app_user', 'circle', 'post'])
        if frozen_counts != old_counts:
            raise MigrationError('检查后云端数据已变化，请重新核对再迁移')
        old_history = history(docker, database_name)
        dump = docker.run('exec', database_name, 'sh', '-c',
                          'MYSQL_PWD="$DB_MIGRATION_PASSWORD" exec mysqldump -uzhijian_migrate --single-transaction --no-tablespaces --set-gtid-purged=OFF --skip-add-locks --skip-lock-tables --databases zhijian_db')
        if b'CREATE TABLE' not in dump:
            raise MigrationError('云端数据库备份缺少表定义')
        with gzip.open(work / 'cloud-database.sql.gz', 'xb') as output:
            output.write(dump)
        media = docker.run('run', '--rm', '--network', 'none', '--user', '0', '--volumes-from', backend_name + ':ro',
                           '--entrypoint', '/bin/tar', backend['Image'], '-C', '/app/data/uploads', '-czf', '-', '.')
        (work / 'cloud-media.tar.gz').write_bytes(media)
        with tarfile.open(work / 'cloud-media.tar.gz', 'r:gz') as archive:
            archive.getmembers()
        backup_files = [{'name': name, 'sha256': digest_file(work / name), 'bytes': (work / name).stat().st_size}
                        for name in ('cloud-database.sql.gz', 'cloud-media.tar.gz')]
        private_write(work / 'cloud-backup.json', json.dumps({'schemaVersion': current_version, 'counts': old_counts, 'files': backup_files}, indent=2) + '\n')
        save('cloud-backup-complete')
        print('云端备份完成；开始恢复到新数据库卷和上传卷。', flush=True)
        for name in new_volumes.values():
            docker.run('volume', 'create', '--label', 'between.import=' + identity, name)
        db_env = dict(line.split('=', 1) for line in database['Config']['Env'] if '=' in line)
        required = ['MYSQL_DATABASE', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_ROOT_PASSWORD', 'DB_MIGRATION_PASSWORD']
        if any(not db_env.get(name) for name in required) or db_env['MYSQL_DATABASE'] != 'zhijian_db':
            raise MigrationError('原数据库初始化环境不完整')
        private_write(work / 'database-private.env', '\n'.join(name + '=' + db_env[name] for name in required) + '\nTZ=UTC\n')
        start = ['run', '-d', '--name', stage, '--network', 'none', '--env-file', str(work / 'database-private.env'),
                 '--mount', 'type=volume,src=' + new_volumes[db_key] + ',dst=/var/lib/mysql,volume-nocopy',
                 '--health-cmd', 'mysqladmin ping -h 127.0.0.1 --silent', '--health-interval', '3s', '--health-timeout', '3s', '--health-retries', '60']
        init_directory = work / 'mysql-init'
        init_directory.mkdir(mode=0o700)
        for index, mount in enumerate(init_mounts):
            # MySQL 会 source 无执行权限的 .sh；独立执行可避免脚本的 set -u 污染其入口。
            copied = init_directory / (str(index) + '-' + Path(mount['Source']).name)
            shutil.copyfile(mount['Source'], copied)
            os.chmod(copied, 0o755 if copied.suffix == '.sh' else 0o644)
            start += ['--mount', 'type=bind,src=' + str(copied) + ',dst=' + mount['Destination'] + ',readonly']
        docker.run(*start, database['Image'])
        stage_created = True
        docker.wait_healthy(stage)
        deadline = time.monotonic() + 90
        while True:
            try:
                if docker.query(stage, 'SELECT 1') == '1':
                    break
            except MigrationError:
                pass
            if time.monotonic() >= deadline:
                raise MigrationError('新数据库迁移账号未就绪')
            time.sleep(2)
        if docker.query(stage, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='zhijian_db'") != '0':
            raise MigrationError('新卷内的数据库不为空')
        docker.import_sql(stage, info['directory'] / 'zhijian_db.sql.gz')
        if history(docker, stage) != old_history:
            raise MigrationError('快照迁移历史与云端代码版本不一致')
        actual_tables = set(docker.query(stage, "SELECT table_name FROM information_schema.tables WHERE table_schema='zhijian_db'").splitlines())
        if actual_tables != set(info['counts']) or table_counts(docker, stage, actual_tables) != info['counts']:
            raise MigrationError('恢复后数据库表或逐表行数与快照不符')
        source = work / 'uploads'
        extract_uploads(info, source)
        docker.run('run', '--rm', '--network', 'none', '--user', '0',
                   '--mount', 'type=bind,src=' + str(source) + ',dst=/source,readonly',
                   '--mount', 'type=volume,src=' + new_volumes[media_key] + ',dst=/restore,volume-nocopy',
                   '--entrypoint', '/bin/sh', backend['Image'], '-c',
                   'set -eu; test -z "$(find /restore -mindepth 1 -print -quit)"; cp -a /source/. /restore/; chown -R "$1:$2" /restore; find /restore -type d -exec chmod 750 {} +; find /restore -type f -exec chmod 640 {} +', 'restore', uid, gid)
        hashes = docker.run('run', '--rm', '--network', 'none', '--user', '0',
                            '--mount', 'type=volume,src=' + new_volumes[media_key] + ',dst=/restore,readonly,volume-nocopy',
                            '--entrypoint', '/bin/sh', backend['Image'], '-c',
                            'cd /restore; find . -type f -exec sha256sum {} +').decode('utf-8')
        actual_files = {name.strip().removeprefix('./'): value for value, name in (line.split(' ', 1) for line in hashes.splitlines())}
        if actual_files != info['files']:
            raise MigrationError('恢复后的上传文件或哈希与快照不符')
        for table, prefix in [('media_asset', ''), ('circle_file_version', 'library/'), ('shared_item_photo', 'shared-items/')]:
            if table in info['counts']:
                keys = docker.query(stage, 'SELECT DISTINCT storage_key FROM ' + table).splitlines()
                if any(prefix + key not in info['files'] for key in keys):
                    raise MigrationError('快照缺少数据库引用的上传文件：' + table)
        docker.run('stop', '--time', '45', stage)
        docker.run('rm', stage)
        stage_created = False
        save('prepared-and-verified')
        print('新卷校验完成：逐表行数、迁移历史、上传文件哈希及媒体引用全部一致。', flush=True)
        if args.prepare_only:
            docker.run('start', backend_name)
            ready()
            stopped = False
            print('只恢复模式完成，原网站继续使用原卷。工作目录：' + str(work), flush=True)
            return
        cutover = True
        save('switching')
        print('正在将原网站切换到已校验的新卷。', flush=True)
        docker.run(*switched, 'up', '-d', '--no-build', '--no-deps', '--force-recreate', 'database')
        docker.wait_healthy(database_name)
        docker.run(*switched, 'up', '-d', '--no-build', '--no-deps', '--force-recreate', 'backend')
        ready()
        stable = ['app_user', 'circle', 'post', 'media_asset', 'circle_file_version', 'shared_item_photo']
        if table_counts(docker, database_name, stable) != {name: info['counts'][name] for name in stable}:
            raise MigrationError('启动后核心数据数量发生非预期变化')
        persisted = True
        persist_compose(env_path, [*files, override])
        save('complete')
        stopped = False
        print('迁移完成，站点健康检查通过。请使用本机原账号密码重新登录。', flush=True)
        print('账号 %s，圈子 %s，记录 %s，上传文件 %s。' %
              (info['counts']['app_user'], info['counts']['circle'], info['counts']['post'], len(info['files'])), flush=True)
        print('原数据卷已保留，云端备份和状态目录：' + str(work), flush=True)
    except BaseException:
        print('迁移中断，正在恢复原网站。', file=sys.stderr, flush=True)
        if stage_created:
            try:
                stop_if_exists(stage)
            except BaseException:
                print('临时数据库停止失败，继续尝试恢复原站点。', file=sys.stderr, flush=True)
        try:
            if persisted:
                shutil.copy2(work / 'server.env.before', env_path)
            if cutover:
                stop_if_exists(backend_name)
                docker.run(*base, 'up', '-d', '--no-build', '--no-deps', '--force-recreate', 'database')
                docker.wait_healthy(database_name)
                docker.run(*base, 'up', '-d', '--no-build', '--no-deps', '--force-recreate', 'backend')
            elif stopped:
                docker.run('start', backend_name)
            if stopped:
                ready()
            save('rolled-back')
            print('已恢复原网站，原业务数据仍在原卷中。排查目录：' + str(work), file=sys.stderr, flush=True)
        except BaseException:
            save('recovery-needs-attention')
            print('自动回退未完成，请保留所有卷并查看私有状态目录：' + str(work), file=sys.stderr, flush=True)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app-dir', default=str(Path.home() / 'between/app'))
    parser.add_argument('--backup', required=True)
    parser.add_argument('--project', default='app')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--verify-only', action='store_true')
    mode.add_argument('--prepare-only', action='store_true')
    args = parser.parse_args()
    try:
        migrate(args)
    except (MigrationError, OSError, ValueError, tarfile.TarError, KeyError) as error:
        print('未完成迁移：' + (str(error) if isinstance(error, MigrationError) else type(error).__name__), file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print('操作已中断；请根据上方回退结果判断原网站状态。', file=sys.stderr)
        return 130
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
