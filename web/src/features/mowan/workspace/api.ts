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
  AdminModelListItem,
  AdminModelMetaRecord,
  AdminPromptExpertInput,
  AdminPromptExpertRecord,
  AdminSiteMessageRecord,
  AdminSkillReportRecord,
  AdminUpsertSkillInput,
  AdminVoiceCloneFeeConfig,
  AdminWorkspaceSkillRecord,
  HelpArticleCategory,
  HelpArticleItem,
  ModelRoutingView,
  PromptExpertKind,
  SiteMessageCategory,
  SiteMessageItem,
  SupportConfig,
  TicketStatus,
  UserPrefs,
  VendorCountItem,
  WorkKindFilter,
  WorkRangeFilter,
  WorkspaceBootstrapData,
  WorkspaceChatRelayDefaults,
  WorkspaceDisabledModelsConfig,
  WorkspaceModelItem,
  WorkspaceRoutingStrategy,
  WorkspaceTicketItem,
  WorkspaceWorkItem,
} from './types'

export async function getWorkspaceBootstrap(
  signal?: AbortSignal
): Promise<WorkspaceBootstrapData> {
  const res = await api.get<ApiResponse<WorkspaceBootstrapData>>(
    '/api/mowan/workspace/bootstrap',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing bootstrap payload')
  return body.data
}

export async function updateWorkspacePrefs(
  patch: Partial<{
    theme_preset: UserPrefs['theme_preset']
    custom_bg_color: string
    custom_bg_url: string
    locale: string
    sidebar_collapsed: boolean
    privacy_mode: boolean
    low_balance_alert: boolean
    pinned_models: string[]
    mine_models: string[]
    enter_to_send: boolean
    routing_strategy: UserPrefs['routing_strategy']
  }>
): Promise<UserPrefs> {
  const res = await api.put<ApiResponse<UserPrefs>>(
    '/api/mowan/workspace/prefs',
    patch
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing preferences payload')
  return body.data
}

export async function getWorkspaceModels(signal?: AbortSignal): Promise<{
  items: WorkspaceModelItem[]
  vendors: VendorCountItem[]
}> {
  const res = await api.get<
    ApiResponse<{ items: WorkspaceModelItem[]; vendors: VendorCountItem[] }>
  >('/api/mowan/workspace/models', { signal, disableDuplicate: true })
  const body = requireServerSuccess(res.data)
  return body.data ?? { items: [], vendors: [] }
}

export async function getWorkspaceRouting(
  model: string,
  signal?: AbortSignal
): Promise<ModelRoutingView> {
  const res = await api.get<ApiResponse<ModelRoutingView>>(
    '/api/mowan/workspace/routing',
    { params: { model }, signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing routing view')
  return body.data
}

export async function saveWorkspaceRouting(payload: {
  model: string
  strategy: WorkspaceRoutingStrategy
  manual_channel_id?: number | null
  participating_channel_ids?: number[]
  excluded_channel_ids?: number[]
}): Promise<ModelRoutingView> {
  const res = await api.put<ApiResponse<ModelRoutingView>>(
    '/api/mowan/workspace/routing',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated routing view')
  return body.data
}

export async function getWorkspaceWorks(
  params: { kind?: WorkKindFilter; range?: WorkRangeFilter },
  signal?: AbortSignal
): Promise<WorkspaceWorkItem[]> {
  const res = await api.get<ApiResponse<{ items: WorkspaceWorkItem[] }>>(
    '/api/mowan/workspace/works',
    { params, signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function batchDeleteWorkspaceWorks(
  keys: string[]
): Promise<{ deleted: number }> {
  const res = await api.post<ApiResponse<{ deleted: number }>>(
    '/api/mowan/workspace/works/batch-delete',
    { keys }
  )
  const body = requireServerSuccess(res.data)
  return body.data ?? { deleted: 0 }
}

export async function getWorkspaceMessages(
  category: 'all' | SiteMessageCategory,
  signal?: AbortSignal
): Promise<{ items: SiteMessageItem[]; unread_count: number }> {
  const res = await api.get<
    ApiResponse<{ items: SiteMessageItem[]; unread_count: number }>
  >('/api/mowan/workspace/messages', {
    params: { category },
    signal,
    disableDuplicate: true,
  })
  const body = requireServerSuccess(res.data)
  return body.data ?? { items: [], unread_count: 0 }
}

export async function markWorkspaceMessageRead(
  id: number
): Promise<{ unread_count: number }> {
  const res = await api.post<ApiResponse<{ unread_count: number }>>(
    `/api/mowan/workspace/messages/${id}/read`
  )
  const body = requireServerSuccess(res.data)
  return body.data ?? { unread_count: 0 }
}

export async function markAllWorkspaceMessagesRead(): Promise<{
  unread_count: number
}> {
  const res = await api.post<ApiResponse<{ unread_count: number }>>(
    '/api/mowan/workspace/messages/read-all'
  )
  const body = requireServerSuccess(res.data)
  return body.data ?? { unread_count: 0 }
}

export async function deleteWorkspaceMessages(
  ids: number[]
): Promise<{ deleted: number; unread_count: number }> {
  const res = await api.post<
    ApiResponse<{ deleted: number; unread_count: number }>
  >('/api/mowan/workspace/messages/delete', { ids })
  const body = requireServerSuccess(res.data)
  return body.data ?? { deleted: 0, unread_count: 0 }
}

export async function getWorkspaceComplaints(
  signal?: AbortSignal
): Promise<WorkspaceTicketItem[]> {
  const res = await api.get<ApiResponse<{ items: WorkspaceTicketItem[] }>>(
    '/api/mowan/workspace/complaints',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function createWorkspaceComplaint(payload: {
  category: string
  title?: string
  content: string
  contact?: string
  evidence_urls: string[]
}): Promise<WorkspaceTicketItem> {
  const res = await api.post<ApiResponse<WorkspaceTicketItem>>(
    '/api/mowan/workspace/complaints',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing complaint response')
  return body.data
}

export async function getWorkspaceFeedbacks(
  signal?: AbortSignal
): Promise<WorkspaceTicketItem[]> {
  const res = await api.get<ApiResponse<{ items: WorkspaceTicketItem[] }>>(
    '/api/mowan/workspace/feedbacks',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function createWorkspaceFeedback(payload: {
  category: string
  title: string
  content: string
  contact?: string
  evidence_urls: string[]
}): Promise<WorkspaceTicketItem> {
  const res = await api.post<ApiResponse<WorkspaceTicketItem>>(
    '/api/mowan/workspace/feedbacks',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing feedback response')
  return body.data
}

export interface WorkspaceCatalogAssetUploadResult {
  id: string
  url: string
  preview_url: string
  mime_type: string
  size_bytes: number
}

export async function uploadWorkspaceCatalogAsset(
  file: File
): Promise<WorkspaceCatalogAssetUploadResult> {
  const form = new FormData()
  form.append('file', file)
  const res = await api.post<ApiResponse<WorkspaceCatalogAssetUploadResult>>(
    '/api/mowan/workspace/uploads/catalog-asset',
    form
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing catalog asset upload response')
  return body.data
}

export async function adminUploadWorkspaceAsset(
  file: File
): Promise<WorkspaceCatalogAssetUploadResult> {
  const form = new FormData()
  form.append('file', file)
  const res = await api.post<ApiResponse<WorkspaceCatalogAssetUploadResult>>(
    '/api/mowan/admin/workspace/uploads/asset',
    form
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing admin asset upload response')
  return body.data
}

export async function uploadWorkspaceEvidence(
  file: File,
  purpose: 'evidence' | 'background' = 'evidence'
): Promise<{ id: string; url: string; mime_type: string; size_bytes: number }> {
  const form = new FormData()
  form.append('file', file)
  form.append('purpose', purpose)
  const res = await api.post<
    ApiResponse<{
      id: string
      url: string
      mime_type: string
      size_bytes: number
    }>
  >('/api/mowan/workspace/uploads/evidence', form)
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing upload response')
  return body.data
}

export async function getWorkspaceHelpArticles(
  params: { category?: 'all' | HelpArticleCategory; q?: string },
  signal?: AbortSignal
): Promise<HelpArticleItem[]> {
  const res = await api.get<ApiResponse<{ items: HelpArticleItem[] }>>(
    '/api/mowan/workspace/help',
    { params, signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function getWorkspaceSupportConfig(
  signal?: AbortSignal
): Promise<SupportConfig> {
  const res = await api.get<ApiResponse<SupportConfig>>(
    '/api/mowan/workspace/support',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing support config')
  return body.data
}

export async function updateSelfDisplayName(
  username: string,
  displayName: string
): Promise<void> {
  const res = await api.put<ApiResponse>('/api/user/self', {
    username,
    display_name: displayName.trim().slice(0, 24),
  })
  requireServerSuccess(res.data)
}

export interface SelfUsageLogItem {
  id: number
  created_at: number
  model_name: string
  quota: number
  prompt_tokens: number
  completion_tokens: number
  content: string
}

export async function getSelfUsageLogs(
  page = 1,
  pageSize = 20,
  signal?: AbortSignal
): Promise<{ items: SelfUsageLogItem[]; total: number }> {
  const res = await api.get<
    ApiResponse<{ items: SelfUsageLogItem[]; total: number }>
  >('/api/log/self', {
    params: { p: page, page_size: pageSize },
    signal,
    disableDuplicate: true,
  })
  const body = requireServerSuccess(res.data)
  return body.data ?? { items: [], total: 0 }
}

// ============================================================================
// Admin Workspace Operations APIs
// ============================================================================

export async function adminGetWorkspaceModels(
  signal?: AbortSignal
): Promise<AdminModelListItem[]> {
  const res = await api.get<ApiResponse<{ items: AdminModelListItem[] }>>(
    '/api/mowan/admin/workspace/models',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function adminUpsertWorkspaceModelMeta(payload: {
  model_name: string
  category: string
  display_name: string
  vendor: string
  icon_url: string
  summary: string
  guide_markdown: string
  is_new: boolean
  sort_order: number
  param_schema_json: string
  enabled: boolean
}): Promise<AdminModelMetaRecord> {
  const res = await api.post<ApiResponse<AdminModelMetaRecord>>(
    '/api/mowan/admin/workspace/models',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing saved model metadata')
  return body.data
}

export async function adminDeleteWorkspaceModelMeta(id: number): Promise<void> {
  const res = await api.delete<ApiResponse>(
    `/api/mowan/admin/workspace/models/${id}`
  )
  requireServerSuccess(res.data)
}

export async function adminGetDisabledModels(
  signal?: AbortSignal
): Promise<WorkspaceDisabledModelsConfig> {
  const res = await api.get<ApiResponse<WorkspaceDisabledModelsConfig>>(
    '/api/mowan/admin/workspace/disabled-models',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return {
    patterns: Array.isArray(body.data?.patterns) ? body.data.patterns : [],
  }
}

export async function adminUpdateDisabledModels(
  payload: WorkspaceDisabledModelsConfig
): Promise<WorkspaceDisabledModelsConfig> {
  const res = await api.put<ApiResponse<WorkspaceDisabledModelsConfig>>(
    '/api/mowan/admin/workspace/disabled-models',
    payload
  )
  const body = requireServerSuccess(res.data)
  return {
    patterns: Array.isArray(body.data?.patterns) ? body.data.patterns : [],
  }
}

export async function adminGetHelpArticles(
  signal?: AbortSignal
): Promise<HelpArticleItem[]> {
  const res = await api.get<ApiResponse<{ items: HelpArticleItem[] }>>(
    '/api/mowan/admin/workspace/help',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function adminCreateHelpArticle(payload: {
  category: HelpArticleCategory
  title: string
  content_markdown: string
  sort_order: number
  published: boolean
}): Promise<HelpArticleItem> {
  const res = await api.post<ApiResponse<HelpArticleItem>>(
    '/api/mowan/admin/workspace/help',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing created help article')
  return body.data
}

export async function adminUpdateHelpArticle(
  id: number,
  payload: {
    category: HelpArticleCategory
    title: string
    content_markdown: string
    sort_order: number
    published: boolean
  }
): Promise<HelpArticleItem> {
  const res = await api.put<ApiResponse<HelpArticleItem>>(
    `/api/mowan/admin/workspace/help/${id}`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated help article')
  return body.data
}

export async function adminDeleteHelpArticle(id: number): Promise<void> {
  const res = await api.delete<ApiResponse>(
    `/api/mowan/admin/workspace/help/${id}`
  )
  requireServerSuccess(res.data)
}

export async function adminGetSiteMessages(
  signal?: AbortSignal
): Promise<AdminSiteMessageRecord[]> {
  const res = await api.get<ApiResponse<{ items: AdminSiteMessageRecord[] }>>(
    '/api/mowan/admin/workspace/messages',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function adminCreateSiteMessage(payload: {
  user_id: number
  category: SiteMessageCategory
  title: string
  content: string
}): Promise<AdminSiteMessageRecord> {
  const res = await api.post<ApiResponse<AdminSiteMessageRecord>>(
    '/api/mowan/admin/workspace/messages',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing created site message')
  return body.data
}

export async function adminDeleteSiteMessage(id: number): Promise<void> {
  const res = await api.delete<ApiResponse>(
    `/api/mowan/admin/workspace/messages/${id}`
  )
  requireServerSuccess(res.data)
}

export async function adminGetComplaints(
  signal?: AbortSignal
): Promise<WorkspaceTicketItem[]> {
  const res = await api.get<ApiResponse<{ items: WorkspaceTicketItem[] }>>(
    '/api/mowan/admin/workspace/complaints',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function adminReplyComplaint(
  id: number,
  payload: { status: TicketStatus; admin_reply: string }
): Promise<WorkspaceTicketItem> {
  const res = await api.put<ApiResponse<WorkspaceTicketItem>>(
    `/api/mowan/admin/workspace/complaints/${id}/reply`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated complaint')
  return body.data
}

export async function adminGetFeedbacks(
  signal?: AbortSignal
): Promise<WorkspaceTicketItem[]> {
  const res = await api.get<ApiResponse<{ items: WorkspaceTicketItem[] }>>(
    '/api/mowan/admin/workspace/feedbacks',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function adminReplyFeedback(
  id: number,
  payload: { status: TicketStatus; admin_reply: string }
): Promise<WorkspaceTicketItem> {
  const res = await api.put<ApiResponse<WorkspaceTicketItem>>(
    `/api/mowan/admin/workspace/feedbacks/${id}/reply`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated feedback')
  return body.data
}

export async function adminGetSupportConfig(
  signal?: AbortSignal
): Promise<SupportConfig> {
  const res = await api.get<ApiResponse<SupportConfig>>(
    '/api/mowan/admin/workspace/support',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing support config')
  return body.data
}

export async function adminUpdateSupportConfig(
  payload: SupportConfig
): Promise<SupportConfig> {
  const res = await api.put<ApiResponse<SupportConfig>>(
    '/api/mowan/admin/workspace/support',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated support config')
  return body.data
}

export async function adminGetRelayDefaults(
  signal?: AbortSignal
): Promise<WorkspaceChatRelayDefaults> {
  const res = await api.get<ApiResponse<WorkspaceChatRelayDefaults>>(
    '/api/mowan/admin/workspace/relay-defaults',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing relay defaults')
  return body.data
}

export async function adminUpdateRelayDefaults(
  payload: WorkspaceChatRelayDefaults
): Promise<WorkspaceChatRelayDefaults> {
  const res = await api.put<ApiResponse<WorkspaceChatRelayDefaults>>(
    '/api/mowan/admin/workspace/relay-defaults',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated relay defaults')
  return body.data
}

export async function adminGetPromptExperts(
  kind?: PromptExpertKind | 'all',
  signal?: AbortSignal
): Promise<AdminPromptExpertRecord[]> {
  const params = kind && kind !== 'all' ? { kind } : undefined
  const res = await api.get<ApiResponse<{ items: AdminPromptExpertRecord[] }>>(
    '/api/mowan/admin/workspace/prompt-experts',
    { params, signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function adminCreatePromptExpert(
  payload: AdminPromptExpertInput
): Promise<AdminPromptExpertRecord> {
  const res = await api.post<ApiResponse<AdminPromptExpertRecord>>(
    '/api/mowan/admin/workspace/prompt-experts',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing created prompt expert')
  return body.data
}

export async function adminUpdatePromptExpert(
  id: string,
  payload: AdminPromptExpertInput
): Promise<AdminPromptExpertRecord> {
  const res = await api.put<ApiResponse<AdminPromptExpertRecord>>(
    `/api/mowan/admin/workspace/prompt-experts/${encodeURIComponent(id)}`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated prompt expert')
  return body.data
}

export async function adminDeletePromptExpert(id: string): Promise<void> {
  const res = await api.delete<ApiResponse>(
    `/api/mowan/admin/workspace/prompt-experts/${encodeURIComponent(id)}`
  )
  requireServerSuccess(res.data)
}

export async function adminBatchUpdatePromptExperts(payload: {
  ids: string[]
  enabled: boolean
}): Promise<{ updated: number }> {
  const res = await api.post<ApiResponse<{ updated: number }>>(
    '/api/mowan/admin/workspace/prompt-experts/batch',
    payload
  )
  const body = requireServerSuccess(res.data)
  return body.data ?? { updated: 0 }
}

export async function adminGetSkills(
  params?: { source?: 'official' | 'all' | 'community' | 'user'; q?: string },
  signal?: AbortSignal
): Promise<AdminWorkspaceSkillRecord[]> {
  const res = await api.get<
    ApiResponse<{ items: AdminWorkspaceSkillRecord[] }>
  >('/api/mowan/admin/workspace/skills', {
    params,
    signal,
    disableDuplicate: true,
  })
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function adminCreateOfficialSkill(
  payload: AdminUpsertSkillInput
): Promise<AdminWorkspaceSkillRecord> {
  const res = await api.post<ApiResponse<AdminWorkspaceSkillRecord>>(
    '/api/mowan/admin/workspace/skills',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing created official skill')
  return body.data
}

export async function adminUpdateSkill(
  id: string,
  payload: AdminUpsertSkillInput
): Promise<AdminWorkspaceSkillRecord> {
  const res = await api.put<ApiResponse<AdminWorkspaceSkillRecord>>(
    `/api/mowan/admin/workspace/skills/${encodeURIComponent(id)}`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated skill')
  return body.data
}

export async function adminDeleteSkill(id: string): Promise<void> {
  const res = await api.delete<ApiResponse>(
    `/api/mowan/admin/workspace/skills/${encodeURIComponent(id)}`
  )
  requireServerSuccess(res.data)
}

export async function adminBatchUpdateSkills(payload: {
  ids: string[]
  status?: 'active' | 'hidden'
  check_only?: boolean
  recommend_resident?: boolean
}): Promise<{ updated: number }> {
  const res = await api.post<ApiResponse<{ updated: number }>>(
    '/api/mowan/admin/workspace/skills/batch',
    payload
  )
  const body = requireServerSuccess(res.data)
  return body.data ?? { updated: 0 }
}

export async function adminGetSkillReports(
  status?: 'all' | 'pending' | 'resolved' | 'dismissed',
  signal?: AbortSignal
): Promise<AdminSkillReportRecord[]> {
  const res = await api.get<ApiResponse<{ items: AdminSkillReportRecord[] }>>(
    '/api/mowan/admin/workspace/skills/reports',
    {
      params: status ? { status } : undefined,
      signal,
      disableDuplicate: true,
    }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function adminReviewSkillReport(
  id: number,
  payload: {
    status: 'pending' | 'resolved' | 'dismissed'
    admin_note: string
    hide_skill: boolean
  }
): Promise<AdminSkillReportRecord> {
  const res = await api.put<ApiResponse<AdminSkillReportRecord>>(
    `/api/mowan/admin/workspace/skills/reports/${id}`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing reviewed skill report')
  return body.data
}

export async function adminGetVoiceCloneFees(
  signal?: AbortSignal
): Promise<AdminVoiceCloneFeeConfig> {
  const res = await api.get<ApiResponse<AdminVoiceCloneFeeConfig>>(
    '/api/mowan/admin/workspace/voice-clone-fees',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing voice clone fee config')
  return body.data
}

export async function adminUpdateVoiceCloneFees(payload: {
  creation_usd: number
  activation_usd: number
  expiry_days: number
}): Promise<AdminVoiceCloneFeeConfig> {
  const res = await api.put<ApiResponse<AdminVoiceCloneFeeConfig>>(
    '/api/mowan/admin/workspace/voice-clone-fees',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated voice clone fee config')
  return body.data
}
