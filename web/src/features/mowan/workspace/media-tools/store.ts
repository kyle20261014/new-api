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
import { create } from 'zustand'

import {
  getDefaultOperationForMedia,
  getDefaultParamsForOperation,
  MEDIA_OPERATION_MAP,
} from './operations'
import type {
  MediaCategory,
  MediaConfirmPlan,
  MediaConfirmRequest,
  MediaJobRecord,
  MediaOperationId,
  MediaOperationParams,
  MediaProcessorPrefill,
} from './types'

export interface LocalCanvasHistoryEntry {
  job: MediaJobRecord
  blob: Blob
  objectUrl: string
}

export interface MediaToolsState {
  open: boolean
  activeTab: 'workbench' | 'history'
  activeCategory: MediaCategory
  selectedOperation: MediaOperationId
  params: MediaOperationParams
  prefill: MediaProcessorPrefill | null
  confirmRequest: MediaConfirmRequest | null
  localCanvasHistory: LocalCanvasHistoryEntry[]
  openProcessor: (prefill?: MediaProcessorPrefill) => void
  closeProcessor: () => void
  setActiveTab: (tab: 'workbench' | 'history') => void
  setCategory: (category: MediaCategory) => void
  setOperation: (op: MediaOperationId) => void
  setParams: (patch: Partial<MediaOperationParams>) => void
  resetPrefill: () => void
  openConfirm: (request: MediaConfirmRequest) => void
  closeConfirm: () => void
  addLocalCanvasHistory: (entry: LocalCanvasHistoryEntry) => void
  removeLocalCanvasHistory: (jobId: string) => void
  markLocalCanvasSaved: (jobId: string, assetId: string) => void
}

const MAX_LOCAL_CANVAS_HISTORY = 20

export const useMediaToolsStore = create<MediaToolsState>((set) => ({
  open: false,
  activeTab: 'workbench',
  activeCategory: 'probe',
  selectedOperation: 'query',
  params: {},
  prefill: null,
  confirmRequest: null,
  localCanvasHistory: [],

  openProcessor: (prefill) => {
    if (!prefill) {
      set({ open: true, activeTab: 'workbench' })
      return
    }
    const targetOp = prefill.operation
    let category: MediaCategory
    let operation: MediaOperationId
    if (targetOp && MEDIA_OPERATION_MAP[targetOp]) {
      category = MEDIA_OPERATION_MAP[targetOp].category
      operation = targetOp
    } else {
      const defaults = getDefaultOperationForMedia(prefill.mediaType)
      category = defaults.category
      operation = defaults.operation
    }
    const mergedParams: MediaOperationParams = {
      ...getDefaultParamsForOperation(operation),
      ...prefill.initialParams,
    }
    set({
      open: true,
      activeTab: 'workbench',
      activeCategory: category,
      selectedOperation: operation,
      params: mergedParams,
      prefill,
    })
  },

  closeProcessor: () => set({ open: false }),

  setActiveTab: (activeTab) => set({ activeTab }),

  setCategory: (activeCategory) => {
    const firstByCategory: Record<MediaCategory, MediaOperationId> = {
      probe: 'query',
      image: 'convert',
      video: 'trim',
      audio: 'volume',
    }
    const nextOp = firstByCategory[activeCategory]
    set({
      activeCategory,
      selectedOperation: nextOp,
      params: getDefaultParamsForOperation(nextOp),
    })
  },

  setOperation: (selectedOperation) => {
    const spec = MEDIA_OPERATION_MAP[selectedOperation]
    set({
      activeCategory: spec.category,
      selectedOperation,
      params: getDefaultParamsForOperation(selectedOperation),
    })
  },

  setParams: (patch) =>
    set((state) => ({
      params: { ...state.params, ...patch },
    })),

  resetPrefill: () => set({ prefill: null }),

  openConfirm: (confirmRequest) => set({ confirmRequest }),

  closeConfirm: () => set({ confirmRequest: null }),

  addLocalCanvasHistory: (entry) =>
    set((state) => {
      const next = [entry, ...state.localCanvasHistory]
      if (next.length > MAX_LOCAL_CANVAS_HISTORY) {
        const evicted = next.slice(MAX_LOCAL_CANVAS_HISTORY)
        for (const item of evicted) {
          try {
            URL.revokeObjectURL(item.objectUrl)
          } catch {
            // ignore revoke errors in non-browser envs
          }
        }
        return { localCanvasHistory: next.slice(0, MAX_LOCAL_CANVAS_HISTORY) }
      }
      return { localCanvasHistory: next }
    }),

  removeLocalCanvasHistory: (jobId) =>
    set((state) => {
      const target = state.localCanvasHistory.find(
        (item) => item.job.id === jobId
      )
      if (target) {
        try {
          URL.revokeObjectURL(target.objectUrl)
        } catch {
          // ignore
        }
      }
      return {
        localCanvasHistory: state.localCanvasHistory.filter(
          (item) => item.job.id !== jobId
        ),
      }
    }),

  markLocalCanvasSaved: (jobId, assetId) =>
    set((state) => ({
      localCanvasHistory: state.localCanvasHistory.map((item) =>
        item.job.id === jobId
          ? { ...item, job: { ...item.job, saved_asset_id: assetId } }
          : item
      ),
    })),
}))

/**
 * Global imperative seam invoked from:
 * - Workspace toolbar / stage trigger (Entry 1)
 * - Asset Library cards & Image/Video/Audio generation result cards (Entry 2)
 * - Inline chat processed media cards (Entry 3)
 */
export function openMediaProcessor(prefill?: MediaProcessorPrefill): void {
  useMediaToolsStore.getState().openProcessor(prefill)
}

export function closeMediaProcessor(): void {
  useMediaToolsStore.getState().closeProcessor()
}

/**
 * Imperative pre-execution confirmation seam for in-chat media processing (W-43).
 */
export function openMediaConfirm(request: MediaConfirmRequest): void {
  useMediaToolsStore.getState().openConfirm(request)
}

export function closeMediaConfirm(): void {
  useMediaToolsStore.getState().closeConfirm()
}

export function requestMediaProcessingConfirm(
  request: Omit<MediaConfirmRequest, 'onConfirm' | 'onCancel'>
): Promise<MediaConfirmPlan | null> {
  return new Promise((resolve) => {
    openMediaConfirm({
      ...request,
      onConfirm: (plan) => {
        closeMediaConfirm()
        resolve(plan)
      },
      onCancel: () => {
        closeMediaConfirm()
        resolve(null)
      },
    })
  })
}
