# 图片读取与个人记录分类修复 · 2026-12-07

## 定位与设计

- 线上首页当前引用 `index-hEsFgFPS.css`；该文件已含 2026-12-05 首页分类修复。个人页的 `.profile-content-tabs > button.selected` 仍匹配通用绿色底色和内描边规则，同时叠加个人页原有下边框，造成截图里的圆框。这是此前修复仅覆盖首页的遗漏。
- 线上 `/brand-mark.svg`、`/favicon.svg`、`/images/forest.jpg` 和 `/images/responsive/mountain-640.jpg` 实际 GET 返回 `403 Forbidden`。这些是公开静态资源，与登录用户的上传图片权限分开。更新脚本的 `umask 077` 会创建受限目录，Docker 构建保留公开素材目录/文件模式，原镜像未统一 Nginx worker 的读取权限。下述 Linux 容器测试已复现该问题；尚未直接检查远程容器的文件模式。
- 前端镜像仅对公开网站目录设置目录 `755`、文件 `644`；启动时同步修正公开哈希资源卷，兼容之前保留的旧模块。私密上传继续通过后端成员权限读取。
- 个人页三个分类沿用首页文字导航：透明背景、无内描边、居中短线标识选中项、至少 44px 点击区；保留键盘焦点、大字、高对比度与系统强制色。
- 更新流程除 Nginx 语法外，还必须实际读取 Logo、默认图片和响应式图片；读取失败应报错并触发原有回退。

## 接口

不新增 API，不变更筛选条件或数据库结构。公开图片继续使用原 URL；上传照片、头像和自定义封面的权限规则沿用后端现状。

## 验证结果

- 前端 116 个文件、722 项单测全部通过；`npm run build -- --stage-only` 完成 TypeScript 检查、Vite 正式构建和资源完整性验证。
- Java 21 执行 `mvnw.cmd -B verify` 成功：1573 项中 839 项执行通过，734 项按环境条件跳过，未进行真实 MySQL 全量验收。
- 使用已有 Linux Nginx 镜像和 `700` 目录、`600` 文件复现：修复前 Logo、响应式图片和当前模块返回 403，旧模块因权限无法定位返回 404；使用实际 Dockerfile 的最终阶段与启动脚本修复后，4 项全部返回 200。测试不连接远程服务器。
- 前端更新脚本通过成功、构建失败、切换失败、图片读取失败、校验失败、sudo 提权和新包名场景；完整站点更新脚本也覆盖图片失败后的回退。
- Codex 内置浏览器检查正式暂存产物：320 / 390 / 430 / 1440px 下无横向溢出，分类字号一致、点击区 44px、背景透明、无内描边、选中短线为 20 × 2px；切换三个分类正常，Logo、默认圈子图片及个人封面正常加载，无页面脚本错误。使用独立 H2 内存库及测试账号，未读取生产私密照片。

## 服务器更新方式

更新包目录：`runtime/frontend-image-profile-fix-20261207/`。把下面三个文件上传到原服务器目录 `~/between/app/`，放在原 Compose 文件旁：

- `frontend-image-profile-fix-20261207.tar.gz`
- `frontend-image-profile-fix-20261207.sha256`
- `update-frontend-clarity.sh`

执行：

```bash
cd ~/between/app
sudo bash update-frontend-clarity.sh frontend-image-profile-fix-20261207
```

脚本沿用项目 `app` 和原有三个 Compose 配置；先校验和备份，再构建、切换前端，最后核对 Nginx 及图片的实际读取。备份保存在服务器 `runtime/frontend-image-profile-fix-20261207.*`。更新失败时恢复原前端文件和镜像。数据库、私密上传卷及原 `.env` 沿用已有配置；前端切换期间短暂中断。

完成后保存未完成内容，再按 `Ctrl+F5` 或使用页面内更新提示。核对 Logo、圈子默认封面和个人页分类；若自定义上传照片仍失败，需要按它的实际 `/api/media/...` 请求另查，本轮未登录生产账号验证这些私密资源。

本次已经准备本地代码与更新包，尚未执行远程更新，也未提交或推送 GitHub。复现与验证通过不能替代服务器更新后的实际验收。

重新生成：`node scripts/package-frontend-navigation.mjs --image-profile-repair`。
