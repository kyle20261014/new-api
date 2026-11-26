import { afterEach, describe, expect, it } from 'vitest'

import { useDemoStore } from '../../store'
import type { MemoryItem } from '../../types'
import { createTidyRecord, planTidy } from '../memory-tidy'

function memory(
  id: string,
  source: MemoryItem['source'],
  content = '重复的工作偏好'
): MemoryItem {
  return {
    id,
    category: '工作',
    content,
    createdAt: 1,
    updatedAt: 1,
    source,
  }
}

afterEach(() => {
  useDemoStore.setState({ memories: [], tidyRecords: [] })
})

describe('planTidy', () => {
  it('leaves three duplicate manual memories untouched in background mode', () => {
    const memories = [
      memory('manual-1', 'manual'),
      memory('manual-2', 'manual'),
      memory('manual-3', 'manual'),
    ]

    const plan = planTidy(memories, 'background')

    expect(plan.removed).toHaveLength(0)
    expect(plan.before).toBe(3)
    expect(plan.after).toBe(3)
  })

  it('keeps every manual memory and caps background removal at 40%', () => {
    const memories = [
      memory('manual-1', 'manual'),
      memory('manual-2', 'manual'),
      memory('manual-3', 'manual'),
      memory('auto-1', 'interview'),
      memory('auto-2', 'interview'),
      memory('auto-3', 'interview'),
    ]

    const plan = planTidy(memories, 'background')

    expect(plan.removed.map((item) => item.id)).toEqual(['auto-1', 'auto-2'])
    expect(plan.kept.filter((item) => item.source === 'manual')).toHaveLength(3)
    expect(plan.before).toBe(6)
    expect(plan.after).toBe(4)
  })

  it('floors the 40% limit for a three-item sample and refuses a two-item sample', () => {
    const three = [
      memory('a', 'interview'),
      memory('b', 'interview'),
      memory('c', 'interview'),
    ]
    const two = [memory('d', 'interview'), memory('e', 'interview')]

    expect(planTidy(three, 'background').removed).toHaveLength(1)
    expect(planTidy(two, 'background').removed).toHaveLength(0)
  })

  it('lets an explicit manual tidy merge all duplicates', () => {
    const memories = [
      memory('a', 'manual'),
      memory('b', 'manual'),
      memory('c', 'manual'),
    ]

    const plan = planTidy(memories, 'manual')

    expect(plan.removed).toHaveLength(2)
    expect(plan.kept).toHaveLength(1)
  })
})

describe('memory tidy undo', () => {
  it('restores removed memories by id and stays stable after repeated undo', () => {
    const memories = [
      memory('a', 'interview'),
      memory('b', 'interview'),
      memory('c', 'interview'),
    ]
    useDemoStore.getState().resetDemo()
    for (const item of memories) useDemoStore.getState().addMemory(item)
    const record = createTidyRecord(
      planTidy(memories, 'background'),
      'merged',
      'background'
    )

    useDemoStore.getState().applyTidy(record)
    expect(useDemoStore.getState().memories).toHaveLength(2)

    useDemoStore.getState().undoRecord(record)
    useDemoStore.getState().undoRecord(record)
    const restored = useDemoStore.getState().memories
    expect(restored.map((item) => item.id).sort()).toEqual(['a', 'b', 'c'])
  })
})
