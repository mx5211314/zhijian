import { http, refreshCsrf } from './api'
import type { User } from '../types'

export interface PasskeyInfo {
  id: string
  name: string
  createdAt: string
  lastUsedAt?: string
}
export interface AdvancedSecurityStatus {
  totpEnabled: boolean
  totpAvailable: boolean
  rpId: string
  passkeys: PasskeyInfo[]
}
export interface TrustedDevice {
  id: string
  name: string
  current: boolean
  createdAt: string
  expiresAt: string
}
export interface TotpSetup {
  secret: string
  uri: string
  expiresAt: string
}
export interface SecurityProof {
  currentPassword: string
  code?: string
}
interface CredentialJson {
  id: string
  rawId: string
  type: string
  response: Record<string, string | string[] | null>
  clientExtensionResults: AuthenticationExtensionsClientOutputs
  authenticatorAttachment?: string | null
}
interface CreationJson extends Omit<
  PublicKeyCredentialCreationOptions,
  'challenge' | 'user' | 'excludeCredentials'
> {
  challenge: string
  user: Omit<PublicKeyCredentialUserEntity, 'id'> & { id: string }
  excludeCredentials?: (Omit<PublicKeyCredentialDescriptor, 'id'> & { id: string })[]
}
interface RequestJson extends Omit<
  PublicKeyCredentialRequestOptions,
  'challenge' | 'allowCredentials'
> {
  challenge: string
  allowCredentials?: (Omit<PublicKeyCredentialDescriptor, 'id'> & { id: string })[]
}
export function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const raw = atob(
    value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4),
  )
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}
export function toBase64Url(value: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(value)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/g, '')
}
export function serializeCredential(credential: PublicKeyCredential): CredentialJson {
  const response = credential.response
  const base: Record<string, string | string[] | null> = {
    clientDataJSON: toBase64Url(response.clientDataJSON),
  }
  if (response instanceof AuthenticatorAttestationResponse) {
    base.attestationObject = toBase64Url(response.attestationObject)
    base.transports = response.getTransports?.() ?? []
  } else {
    const assertion = response as AuthenticatorAssertionResponse
    base.authenticatorData = toBase64Url(assertion.authenticatorData)
    base.signature = toBase64Url(assertion.signature)
    base.userHandle = assertion.userHandle ? toBase64Url(assertion.userHandle) : null
  }
  return {
    id: credential.id,
    rawId: toBase64Url(credential.rawId),
    type: credential.type,
    response: base,
    clientExtensionResults: credential.getClientExtensionResults(),
    authenticatorAttachment: credential.authenticatorAttachment,
  }
}
export function passkeySupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof PublicKeyCredential !== 'undefined' &&
    !!navigator.credentials
  )
}
function requirePasskey() {
  if (!passkeySupported())
    throw new Error('此浏览器暂不支持 Passkey，请使用 HTTPS 网站或 localhost，并检查系统锁屏设置。')
}
export function passkeyError(cause: unknown): string | undefined {
  if (cause instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(cause.name))
    return '已取消或验证超时，可以重新尝试。'
  if (cause instanceof DOMException && cause.name === 'SecurityError')
    return '当前网站地址与 Passkey 配置不匹配，请使用站点的正式地址。'
  if (cause instanceof DOMException && cause.name === 'InvalidStateError')
    return '此 Passkey 已存在，请使用已有凭据登录。'
  if (cause instanceof Error && !('isAxiosError' in cause)) return cause.message
  return undefined
}
export const advancedSecurity = {
  status: () => http.get<AdvancedSecurityStatus>('/auth/advanced-security').then((r) => r.data),
  setup: (currentPassword: string) =>
    http.post<TotpSetup>('/auth/mfa/setup', { currentPassword }).then((r) => r.data),
  enable: (code: string) => http.post('/auth/mfa/enable', { code }),
  disable: (proof: SecurityProof) => http.post('/auth/mfa/disable', proof),
  trusted: () => http.get<TrustedDevice[]>('/auth/trusted-devices').then((r) => r.data),
  revokeTrust: (id: string) => http.delete('/auth/trusted-devices/' + encodeURIComponent(id)),
  removePasskey: (id: string, proof: SecurityProof) =>
    http.delete('/auth/passkeys/' + encodeURIComponent(id), { data: proof }),
  async addPasskey(proof: SecurityProof, name: string) {
    requirePasskey()
    const { data } = await http.post<{ publicKey: CreationJson }>(
      '/auth/passkeys/register/options',
      { ...proof, name },
    )
    const input = data.publicKey
    const publicKey: PublicKeyCredentialCreationOptions = {
      ...input,
      challenge: fromBase64Url(input.challenge),
      user: { ...input.user, id: fromBase64Url(input.user.id) },
      excludeCredentials: input.excludeCredentials?.map((c) => ({ ...c, id: fromBase64Url(c.id) })),
    }
    const credential = (await navigator.credentials.create({
      publicKey,
    })) as PublicKeyCredential | null
    if (!credential) throw new Error('未创建 Passkey，请重试。')
    await http.post('/auth/passkeys/register/finish', {
      credential: serializeCredential(credential),
    })
  },
  async loginPasskey(): Promise<User> {
    requirePasskey()
    const { data } = await http.post<{ publicKey: RequestJson }>('/auth/passkeys/login/options')
    const input = data.publicKey
    const publicKey: PublicKeyCredentialRequestOptions = {
      ...input,
      challenge: fromBase64Url(input.challenge),
      allowCredentials: input.allowCredentials?.map((c) => ({ ...c, id: fromBase64Url(c.id) })),
    }
    const credential = (await navigator.credentials.get({
      publicKey,
    })) as PublicKeyCredential | null
    if (!credential) throw new Error('未取得 Passkey，请重试。')
    const result = await http.post<User>('/auth/passkeys/login/finish', {
      credential: serializeCredential(credential),
    })
    await refreshCsrf()
    return result.data
  },
  async verify(code: string, trustDevice: boolean): Promise<User> {
    const result = await http.post<User>('/auth/mfa/verify', { code, trustDevice })
    await refreshCsrf()
    return result.data
  },
}
