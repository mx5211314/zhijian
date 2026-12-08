"""只对已校验的前一批前端源码应用圈子工具差异，并支持文件级回退。"""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import sys
import tarfile

TARGETS = {
    'frontend/src/components/CircleTools.vue',
    'frontend/src/components/ComposerModal.vue',
    'frontend/src/components/PhotoOrganizer.vue',
    'frontend/src/components/PhotoLightEdit.vue',
    'frontend/src/components/SmartOrganization.vue',
    'frontend/src/composables/use-local-writing.ts',
    'frontend/src/composables/use-composer-viewport.ts',
    'frontend/src/components/MentionPicker.vue',
    'frontend/src/components/MemoryTemplatePicker.vue',
    'frontend/src/components/ActivityDetailModal.vue',
    'frontend/src/components/BaseModal.vue',
    'frontend/src/components/ToolDisclosure.vue',
    'frontend/src/components/ContentSearchFilters.vue',
    'frontend/src/components/AppUtilities.vue',
    'frontend/src/views/CircleView.vue',
    'frontend/src/views/ProfileView.vue',
    'frontend/src/views/FeedView.vue',
    'frontend/src/views/MessagesView.vue',
    'frontend/src/style.css',
    'frontend/src/styles/interaction-polish.css',
    'frontend/src/styles/lightweight-experience.css',
    'docs/CIRCLE-TOOLS-20261207.md',
}


def canonical(data):
    return data.replace(b'\r\n', b'\n')


def digest(data):
    return hashlib.sha256(canonical(data)).hexdigest()


def safe_target(root, name):
    relative = PurePosixPath(name)
    if name not in TARGETS or relative.is_absolute() or '..' in relative.parts:
        raise ValueError('增量包包含未授权路径：' + name)
    path = root.joinpath(*relative.parts)
    if path.is_symlink() or any(parent.is_symlink() for parent in path.parents if parent != root.parent):
        raise ValueError('目标路径不接受符号链接：' + name)
    if not path.resolve().is_relative_to(root.resolve()):
        raise ValueError('目标超出项目目录：' + name)
    return path


def patch_lines(original, patch):
    source = original.decode('utf-8').splitlines(keepends=True)
    lines = patch.decode('utf-8').splitlines(keepends=True)
    if len(lines) < 3 or not lines[0].startswith('--- ') or not lines[1].startswith('+++ '):
        raise ValueError('差异文件格式不正确')
    output, cursor, offset = [], 0, 2
    while offset < len(lines):
        match = re.fullmatch(r'@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@[^\n]*\n?', lines[offset])
        if not match:
            raise ValueError('差异片段头格式不正确')
        start = int(match[1]) - (1 if int(match[1]) else 0)
        old_count = int(match[2]) if match[2] else 1
        new_count = int(match[4]) if match[4] else 1
        if start < cursor or start > len(source):
            raise ValueError('差异片段位置不正确')
        output.extend(source[cursor:start])
        cursor, removed, added = start, 0, 0
        offset += 1
        while offset < len(lines) and not lines[offset].startswith('@@ '):
            line = lines[offset]
            if line[0] in ' -':
                if cursor >= len(source) or source[cursor] != line[1:]:
                    raise ValueError('差异上下文与原文件不一致')
                cursor += 1
                removed += 1
            if line[0] in ' +':
                output.append(line[1:])
                added += 1
            if line[0] not in ' +-':
                raise ValueError('差异片段内容不正确')
            offset += 1
        if (removed, added) != (old_count, new_count):
            raise ValueError('差异片段行数不正确')
    output.extend(source[cursor:])
    return ''.join(output).encode('utf-8')


def load_changes(root, payload):
    manifest = json.loads((payload / 'manifest.json').read_text(encoding='utf-8'))
    if manifest.get('package') != 'frontend-circle-tools-20261207':
        raise ValueError('增量包名称不匹配')
    entries = manifest['files']
    if {entry['path'] for entry in entries} != TARGETS or len(entries) != len(TARGETS):
        raise ValueError('增量文件清单不匹配')
    changes = []
    for entry in entries:
        path = safe_target(root, entry['path'])
        current = canonical(path.read_bytes()) if path.is_file() else None
        if current is not None and digest(current) == entry['after']:
            continue
        if current is not None and digest(current) == entry.get('previous', {}).get('before'):
            result = patch_lines(current, (payload / 'previous' / (entry['path'] + '.patch')).read_bytes())
        elif current is not None and digest(current) == entry.get('recent', {}).get('before'):
            result = patch_lines(current, (payload / 'recent' / (entry['path'] + '.patch')).read_bytes())
        elif entry['before'] is None:
            if current is not None:
                raise ValueError('本轮新增文件已经存在且内容不同：' + entry['path'])
            result = (payload / 'added' / entry['path']).read_bytes()
        else:
            if current is None:
                raise ValueError('服务器尚未应用上一批更新，或文件已有其他改动：' + entry['path'])
            current_hash = digest(current)
            if current_hash == entry['before']:
                patch = payload / 'patches' / (entry['path'] + '.patch')
            else:
                raise ValueError('服务器尚未应用上一批更新，或文件已有其他改动：' + entry['path'])
            result = patch_lines(current, patch.read_bytes())
        if digest(result) != entry['after']:
            raise ValueError('增量结果校验不匹配：' + entry['path'])
        changes.append((entry['path'], path, result))
    return changes


def apply(root, payload, backup):
    changes = load_changes(root, payload)
    records = []
    for name, path, _ in changes:
        existed = path.is_file()
        records.append({'path': name, 'existed': existed})
        if existed:
            target = backup / 'sources' / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, target)
    (backup / 'changed.json').write_text(json.dumps(records, ensure_ascii=False), encoding='utf-8')
    for _, path, data in changes:
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_name(path.name + '.circle-tools-tmp')
        try:
            temporary.write_bytes(data)
            temporary.chmod(path.stat().st_mode if path.exists() else 0o644)
            os.replace(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)
    print('已应用本轮差异：' + str(len(changes)) + ' 个文件')


def restore(root, backup):
    journal = backup / 'changed.json'
    if not journal.is_file():
        return
    for record in json.loads(journal.read_text(encoding='utf-8')):
        path = safe_target(root, record['path'])
        if record['existed']:
            shutil.copy2(backup / 'sources' / record['path'], path)
        else:
            path.unlink(missing_ok=True)
    print('本轮修改和新增文件已回退')


def unpack(archive_path, destination):
    with tarfile.open(archive_path, 'r:gz') as archive:
        members = archive.getmembers()
        names = [item.name for item in members]
        if len(names) != len(set(names)) or sum(item.size for item in members) > 2 * 1024 * 1024:
            raise ValueError('增量归档内容异常')
        allowed = {'manifest.json', 'apply-delta.py'}
        allowed.update('added/' + name for name in TARGETS)
        allowed.update('patches/' + name + '.patch' for name in TARGETS)
        allowed.update('previous/' + name + '.patch' for name in TARGETS)
        allowed.update('recent/' + name + '.patch' for name in TARGETS)
        for item in members:
            if not item.isfile() or item.name not in allowed:
                raise ValueError('增量归档文件不正确：' + item.name)
            target = destination / item.name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(archive.extractfile(item).read())


def main():
    command, *arguments = sys.argv[1:]
    if command == 'unpack':
        unpack(Path(arguments[0]), Path(arguments[1]))
    elif command == 'check':
        changes = load_changes(Path(arguments[0]), Path(arguments[1]))
        print('上一批源码检查通过；待更新文件：' + str(len(changes)))
    elif command == 'apply':
        apply(*(Path(value) for value in arguments))
    elif command == 'restore':
        restore(*(Path(value) for value in arguments))
    else:
        raise ValueError('不支持的操作：' + command)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, KeyError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
