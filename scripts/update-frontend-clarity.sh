#!/usr/bin/env bash
# 上传到截图中的 ~/between/app 后执行，沿用原站点的运行配置。
set -Eeuo pipefail
umask 077

if (( EUID != 0 )); then
  printf '备份和解包需要管理员权限，正在通过 sudo 继续。\n'
  exec sudo bash -- "${BASH_SOURCE[0]}" "$@"
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
package_name=${1:-frontend-desktop-clarity-20261205}
if [[ ! "$package_name" =~ ^frontend-[a-z0-9-]+$ ]]; then
  printf '更新包名称格式不正确。\n' >&2
  exit 1
fi
package=$package_name.tar.gz
checksum=$package_name.sha256
compose=(docker compose -p app -f compose.yml -f compose.frontend-build.yml -f compose.operations-volume.yml)

for input in compose.yml compose.frontend-build.yml compose.operations-volume.yml "$package" "$checksum"; do
  if [[ ! -f "$input" ]]; then
    printf '缺少 %s，请把脚本和更新包放在原项目 ~/between/app 目录。\n' "$input" >&2
    exit 1
  fi
done
sha256sum -c "$checksum"
frontend_id=$("${compose[@]}" ps -q frontend)
if [[ -z "$frontend_id" ]]; then
  printf '未找到 app 项目中正在运行的 frontend，已停止。\n' >&2
  exit 1
fi
previous_image=$(docker inspect --format '{{.Image}}' "$frontend_id")
image_name=$(docker inspect --format '{{.Config.Image}}' "$frontend_id")
mkdir -p runtime
backup=$(mktemp -d "$PWD/runtime/$package_name.XXXXXX")
printf '%s\n' "$previous_image" > "$backup/previous-image.txt"
printf '%s\n' "$image_name" > "$backup/image-name.txt"
docker image tag "$previous_image" "zhijian-web:before-clarity-${backup##*/}"
backup_sources=(frontend docs/announcement-history.json scripts/build-frontend.mjs scripts/frontend-release.mjs)
for extra in scripts/package-frontend-navigation.mjs scripts/update-frontend-clarity.sh \
  docs/DESKTOP-CLARITY-20261205.md docs/DESKTOP-CLARITY-SYNC-20261205.md docs/IMAGE-AND-PROFILE-TABS-20261207.md docs/UI-READING-20261207.md; do
  if [[ -f "$extra" ]]; then backup_sources+=("$extra"); fi
done
tar --exclude='frontend/node_modules' --exclude='frontend/dist' \
  --exclude='frontend/test-results' --exclude='frontend/playwright-report' \
  -czf "$backup/source.tar.gz" "${backup_sources[@]}"
printf '原文件和镜像已备份：%s\n' "$backup"

source_changed=0
switch_started=0
rollback() {
  local result=$?
  trap - ERR
  set +e
  printf '更新未完成，正在恢复原文件和前端镜像。\n' >&2
  local recovery_failed=0
  if [[ "$source_changed" == 1 ]]; then
    tar -xzf "$backup/source.tar.gz" || recovery_failed=1
  fi
  docker image tag "$previous_image" "$image_name" || recovery_failed=1
  if [[ "$switch_started" == 1 ]]; then
    "${compose[@]}" up -d --no-deps --no-build --pull never --wait --wait-timeout 180 frontend || recovery_failed=1
  fi
  if [[ "$recovery_failed" == 0 ]]; then
    printf '本次更新已停止，原文件和前端镜像已恢复。备份：%s\n' "$backup" >&2
  else
    printf '自动恢复未全部成功，请保留最后一屏和备份目录：%s\n' "$backup" >&2
  fi
  exit "$result"
}
trap rollback ERR

source_changed=1
tar --no-same-owner --no-same-permissions -xzf "$package"
printf '正在构建前端，原网站继续运行。\n'
"${compose[@]}" --progress=plain build frontend
switch_started=1
"${compose[@]}" up -d --no-deps --no-build --pull never --wait --wait-timeout 180 frontend
"${compose[@]}" exec -T frontend nginx -t
printf '正在检查 Logo、默认封面和响应式图片的实际读取。\n'
"${compose[@]}" exec -T frontend sh -ec '
  for asset in /brand-mark.svg /favicon.svg /images/forest.jpg /images/responsive/mountain-640.jpg; do
    attempt=0
    until wget -q -T 2 -O /dev/null "http://127.0.0.1$asset"; do
      attempt=$((attempt + 1))
      if [ "$attempt" -ge 5 ]; then
        printf "公开素材读取失败：%s\n" "$asset" >&2
        exit 1
      fi
      sleep 1
    done
  done
'
"${compose[@]}" ps -a
trap - ERR
printf '前端更新完成。请打开原网址，保存草稿后按页面提示更新或按 Ctrl+F5 刷新。\n'
printf '回退文件和旧镜像保留在：%s\n' "$backup"
