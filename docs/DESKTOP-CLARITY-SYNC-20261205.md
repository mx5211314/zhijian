# 首页阅读整理 · 服务器同步说明

交付日期：2026-12-05，采用本机日期。此包是当前前端源码快照，配套截图中的已有站点；本轮布局不新增 API 或数据库迁移。

## 上传与执行

本机交付目录：`runtime/frontend-desktop-clarity-20261205/`。上传以下三个文件到服务器原项目目录 `~/between/app/`，放在原 `compose.yml` 旁边：

- `frontend-desktop-clarity-20261205.tar.gz`
- `frontend-desktop-clarity-20261205.sha256`
- `update-frontend-clarity.sh`

在服务器终端执行：

```sh
cd ~/between/app && bash update-frontend-clarity.sh
```

脚本沿用截图中的 Compose 项目 `app`，同时加载 `compose.yml`、`compose.frontend-build.yml`、`compose.operations-volume.yml`。此脚本适用于截图中的配置。

脚本先检查 SHA-256 和现有前端容器，备份原前端目录、公告清单及构建脚本，再构建并重建 `frontend`。构建时原容器继续运行，切换前端时会有短暂中断。`--no-deps` 让后端和数据库继续运行，运维卷配置继续生效。若构建或切换检查失败，脚本尝试恢复原文件和前端镜像，并给出备份目录。新增文件可能保留；恢复后的原入口和原镜像不会引用本轮新增样式。

归档包括前端源码、测试、构建配置、公开素材、Nginx 配置、前端构建脚本和必需的公告清单。生成的 OCR 素材在安装依赖时重建。服务器现有 Compose 文件、实际 `.env`、后端、数据库及数据卷均不在包内。

## 更新后检查

终端应显示 Nginx 配置检查成功、前端启动完成，数据库和后端继续 Healthy。打开平时访问的网址；有更新提示时先保存草稿再更新，电脑端也可按 `Ctrl+F5`。首页应显示左侧导航和一列记录，私信、通知集中在顶部，收藏和草稿可从“更多”进入。再检查搜索、写记录和照片打开。

本地已通过：722 项前端单测、正式构建、22 项核心浏览器回归、最后一批 13 项导航与交互回归，以及首页偏好和内容组织各 11 项后端集成测试。320 / 390 / 430 / 768 / 1024 / 1440px 均无横向溢出，最终首页扫描未发现无障碍违规或页面脚本错误。远程更新尚未执行，须以上述服务器运行结果为准。

## 重新生成交付包

在本机项目根目录执行：

```sh
node scripts/package-frontend-navigation.mjs --desktop-clarity
```
