import { beforeEach, describe, expect, it } from 'vitest'

import { useDemoStore } from '../store'
import type { ChatMessage } from '../types'

let clock = 0
const message = (
  id: string,
  role: ChatMessage['role'],
  content: string
): ChatMessage => ({
  id,
  role,
  content,
  createdAt: ++clock,
  status: 'done',
})

describe('mergeThreads lineage', () => {
  beforeEach(() => {
    clock = 0
    useDemoStore.getState().clearThreads()
  })

  it('does not duplicate a source thread already contained in a merged thread', () => {
    const store = useDemoStore.getState()
    const a = store.createThread('model-a', message('a1', 'user', 'alpha'))
    store.addMessage(a, message('a2', 'assistant', 'alpha reply'))
    const b = store.createThread('model-b', message('b1', 'user', 'beta'))
    store.addMessage(b, message('b2', 'assistant', 'beta reply'))

    const firstMerge = store.mergeThreads([a, b], 'model-a')
    expect(firstMerge).not.toBeNull()
    const merged = useDemoStore
      .getState()
      .threads.find((thread) => thread.id === firstMerge)
    expect(merged?.messages).toHaveLength(4)

    const secondMerge = useDemoStore
      .getState()
      .mergeThreads([firstMerge as string, b], 'model-a')
    expect(secondMerge).not.toBeNull()
    const twiceMerged = useDemoStore
      .getState()
      .threads.find((thread) => thread.id === secondMerge)
    expect(twiceMerged?.messages).toHaveLength(4)
    expect(
      twiceMerged?.messages.filter((item) => item.role === 'user')
    ).toHaveLength(2)
    expect(twiceMerged?.messages.map((item) => item.content)).toEqual([
      'alpha',
      'alpha reply',
      'beta',
      'beta reply',
    ])
    expect(
      new Set(twiceMerged?.messages.map((item) => item.originMessageId))
    ).toEqual(new Set(['a1', 'a2', 'b1', 'b2']))
    expect(
      useDemoStore.getState().threads.some((thread) => thread.id === a)
    ).toBe(true)
    expect(
      useDemoStore.getState().threads.some((thread) => thread.id === b)
    ).toBe(true)
  })
})
