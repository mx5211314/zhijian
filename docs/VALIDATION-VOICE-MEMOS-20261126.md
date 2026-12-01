# 语音手记本地验证记录

验证日期：2026-11-26（Asia/Shanghai）。

## 已完成

- 在圈内共同回忆主记录及每条共同补充下提供录音、选择音频、本机试听、明确保存、鉴权播放和作者删除入口。
- 作者只能给自己的主记录或补充附语音；列表仅返回裁剪后的作者资料和音频元数据。音频与图片表分开，数据库事务保存，不生成公开地址。
- 每次读取及 Range 请求均检查登录、当前成员关系、主记录/补充可见性和双向屏蔽；列表及音频禁止缓存，音频禁用内容嗅探。退圈后，即使知道旧音频地址也无法继续请求。
- 每目标最多一段，每人北京时间每日最多保存十段，跨圈共享计数；删除语音不返还次数。唯一键与圈子、记录、作者行锁共同约束并发。
- 新增仅允许在活跃圈子进行；归档仍允许读取，作者仍能删除自己的语音。软删除/审核隐藏后不可读，物理删除原记录或补充时级联清理音频。
- 每段最多 5 MiB。服务端检查 MIME、容器/音轨标识，MP3 检查连续完整音频帧。浏览器直接录制最长三分钟；选择的已有音频不承诺服务端实际时长检测。
- 停止录制、取消、关闭详情、账号/记录变化及页面离开时释放相关资源；迟到的麦克风授权不会重新启动已取消的录音；关闭详情也明确停止播放器。
- 私密回忆不显示该圈内语音入口，也不发送语音接口请求。失败提示可重试，删除沿用现有确认框。

## 核心文件

- 前端：`frontend/src/components/VoiceMemoSection.vue`、`frontend/src/components/PostDetailModal.vue`、`frontend/src/lib/api.ts`、`frontend/src/types.ts`。
- 后端：`backend/src/main/java/cn/between/voice/`、`backend/src/main/java/cn/between/persistence/MemoryVoiceMemoMapper.java`。
- 迁移：`backend/src/main/resources/db/migration/` 与 `backend/src/main/resources/db/mysql/` 下的 `V66__memory_voice_memos.sql`、`V67__voice_memo_target_constraint.sql`；保留 V66 校验和，通过 V67 移除旧目标约束。
- 契约：[语音手记设计与接口](语音手记设计与接口.md)。

## 验证结果

| 验证 | 结果 |
| --- | --- |
| 前端 TypeScript / Vue 类型检查 | 通过 |
| 全量前端 Vitest | 63 个测试文件，385 项通过（语音组件 13 项） |
| 前端 Vite 生产构建 | 通过，产物在独立验证目录 |
| 语音 H2 集成、并发和格式校验 | 23 项通过 |
| 独立 MySQL 8.4 集成和并发 | 18 项通过；包含新建库迁移至 V67、BLOB 读取、外键级联与配额竞争 |
| V66→V67 数据升级 | H2、MySQL 各 1 项通过；保留录音字节、每日配额、V66 校验和及历史，升级后外键级联删除仍生效 |
| 迁移历史脚本 | `node --test scripts/tests/migration-history.test.mjs` 通过 |
| 全量后端 Maven | V67 下全量执行 99 个测试套件，共发现 1046 项；实际执行 533 项通过，513 项按环境条件跳过，失败/错误均为 0；新增的数据升级用例另行专项验证 |
| Playwright Chromium | 6 项通过 |
| 移动视口与无障碍 | 390×844 弹窗不横向溢出；axe 未发现 serious/critical 问题，已查看截图 |

Chromium 覆盖选择文件后先试听再保存/删除、MediaRecorder 录制 WebM 后保存并实际播放、关闭详情释放麦克风及停止播放器、补充独立署名与退圈拒绝、私密回忆不请求接口，以及手机试听布局。录制使用浏览器测试音源，不代表已人工验收实体麦克风、Safari 或 iOS。

## 复跑入口

前端目录运行：

```powershell
npm run typecheck
npm test
npx playwright test --config playwright.voice-memos.config.ts
```

浏览器验证使用独立打包快照，入口为 `scripts/run-voice-memos-e2e.mjs`，固定本地端口 18096/5196。它要求已将最新后端源码复制至 `runtime/voice-memo-validation-20261126/backend` 并完成 Maven 打包。

后端在该快照的 pom.xml 上运行 Maven `test` 验证全量；语音专项使用 `-Dtest=MemoryVoiceMemoIntegrationTest,MemoryVoiceMemoConcurrencyTest,VoiceAudioValidatorTest`。使用 Java 21；本机验证所用 JDK 为 `C:/Users/49084/.jdks/jdk-21.0.13+9`。

独立 MySQL 验证在项目根目录运行 `node scripts/test-voice-memos-mysql.mjs`：复用本机已有 MySQL 镜像，创建独立临时容器、内存数据目录、随机测试凭据；先在空库执行带录音和配额数据的 V66→V67 升级，再执行 18 项 MySQL 业务测试。该脚本共执行 20 项测试（H2 升级 1、MySQL 升级 1、MySQL 业务 18）。测试后清理容器及临时凭据，不修改已有 mysql 容器或业务库。

## 验证产物和范围

原始日志、Maven 报告、隔离后端快照、构建结果及手机截图保留于 `runtime/voice-memo-validation-20261126/`；该目录已被 Git 忽略，不提交运行日志或录音。

没有更新现有开发数据库、重启网站主进程或部署远程服务；迁移仅应用到测试 H2 与一次性 MySQL。未改变现有图片上传通道，未配置转写或第三方语音服务。
