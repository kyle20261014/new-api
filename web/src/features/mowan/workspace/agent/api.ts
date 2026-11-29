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
import type { ApiResponse } from '@/features/keys/types'
import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

import type {
  ActivateSkillResponse,
  ActiveSkillsSummary,
  AdvancedSettingsResponse,
  MemoryInterviewStartResponse,
  MemoryListResponse,
  MemoryTidyLogItem,
  PolishSkillResponse,
  SkillImportParsed,
  SkillSortOrder,
  SkillSourceFilter,
  UserAdvancedSettings,
  UserMemoryItem,
  WorkspaceSkillItem,
} from './types'

// ============================================================================
// Cross-Component Workspace Agent Events (Zero Tight Coupling)
// ============================================================================

export const EVENT_OPEN_CONVERSATION = 'mowan:open-conversation'
export const EVENT_OPEN_ADVANCED_SETTINGS = 'mowan:open-advanced-settings'
export const EVENT_ADVANCED_SETTINGS_SAVED = 'mowan:advanced-settings-saved'
export const EVENT_OPEN_MEMORY = 'mowan-workspace:open-memory'
export const EVENT_OPEN_SKILLS = 'mowan-workspace:open-skills'

export interface OpenAdvancedSettingsDetail {
  scrollToRow?: string
  multiModel?: boolean
}

export function dispatchOpenConversation(conversationId: string): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent(EVENT_OPEN_CONVERSATION, { detail: { conversationId } })
  )
}

export function dispatchOpenAdvancedSettings(
  detail?: OpenAdvancedSettingsDetail
): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent(EVENT_OPEN_ADVANCED_SETTINGS, { detail: detail ?? {} })
  )
}

// ============================================================================
// A16 — Advanced Settings API
// ============================================================================

export async function getAdvancedSettings(
  multiModel = false,
  signal?: AbortSignal
): Promise<AdvancedSettingsResponse> {
  const res = await api.get<ApiResponse<AdvancedSettingsResponse>>(
    '/api/mowan/workspace/agent/settings',
    {
      params: multiModel ? { multi_model: 'true' } : undefined,
      signal,
      disableDuplicate: true,
    }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing advanced settings payload')
  return body.data
}

export async function saveAdvancedSettings(
  payload: UserAdvancedSettings
): Promise<{ settings: UserAdvancedSettings }> {
  const res = await api.put<ApiResponse<{ settings: UserAdvancedSettings }>>(
    '/api/mowan/workspace/agent/settings',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing saved settings payload')
  return body.data
}

export async function resetAdvancedSettings(): Promise<{
  settings: UserAdvancedSettings
}> {
  const res = await api.post<ApiResponse<{ settings: UserAdvancedSettings }>>(
    '/api/mowan/workspace/agent/settings/reset'
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing reset settings payload')
  return body.data
}

// ============================================================================
// A18 — Long-Term Memory API
// ============================================================================

export async function listUserMemories(
  params?: { category?: string; q?: string },
  signal?: AbortSignal
): Promise<MemoryListResponse> {
  const res = await api.get<ApiResponse<MemoryListResponse>>(
    '/api/mowan/workspace/agent/memories',
    { params, signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return (
    body.data ?? {
      items: [],
      total: 0,
      long_term_memory_enabled: true,
      auto_recall_enabled: true,
      memory_bg_tidy_enabled: false,
    }
  )
}

export async function createUserMemory(payload: {
  category: string
  content: string
  image_asset_id?: string
  image_url?: string
}): Promise<UserMemoryItem> {
  const res = await api.post<ApiResponse<UserMemoryItem>>(
    '/api/mowan/workspace/agent/memories',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing created memory payload')
  return body.data
}

export async function updateUserMemory(
  id: string,
  payload: {
    category?: string
    content?: string
    image_asset_id?: string
    image_url?: string
  }
): Promise<UserMemoryItem> {
  const res = await api.put<ApiResponse<UserMemoryItem>>(
    `/api/mowan/workspace/agent/memories/${encodeURIComponent(id)}`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated memory payload')
  return body.data
}

export async function deleteUserMemory(id: string): Promise<void> {
  const res = await api.delete<ApiResponse>(
    `/api/mowan/workspace/agent/memories/${encodeURIComponent(id)}`
  )
  requireServerSuccess(res.data)
}

export async function startMemoryInterview(
  modelName?: string
): Promise<MemoryInterviewStartResponse> {
  const res = await api.post<ApiResponse<MemoryInterviewStartResponse>>(
    '/api/mowan/workspace/agent/memories/interview/start',
    { model_name: modelName ?? '' }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing interview payload')
  return body.data
}

export async function runMemoryTidy(): Promise<MemoryTidyLogItem> {
  const res = await api.post<ApiResponse<MemoryTidyLogItem>>(
    '/api/mowan/workspace/agent/memories/tidy'
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing tidy result payload')
  return body.data
}

export async function listMemoryTidyLogs(
  signal?: AbortSignal
): Promise<MemoryTidyLogItem[]> {
  const res = await api.get<ApiResponse<{ items: MemoryTidyLogItem[] }>>(
    '/api/mowan/workspace/agent/memories/tidy/logs',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function rollbackMemoryTidy(
  logId: string
): Promise<{ log: MemoryTidyLogItem; restored_count: number }> {
  const res = await api.post<
    ApiResponse<{ log: MemoryTidyLogItem; restored_count: number }>
  >(
    `/api/mowan/workspace/agent/memories/tidy/${encodeURIComponent(logId)}/rollback`
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing rollback payload')
  return body.data
}

// ============================================================================
// A19 — Skills Plaza API
// ============================================================================

export async function listWorkspaceSkills(
  params?: {
    source?: SkillSourceFilter
    category?: string
    q?: string
    sort?: SkillSortOrder
  },
  signal?: AbortSignal
): Promise<{ items: WorkspaceSkillItem[]; active: ActiveSkillsSummary }> {
  const res = await api.get<
    ApiResponse<{ items: WorkspaceSkillItem[]; active: ActiveSkillsSummary }>
  >('/api/mowan/workspace/agent/skills', {
    params,
    signal,
    disableDuplicate: true,
  })
  const body = requireServerSuccess(res.data)
  return (
    body.data ?? {
      items: [],
      active: {
        resident: null,
        on_demand: [],
        on_demand_count: 0,
        max_on_demand: 30,
        resident_limit: 30000,
        on_demand_max_len: 50000,
      },
    }
  )
}

export async function getActiveWorkspaceSkills(
  signal?: AbortSignal
): Promise<ActiveSkillsSummary> {
  const res = await api.get<ApiResponse<ActiveSkillsSummary>>(
    '/api/mowan/workspace/agent/skills/active',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return (
    body.data ?? {
      resident: null,
      on_demand: [],
      on_demand_count: 0,
      max_on_demand: 30,
      resident_limit: 30000,
      on_demand_max_len: 50000,
    }
  )
}

export async function createWorkspaceSkill(payload: {
  name: string
  avatar?: string
  category: string
  description?: string
  content: string
  required_tools: string[]
  is_public: boolean
  check_only: boolean
}): Promise<WorkspaceSkillItem> {
  const res = await api.post<ApiResponse<WorkspaceSkillItem>>(
    '/api/mowan/workspace/agent/skills',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing created skill payload')
  return body.data
}

export async function updateWorkspaceSkill(
  id: string,
  payload: {
    name: string
    avatar?: string
    category: string
    description?: string
    content: string
    required_tools: string[]
    is_public: boolean
    check_only: boolean
  }
): Promise<WorkspaceSkillItem> {
  const res = await api.put<ApiResponse<WorkspaceSkillItem>>(
    `/api/mowan/workspace/agent/skills/${encodeURIComponent(id)}`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated skill payload')
  return body.data
}

export async function deleteWorkspaceSkill(id: string): Promise<void> {
  const res = await api.delete<ApiResponse>(
    `/api/mowan/workspace/agent/skills/${encodeURIComponent(id)}`
  )
  requireServerSuccess(res.data)
}

export async function activateWorkspaceSkill(
  id: string,
  payload: { mode: 'resident' | 'on_demand'; auto_enable_free_tools?: boolean }
): Promise<ActivateSkillResponse> {
  const res = await api.post<ApiResponse<ActivateSkillResponse>>(
    `/api/mowan/workspace/agent/skills/${encodeURIComponent(id)}/activate`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing activation result payload')
  return body.data
}

export async function deactivateWorkspaceSkill(
  id: string
): Promise<ActiveSkillsSummary> {
  const res = await api.delete<ApiResponse<{ active: ActiveSkillsSummary }>>(
    `/api/mowan/workspace/agent/skills/${encodeURIComponent(id)}/activate`
  )
  const body = requireServerSuccess(res.data)
  return (
    body.data?.active ?? {
      resident: null,
      on_demand: [],
      on_demand_count: 0,
      max_on_demand: 30,
      resident_limit: 30000,
      on_demand_max_len: 50000,
    }
  )
}

export async function polishSkillPrompt(payload: {
  model_name?: string
  content: string
  target_mode?: 'resident' | 'on_demand'
}): Promise<PolishSkillResponse> {
  const res = await api.post<ApiResponse<PolishSkillResponse>>(
    '/api/mowan/workspace/agent/skills/polish',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing polish result payload')
  return body.data
}

export async function validateSkillImport(payload: {
  filename: string
  raw_text: string
  target_mode?: 'resident' | 'on_demand'
}): Promise<SkillImportParsed> {
  const res = await api.post<ApiResponse<SkillImportParsed>>(
    '/api/mowan/workspace/agent/skills/import/validate',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing parsed import payload')
  return body.data
}

export async function reportWorkspaceSkill(
  id: string,
  payload: { reason: string; detail?: string }
): Promise<void> {
  const res = await api.post<ApiResponse>(
    `/api/mowan/workspace/agent/skills/${encodeURIComponent(id)}/report`,
    payload
  )
  requireServerSuccess(res.data)
}

export async function installWorkspaceSkill(
  id: string
): Promise<WorkspaceSkillItem> {
  const res = await api.post<ApiResponse<WorkspaceSkillItem>>(
    `/api/mowan/workspace/agent/skills/${encodeURIComponent(id)}/install`
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing installed skill payload')
  return body.data
}
