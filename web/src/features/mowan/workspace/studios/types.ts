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
export type StudioCategory = 'image' | 'video' | 'audio'

export type StudioTaskStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'

export type StudioRefundStatus =
  | 'none'
  | 'pending'
  | 'refunded'
  | 'partial_refunded'

export interface StudioTaskOutput {
  kind: 'image' | 'video' | 'audio'
  url: string
  mime_type?: string
  asset_id?: string
  width?: number
  height?: number
  duration_sec?: number
  title?: string
}

export interface StudioRefAsset {
  asset_id?: string
  url?: string
  name?: string
  kind?: string // image | video | audio | document
  slot?: string // reference | firstFrame | lastFrame | referenceImage | referenceVideo | referenceAudio | personImage | lipReference | referenceDoc
  mime_type?: string
  duration_sec?: number
}

export interface StudioTaskItem {
  id: string
  user_id: number
  category: StudioCategory
  model_name: string
  gateway_task_id: string
  protocol: string
  status: StudioTaskStatus
  prompt: string
  params: Record<string, unknown>
  outputs: StudioTaskOutput[]
  reference_assets: StudioRefAsset[]
  channel_id: number
  channel_name: string
  pre_deducted_quota: number
  settled_quota: number
  refunded_quota: number
  refund_status: StudioRefundStatus
  smart_duration: boolean
  smart_duration_max_sec: number
  actual_duration_sec: number
  upstream_error: string
  progress: number
  created_at: number
  updated_at: number
  finished_at: number
  /** Client-only stable key preserving DOM node identity across optimistic -> server reconciliation. */
  local_key?: string
  /** Client-only marker for optimistic cards awaiting server ack or client-failed submission. */
  _optimistic?: boolean
  /** Client-only marker while the initial HTTP submit POST is still in flight. */
  _submitting?: boolean
}

export interface TaskListParams {
  scope?: 'current' | 'all'
  model?: string
  category?: StudioCategory
  q?: string
  date?: string
  date_from?: string
  date_to?: string
  date_range?: 'all' | 'today' | '7d' | '30d'
  status?: 'all' | StudioTaskStatus | 'active'
  sort?: 'newest' | 'oldest'
  mode?: string
  ref_mode?: string
  duration?: string
  aspect_ratio?: string
  resolution?: string
  web_search?: string
  sample_rate?: string
  bitrate?: string
  voice_gender?: string
  model_version?: string
}

export interface ImageGeneratePayload {
  model_name: string
  prompt: string
  count: number
  aspect_ratio: string
  custom_ratio_w?: number
  custom_ratio_h?: number
  resolution: string
  size?: string
  quality?: string
  complexity?: string
  transparent?: boolean
  output_format?: string
  mode?: string
  gif_frames?: number
  gif_interval_ms?: number
  version?: string
  web_search?: boolean
  thinking?: string
  mj_style?: string
  mj_quality?: string
  mj_stylize?: number
  mj_chaos?: number
  reference_assets?: StudioRefAsset[]
  extra_params?: Record<string, unknown>
  client_task_id?: string
}

export type VideoFlow =
  | 'text'
  | 'reference'
  | 'first-last'
  | 'omni'
  | 'digital-human'
  | 'motion'
  | 'replace'
  | 'upscale'
  | 'mv'
  | 'drama'
  | 'edit'
  | 'extend'

export interface VideoGeneratePayload {
  model_name: string
  flow: VideoFlow
  prompt: string
  duration: number // -1 for smart duration
  smart_duration_max_sec?: number
  aspect_ratio: string
  resolution: string
  count: number
  version?: string
  cameras?: string[]
  reference_assets?: StudioRefAsset[]
  reference_link?: string
  extra_params?: Record<string, unknown>
  client_task_id?: string
}

export interface VideoRemixPayload {
  model_name: string
  origin_video_id: string
  prompt: string
  client_task_id?: string
}

export interface AudioMusicGeneratePayload {
  model_name: string
  mode: 'song' | 'instrumental'
  title?: string
  lyrics?: string
  style?: string
  version?: string
  vocal_gender?: string
  sample_rate?: number
  bitrate?: number
  count?: number
  extra_params?: Record<string, unknown>
  client_task_id?: string
}

export interface AudioTTSGeneratePayload {
  model_name: string
  text: string
  voice_id?: string
  cloned_voice_id?: string
  voice_gender?: string
  speed?: number
  pitch?: string
  emotion?: string
  sound_effect?: string
  quality_tier?: 'turbo' | 'hd'
  output_format?: 'mp3' | 'wav' | 'ogg'
  count?: number
  client_task_id?: string
}

export interface StructuredLyricsRequest {
  model_name: string
  description?: string
  title?: string
  existing_lyrics?: string
  style?: string
  routing_strategy?: string
}

export interface StructuredLyricsResponse {
  title: string
  lyrics: string
  style: string
  model_name: string
  quota_cost: number
}

export interface PromptExpertItem {
  id: string
  kind: 'image' | 'video'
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

export interface PromptExpertInput {
  kind: 'image' | 'video'
  name: string
  description?: string
  category?: string
  cover_url?: string
  avatar_url?: string
  tags?: string[]
  ref_note?: string
  system_prompt: string
  requires_ref?: boolean
  min_ref_images?: number
  max_ref_images?: number
  required_slots?: string[]
  supports_camera_rec?: boolean
}

export interface OptimizeExpertPromptPayload {
  kind: 'image' | 'video'
  name?: string
  description?: string
  system_prompt: string
  model_name?: string
  routing_strategy?: string
}

export interface OptimizeExpertPromptResult {
  original_prompt: string
  optimized_prompt: string
  model_name: string
  quota_cost: number
}

export interface PromptExpertHistoryItem {
  id: string
  user_id: number
  kind: 'image' | 'video'
  expert_id: string
  expert_name: string
  model_name: string
  idea: string
  ref_count: number
  target_duration_sec: number
  recommend_camera: boolean
  generated_prompt: string
  recommended_cameras: string[]
  quota_cost: number
  created_at: number
}

export interface GenerateExpertPromptPayload {
  kind: 'image' | 'video'
  expert_id: string
  idea: string
  previous_prompt?: string
  follow_up_instruction?: string
  model_name: string
  routing_strategy?: string
  reference_assets?: StudioRefAsset[]
  target_duration_sec?: number
  recommend_camera?: boolean
}

export interface PromptExpertVersionCard {
  id: string
  version: number
  expertId: string
  expertName: string
  expertAvatarUrl?: string
  modelName: string
  modelDisplayName?: string
  prompt: string
  recommendedCameras: string[]
  followUpInstruction?: string
  restoredFromHistory?: boolean
  createdAt: number
}

export interface GenerateExpertPromptResult {
  id: string
  prompt: string
  recommended_cameras: string[]
  quota_cost: number
  model_name: string
  history_item: PromptExpertHistoryItem
}

export interface PresetVoiceItem {
  id: string
  name: string
  category: string
  gender: 'female' | 'male'
  languages: string
  style: string
  sample_url: string
  is_official: boolean
  preview_available?: boolean
}

export interface ClonedVoiceItem {
  id: string
  user_id: number
  name: string
  source_asset_id: string
  source_duration_sec: number
  prompt_asset_id?: string
  prompt_duration_sec?: number
  prompt_warning_acked: boolean
  status: 'pending_activation' | 'active_permanent' | 'expired'
  creation_quota: number
  activation_quota: number
  activated_at?: number | string | null
  expires_at?: number | string | null
  remote_voice_id?: string
  created_at: number
  updated_at: number
}

export interface VoiceCloneFeeConfig {
  creation_usd: number
  activation_usd: number
  creation_quota: number
  activation_quota: number
  expiry_days: number
}

export interface VoiceCatalogResponse {
  preset_voices: PresetVoiceItem[]
  cloned_voices: ClonedVoiceItem[]
  fees: VoiceCloneFeeConfig
  clone_fees?: VoiceCloneFeeConfig
}
