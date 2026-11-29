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
export type MediaOperationId =
  | 'query'
  | 'convert'
  | 'compress'
  | 'resize'
  | 'crop'
  | 'rotate'
  | 'flip'
  | 'trim'
  | 'gif'
  | 'extract'
  | 'mute'
  | 'dub'
  | 'bgm'
  | 'speed'
  | 'join'
  | 'screenshot'
  | 'reverse'
  | 'volume'

export type MediaCategory = 'probe' | 'image' | 'video' | 'audio'

export type MediaKind = 'image' | 'video' | 'audio'

export type MediaSourceOrigin =
  | 'upload'
  | 'asset'
  | 'generation'
  | 'chat_attachment'
  | 'chat_generated'

export type MediaJobStatus =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'

export interface MediaOperationDefinition {
  id: MediaOperationId
  category: MediaCategory
  inputMedia: MediaKind | 'any'
  secondaryType?: MediaKind
  minInputs: number
  maxInputs: number
  outputMedia: MediaKind | 'info'
  clientCanvas: boolean
  labelKey: string
  helpTitleKey: string
  helpDescKey: string
}

export interface MediaOperationParams {
  format?: string
  quality?: number
  width?: number
  height?: number
  max_width?: number
  keep_aspect?: boolean
  x?: number
  y?: number
  crop_aspect?: string
  degrees?: number
  direction?: 'horizontal' | 'vertical' | 'both'
  start_sec?: number
  end_sec?: number
  duration_sec?: number
  timestamp_sec?: number
  fps?: number
  mode?: 'replace' | 'mix'
  dub_voice_id?: string
  dub_volume?: number
  bgm_volume?: number
  original_volume?: number
  speed?: number
  volume?: number
  gain_db?: number
}

export interface MediaConfirmPlan {
  operation: MediaOperationId
  params: MediaOperationParams
  targets?: ChatMediaTarget[]
}

export interface MediaConfirmRequest {
  kind?: MediaKind
  conversationId?: string
  targets?: ChatMediaTarget[]
  initialOperationId: MediaOperationId
  initialParams?: Partial<MediaOperationParams>
  onConfirm?: (plan: MediaConfirmPlan) => void
  onCancel?: () => void
}

export interface MediaInputRef {
  kind:
    | 'upload'
    | 'job'
    | 'asset'
    | 'chat_attachment'
    | 'chat_generated'
    | 'studio_task'
  id: string
  file_name?: string
  mime_type?: string
}

export interface MediaProbeMeta {
  format_name?: string
  duration_sec?: number
  duration_ms?: number
  size_bytes?: number
  bit_rate?: number
  width?: number
  height?: number
  fps?: number
  video_codec?: string
  audio_codec?: string
  audio_channels?: number
  sample_rate?: number
  has_video?: boolean
  has_audio?: boolean
  media_type?: string
}

export interface MediaJobRecord {
  id: string
  user_id: number
  conversation_id: string
  source_origin: MediaSourceOrigin
  operation: MediaOperationId
  params?: MediaOperationParams
  input_refs?: MediaInputRef[]
  status: MediaJobStatus
  output_mime: string
  output_filename: string
  output_size_bytes: number
  output_url?: string
  download_url?: string
  output_meta?: {
    probe?: MediaProbeMeta
    [key: string]: unknown
  }
  saved_asset_id?: string
  error_message?: string
  created_at: number
  updated_at: number
}

export interface MediaProcessorPrefill {
  sourceOrigin: MediaSourceOrigin
  mediaType?: MediaKind
  mediaUrl?: string
  fileName?: string
  mimeType?: string
  assetId?: string
  studioTaskId?: string
  outputIndex?: number
  uploadId?: string
  jobId?: string
  conversationId?: string
  operation?: MediaOperationId
  initialParams?: Partial<MediaOperationParams>
  secondaryMediaUrl?: string
  secondaryFileName?: string
  secondaryRef?: MediaInputRef
}

export interface ChatMediaTarget {
  id: string
  source_origin: 'chat_attachment' | 'chat_generated'
  turn_id?: string
  message_id?: string
  media_type: MediaKind
  file_name: string
  mime_type?: string
  url?: string
  ref_kind?: MediaInputRef['kind']
  ref_id?: string
  created_at?: number
}

export interface ChatTargetSelector {
  target_ids?: string[]
  preferred_origin?: '' | 'chat_attachment' | 'chat_generated'
}

export interface ChatMediaExecutionResult {
  job: MediaJobRecord
  bound_targets: ChatMediaTarget[]
  source_origin: MediaSourceOrigin
  output_url: string
  download_url: string
  output_mime: string
  output_meta?: {
    probe?: MediaProbeMeta
    [key: string]: unknown
  }
  conversation_id: string
}

export interface DocProcHealth {
  sidecar_configured: boolean
  sidecar_online: boolean
  sidecar_versions?: Record<string, string>
  active_capabilities: string[]
  fallback_capabilities: string[]
}

export interface DocOutlineItem {
  level: number
  title: string
  page: number
  bbox?: number[]
}

export interface DocTableData {
  id: string
  page_start: number
  page_end: number
  headers: string[]
  rows: string[][]
  bbox?: number[]
  stitched: boolean
}

export interface DocParseResult {
  filename: string
  format: string
  page_count: number
  text: string
  outline: DocOutlineItem[]
  tables: DocTableData[]
  scanned_pages: number[]
  engine_used: 'sidecar' | 'go_fallback'
  metadata?: Record<string, unknown>
}

export interface DocGenerateRequest {
  format: 'xlsx' | 'docx' | 'pptx' | 'txt' | 'md'
  title: string
  subtitle?: string
  author?: string
  theme_preset?: 'corporate' | 'dark_tech' | 'editorial' | 'minimal'
  style_preset?: 'standard' | 'official' | 'business'
  sections?: Array<{
    heading?: string
    level?: number
    paragraphs?: string[]
    bullets?: string[]
    table?: { headers: string[]; rows: string[][] }
  }>
  slides?: Array<{
    title: string
    subtitle?: string
    bullets?: string[]
    paragraphs?: string[]
    table?: { headers: string[]; rows: string[][] }
    notes?: string
  }>
  sheets?: Array<{
    name: string
    headers: string[]
    rows: string[][]
  }>
  plain_text?: string
  save_to_assets?: boolean
}

export interface DocGenerateResult {
  filename: string
  format: string
  mime_type: string
  size_bytes: number
  engine_used: 'sidecar' | 'go_fallback'
  saved_asset_id?: string
  saved_asset_url?: string
  data_base64: string
}
