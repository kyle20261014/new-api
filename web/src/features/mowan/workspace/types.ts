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
import type { RoutingPrice } from '@/features/mowan/smart-routing/types'
import type { BillingUsageSchema } from '@/features/pricing/types'

export type WorkspaceThemePreset = 'dark' | 'light' | 'mint' | 'sky' | 'system'

export type WorkspaceStoredLocale =
  | 'zh'
  | 'zh-TW'
  | 'en'
  | 'fr'
  | 'ja'
  | 'ru'
  | 'vi'

export type WorkspaceModelCategory = 'chat' | 'image' | 'video' | 'audio'

export type WorkspaceCategoryTab = 'all' | WorkspaceModelCategory | 'mine'

export type WorkspaceTopTile = 'llm' | 'agents' | 'inspiration' | 'openapi'

export type WorkspaceMainView = 'llm' | 'agents' | 'inspiration' | 'profile'

export type AuthorizedTopMenuItemId =
  | 'profile'
  | 'devices'
  | 'privacy'
  | 'theme'
  | 'support'
  | 'manual'
  | 'messages'
  | 'complaint'
  | 'feedback'

export type WorkspaceRoutingStrategy =
  | 'balanced'
  | 'price'
  | 'speed'
  | 'success'
  | 'manual'

export type AutoRoutingStrategy = Exclude<WorkspaceRoutingStrategy, 'manual'>

export interface UserPrefs {
  user_id: number
  theme_preset: WorkspaceThemePreset
  custom_bg_color: string
  custom_bg_url: string
  locale: WorkspaceStoredLocale
  sidebar_collapsed: boolean
  privacy_mode: boolean
  low_balance_alert: boolean
  pinned_models: string[]
  mine_models: string[]
  enter_to_send: boolean
  routing_strategy: AutoRoutingStrategy
  manual_channels: Record<string, number>
  channel_exclusions: Record<string, number[]>
  updated_at: number
}

export interface AttachmentLimits {
  max_count: number
  max_image_count: number
  max_doc_count: number
  max_single_mb: number
  max_total_mb: number
  supported_types: string[]
}

export interface WorkspaceCatalogQuote {
  comparison: 'available' | 'unavailable'
  reason?: string
  estimated_total?: number
  currency: string
  prices: RoutingPrice[]
  expression?: {
    rule: string
    group_ratio: number
    task: boolean
    usage_schema?: BillingUsageSchema
  }
}

export interface WorkspaceModelItem {
  model_name: string
  display_name: string
  category: WorkspaceModelCategory
  vendor: string
  icon_url: string
  summary: string
  guide_markdown: string
  is_new: boolean
  sort_order: number
  param_schema?: unknown
  success_rate: number | null
  samples_24h: number
  latency_ms: number | null
  response_samples_1h: number
  selectable_channel_count: number
  quote: WorkspaceCatalogQuote
  attachment_limits: AttachmentLimits
}

export interface VendorCountItem {
  vendor: string
  count: number
}

export interface WorkspaceChannelItem {
  id: number
  name: string
  group: string
  vendor: string
  health: string
  participating: boolean
  priority_rank: number
  success_rate: number | null
  samples_24h: number
  latency_ms: number | null
  response_samples_1h: number
  response_kind: string
  diagnostic_status?: string
  diagnostic_at?: number | null
  quote: WorkspaceCatalogQuote
}

export interface ModelRoutingView {
  model: string
  strategy: WorkspaceRoutingStrategy
  auto_strategy: AutoRoutingStrategy
  manual_channel_id: number | null
  excluded_channel_ids: number[]
  participating_channel_ids: number[]
  selectable_channel_count: number
  effective_first_channel: WorkspaceChannelItem | null
  channels: WorkspaceChannelItem[]
}

export interface SupportChannel {
  name: string
  value: string
  url?: string
}

export interface SupportConfig {
  online_enabled: boolean
  hours: string
  channels: SupportChannel[]
  contact_wechat: string
  contact_email: string
  qr_url: string
  notice: string
}

export interface WorkspaceBootstrapData {
  prefs: UserPrefs
  models: WorkspaceModelItem[]
  vendors: VendorCountItem[]
  support: SupportConfig
  unread_message_count: number
}

export type WorkKindFilter = 'all' | 'video' | 'image' | 'audio'
export type WorkRangeFilter = 'all' | '7d' | '30d'

export interface WorkspaceWorkItem {
  key: string
  kind: 'video' | 'image' | 'audio'
  title: string
  model_name: string
  url: string
  created_at: number
  source: string
}

export type SiteMessageCategory =
  | 'fund'
  | 'package'
  | 'account'
  | 'feedback'
  | 'task'

export interface SiteMessageItem {
  id: number
  category: SiteMessageCategory
  title: string
  content: string
  created_at: number
  read: boolean
}

export type TicketStatus = 'pending' | 'processing' | 'resolved' | 'closed'

export interface WorkspaceTicketItem {
  id: number
  user_id: number
  category: string
  title: string
  content: string
  contact: string
  evidence_urls: string[]
  status: TicketStatus
  admin_reply: string
  replied_by: number
  replied_at: number
  created_at: number
  updated_at: number
}

export type HelpArticleCategory = 'llm' | 'agent' | 'openapi' | 'account'

export interface HelpArticleItem {
  id: number
  category: HelpArticleCategory
  title: string
  content_markdown: string
  sort_order: number
  published: boolean
  created_at: number
  updated_at: number
}

export interface WorkspaceChatRelayDefaults {
  default_failover_retries: number
  inject_model_identity: boolean
}

export interface WorkspaceDisabledModelsConfig {
  patterns: string[]
}

export interface AdminModelMetaRecord {
  id: number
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
  created_at: number
  updated_at: number
}

export interface AdminModelListItem {
  model_name: string
  configured_active: boolean
  meta?: AdminModelMetaRecord
}

export interface AdminSiteMessageRecord {
  id: number
  user_id: number
  category: SiteMessageCategory
  title: string
  content: string
  created_by: number
  created_at: number
}

export type PromptExpertKind = 'image' | 'video'

export interface AdminPromptExpertRecord {
  id: string
  kind: PromptExpertKind
  scope: 'official' | 'user'
  user_id: number
  name: string
  description: string
  category: string
  cover_url?: string
  avatar_url?: string
  tags?: string[]
  ref_note?: string
  system_prompt: string
  requires_ref: boolean
  min_ref_images: number
  max_ref_images?: number
  required_slots: string[]
  supports_camera_rec: boolean
  sort_order: number
  enabled: boolean
  created_at: number
  updated_at: number
}

export interface AdminPromptExpertInput {
  kind: PromptExpertKind
  name: string
  description: string
  category: string
  cover_url?: string
  avatar_url?: string
  tags?: string[]
  ref_note?: string
  system_prompt: string
  requires_ref: boolean
  min_ref_images: number
  max_ref_images?: number
  required_slots: string[]
  supports_camera_rec: boolean
  sort_order: number
  enabled: boolean
}

export interface AdminWorkspaceSkillRecord {
  id: string
  author_user_id: number
  author_name: string
  author_avatar?: string
  source: 'official' | 'community' | 'user'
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
  install_count: number
  score: number
  status?: 'active' | 'hidden'
  created_at: number
  updated_at: number
}

export interface AdminUpsertSkillInput {
  name: string
  avatar: string
  category: string
  description: string
  content: string
  required_tools: string[]
  author_name?: string
  author_avatar?: string
  is_public?: boolean
  check_only?: boolean
  recommend_resident?: boolean
  status?: 'active' | 'hidden'
  score?: number
}

export interface AdminSkillReportRecord {
  id: number
  skill_id: string
  skill_name: string
  skill_status: string
  reporter_user_id: number
  reason: string
  detail: string
  status: 'pending' | 'resolved' | 'dismissed'
  admin_note: string
  reviewed_by: number
  reviewed_at: number
  created_at: number
}

export interface AdminVoiceCloneFeeConfig {
  creation_usd: number
  activation_usd: number
  creation_quota: number
  activation_quota: number
  expiry_days: number
}
