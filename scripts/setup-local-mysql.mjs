import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const envFile = resolve(root, '.env.mysql.local')
const nl = String.fromCharCode(10)
const databases = ['zhijian_db', 'zhijian_test_db']
const accounts = ['zhijian_app', 'zhijian_migrate', 'zhijian_test']
const quoted = value => "'" + value.replaceAll("'", "''") + "'"
const grantName = name => String.fromCharCode(96) + name.replaceAll('_', String.fromCharCode(92) + '_') + String.fromCharCode(96)

function admin(sql) {
  return new Promise((done, reject) => {
    // 密码仅在容器内读取现有 secret，不进入宿主命令行和日志。
    const shell = 'if [ -n "$MYSQL_ROOT_PASSWORD_FILE" ]; then export MYSQL_PWD="$(cat "$MYSQL_ROOT_PASSWORD_FILE")"; elif [ -n "$MYSQL_ROOT_PASSWORD" ]; then export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; fi; exec mysql -uroot --default-character-set=utf8mb4 --batch --skip-column-names'
    const child = spawn('docker', ['exec', '-i', 'mysql', 'sh', '-c', shell], { windowsHide: true })
    let out = '', err = ''
    child.stdout.on('data', chunk => { out += chunk })
    child.stderr.on('data', chunk => { err += chunk })
    child.on('error', reject)
    child.on('close', code => code === 0 ? done(out.trim()) : reject(new Error('MySQL 操作失败：' + err.replace(/IDENTIFIED BY[ ]+'[^']*'/gi, 'IDENTIFIED BY <redacted>'))))
    child.stdin.end(sql)
  })
}

try {
  const schemas = await admin('SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME IN (' + databases.map(quoted).join(',') + ');')
  const users = await admin('SELECT User FROM mysql.user WHERE User IN (' + accounts.map(quoted).join(',') + ');')
  let settings
  if (existsSync(envFile)) {
    settings = Object.fromEntries((await readFile(envFile, 'utf8')).split(nl).map(line => line.trim()).filter(line => line && !line.startsWith('#')).map(line => { const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1)] }))
    if (!settings.DB_URL?.includes('/zhijian_db?') || !settings.MYSQL_TEST_URL?.includes('/zhijian_test_db?')) throw new Error('本地配置的数据库名不符，已停止。')
    const complete = schemas.split(nl).filter(Boolean).length === 2 && users.split(nl).filter(Boolean).length === 3
    if (!complete && !process.argv.includes('--resume')) throw new Error('初始化未完成，请检查后显式使用 --resume 恢复。')
    if (!complete) {
      const count = await admin('SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA IN (' + databases.map(quoted).join(',') + ');')
      if (count !== '0' || users) throw new Error('恢复要求目标库为空且专用账号尚未创建，不满足时停止。')
    }
    if (complete) settings = undefined
  } else {
    if (schemas || users) throw new Error('目标数据库或账号已存在，已停止，不会覆盖或重设。')
    const password = () => randomBytes(30).toString('base64url')
    const url = name => 'jdbc:mysql://127.0.0.1:3306/' + name + '?useUnicode=true&characterEncoding=utf8&serverTimezone=UTC&forceConnectionTimeZoneToSession=true&sslMode=REQUIRED'
    settings = { DB_URL: url(databases[0]), DB_USERNAME: accounts[0], DB_PASSWORD: password(), DB_MIGRATION_USERNAME: accounts[1], DB_MIGRATION_PASSWORD: password(), MYSQL_TEST_URL: url(databases[1]), MYSQL_TEST_USERNAME: accounts[2], MYSQL_TEST_PASSWORD: password() }
    await writeFile(envFile, ['# 本机独立 MySQL 凭据；禁止提交或分享。', ...Object.entries(settings).map(([key,value]) => key + '=' + value), ''].join(nl), { encoding: 'utf8', flag: 'wx', mode: 0o600 })
  }
  if (settings) {
    const existing = new Set(schemas.split(nl))
    const sql = [
      ...databases.filter(name => !existing.has(name)).map(name => 'CREATE DATABASE ' + name + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;'),
      "CREATE USER 'zhijian_app'@'%' IDENTIFIED BY " + quoted(settings.DB_PASSWORD) + ';',
      "CREATE USER 'zhijian_migrate'@'%' IDENTIFIED BY " + quoted(settings.DB_MIGRATION_PASSWORD) + ';',
      "CREATE USER 'zhijian_test'@'%' IDENTIFIED BY " + quoted(settings.MYSQL_TEST_PASSWORD) + ';',
      'GRANT SELECT, INSERT, UPDATE, DELETE ON ' + grantName(databases[0]) + ".* TO 'zhijian_app'@'%';",
      'GRANT ALL PRIVILEGES ON ' + grantName(databases[0]) + ".* TO 'zhijian_migrate'@'%';",
      'GRANT ALL PRIVILEGES ON ' + grantName(databases[1]) + ".* TO 'zhijian_test'@'%';",
    ].join(nl)
    await admin(sql)
    console.log('已创建独立主库、测试库和受限账号。凭据仅保存在本地忽略文件。')
  } else console.log('本项目数据库已初始化，本次未修改账号和密码。')
  for (const account of accounts) console.log(account + ':' + nl + await admin('SHOW GRANTS FOR ' + quoted(account) + "@'%';"))
} catch (error) {
  console.error(error instanceof Error ? error.message : '初始化失败')
  process.exitCode = 1
}
