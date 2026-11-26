import type { AttachmentRef, MediaTask, ReferenceMethod } from '../types'

export type ReferenceMethodFilter = 'all' | 'reference' | 'extend'

export type WebSearchFilter = 'all' | 'on' | 'off'

const EXTENSION_MODE = /续写|延长|extend/i
const TEXT_MODE = /文生|文生视频|自动|text|t2v/i

// Source observation only exposed these two real task methods. Material kinds
// (image/video/audio) remain task facts and must not become filter options.
export function deriveReferenceMethod(
  params: Record<string, string>,
  materials: AttachmentRef[]
): ReferenceMethod {
  const mode = (params.mode ?? '').trim()
  if (EXTENSION_MODE.test(mode)) return 'extend'
  if (materials.length > 0) return 'reference'
  if (TEXT_MODE.test(mode)) return 'none'
  return 'unknown'
}

const WEB_SEARCH_ON = new Set(['开启', '联网搜索', '开启搜索', 'true', 'on'])
const WEB_SEARCH_OFF = new Set(['关闭', '关闭搜索', 'false', 'off'])

export function parseWebSearch(
  params: Record<string, string | boolean | undefined>
): boolean | undefined {
  const value = params.webSearch
  if (typeof value === 'boolean') return value
  if (typeof value !== 'string') return undefined
  const normalized = value.trim().toLowerCase()
  if (!normalized) return undefined
  if (WEB_SEARCH_ON.has(normalized)) return true
  if (WEB_SEARCH_OFF.has(normalized)) return false
  return undefined
}

export function taskReferenceMethod(task: MediaTask): ReferenceMethod {
  return (
    task.referenceMethod ?? deriveReferenceMethod(task.params, task.materials)
  )
}

export function taskWebSearch(task: MediaTask): boolean | undefined {
  return task.webSearch ?? parseWebSearch(task.params)
}

export function matchesReferenceMethod(
  task: MediaTask,
  filter: ReferenceMethodFilter
): boolean {
  if (filter === 'all') return true
  const method = taskReferenceMethod(task)
  if (filter === 'reference') return method === 'reference'
  return method === 'extend'
}

export function matchesWebSearch(
  task: MediaTask,
  filter: WebSearchFilter
): boolean {
  if (filter === 'all') return true
  const webSearch = taskWebSearch(task)
  if (webSearch === undefined) return false
  return filter === 'on' ? webSearch : !webSearch
}
