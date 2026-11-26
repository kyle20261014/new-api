import { beforeEach, describe, expect, it } from 'vitest'

import { DEMO_LANGUAGES, MESSAGES, translate } from '../i18n/messages'
import { useDemoStore } from '../store'
import type { MemoryItem, MemoryTidyRecord } from '../types'

describe('demo store, memory undo and seven-language table', () => {
  beforeEach(() => {
    useDemoStore.getState().resetDemo()
  })

  it('has non-empty translations for every key in all seven languages', () => {
    expect(DEMO_LANGUAGES).toHaveLength(7)
    const baseKeys = Object.keys(MESSAGES.en).sort()
    for (const language of DEMO_LANGUAGES) {
      const table = MESSAGES[language.code]
      expect(Object.keys(table).length).toBeGreaterThan(200)
      expect(Object.keys(table).sort()).toEqual(baseKeys)
      for (const [key, value] of Object.entries(table)) {
        expect(value, `${language.code}:${key}`).not.toHaveLength(0)
      }
    }
    expect(translate('nav.chat', 'ja')).not.toBe('nav.chat')
    expect(
      translate('memory.question', 'en', { current: 1, total: 3 })
    ).toContain('1/3')
    expect(translate('skills.loadMore', 'en', { count: 7 })).toContain('7')
    expect(translate('skills.loadMore', 'en', { count: 7 })).not.toContain('{{')
    expect(translate('channel.namePlaceholder', 'fr')).toBe('Nom du canal')
    expect(translate('channel.vendorSelf', 'ja')).toBe('独自')
    expect(translate('channel.vendorOfficial', 'vi')).toBe(
      'Chính thức trực tiếp'
    )
  })

  it('restores removed memories when a tidy record is undone', () => {
    const state = useDemoStore.getState()
    const first: MemoryItem = {
      id: 'm1',
      category: '偏好',
      content: '喜欢深色界面',
      createdAt: 1,
      updatedAt: 1,
      source: 'manual',
    }
    const second: MemoryItem = {
      id: 'm2',
      category: '偏好',
      content: '喜欢深色界面',
      createdAt: 2,
      updatedAt: 2,
      source: 'manual',
    }
    state.addMemory(first)
    state.addMemory(second)
    const record: MemoryTidyRecord = {
      id: 'tidy-1',
      createdAt: Date.now(),
      before: 2,
      after: 1,
      removedIds: ['m2'],
      removed: [second],
      summary: 'merged duplicate',
    }
    useDemoStore.getState().applyTidy(record)
    expect(useDemoStore.getState().memories.map((item) => item.id)).toEqual([
      'm1',
    ])
    useDemoStore.getState().undoRecord(record)
    expect(
      useDemoStore
        .getState()
        .memories.map((item) => item.id)
        .sort()
    ).toEqual(['m1', 'm2'])
    expect(useDemoStore.getState().tidyRecords).toHaveLength(0)
  })

  it('caps on-demand skills at 30 and keeps exactly one resident', () => {
    const state = useDemoStore.getState()
    for (let index = 0; index < 35; index += 1) {
      state.toggleSkill(`skill-${index}`)
    }
    expect(useDemoStore.getState().selectedSkillIds).toHaveLength(30)
    state.setResidentSkill('skill-1')
    state.setResidentSkill('skill-2')
    expect(useDemoStore.getState().residentSkillId).toBe('skill-2')
  })

  it('reset clears tasks and keeps the chosen language', () => {
    useDemoStore.getState().setLanguage('fr')
    useDemoStore.getState().setFlag('failNextTask', true)
    useDemoStore.getState().resetDemo()
    expect(useDemoStore.getState().language).toBe('fr')
    expect(useDemoStore.getState().flags.failNextTask).toBe(false)
    expect(useDemoStore.getState().ledger).toHaveLength(0)
  })

  it('transfers a thread to another model without mutating the source or duplicating message ids', () => {
    const state = useDemoStore.getState()
    const sourceId = state.createThread('chat-001')
    state.addMessage(sourceId, {
      id: 'message-source',
      role: 'user',
      content: 'hello',
      createdAt: 1,
      status: 'done',
    })
    const transferredId = useDemoStore
      .getState()
      .transferThread(sourceId, 'chat-002')
    expect(transferredId).not.toBeNull()
    const transferred = useDemoStore
      .getState()
      .threads.find((thread) => thread.id === transferredId)
    expect(transferred?.modelId).toBe('chat-002')
    expect(transferred?.messages[0]?.id).not.toBe('message-source')
    expect(
      useDemoStore.getState().threads.find((thread) => thread.id === sourceId)
        ?.messages
    ).toHaveLength(1)
  })
})
