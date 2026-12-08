"""在无 Docker 套接字的 Linux 容器中核对真实目录权限和前端更新回退。"""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
IMAGE = os.environ.get('CLARITY_TEST_IMAGE', 'zhijian-api:local')

CHECK = r'''#!/usr/bin/env bash
set -Eeuo pipefail
suite=$(mktemp -d /tmp/clarity-permissions.XXXXXX)
chmod 755 "$suite"
mkdir "$suite/bin"
cat > "$suite/bin/docker" <<'MOCK'
#!/usr/bin/env bash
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
        if [[ "$MOCK_FAILURE" == switch && ! -e "$PWD/switch-failed" ]]; then
          touch "$PWD/switch-failed"
          exit 42
        fi;;
      *' exec -T frontend nginx -t '*) printf 'nginx configuration is successful\n';;
      *' exec -T frontend sh -ec '*)
        if [[ "$MOCK_FAILURE" == images && ! -e "$PWD/images-failed" ]]; then
          touch "$PWD/images-failed"
          exit 43
        fi;;
      *' ps -a '*) printf 'frontend running; backend healthy; database healthy\n';;
      *) exit 97;;
    esac;;
  *) exit 98;;
esac
MOCK
cat > "$suite/bin/sudo" <<'MOCK'
#!/usr/bin/env bash
set -eu
printf 'sudo %s\n' "$*" >> "$MOCK_LOG"
if (( EUID == 0 )); then exec "$@"; fi
[[ "$1" == bash && "$2" == -- && "$4" == --permission-probe ]]
exit 77
MOCK
chmod 755 "$suite/bin/docker" "$suite/bin/sudo"
export PATH="$suite/bin:$PATH"

for scenario in none build switch images checksum escalation; do
  app="$suite/$scenario"
  mkdir -p "$app/frontend/src" "$app/docs" "$app/scripts" "$app/runtime" "$app/payload/frontend/src" "$app/payload/docs" "$app/payload/scripts"
  printf 'original\n' > "$app/frontend/src/App.vue"
  printf 'old-announcement\n' > "$app/docs/announcement-history.json"
  printf 'old-build\n' > "$app/scripts/build-frontend.mjs"
  printf 'old-release\n' > "$app/scripts/frontend-release.mjs"
  printf 'old-packager\n' > "$app/scripts/package-frontend-navigation.mjs"
  printf 'private-runtime\n' > "$app/runtime/private-state"
  chmod 700 "$app/runtime"
  chmod 600 "$app/frontend/src/App.vue" "$app/runtime/private-state"
  for name in compose.yml compose.frontend-build.yml compose.operations-volume.yml .env; do
    printf 'original-config\n' > "$app/$name"
  done
  printf 'new\n' > "$app/payload/frontend/src/App.vue"
  printf 'new-announcement\n' > "$app/payload/docs/announcement-history.json"
  printf 'new-build\n' > "$app/payload/scripts/build-frontend.mjs"
  printf 'new-release\n' > "$app/payload/scripts/frontend-release.mjs"
  printf 'new-packager\n' > "$app/payload/scripts/package-frontend-navigation.mjs"
  cp /checks/update-frontend-clarity.sh "$app/update-frontend-clarity.sh"
  cd "$app"
  tar -czf frontend-desktop-clarity-20261205.tar.gz -C payload frontend/src/App.vue docs/announcement-history.json scripts/build-frontend.mjs scripts/frontend-release.mjs scripts/package-frontend-navigation.mjs
  sha256sum frontend-desktop-clarity-20261205.tar.gz > frontend-desktop-clarity-20261205.sha256
  export MOCK_LOG="$suite/$scenario-docker.log" MOCK_FAILURE="$scenario"
  touch "$MOCK_LOG"
  chmod 666 "$MOCK_LOG"
  # 先确认普通用户确实不能在本次复现的目录里创建备份。
  if runuser -u nobody -- mktemp -d "$app/runtime/probe.XXXXXX" > "$suite/probe.log" 2>&1; then
    printf '权限复现失败：普通用户意外拥有写权限。\n' >&2
    exit 91
  fi
  if [[ "$scenario" == checksum ]]; then printf corrupt >> frontend-desktop-clarity-20261205.tar.gz; fi
  status=0
  if [[ "$scenario" == escalation ]]; then
    runuser -u nobody -- bash "$app/update-frontend-clarity.sh" --permission-probe > "$suite/$scenario.log" 2>&1 || status=$?
  else
    bash "$app/update-frontend-clarity.sh" > "$suite/$scenario.log" 2>&1 || status=$?
  fi
  case "$scenario" in
    none) expected=0; expected_switches=1;;
    build) expected=41; expected_switches=0;;
    switch) expected=42; expected_switches=2;;
    images) expected=43; expected_switches=2;;
    checksum) expected=1; expected_switches=0;;
    escalation) expected=77; expected_switches=0;;
  esac
  if [[ "$status" != "$expected" ]]; then cat "$suite/$scenario.log"; exit 92; fi
  switches=0
  while IFS= read -r command; do
    if [[ "$command" == 'docker compose '* ]]; then
      [[ "$command" == *'-p app -f compose.yml -f compose.frontend-build.yml -f compose.operations-volume.yml '* ]]
      [[ " $command " != *' backend '* && " $command " != *' database '* && " $command " != *' down '* && " $command " != *' stop '* ]]
      if [[ "$command" == *' up -d '* ]]; then
        [[ "$command" == *'--no-deps --no-build --pull never --wait --wait-timeout 180 frontend' ]]
        switches=$((switches + 1))
      fi
    fi
  done < "$MOCK_LOG"
  [[ "$switches" == "$expected_switches" ]]
  if [[ "$scenario" == none ]]; then
    [[ "$(cat frontend/src/App.vue)" == new ]]
    [[ "$(cat scripts/package-frontend-navigation.mjs)" == new-packager ]]
  else
    [[ "$(cat frontend/src/App.vue)" == original ]]
    [[ "$(cat scripts/package-frontend-navigation.mjs)" == old-packager ]]
  fi
  if [[ "$scenario" == none || "$scenario" == build || "$scenario" == switch || "$scenario" == images ]]; then
    backups=("$app/runtime"/frontend-desktop-clarity-20261205.*)
    [[ "$(stat -c '%u:%g:%a' "${backups[0]}")" == 0:0:700 ]]
    [[ "$(tar -xOzf "${backups[0]}/source.tar.gz" frontend/src/App.vue)" == original ]]
  fi
  if [[ "$scenario" == escalation ]]; then
    [[ "$(cat "$MOCK_LOG")" == "sudo bash -- $app/update-frontend-clarity.sh --permission-probe" ]]
  fi
  if [[ "$scenario" == checksum ]]; then [[ ! -s "$MOCK_LOG" ]]; fi
  [[ "$(stat -c '%u:%g:%a' runtime)" == 0:0:700 ]]
  [[ "$(cat runtime/private-state)" == private-runtime ]]
  for name in compose.yml compose.frontend-build.yml compose.operations-volume.yml .env; do
    [[ "$(cat "$name")" == original-config ]]
  done
  printf 'PASS %s\n' "$scenario"
done

# 新交付包名沿用同一备份、校验和回退流程。
cd "$suite/none"
export MOCK_FAILURE=none
for package_name in frontend-image-profile-fix-20261207 frontend-reading-polish-20261207; do
  cp frontend-desktop-clarity-20261205.tar.gz "$package_name.tar.gz"
  sha256sum "$package_name.tar.gz" > "$package_name.sha256"
  bash update-frontend-clarity.sh "$package_name" > "$suite/$package_name.log" 2>&1
  [[ "$(cat frontend/src/App.vue)" == new ]]
  backups=("$PWD/runtime/$package_name."*)
  [[ "$(stat -c '%a' "${backups[0]}")" == 700 ]]
  printf 'PASS %s\n' "$package_name"
done
'''


class FrontendClarityPermissions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not shutil.which('docker'):
            raise unittest.SkipTest('需要本地 Docker 和含 Bash、runuser 的 Linux 镜像')
        result = subprocess.run(['docker', 'image', 'inspect', IMAGE], capture_output=True, timeout=20)
        if result.returncode:
            raise unittest.SkipTest('本地没有权限测试镜像：' + IMAGE)

    def test_root_owned_runtime_and_recovery(self):
        with tempfile.TemporaryDirectory(prefix='clarity-permission-') as temporary:
            source = Path(temporary)
            shutil.copyfile(ROOT / 'scripts/update-frontend-clarity.sh', source / 'update-frontend-clarity.sh')
            (source / 'check.sh').write_text(CHECK, encoding='utf-8', newline='\n')
            result = subprocess.run([
                'docker', 'run', '--rm', '--network', 'none', '--user', '0:0',
                '--mount', 'type=bind,source=' + str(source) + ',target=/checks,readonly',
                '--entrypoint', '/bin/bash', IMAGE, '/checks/check.sh',
            ], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=45)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertEqual(result.stdout.splitlines(), [
                'PASS none', 'PASS build', 'PASS switch', 'PASS images', 'PASS checksum', 'PASS escalation',
                'PASS frontend-image-profile-fix-20261207', 'PASS frontend-reading-polish-20261207',
            ])


if __name__ == '__main__':
    unittest.main()
