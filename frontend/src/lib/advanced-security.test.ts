import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  advancedSecurity,
  fromBase64Url,
  passkeyError,
  passkeySupported,
  serializeCredential,
  toBase64Url,
} from './advanced-security'

const mocks = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn(), delete: vi.fn(), refresh: vi.fn() }))
vi.mock('./api', () => ({ http: mocks, refreshCsrf: mocks.refresh }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe('Passkey 编码与浏览器认证', () => {
  it('处理二进制挑战中的 URL 字符与无填充 Base64', () => {
    const bytes = Uint8Array.from([0, 255, 254, 253, 32, 128])
    const encoded = toBase64Url(bytes.buffer)
    expect(encoded).not.toMatch(/[+/=]/)
    expect(fromBase64Url(encoded)).toEqual(bytes)
  })
  it('不支持或不安全的环境给出可操作提示', async () => {
    vi.stubGlobal('window', { isSecureContext: false })
    expect(passkeySupported()).toBe(false)
    await expect(advancedSecurity.loginPasskey()).rejects.toThrow('HTTPS')
    expect(mocks.post).not.toHaveBeenCalled()
  })
  it('断言响应包含签名与用户句柄，成功后刷新 CSRF', async () => {
    class Attestation {}
    vi.stubGlobal('AuthenticatorAttestationResponse', Attestation)
    vi.stubGlobal('window', { isSecureContext: true })
    vi.stubGlobal('PublicKeyCredential', class {})
    const get = vi.fn().mockResolvedValue({
      id: 'credential',
      rawId: new Uint8Array([1]).buffer,
      type: 'public-key',
      response: {
        clientDataJSON: new Uint8Array([2]).buffer,
        authenticatorData: new Uint8Array([3]).buffer,
        signature: new Uint8Array([4]).buffer,
        userHandle: new Uint8Array([5]).buffer,
      },
      getClientExtensionResults: () => ({}),
    })
    vi.stubGlobal('navigator', { credentials: { get } })
    mocks.post
      .mockResolvedValueOnce({
        data: { publicKey: { challenge: 'AQ', rpId: 'localhost', userVerification: 'required' } },
      })
      .mockResolvedValueOnce({ data: { id: 1 } })
    expect(await advancedSecurity.loginPasskey()).toEqual({ id: 1 })
    expect(get.mock.calls[0]![0].publicKey.challenge).toEqual(new Uint8Array([1]))
    expect(mocks.post.mock.calls[1]![1].credential.response.signature).toBe('BA')
    expect(mocks.refresh).toHaveBeenCalledOnce()
  })
  it('注册响应保留认证器证明与支持的传输方式', () => {
    class Attestation {
      clientDataJSON = new Uint8Array([1]).buffer
      attestationObject = new Uint8Array([2]).buffer
      getTransports() {
        return ['internal']
      }
    }
    vi.stubGlobal('AuthenticatorAttestationResponse', Attestation)
    const value = serializeCredential({
      id: 'test',
      rawId: new Uint8Array([3]).buffer,
      type: 'public-key',
      response: new Attestation(),
      getClientExtensionResults: () => ({}),
    } as unknown as PublicKeyCredential)
    expect(value.response.attestationObject).toBe('Ag')
    expect(value.response.transports).toEqual(['internal'])
  })
  it('取消验证和来源错误显示明确提示', () => {
    expect(passkeyError(new DOMException('', 'NotAllowedError'))).toContain('取消')
    expect(passkeyError(new DOMException('', 'SecurityError'))).toContain('地址')
  })
})
