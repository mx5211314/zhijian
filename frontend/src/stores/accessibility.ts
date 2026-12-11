import { defineStore } from 'pinia'
import { reactive } from 'vue'

const storageKey = 'between:accessibility-preferences:v1'

export interface AccessibilityPreferences {
  largeText: boolean
  simpleHome: boolean
  highContrast: boolean
  reducedMotion: boolean
  darkMode: boolean
}

export interface PreferenceStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export const defaultAccessibilityPreferences: AccessibilityPreferences = {
  largeText: false,
  simpleHome: false,
  highContrast: false,
  reducedMotion: false,
  darkMode: false,
}

export function readAccessibilityPreferences(
  storage?: PreferenceStorage,
): AccessibilityPreferences {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
    const stored = target?.getItem(storageKey)
    if (!stored) return { ...defaultAccessibilityPreferences }
    const value: unknown = JSON.parse(stored)
    if (!value || typeof value !== 'object') return { ...defaultAccessibilityPreferences }
    const preferences = value as Partial<AccessibilityPreferences>
    return {
      largeText: preferences.largeText === true,
      simpleHome: preferences.simpleHome === true,
      highContrast: preferences.highContrast === true,
      reducedMotion: preferences.reducedMotion === true,
      darkMode: preferences.darkMode === true,
    }
  } catch {
    // 偏好损坏、隐私模式禁用本地存储时，回退默认外观且不影响内容访问。
    return { ...defaultAccessibilityPreferences }
  }
}

export function writeAccessibilityPreferences(
  preferences: AccessibilityPreferences,
  storage?: PreferenceStorage,
): boolean {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
    if (!target) return false
    target.setItem(storageKey, JSON.stringify(preferences))
    return true
  } catch {
    return false
  }
}

export const useAccessibilityStore = defineStore('accessibility', () => {
  const preferences = reactive(readAccessibilityPreferences())

  function persist() {
    return writeAccessibilityPreferences(preferences)
  }

  return { preferences, persist }
})
