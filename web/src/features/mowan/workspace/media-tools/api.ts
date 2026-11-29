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
  ChatMediaExecutionResult,
  ChatMediaTarget,
  ChatTargetSelector,
  DocGenerateRequest,
  DocGenerateResult,
  DocParseResult,
  DocProcHealth,
  MediaInputRef,
  MediaJobRecord,
  MediaOperationId,
  MediaOperationParams,
  MediaSourceOrigin,
} from './types'

export async function listMediaJobs(
  params?: { conversation_id?: string; operation?: string; limit?: number },
  signal?: AbortSignal
): Promise<MediaJobRecord[]> {
  const res = await api.get<ApiResponse<{ items: MediaJobRecord[] }>>(
    '/api/mowan/workspace/media/jobs',
    { params, signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function getMediaJob(
  jobId: string,
  signal?: AbortSignal
): Promise<MediaJobRecord> {
  const res = await api.get<ApiResponse<MediaJobRecord>>(
    `/api/mowan/workspace/media/jobs/${encodeURIComponent(jobId)}`,
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing media job payload')
  return body.data
}

export async function submitMediaJob(payload: {
  operation: MediaOperationId
  params: MediaOperationParams
  sourceOrigin: MediaSourceOrigin
  conversationId?: string
  files?: File[]
  inputRefs?: MediaInputRef[]
  sync?: boolean
  signal?: AbortSignal
}): Promise<MediaJobRecord> {
  if (payload.files && payload.files.length > 0) {
    const form = new FormData()
    form.append('operation', payload.operation)
    form.append('source_origin', payload.sourceOrigin)
    if (payload.conversationId) {
      form.append('conversation_id', payload.conversationId)
    }
    form.append('params', JSON.stringify(payload.params ?? {}))
    if (payload.inputRefs && payload.inputRefs.length > 0) {
      form.append('input_refs', JSON.stringify(payload.inputRefs))
    }
    if (payload.sync) {
      form.append('sync', 'true')
    }
    for (const file of payload.files) {
      form.append('files', file)
    }
    const res = await api.post<ApiResponse<MediaJobRecord>>(
      '/api/mowan/workspace/media/jobs',
      form,
      { signal: payload.signal }
    )
    const body = requireServerSuccess(res.data)
    if (!body.data) throw new Error('Missing submitted media job')
    return body.data
  }

  const res = await api.post<ApiResponse<MediaJobRecord>>(
    '/api/mowan/workspace/media/jobs',
    {
      operation: payload.operation,
      params: payload.params,
      source_origin: payload.sourceOrigin,
      conversation_id: payload.conversationId ?? '',
      input_refs: payload.inputRefs ?? [],
      sync: Boolean(payload.sync),
    },
    { signal: payload.signal }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing submitted media job')
  return body.data
}

export async function cancelMediaJob(
  jobId: string
): Promise<{ cancelled: boolean; job: MediaJobRecord }> {
  const res = await api.post<
    ApiResponse<{ cancelled: boolean; job: MediaJobRecord }>
  >(`/api/mowan/workspace/media/jobs/${encodeURIComponent(jobId)}/cancel`)
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing cancel media job response')
  return body.data
}

export async function saveMediaJobToAssets(
  jobId: string
): Promise<{ job_id: string; asset_id: string; asset_url: string }> {
  const res = await api.post<
    ApiResponse<{ job_id: string; asset_id: string; asset_url: string }>
  >(`/api/mowan/workspace/media/jobs/${encodeURIComponent(jobId)}/save-asset`)
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing saved asset response')
  return body.data
}

export async function deleteMediaJob(jobId: string): Promise<void> {
  const res = await api.delete<ApiResponse>(
    `/api/mowan/workspace/media/jobs/${encodeURIComponent(jobId)}`
  )
  requireServerSuccess(res.data)
}

export async function executeChatMediaCommand(payload: {
  conversation_id: string
  operation: MediaOperationId
  params: MediaOperationParams
  targets: ChatMediaTarget[]
  selector?: ChatTargetSelector
}): Promise<ChatMediaExecutionResult> {
  const res = await api.post<ApiResponse<ChatMediaExecutionResult>>(
    '/api/mowan/workspace/media/chat-execute',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing chat media execution response')
  return body.data
}

export function getMediaJobOutputUrl(jobId: string, download = false): string {
  const base = `/api/mowan/workspace/media/jobs/${encodeURIComponent(jobId)}/output`
  return download ? `${base}?download=1` : base
}

export async function getDocProcHealth(
  signal?: AbortSignal
): Promise<DocProcHealth> {
  const res = await api.get<ApiResponse<DocProcHealth>>(
    '/api/mowan/workspace/docproc/health',
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing docproc health response')
  return body.data
}

export async function parseWorkspaceDocument(
  file: File,
  renderScanned = false
): Promise<DocParseResult> {
  const form = new FormData()
  form.append('file', file)
  if (renderScanned) {
    form.append('render_scanned', 'true')
  }
  const res = await api.post<ApiResponse<DocParseResult>>(
    '/api/mowan/workspace/docproc/parse',
    form
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing parsed document payload')
  return body.data
}

export async function generateWorkspaceDocument(
  payload: DocGenerateRequest
): Promise<DocGenerateResult> {
  const res = await api.post<ApiResponse<DocGenerateResult>>(
    '/api/mowan/workspace/docproc/generate',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing generated document payload')
  return body.data
}
