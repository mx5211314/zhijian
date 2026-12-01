# 账号高级安全

更新日期：2026-11-28。入口为“我的空间 → 账号安全”；登录页增加 Passkey 与第二步验证码交互。

## 设计

- Passkey 使用 WebAuthn，由服务端校验挑战、网站来源、RP ID、签名及用户验证标记。注册需要当前密码；已启用双因素时还需验证器验证码。每个账号最多保存 10 个凭据，可命名、删除和查看最后使用时间。网站不读取或保存指纹、面容数据。
- 密码登录启用 TOTP 后先进入最长 5 分钟的待验证状态，验证完成前不能访问任何已登录接口。验证码为 6 位、30 秒一步，容许前后各一步时钟误差；成功使用的时间步不能再次使用。挑战绑定浏览器 Session、账号及认证版本，最多失败 5 次。
- TOTP 密钥采用 AES-256-GCM 加密保存；部署配置工具生成 `BETWEEN_SECURITY_ENCRYPTION_KEY`，它是 Base64 编码的 32 字节随机密钥。该密钥只存在于本地 `.env`，不得提交、上传或回显；生产必须妥善保管并放入独立备份。数据库备份不含解密密钥，若密钥遗失，已保存的验证器无法恢复。本地 demo 从独立文件生成并持久化密钥，test 环境仅使用进程内临时密钥。
- 绑定 TOTP 先展示配置密钥与 otpauth URI，输入正确验证码后才启用；关闭须当前密码及验证码。启停后撤销其他会话及全部信任设备，当前会话保留并更新认证版本。忘记验证器时，可用原有账号恢复码或已验证邮箱找回；找回密码同时解除 TOTP 并删除原 Passkey，避免遗失凭据继续访问。
- Passkey 强制系统用户验证，可作为独立强认证登录，不再要求重复输入 TOTP。密码登录可在验证成功时选择信任当前设备 30 天；信任凭证为独立随机 HttpOnly、SameSite Cookie，服务端只存散列，并绑定认证版本。普通设备识别 Cookie 不能跳过双因素验证。
- 信任设备与登录设备分开展示，支持撤销；改密、找回、全部退出、一键退出其他设备及 TOTP 变更均撤销信任。撤销登录设备同步撤销该浏览器的信任。
- 继续使用本人设备列表、一键退出其他设备、新设备站内安全提醒及 90 天敏感操作记录，补充 Passkey、TOTP、信任设备事件。安全提醒不受圈子免打扰设置影响。
- 所有管理接口仅操作本人，写入验证 CSRF，敏感凭据验证沿用当前密码限流；不向共享用户资料返回认证秘密。手机按 320/390/430px，电脑按 1440px 验收。

## 接口

| 方法与路径                                 | 请求与响应                                                                   |
| ------------------------------------------ | ---------------------------------------------------------------------------- |
| `GET /api/auth/advanced-security`          | TOTP 状态、可用性、Passkey 列表、RP ID；不返回已有密钥                       |
| `POST /api/auth/mfa/setup`                 | `{currentPassword}` → 本次待绑定密钥、otpauth URI，5 分钟过期                |
| `POST /api/auth/mfa/enable`                | `{code}` → 启用并清除待绑定密钥                                              |
| `POST /api/auth/mfa/disable`               | `{currentPassword,code}` → 关闭                                              |
| `POST /api/auth/login`                     | 保持现有成功响应；需第二步时返回 `401 TWO_FACTOR_REQUIRED`，不创建已登录身份 |
| `POST /api/auth/mfa/verify`                | `{code,trustDevice}` → 原登录用户响应                                        |
| `POST /api/auth/passkeys/register/options` | `{currentPassword,code?,name}` → WebAuthn 创建选项                           |
| `POST /api/auth/passkeys/register/finish`  | `{credential}` → 创建凭据                                                    |
| `POST /api/auth/passkeys/login/options`    | 无需账号 → 可发现凭据认证选项，挑战与 Session 绑定                           |
| `POST /api/auth/passkeys/login/finish`     | `{credential}` → 原登录用户响应                                              |
| `DELETE /api/auth/passkeys/{id}`           | `{currentPassword,code?}` → 删除本人凭据                                     |
| `GET /api/auth/trusted-devices`            | 本人有效信任设备、到期时间、当前标识                                         |
| `DELETE /api/auth/trusted-devices/{id}`    | 撤销本人信任设备                                                             |

WebAuthn 公开来源通过 `BETWEEN_WEBAUTHN_RP_ID` 与 `BETWEEN_WEBAUTHN_ORIGINS` 显式配置，默认仅 localhost 本地开发。远程域名必须 HTTPS，不能从不可信请求头动态生成 RP 或来源。挑战一次性使用，5 分钟过期，注册与登录挑战相互独立且不跨账号复用。

数据库 V82 创建三个账号私有安全表，V101 补齐其表和字段注释，H2 与 MySQL 分别追加迁移；不修改已应用迁移。首次部署及恢复配置工具会生成并保存在本地 `.env` 的稳定加密密钥；升级已有部署时，必须保留当前 `.env` 中的原密钥，不可重新生成，否则既有验证器凭据无法解密。验证使用独立构建、数据库和端口，不部署远程服务。

## 验证记录

- `./mvnw -Dtest=AdvancedAccountSecurityIntegrationTest test`：7 项通过，覆盖密钥加密、验证码重放、待验证会话隔离、限次与过期、信任设备所有权/撤销、密码版本变化、找回后清除旧凭据及 Passkey 服务端挑战保护。
- `./mvnw test`：BUILD SUCCESS；共 1515 项，其中 707 项按测试配置跳过，其余 808 项通过。
- `npx playwright test tests/advanced-account-security.spec.ts`：Chromium 3 项通过；使用虚拟 WebAuthn 认证器完成真实浏览器 Passkey 注册、用户验证登录、错误来源拒绝和移除，并覆盖验证器二步登录、信任及 320/390/430/1440px 布局。未替代实体设备验收。
- `npm run typecheck`、`npm run test -- --run`、`npm run build -- --stage-only`：均通过；前端 107 个测试文件、670 项通过。构建只生成并校验暂存产物，没有替换本地网站或部署。
- 测试使用 H2；本轮没有执行 MySQL 迁移验收、实体 Passkey 设备验收或远程部署。
