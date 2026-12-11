import { describe, expect, it } from 'vitest'
import {
  defaultAccessibilityPreferences,
  readAccessibilityPreferences,
  writeAccessibilityPreferences,
  type PreferenceStorage,
} from './accessibility'

function memoryStorage(initial?: string): PreferenceStorage & { value: string | null } {
  return {
    value: initial ?? null,
    getItem() {
      return this.value
    },
    setItem(_key, value) {
      this.value = value
    },
  }
}

describe('易用模式本地偏好', () => {
  it('首次使用时保持普通界面', () => {
    expect(readAccessibilityPreferences(memoryStorage())).toEqual(defaultAccessibilityPreferences)
  })

  it('只读取明确开启的浏览器本地开关，兼容旧版本', () => {
    expect(
      readAccessibilityPreferences(
        memoryStorage('{"largeText":true,"simpleHome":1,"highContrast":true,"unexpected":true}'),
      ),
    ).toEqual({
      largeText: true,
      simpleHome: false,
      highContrast: true,
      reducedMotion: false,
      darkMode: false,
    })
  })

  it('保留选择供同设备重新打开页面时恢复', () => {
    const storage = memoryStorage()
    const preferences = {
      largeText: true,
      simpleHome: true,
      highContrast: false,
      reducedMotion: true,
      darkMode: true,
    }
    expect(writeAccessibilityPreferences(preferences, storage)).toBe(true)
    expect(readAccessibilityPreferences(storage)).toEqual(preferences)
  })

  it('对无法读取的损坏数据安全回退', () => {
    expect(readAccessibilityPreferences(memoryStorage('{not-json'))).toEqual(
      defaultAccessibilityPreferences,
    )
  })

  it('浏览器拒绝本地存储时仍可以继续使用', () => {
    const blocked: PreferenceStorage = {
      getItem() {
        throw new Error('storage blocked')
      },
      setItem() {
        throw new Error('storage blocked')
      },
    }
    expect(readAccessibilityPreferences(blocked)).toEqual(defaultAccessibilityPreferences)
    expect(writeAccessibilityPreferences(defaultAccessibilityPreferences, blocked)).toBe(false)
  })
})
