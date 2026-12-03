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
import type {
  WorkspaceConversationItem,
  WorkspaceMessageItem,
} from '../chat/types'

export interface UserAdvancedSettings {
  user_id: number
  // Smart Tools (15)
  web_search: boolean
  max_search_count: number
  web_fetch: boolean
  carry_history: boolean
  history_turns: number // 0 = auto, 1..50
  history_recall: boolean
  long_term_memory: boolean
  auto_recall: boolean
  cross_chat_recall: boolean
  memory_bg_tidy: boolean
  smart_context_opt: boolean
  doc_chunk_threshold: number
  tool_chunk_threshold: number
  doc_auto_summary: boolean
  deep_research: boolean
  // AI Generation (11)
  image_gen: boolean
  max_image_gen: number
  image_gen_models: string[]
  video_gen: boolean
  max_video_gen: number
  video_gen_models: string[]
  audio_gen: boolean
  max_audio_gen: number
  audio_gen_models: string[]
  doc_gen: boolean
  media_process: boolean
  mindmap: boolean
  chart: boolean
  webpage: boolean
  // Consumption & Stability Control (4)
  max_tool_loops: number
  max_submit_tokens: number
  task_token_budget: number
  failover_retries?: number // -1 = follow admin default, 0..5 = custom
  updated_at: number
}

export interface EffectiveAdvancedSettings extends UserAdvancedSettings {
  deep_research_active: boolean
  effective_doc_chunk_threshold: number
  effective_tool_chunk_threshold: number
  effective_history_turns: number
  effective_failover_retries?: number
  admin_default_failover_retries?: number
}

export interface AdvancedSettingsLimits {
  max_search_count: number
  max_history_turns: number
  min_chunk_threshold: number
  max_chunk_threshold: number
  max_image_gen: number
  max_video_gen: number
  max_audio_gen: number
  max_tool_loops: number
  min_submit_tokens: number
  max_submit_tokens: number
  min_task_token_budget: number
  max_task_token_budget: number
  min_failover_retries?: number
  max_failover_retries?: number
  admin_default_failover_retries?: number
}

export interface AdvancedSettingsResponse {
  settings: UserAdvancedSettings
  effective: EffectiveAdvancedSettings
  limits: AdvancedSettingsLimits
}

export type MemorySource = 'manual' | 'interview' | 'auto'

export interface UserMemoryItem {
  id: string
  user_id: number
  category: string
  content: string
  image_asset_id?: string
  image_url?: string
  source: MemorySource
  user_edited: boolean
  created_at: number
  updated_at: number
}

export interface MemoryListResponse {
  items: UserMemoryItem[]
  total: number
  long_term_memory_enabled: boolean
  auto_recall_enabled: boolean
  memory_bg_tidy_enabled: boolean
}

export type MemoryTidyStatus =
  | 'succeeded'
  | 'no_change'
  | 'failed'
  | 'rolled_back'

export interface MemoryTidyLogItem {
  id: string
  user_id: number
  trigger: 'manual' | 'weekly'
  status: MemoryTidyStatus
  before_count: number
  after_count: number
  summary: string
  error_message?: string
  rolled_back_at?: number | null
  created_at: number
}

export interface MemoryInterviewStartResponse {
  conversation: WorkspaceConversationItem
  messages: WorkspaceMessageItem[]
  skipped_dimensions: string[]
  remaining_dimensions: string[]
}

export type SkillSourceFilter = 'all' | 'official' | 'mine' | 'community'
export type SkillSortOrder = 'composite' | 'latest' | 'most_installed'
export type SkillActiveMode = '' | 'resident' | 'on_demand'

export interface WorkspaceSkillItem {
  id: string
  author_user_id: number
  author_name: string
  author_avatar?: string
  source: 'official' | 'user' | 'community'
  category: string
  name: string
  avatar: string
  description: string
  content: string
  content_hidden: boolean
  required_tools: string[]
  is_public: boolean
  check_only: boolean
  recommend_resident?: boolean
  is_owner: boolean
  install_count: number
  use_count?: number
  score: number
  active_mode: SkillActiveMode
  created_at: number
  updated_at: number
}

export interface ActiveSkillsSummary {
  resident: WorkspaceSkillItem | null
  on_demand: WorkspaceSkillItem[]
  on_demand_count: number
  max_on_demand: number
  resident_limit: number
  on_demand_max_len: number
}

export interface ActivateSkillResponse {
  activated: boolean
  mode: 'resident' | 'on_demand'
  requires_free_tools: boolean
  requires_paid_settings: boolean
  missing_free_tools: string[]
  missing_paid_tools: string[]
  active?: ActiveSkillsSummary
}

export interface PolishSkillResponse {
  original_content: string
  polished_content: string
  model_name: string
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  quota_cost: number
}

export interface SkillImportParsed {
  name: string
  description: string
  category: string
  avatar: string
  required_tools: string[]
  content: string
  truncated: boolean
  original_runes: number
  max_runes: number
}

export type SupportedVChartType =
  | 'line'
  | 'bar'
  | 'horizontal_bar'
  | 'pie'
  | 'scatter'
  | 'radar'
  | 'funnel'
  | 'gauge'
  | 'heatmap'
  | 'treemap'
  | 'sankey'
  | 'candlestick'

export interface ArtifactFileInfo {
  filename: string
  format: string
  mime_type: string
  size_bytes: number
  slide_count?: number
  asset_id?: string
  url?: string
  data_base64?: string
}

export interface StructuredArtifact {
  id: string
  kind:
    | 'markmap'
    | 'vchart'
    | 'html_sandbox'
    | 'document'
    | 'media'
    | 'generated_media'
  title: string
  chart_type?: SupportedVChartType | string
  markdown?: string
  html?: string
  spec?: Record<string, unknown>
  file?: ArtifactFileInfo
  media?: Record<string, unknown>
}

export const FREE_SKILL_TOOL_KEYS = [
  'web_search',
  'web_fetch',
  'doc_gen',
  'media_process',
  'mindmap',
  'chart',
  'webpage',
] as const

export const PAID_SKILL_TOOL_KEYS = [
  'image_gen',
  'video_gen',
  'audio_gen',
] as const

export const SKILL_CATEGORIES = [
  'writing',
  'marketing',
  'office',
  'coding',
  'analysis',
  'education',
  'life',
  'roleplay',
  'art_video',
] as const

export const DEFAULT_ADVANCED_SETTINGS: UserAdvancedSettings = {
  user_id: 0,
  web_search: true,
  max_search_count: 20,
  web_fetch: true,
  carry_history: true,
  history_turns: 0,
  history_recall: true,
  long_term_memory: true,
  auto_recall: true,
  cross_chat_recall: false,
  memory_bg_tidy: false,
  smart_context_opt: true,
  doc_chunk_threshold: 100_000,
  tool_chunk_threshold: 50_000,
  doc_auto_summary: true,
  deep_research: false,
  image_gen: false,
  max_image_gen: 10,
  image_gen_models: [],
  video_gen: false,
  max_video_gen: 1,
  video_gen_models: [],
  audio_gen: false,
  max_audio_gen: 1,
  audio_gen_models: [],
  doc_gen: true,
  media_process: true,
  mindmap: true,
  chart: true,
  webpage: true,
  max_tool_loops: 30,
  max_submit_tokens: 500_000,
  task_token_budget: 1_000_000,
  failover_retries: -1,
  updated_at: 0,
}

export function computeEffectiveChunkThreshold(
  userSetting: number,
  maxSubmitTokens: number
): number {
  const cap70 = Math.floor(maxSubmitTokens * 0.7)
  return Math.min(userSetting, cap70)
}
