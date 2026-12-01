import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useSpaceStore } from './space'
import type { Draft, Post } from '../types'
vi.mock('../lib/api', () => ({ api: {}, errorMessage: (error: Error) => error.message }))
beforeEach(() => {
  setActivePinia(createPinia())
})
describe('活动回忆预填与编辑模式隔离', () => {
  const template = { circleId: 7, title: '聚会', occurredOn: '2026-11-22', location: '公园' }
  it('预填只能进入新 MEMORY，没有旧来源记录', () => {
    const space = useSpaceStore()
    space.openComposer('MEMORY', 7, template)
    expect(space.composerMode).toBe('new')
    expect(space.composerSource).toBeUndefined()
    expect(space.composerPrefill).toEqual(template)
    expect(space.composerCircle).toBe(7)
    expect(space.composerKind).toBe('MEMORY')
  })
  it('打开草稿和编辑原记录时清掉活动预填', () => {
    const space = useSpaceStore()
    space.openComposer('MEMORY', 7, template)
    space.editPost({ id: 9 } as Post)
    expect(space.composerPrefill).toBeUndefined()
    expect(space.composerMode).toBe('edit')
    space.openComposer('MEMORY', 7, template)
    space.openDraft({ id: 10 } as Draft)
    expect(space.composerPrefill).toBeUndefined()
    expect(space.composerMode).toBe('draft')
  })
  it('普通新建与退出账号不残留活动内容', () => {
    const space = useSpaceStore()
    space.openComposer('MEMORY', 7, template)
    space.openComposer('NOTE')
    expect(space.composerPrefill).toBeUndefined()
    space.openComposer('MEMORY', 7, template)
    space.reset()
    expect(space.composerPrefill).toBeUndefined()
    expect(space.composer).toBe(false)
  })
})
