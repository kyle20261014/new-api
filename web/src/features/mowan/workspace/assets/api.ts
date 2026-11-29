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
import { toIntlLocale } from '@/i18n/languages'
import { api } from '@/lib/api'
import { formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'

import type {
  AssetKind,
  AssetKindFilter,
  AssetReferenceSummary,
  AssetSemanticTag,
  AssetSemanticTagFilter,
  BatchAssetReferencesResponse,
  BatchDeleteAssetsResponse,
  MessageAttachmentRef,
  QrUploadSessionCreateResponse,
  QrUploadSessionPollResponse,
  WorkspaceAssetItem,
} from './types'

export async function listWorkspaceAssets(
  params?: {
    kind?: AssetKindFilter
    semantic_tag?: AssetSemanticTagFilter
    q?: string
    limit?: number
    offset?: number
  },
  signal?: AbortSignal
): Promise<{ items: WorkspaceAssetItem[]; total: number }> {
  const res = await api.get<
    ApiResponse<{ items: WorkspaceAssetItem[]; total: number }>
  >('/api/mowan/workspace/assets', {
    params,
    signal,
    disableDuplicate: true,
  })
  const body = requireServerSuccess(res.data)
  return body.data ?? { items: [], total: 0 }
}

export async function uploadWorkspaceAsset(
  file: File,
  options?: {
    name?: string
    description?: string
    semantic_tag?: AssetSemanticTag
    onProgress?: (percent: number) => void
  }
): Promise<WorkspaceAssetItem> {
  const form = new FormData()
  form.append('file', file)
  if (options?.name) form.append('name', options.name)
  if (options?.description) form.append('description', options.description)
  if (options?.semantic_tag) form.append('semantic_tag', options.semantic_tag)

  const res = await api.post<ApiResponse<WorkspaceAssetItem>>(
    '/api/mowan/workspace/assets/upload',
    form,
    {
      onUploadProgress: (event) => {
        if (!options?.onProgress) return
        if (event.total && event.total > 0) {
          options.onProgress(
            Math.min(100, Math.round((event.loaded * 100) / event.total))
          )
        }
      },
    }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing uploaded asset payload')
  return body.data
}

export async function createWorkspaceTextAsset(payload: {
  name: string
  description?: string
  text_content: string
}): Promise<WorkspaceAssetItem> {
  const res = await api.post<ApiResponse<WorkspaceAssetItem>>(
    '/api/mowan/workspace/assets/text',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing text asset payload')
  return body.data
}

export async function updateWorkspaceAsset(
  id: string,
  patch: {
    name?: string
    description?: string
    semantic_tag?: AssetSemanticTag
    text_content?: string
    pinned?: boolean
    locked?: boolean
  }
): Promise<WorkspaceAssetItem> {
  const res = await api.put<ApiResponse<WorkspaceAssetItem>>(
    `/api/mowan/workspace/assets/${encodeURIComponent(id)}`,
    patch
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated asset payload')
  return body.data
}

export async function deleteWorkspaceAsset(id: string): Promise<void> {
  const res = await api.delete<ApiResponse>(
    `/api/mowan/workspace/assets/${encodeURIComponent(id)}`
  )
  requireServerSuccess(res.data)
}

export async function getWorkspaceAssetReferences(
  id: string,
  signal?: AbortSignal
): Promise<AssetReferenceSummary> {
  const res = await api.get<ApiResponse<AssetReferenceSummary>>(
    `/api/mowan/workspace/assets/${encodeURIComponent(id)}/references`,
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return (
    body.data ?? {
      asset_id: id,
      total_references: 0,
      conversations: 0,
      messages: 0,
      studio_tasks: 0,
      media_jobs: 0,
      memories: 0,
      cloned_voices: 0,
    }
  )
}

export async function getWorkspaceAssetsReferences(
  ids: string[],
  signal?: AbortSignal
): Promise<BatchAssetReferencesResponse> {
  const res = await api.post<ApiResponse<BatchAssetReferencesResponse>>(
    '/api/mowan/workspace/assets/references',
    { ids },
    { signal }
  )
  const body = requireServerSuccess(res.data)
  return body.data ?? { items: {}, total_references: 0 }
}

export async function batchDeleteWorkspaceAssets(
  ids: string[]
): Promise<BatchDeleteAssetsResponse> {
  const res = await api.post<ApiResponse<BatchDeleteAssetsResponse>>(
    '/api/mowan/workspace/assets/batch-delete',
    { ids }
  )
  const body = requireServerSuccess(res.data)
  return body.data ?? { deleted_ids: [], deleted_count: 0 }
}

export async function createQrUploadSession(payload?: {
  accept_kinds?: Array<Exclude<AssetKind, 'text'>>
  max_count?: number
}): Promise<QrUploadSessionCreateResponse> {
  const res = await api.post<ApiResponse<QrUploadSessionCreateResponse>>(
    '/api/mowan/workspace/assets/qr-sessions',
    payload ?? {}
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing QR upload session payload')
  return body.data
}

export async function pollQrUploadSession(
  token: string,
  signal?: AbortSignal
): Promise<QrUploadSessionPollResponse> {
  const res = await api.get<ApiResponse<QrUploadSessionPollResponse>>(
    `/api/mowan/workspace/assets/qr-sessions/${encodeURIComponent(token)}`,
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing QR upload poll payload')
  return body.data
}

export function assetToAttachmentRef(
  asset: WorkspaceAssetItem
): MessageAttachmentRef {
  return {
    asset_id: asset.id,
    kind: asset.kind,
    semantic_tag: asset.semantic_tag,
    name: asset.name,
    mime_type: asset.mime_type,
    file_ext: asset.file_ext,
    size_bytes: asset.size_bytes,
    url: asset.url,
  }
}

export function inferAssetKindFromFile(file: File): AssetKind {
  const type = (file.type || '').toLowerCase()
  const name = (file.name || '').toLowerCase()
  if (
    type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/.test(name)
  ) {
    return 'image'
  }
  if (
    type.startsWith('audio/') ||
    /\.(mp3|wav|ogg|flac|m4a|aac|aiff)$/.test(name)
  ) {
    return 'audio'
  }
  if (
    type.startsWith('video/') ||
    /\.(mp4|webm|mov|avi|mkv|mpeg)$/.test(name)
  ) {
    return 'video'
  }
  return 'document'
}

export function formatAssetBytes(
  bytes: number,
  locale: string | undefined
): string {
  const intlLocale = toIntlLocale(locale)
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${formatNumber(bytes, intlLocale)} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${formatNumber(Number(kb.toFixed(1)), intlLocale)} KB`
  const mb = kb / 1024
  return `${formatNumber(Number(mb.toFixed(2)), intlLocale)} MB`
}

export function semanticTagLabelKey(tag: AssetSemanticTag): string {
  switch (tag) {
    case 'character':
      return 'workspace.assets.tagCharacter'
    case 'scene':
      return 'workspace.assets.tagScene'
    case 'prop':
      return 'workspace.assets.tagProp'
    default:
      return 'workspace.assets.tagNone'
  }
}
