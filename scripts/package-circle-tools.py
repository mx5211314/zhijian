"""根据已上传的 692 项源码快照打包圈子工具差异，不重发上一批功能。"""
import argparse
import difflib
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import tarfile

ROOT = Path(__file__).resolve().parents[1]
NAME = 'frontend-circle-tools-20261207'
DEFAULT_BASELINE = 'runtime/frontend-reading-polish-20261207/payload-1ebf9573-c43b-4a4a-8fbd-920fb9cf9059'
DEFAULT_PREVIOUS = 'runtime/interaction-review2-20261207/issued-18-files'
DEFAULT_RECENT = 'runtime/interaction-review3-20261207/issued-22-files'
spec = importlib.util.spec_from_file_location('circle_delta', ROOT / 'scripts/circle-tools-delta.py')
delta = importlib.util.module_from_spec(spec)
spec.loader.exec_module(delta)


def pack(baseline, output, previous=None):
    if len([path for path in baseline.rglob('*') if path.is_file()]) != 692:
        raise ValueError('请使用此前上传的 692 项源码快照作为增量基线')
    output.mkdir(parents=True, exist_ok=True)
    manifest = {'package': NAME, 'baseline': 'frontend-reading-polish-20261207 / 692 files', 'files': []}
    archive_entries = {}
    if previous is None:
        candidate = ROOT / DEFAULT_PREVIOUS
        previous = candidate if (candidate / 'manifest.json').is_file() else None
    versions = [('previous', previous, 18)]
    recent = ROOT / DEFAULT_RECENT
    if (recent / 'manifest.json').is_file():
        versions.append(('recent', recent, 22))
    issued = {}
    for version, snapshot, count in versions:
        if snapshot is None:
            continue
        previous_manifest = json.loads((snapshot / 'manifest.json').read_text(encoding='utf-8'))
        rows = previous_manifest['files']
        if (previous_manifest.get('package') != NAME or len(rows) != count
                or len({row['path'] for row in rows}) != count):
            raise ValueError('此前交付快照不是已验证的 ' + str(count) + ' 文件版本')
        for row in previous_manifest['files']:
            if row['path'] not in delta.TARGETS:
                raise ValueError('此前交付快照包含未知路径')
            content = delta.canonical((snapshot / row['path']).read_bytes())
            if delta.digest(content) != row['after']:
                raise ValueError('此前交付快照校验失败：' + row['path'])
            issued.setdefault(row['path'], []).append((version, content))
    for name in sorted(delta.TARGETS):
        current = delta.canonical((ROOT / name).read_bytes())
        source = baseline / name
        original = delta.canonical(source.read_bytes()) if source.is_file() else None
        if original == current:
            raise ValueError('增量清单包含未变化文件：' + name)
        entry = {'path': name, 'before': delta.digest(original) if original is not None else None, 'after': delta.digest(current)}
        manifest['files'].append(entry)
        if original is None:
            archive_entries['added/' + name] = current
        else:
            patch = ''.join(difflib.unified_diff(original.decode('utf-8').splitlines(keepends=True), current.decode('utf-8').splitlines(keepends=True), fromfile='a/' + name, tofile='b/' + name)).encode('utf-8')
            if delta.patch_lines(original, patch) != current:
                raise ValueError('差异还原校验失败：' + name)
            archive_entries['patches/' + name + '.patch'] = patch
        known = {entry['before'], entry['after']}
        for version, earlier in issued.get(name, []):
            earlier_hash = delta.digest(earlier)
            if earlier_hash in known:
                continue
            previous_patch = ''.join(difflib.unified_diff(earlier.decode('utf-8').splitlines(keepends=True), current.decode('utf-8').splitlines(keepends=True), fromfile='a/' + name, tofile='b/' + name)).encode('utf-8')
            if delta.patch_lines(earlier, previous_patch) != current:
                raise ValueError('此前版本差异还原校验失败：' + name)
            entry[version] = {'before': earlier_hash}
            archive_entries[version + '/' + name + '.patch'] = previous_patch
            known.add(earlier_hash)
    archive_entries['manifest.json'] = (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode('utf-8')
    archive_entries['apply-delta.py'] = delta.canonical((ROOT / 'scripts/circle-tools-delta.py').read_bytes())
    archive_path = output / (NAME + '.tar.gz')
    with tarfile.open(archive_path, 'w:gz') as archive:
        for name, data in sorted(archive_entries.items()):
            item = tarfile.TarInfo(name)
            item.size, item.mode, item.mtime = len(data), 0o644, 0
            archive.addfile(item, io.BytesIO(data))
    sha256 = hashlib.sha256(archive_path.read_bytes()).hexdigest()
    (output / (NAME + '.sha256')).write_text(sha256 + '  ' + archive_path.name + '\n', encoding='utf-8', newline='\n')
    (output / 'update-circle-tools.sh').write_bytes(delta.canonical((ROOT / 'scripts/update-circle-tools.sh').read_bytes()))
    (output / 'README.md').write_bytes(delta.canonical((ROOT / 'docs/CIRCLE-TOOLS-20261207.md').read_bytes()))
    result = {'filename': archive_path.name, 'sha256': sha256, 'bytes': archive_path.stat().st_size, 'sourceFiles': len(manifest['files']), 'archiveFiles': len(archive_entries), 'files': manifest['files']}
    (output / 'package-result.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({key: value for key, value in result.items() if key != 'files'}, ensure_ascii=False))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline', default=DEFAULT_BASELINE)
    parser.add_argument('--output', default='runtime/' + NAME)
    parser.add_argument('--previous', help='此前已交付的 18 文件快照目录')
    options = parser.parse_args()
    pack((ROOT / options.baseline).resolve(), (ROOT / options.output).resolve(), (ROOT / options.previous).resolve() if options.previous else None)
