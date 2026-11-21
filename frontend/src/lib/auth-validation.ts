/** 与后端 BCrypt 输入限制保持一致，防止多字节密码被静默截断。 */
export function passwordError(password: string, confirmation: string): string {
  if (password.length < 8 || password.length > 60) return '密码需为 8—60 个字符'
  if (new TextEncoder().encode(password).length > 72) return '密码 UTF-8 长度不能超过 72 字节'
  if (password !== confirmation) return '两次输入的密码不一致'
  return ''
}
export function inviteToken(input: string): string | undefined {
  const value = input.trim()
  if (/^[A-Za-z0-9_-]{32}$/.test(value)) return value
  try {
    const parts = new URL(value).pathname.split('/')
    const token = parts[parts.indexOf('invite') + 1]
    return /^[A-Za-z0-9_-]{32}$/.test(token ?? '') ? token : undefined
  } catch {
    return undefined
  }
}
/** 只允许站内路径，避免登录后的跳转被利用为站外重定向。 */
export function loginRedirect(input: unknown): string {
  if (
    typeof input !== 'string' ||
    !input.startsWith('/') ||
    input.startsWith('//') ||
    input.includes(String.fromCharCode(92))
  )
    return '/'
  return ['/login', '/register', '/recover'].includes(input.split('?')[0] ?? '') ? '/' : input
}
