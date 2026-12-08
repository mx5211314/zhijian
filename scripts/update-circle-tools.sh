#!/usr/bin/env bash
# 仅应用圈子工具增量；上一批阅读与图片更新须先完成。
set -Eeuo pipefail
umask 077
if (( EUID != 0 )); then exec sudo bash -- "${BASH_SOURCE[0]}" "$@"; fi
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
package_name=frontend-circle-tools-20261207
package=$package_name.tar.gz
checksum=$package_name.sha256
compose=(docker compose -p app -f compose.yml -f compose.frontend-build.yml -f compose.operations-volume.yml)
for input in "$package" "$checksum" compose.yml compose.frontend-build.yml compose.operations-volume.yml; do
  [[ -f "$input" ]] || { printf '缺少 %s，请把本轮三个文件放在 ~/between/app。\n' "$input" >&2; exit 1; }
done
command -v python3 >/dev/null || { printf '增量校验需要服务器 Python 3。\n' >&2; exit 1; }
# 精确检查本轮归档，防止校验文件意外指向其他同名更新。
read -r expected_hash expected_name extra < "$checksum"
[[ "$expected_hash" =~ ^[a-f0-9]{64}$ && "$expected_name" == "$package" && -z "${extra:-}" ]] || { printf '校验文件格式不正确。\n' >&2; exit 1; }
actual_hash=$(sha256sum "$package")
[[ "${actual_hash%% *}" == "$expected_hash" ]] || { printf '增量包校验失败。\n' >&2; exit 1; }
mkdir -p runtime
backup=$(mktemp -d "$PWD/runtime/$package_name.XXXXXX")
payload=$backup/payload
mkdir "$payload"
# 首先只取标准库校验器；通过校验器检查路径后再提取其余文件。
tar -xOzf "$package" apply-delta.py > "$backup/apply-delta.py"
python3 "$backup/apply-delta.py" unpack "$package" "$payload"
python3 "$backup/apply-delta.py" check "$PWD" "$payload"
frontend_id=$("${compose[@]}" ps -q frontend)
[[ -n "$frontend_id" ]] || { printf '未找到 app 项目中运行的 frontend，已停止。\n' >&2; exit 1; }
previous_image=$(docker inspect --format '{{.Image}}' "$frontend_id")
image_name=$(docker inspect --format '{{.Config.Image}}' "$frontend_id")
printf '%s\n' "$previous_image" > "$backup/previous-image.txt"
printf '%s\n' "$image_name" > "$backup/image-name.txt"
docker image tag "$previous_image" "zhijian-web:before-circle-tools-${backup##*/}"
switch_started=0
rollback() {
  local result=$? recovery_failed=0
  trap - ERR
  set +e
  python3 "$backup/apply-delta.py" restore "$PWD" "$backup" || recovery_failed=1
  docker image tag "$previous_image" "$image_name" || recovery_failed=1
  if [[ "$switch_started" == 1 ]]; then
    "${compose[@]}" up -d --no-deps --no-build --pull never --wait --wait-timeout 180 frontend || recovery_failed=1
  fi
  if [[ "$recovery_failed" == 0 ]]; then
    printf '本轮更新未完成，已恢复原文件与前端镜像。备份：%s\n' "$backup" >&2
  else
    printf '自动恢复未全部成功，请保留日志和备份：%s\n' "$backup" >&2
  fi
  exit "$result"
}
trap rollback ERR
python3 "$backup/apply-delta.py" apply "$PWD" "$payload" "$backup"
printf '正在构建圈子工具更新，原网站继续运行。\n'
"${compose[@]}" --progress=plain build frontend
switch_started=1
"${compose[@]}" up -d --no-deps --no-build --pull never --wait --wait-timeout 180 frontend
"${compose[@]}" exec -T frontend nginx -t
"${compose[@]}" exec -T frontend sh -ec '
  for asset in / /brand-mark.svg /favicon.svg /images/forest.jpg; do
    wget -q -T 5 -O /dev/null "http://127.0.0.1$asset"
  done
'
trap - ERR
printf '本轮圈子工具更新完成。保存草稿后按更新提示刷新，或按 Ctrl+F5。\n'
printf '备份目录：%s\n' "$backup"
