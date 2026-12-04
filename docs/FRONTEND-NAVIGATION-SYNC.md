# 前端导航优化同步说明

交付日期：2026-12-03（客户端日期）。此包是当前前端工作区源码快照，包含此前已有的其他前端改动。导航优化本身不新增 API 或数据库迁移；其他前端功能仍需要服务器已有的对应 API，不能据此推断整个快照兼容任意旧后端。

## 本地交付

文件位于 `runtime/frontend-navigation-update-20261203/`：

- `frontend-navigation-update-20261203.tar.gz`
- `frontend-navigation-update-20261203.sha256`

包含前端源码、测试、构建配置、公开素材、Nginx 配置、前端构建脚本及必需的公告清单。不含后端源码、服务器 `compose.yml`、实际 `.env`、数据库、上传、日志、依赖或 `dist`。生成的 `public/ocr/v7` 在安装依赖时重建。附加 `compose.frontend-build.yml` 只调整前端构建范围。

## 服务器执行

将归档和校验文件上传到服务器原项目根目录，在该目录执行。以下沿用项目手册的 `between-prod`、`.env` 和 `compose.yml`；原服务如使用其他项目名、环境文件或附加 Compose 文件，请沿用原参数，不要变更正在运行的项目名。

```sh
set -eu
sha256sum -c frontend-navigation-update-20261203.sha256

# 确认原前端并保留回退镜像；找不到运行中的前端就停止。
frontend_id=$(sudo docker compose --env-file .env -p between-prod -f compose.yml ps -q frontend)
test -n "$frontend_id"
old_image=$(sudo docker inspect --format '{{.Image}}' "$frontend_id")
printf '%s\n' "$old_image" > frontend-navigation-previous-image.txt
sudo docker image tag "$old_image" between-frontend:before-navigation-20261203

tar -xzf frontend-navigation-update-20261203.tar.gz
sudo docker compose --env-file .env -p between-prod -f compose.yml -f compose.frontend-build.yml --progress=plain build frontend
sudo docker compose --env-file .env -p between-prod -f compose.yml -f compose.frontend-build.yml up -d --no-deps frontend
sudo docker compose --env-file .env -p between-prod -f compose.yml -f compose.frontend-build.yml exec -T frontend nginx -t
sudo docker compose --env-file .env -p between-prod -f compose.yml -f compose.frontend-build.yml ps frontend
```

只构建、重建 `frontend`；`--no-deps` 防止顺带操作后端和数据库。不执行 `down`、清卷或清构建缓存。容器重建会有短暂访问中断。旧前端镜像保留指定标签，必要时按原 Compose 前端镜像配置回退；源码回退需要服务器原有备份。

更新后在 Codex 内置浏览器刷新；如显示版本更新提示，先保存草稿再更新。实际点击头像、左侧导航和圈子，手机使用底部导航，同时确认记录出现、退出登录和账号恢复正常。

静态入口脚本应返回 `Content-Encoding: gzip`；API 不参与压缩。详细对比见 `docs/NAVIGATION-PERFORMANCE.md`。本轮只准备本地交付，没有登录服务器或执行远程部署。
