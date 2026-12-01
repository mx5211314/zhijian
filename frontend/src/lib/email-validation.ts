export function emailError(email: string): string {
  const value = email.trim()
  if (!value || value.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value))
    return '请输入有效邮箱地址'
  return ''
}
export function emailCodeError(code: string): string {
  return /^\d{6}$/.test(code.trim()) ? '' : '请输入邮件中的 6 位验证码'
}
