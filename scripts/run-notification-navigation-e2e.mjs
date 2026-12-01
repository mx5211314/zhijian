import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.BETWEEN_NOTIFICATION_NAVIGATION_PORT ?? 18107);
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw new Error('验证端口无效');
const directory = join(root, 'runtime', 'notification-navigation-20261127');
const jar = process.env.BETWEEN_NOTIFICATION_NAVIGATION_JAR
  ? resolve(root, process.env.BETWEEN_NOTIFICATION_NAVIGATION_JAR)
  : join(directory, 'backend-verified', 'target', 'zhijian-api.jar');
if (!existsSync(jar)) throw new Error('请先构建独立后端，或通过 BETWEEN_NOTIFICATION_NAVIGATION_JAR 指定验证 JAR');
const binary = process.platform === 'win32' ? 'java.exe' : 'java';
const jdks = join(homedir(), '.jdks');
const jdk = process.env.JAVA_HOME ?? (existsSync(jdks) ? readdirSync(jdks)
  .map(name => join(jdks, name)).find(path => path.includes('21') && existsSync(join(path, 'bin', binary))) : undefined);
await mkdir(directory, { recursive: true });
const env = { ...process.env };
// 使用独立内存库，禁止继承真实数据库、邮件和站长配置。
for (const key of Object.keys(env)) if (/^(DB_|MYSQL_|SMTP_|EMAIL_|SPRING_|BETWEEN_)/.test(key)) delete env[key];
const child = spawn(jdk ? join(jdk, 'bin', binary) : binary, [
  '-jar', jar, '--server.port=' + port, '--spring.profiles.active=demo',
  '--spring.datasource.url=jdbc:h2:mem:notification-navigation-' + randomUUID() + ';MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1',
  '--between.media-directory=' + join(directory, 'uploads'),
  '--between.email.enabled=false', '--between.admin.ids=1', '--between.admin.mail-config-file=',
  '--between.notifications.scheduling-enabled=false', '--between.occasion.scheduling-enabled=false',
], { cwd: directory, env, windowsHide: true, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill());
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code ?? 0; });
