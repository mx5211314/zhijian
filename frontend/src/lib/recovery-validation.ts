import { loginRedirect } from './auth-validation'

/** 后端使用 32 位十六进制原文；提交前移除粘贴带入的空白和分组符。 */
export function normalizeRecoveryCode(input: string): string {
  return input.replace(/[\s-]/g, '').toUpperCase()
}

export function recoveryCodeError(input: string): string {
  return /^[A-F0-9]{32}$/.test(normalizeRecoveryCode(input))
    ? ''
    : '恢复码需为 32 位数字或 A—F 字母，可包含分组连字符；请只粘贴一条恢复码'
}

/** 仅传递用户自行输入的账号，不把密码或恢复码放入地址栏。 */
export function recoveryQuery(username: unknown, redirect: unknown): Record<string, string> {
  const query: Record<string, string> = {}
  if (typeof username === 'string' && username.trim()) query.username = username.trim().slice(0, 32)
  if (typeof redirect === 'string') query.redirect = loginRedirect(redirect)
  return query
}
