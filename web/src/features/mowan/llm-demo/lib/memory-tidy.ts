import type { MemoryItem, MemoryTidyRecord } from '../types'
import { newId } from './format'

export type TidyMode = 'manual' | 'background'

export interface TidyPlan {
  before: number
  after: number
  kept: MemoryItem[]
  removed: MemoryItem[]
}

function memoryKey(memory: MemoryItem): string {
  return `${memory.category}::${memory.content.trim().toLowerCase()}`
}

/**
 * Manual tidy is an explicit user action and may merge every duplicate.
 * Background tidy protects manual memories and may remove at most 40%.
 */
export function planTidy(memories: MemoryItem[], mode: TidyMode): TidyPlan {
  const before = memories.length
  const seen = new Set<string>()
  const duplicates: MemoryItem[] = []

  for (const memory of memories) {
    const key = memoryKey(memory)
    if (seen.has(key)) {
      if (mode === 'manual' || memory.source !== 'manual') {
        duplicates.push(memory)
      }
      continue
    }
    seen.add(key)
  }

  const limit =
    mode === 'background' ? Math.floor(before * 0.4) : duplicates.length
  const removed = duplicates.slice(0, limit)
  const removedIds = new Set(removed.map((memory) => memory.id))
  const kept = memories.filter((memory) => !removedIds.has(memory.id))

  return { before, after: kept.length, kept, removed }
}

export function createTidyRecord(
  plan: TidyPlan,
  summary: string,
  trigger: TidyMode
): MemoryTidyRecord {
  return {
    id: newId('tidy'),
    createdAt: Date.now(),
    before: plan.before,
    after: plan.after,
    removedIds: plan.removed.map((memory) => memory.id),
    removed: plan.removed,
    summary,
    trigger,
  }
}
