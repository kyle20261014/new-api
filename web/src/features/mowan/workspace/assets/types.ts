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
export type AssetKind = 'image' | 'audio' | 'video' | 'document' | 'text'

export type AssetKindFilter = 'all' | AssetKind

export type AssetSemanticTag = '' | 'character' | 'scene' | 'prop'

export type AssetSemanticTagFilter = 'all' | Exclude<AssetSemanticTag, ''>

export interface WorkspaceAssetItem {
  id: string
  user_id: number
  kind: AssetKind
  semantic_tag: AssetSemanticTag
  name: string
  description: string
  text_content?: string
  mime_type: string
  file_ext: string
  size_bytes: number
  url: string
  meta: Record<string, unknown>
  pinned: boolean
  locked: boolean
  permanent: boolean
  expires_at: string | null
  created_at: number
  updated_at: number
}

export interface MessageAttachmentRef {
  asset_id: string
  kind: AssetKind
  semantic_tag?: AssetSemanticTag
  name: string
  mime_type: string
  file_ext?: string
  size_bytes: number
  url: string
}

export const ASSET_MAX_NAME_LENGTH = 50
export const ASSET_MAX_DESCRIPTION_LENGTH = 200
export const ASSET_MAX_TEXT_CONTENT_LENGTH = 5000

export const ASSET_LIMIT_BYTES_BY_KIND: Record<
  Exclude<AssetKind, 'text'>,
  number
> = {
  image: 20 * 1024 * 1024,
  audio: 50 * 1024 * 1024,
  document: 100 * 1024 * 1024,
  video: 300 * 1024 * 1024,
}

export interface AssetReferenceSummary {
  asset_id: string
  total_references: number
  conversations: number
  messages: number
  studio_tasks: number
  media_jobs: number
  memories: number
  cloned_voices: number
}

export interface BatchAssetReferencesResponse {
  items: Record<string, AssetReferenceSummary>
  total_references: number
}

export interface BatchDeleteAssetsResponse {
  deleted_ids: string[]
  deleted_count: number
}

export type QrUploadSessionStatus = 'pending' | 'uploaded' | 'expired'

export interface QrUploadSessionCreateResponse {
  token: string
  status: QrUploadSessionStatus
  expires_at: number | string
  ttl_seconds: number
  upload_url: string
  upload_path: string
  accept_kinds: Array<Exclude<AssetKind, 'text'>>
  max_count: number
}

export interface QrUploadSessionPollResponse {
  token: string
  status: QrUploadSessionStatus
  expires_at: number | string
  accept_kinds: Array<Exclude<AssetKind, 'text'>>
  max_count: number
  assets: WorkspaceAssetItem[]
}
