/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { QueryClient } from '@tanstack/react-query'
import { create } from 'zustand'

import type {
  StudioCategory,
  StudioRefAsset,
  StudioTaskItem,
  StudioTaskStatus,
  TaskListParams,
} from './types'

const RECENT_RECONCILED_TTL_MS = 15_000
const MAX_LOCAL_KEY_CACHE_SIZE = 200
const FAST_POLL_WINDOW_SEC = 30
const FAST_POLL_MS = 1500
const SLOW_POLL_MS = 3000

export interface StudioOptimisticEntry {
  localKey: string
  clientTaskId: string
  category: StudioCategory
  modelName: string
  task: StudioTaskItem
  onRetry?: () => void
  onRestore?: () => void
}

interface RecentReconciledEntry {
  task: StudioTaskItem
  expiresAt: number
}

interface StudioOptimisticState {
  entries: StudioOptimisticEntry[]
  recentlyReconciled: Record<string, RecentReconciledEntry>
  localKeyByServerId: Record<string, string>
  scrollSignalByCategory: Record<StudioCategory, number>
  addOptimistic: (entry: StudioOptimisticEntry) => void
  markSubmitting: (localKey: string) => void
  markFailed: (localKey: string, errorMessage: string) => void
  reconcileSuccess: (
    localKey: string,
    serverTask: StudioTaskItem,
    queryClient: QueryClient
  ) => void
  removeOptimistic: (localKey: string) => void
  acknowledgeServerTasks: (serverIds: string[]) => void
  forgetServerTasks: (serverIds: string[]) => void
  clearScope: (
    clearScope: 'failed' | 'all',
    category: StudioCategory,
    modelName?: string
  ) => void
}

export function generateClientTaskId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replaceAll('-', '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14)
  return `cli_${Date.now().toString(36)}_${rand}`
}

export function buildOptimisticStudioTask(args: {
  localKey: string
  category: StudioCategory
  modelName: string
  protocol: string
  prompt: string
  params: Record<string, unknown>
  referenceAssets?: StudioRefAsset[]
  smartDuration?: boolean
  smartDurationMaxSec?: number
}): StudioTaskItem {
  const nowSec = Math.floor(Date.now() / 1000)
  return {
    id: args.localKey,
    local_key: args.localKey,
    _optimistic: true,
    _submitting: true,
    user_id: 0,
    category: args.category,
    model_name: args.modelName,
    gateway_task_id: '',
    protocol: args.protocol,
    status: 'queued',
    prompt: args.prompt,
    params: args.params,
    outputs: [],
    reference_assets: args.referenceAssets ?? [],
    channel_id: 0,
    channel_name: '',
    pre_deducted_quota: 0,
    settled_quota: 0,
    refunded_quota: 0,
    refund_status: 'none',
    smart_duration: Boolean(args.smartDuration),
    smart_duration_max_sec: args.smartDurationMaxSec ?? 0,
    actual_duration_sec: 0,
    upstream_error: '',
    progress: 5,
    created_at: nowSec,
    updated_at: nowSec,
    finished_at: 0,
  }
}

export function upsertServerTaskInCache(
  serverTask: StudioTaskItem,
  queryClient: QueryClient
): void {
  const queries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ['workspace', 'studios', 'tasks'] })

  for (const query of queries) {
    const params = query.queryKey[3] as TaskListParams | undefined
    if (params?.category && params.category !== serverTask.category) continue
    if (
      params?.scope === 'current' &&
      params.model &&
      params.model !== serverTask.model_name
    ) {
      continue
    }
    if (params?.status && params.status !== 'all') {
      if (params.status === 'active') {
        if (serverTask.status !== 'queued' && serverTask.status !== 'running') {
          continue
        }
      } else if (params.status !== serverTask.status) {
        continue
      }
    }
    if (params?.q) {
      const needle = params.q.trim().toLowerCase()
      if (
        needle &&
        !serverTask.prompt.toLowerCase().includes(needle) &&
        !serverTask.model_name.toLowerCase().includes(needle)
      ) {
        continue
      }
    }

    queryClient.setQueryData<{ items: StudioTaskItem[]; total: number }>(
      query.queryKey,
      (old) => {
        if (!old) {
          return { items: [serverTask], total: 1 }
        }
        const existingIdx = old.items.findIndex(
          (item) => item.id === serverTask.id
        )
        if (existingIdx >= 0) {
          const next = [...old.items]
          next[existingIdx] = serverTask
          return { items: next, total: old.total }
        }
        const nextItems =
          params?.sort === 'oldest'
            ? [...old.items, serverTask]
            : [serverTask, ...old.items]
        return {
          items: nextItems,
          total: Math.max(old.total + 1, nextItems.length),
        }
      }
    )
  }
}

export const useStudioOptimisticTasksStore = create<StudioOptimisticState>(
  (set) => ({
    entries: [],
    recentlyReconciled: {},
    localKeyByServerId: {},
    scrollSignalByCategory: { image: 0, video: 0, audio: 0 },

    addOptimistic: (entry) =>
      set((state) => ({
        entries: [
          entry,
          ...state.entries.filter((e) => e.localKey !== entry.localKey),
        ],
        scrollSignalByCategory: {
          ...state.scrollSignalByCategory,
          [entry.category]:
            (state.scrollSignalByCategory[entry.category] ?? 0) + 1,
        },
      })),

    markSubmitting: (localKey) =>
      set((state) => ({
        entries: state.entries.map((entry) =>
          entry.localKey === localKey
            ? {
                ...entry,
                task: {
                  ...entry.task,
                  status: 'queued',
                  progress: 5,
                  upstream_error: '',
                  _submitting: true,
                  updated_at: Math.floor(Date.now() / 1000),
                },
              }
            : entry
        ),
      })),

    markFailed: (localKey, errorMessage) =>
      set((state) => ({
        entries: state.entries.map((entry) =>
          entry.localKey === localKey
            ? {
                ...entry,
                task: {
                  ...entry.task,
                  status: 'failed',
                  progress: 100,
                  upstream_error: errorMessage,
                  _submitting: false,
                  updated_at: Math.floor(Date.now() / 1000),
                },
              }
            : entry
        ),
      })),

    reconcileSuccess: (localKey, serverTask, queryClient) => {
      const now = Date.now()
      const taskWithKey: StudioTaskItem = {
        ...serverTask,
        local_key: localKey,
      }
      set((state) => {
        const nextRecent: Record<string, RecentReconciledEntry> = {}
        for (const [id, rec] of Object.entries(state.recentlyReconciled)) {
          if (rec.expiresAt > now) {
            nextRecent[id] = rec
          }
        }
        nextRecent[serverTask.id] = {
          task: taskWithKey,
          expiresAt: now + RECENT_RECONCILED_TTL_MS,
        }
        const nextKeyMap: Record<string, string> = {
          ...state.localKeyByServerId,
          [serverTask.id]: localKey,
        }
        const keyEntries = Object.entries(nextKeyMap)
        const prunedKeyMap =
          keyEntries.length > MAX_LOCAL_KEY_CACHE_SIZE
            ? Object.fromEntries(keyEntries.slice(-MAX_LOCAL_KEY_CACHE_SIZE))
            : nextKeyMap
        return {
          entries: state.entries.filter((e) => e.localKey !== localKey),
          localKeyByServerId: prunedKeyMap,
          recentlyReconciled: nextRecent,
        }
      })
      upsertServerTaskInCache(taskWithKey, queryClient)
    },

    removeOptimistic: (localKey) =>
      set((state) => ({
        entries: state.entries.filter((e) => e.localKey !== localKey),
      })),

    acknowledgeServerTasks: (serverIds) => {
      if (serverIds.length === 0) return
      set((state) => {
        let changed = false
        const idSet = new Set(serverIds)
        const now = Date.now()
        const nextRecent: Record<string, RecentReconciledEntry> = {}
        for (const [id, rec] of Object.entries(state.recentlyReconciled)) {
          if (idSet.has(id) || rec.expiresAt <= now) {
            changed = true
            continue
          }
          nextRecent[id] = rec
        }
        return changed ? { recentlyReconciled: nextRecent } : state
      })
    },

    forgetServerTasks: (serverIds) => {
      if (serverIds.length === 0) return
      set((state) => {
        let changed = false
        const idSet = new Set(serverIds)
        const nextRecent: Record<string, RecentReconciledEntry> = {}
        for (const [id, rec] of Object.entries(state.recentlyReconciled)) {
          if (idSet.has(id)) {
            changed = true
            continue
          }
          nextRecent[id] = rec
        }
        const nextKeyMap: Record<string, string> = {}
        for (const [id, key] of Object.entries(state.localKeyByServerId)) {
          if (idSet.has(id)) {
            changed = true
            continue
          }
          nextKeyMap[id] = key
        }
        return changed
          ? { recentlyReconciled: nextRecent, localKeyByServerId: nextKeyMap }
          : state
      })
    },

    clearScope: (clearScope, category, modelName) =>
      set((state) => {
        const matchesTask = (task: StudioTaskItem) => {
          if (task.category !== category) return false
          if (modelName && task.model_name !== modelName) return false
          if (clearScope === 'failed') {
            return task.status === 'failed' || task.status === 'cancelled'
          }
          return true
        }
        const nextEntries = state.entries.filter(
          (entry) => entry.task._submitting || !matchesTask(entry.task)
        )
        const nextRecent: Record<string, RecentReconciledEntry> = {}
        for (const [id, rec] of Object.entries(state.recentlyReconciled)) {
          if (!matchesTask(rec.task)) {
            nextRecent[id] = rec
          }
        }
        return {
          entries: nextEntries,
          recentlyReconciled: nextRecent,
        }
      }),
  })
)

export function resetStudioOptimisticTasksStore(): void {
  useStudioOptimisticTasksStore.setState({
    entries: [],
    recentlyReconciled: {},
    localKeyByServerId: {},
    scrollSignalByCategory: { image: 0, video: 0, audio: 0 },
  })
}

export function getStudioTaskPollInterval(
  items: StudioTaskItem[]
): number | false {
  const activeServerTasks = items.filter(
    (item) =>
      !item._optimistic &&
      (item.status === 'queued' || item.status === 'running')
  )
  if (activeServerTasks.length === 0) return false
  const nowSec = Math.floor(Date.now() / 1000)
  const needsFastPoll = activeServerTasks.some(
    (item) =>
      !item.gateway_task_id || nowSec - item.created_at < FAST_POLL_WINDOW_SEC
  )
  return needsFastPoll ? FAST_POLL_MS : SLOW_POLL_MS
}

export function getStudioTaskPollIntervalForView(
  serverItems: StudioTaskItem[],
  view: {
    category: StudioCategory
    scope: 'current' | 'all'
    modelName?: string
  }
): number | false {
  const baseInterval = getStudioTaskPollInterval(serverItems)
  if (baseInterval === FAST_POLL_MS) return FAST_POLL_MS

  const serverIds = new Set(serverItems.map((item) => item.id))
  const now = Date.now()
  const recentlyReconciled =
    useStudioOptimisticTasksStore.getState().recentlyReconciled
  for (const rec of Object.values(recentlyReconciled)) {
    if (rec.expiresAt <= now) continue
    if (serverIds.has(rec.task.id)) continue
    if (rec.task.category !== view.category) continue
    if (
      view.scope === 'current' &&
      view.modelName &&
      rec.task.model_name !== view.modelName
    ) {
      continue
    }
    return FAST_POLL_MS
  }
  return baseInterval
}

export function mergeStudioTasksForView(args: {
  serverTasks: StudioTaskItem[]
  entries: StudioOptimisticEntry[]
  recentlyReconciled: Record<string, RecentReconciledEntry>
  localKeyByServerId: Record<string, string>
  category: StudioCategory
  scope: 'current' | 'all'
  modelName?: string
  statusFilter?: 'all' | StudioTaskStatus
  search?: string
  sort?: 'newest' | 'oldest'
}): StudioTaskItem[] {
  const {
    serverTasks,
    entries,
    recentlyReconciled,
    localKeyByServerId,
    category,
    scope,
    modelName,
    statusFilter = 'all',
    search = '',
    sort = 'newest',
  } = args

  const needle = search.trim().toLowerCase()
  const matchesView = (task: StudioTaskItem): boolean => {
    if (task.category !== category) return false
    if (scope === 'current' && modelName && task.model_name !== modelName) {
      return false
    }
    if (statusFilter !== 'all' && task.status !== statusFilter) {
      return false
    }
    if (
      needle &&
      !task.prompt.toLowerCase().includes(needle) &&
      !task.model_name.toLowerCase().includes(needle)
    ) {
      return false
    }
    return true
  }

  const seenIds = new Set<string>()
  const normalizedServer: StudioTaskItem[] = []
  for (const item of serverTasks) {
    seenIds.add(item.id)
    const mappedKey = localKeyByServerId[item.id] ?? item.local_key
    normalizedServer.push(
      mappedKey && item.local_key !== mappedKey
        ? { ...item, local_key: mappedKey }
        : item
    )
  }

  const now = Date.now()
  const missingRecent: StudioTaskItem[] = []
  for (const rec of Object.values(recentlyReconciled)) {
    if (rec.expiresAt <= now) continue
    if (seenIds.has(rec.task.id)) continue
    if (!matchesView(rec.task)) continue
    seenIds.add(rec.task.id)
    missingRecent.push(rec.task)
  }

  const matchingOptimistic: StudioTaskItem[] = []
  for (const entry of entries) {
    if (seenIds.has(entry.task.id)) continue
    if (!matchesView(entry.task)) continue
    seenIds.add(entry.task.id)
    matchingOptimistic.push(entry.task)
  }

  if (sort === 'oldest') {
    return [...normalizedServer, ...missingRecent, ...matchingOptimistic]
  }
  return [...matchingOptimistic, ...missingRecent, ...normalizedServer]
}
