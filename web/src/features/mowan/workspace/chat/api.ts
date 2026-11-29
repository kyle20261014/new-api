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
import { getFreshAuthHeaders, refreshAuthentication } from '@/lib/auth-session'
import {
  createServerError,
  requireServerSuccess,
} from '@/lib/server-error-message'

import type {
  ConversationDetailResponse,
  ConversationExportFormat,
  WorkspaceConversationItem,
  WorkspaceMessageItem,
} from './types'

export async function listWorkspaceConversations(
  params?: { model?: string; q?: string; limit?: number },
  signal?: AbortSignal
): Promise<WorkspaceConversationItem[]> {
  const res = await api.get<
    ApiResponse<{ items: WorkspaceConversationItem[] }>
  >('/api/mowan/workspace/conversations', {
    params,
    signal,
    disableDuplicate: true,
  })
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function createWorkspaceConversation(payload: {
  model_name: string
  title?: string
  system_prompt?: string
  speed_tier?: string
}): Promise<WorkspaceConversationItem> {
  const res = await api.post<ApiResponse<WorkspaceConversationItem>>(
    '/api/mowan/workspace/conversations',
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing conversation payload')
  return body.data
}

export async function getWorkspaceConversation(
  id: string,
  signal?: AbortSignal
): Promise<ConversationDetailResponse> {
  const res = await api.get<ApiResponse<ConversationDetailResponse>>(
    `/api/mowan/workspace/conversations/${encodeURIComponent(id)}`,
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing conversation detail payload')
  return body.data
}

export async function updateWorkspaceConversation(
  id: string,
  patch: {
    title?: string
    pinned?: boolean
    system_prompt?: string
    speed_tier?: string
  }
): Promise<WorkspaceConversationItem> {
  const res = await api.put<ApiResponse<WorkspaceConversationItem>>(
    `/api/mowan/workspace/conversations/${encodeURIComponent(id)}`,
    patch
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated conversation payload')
  return body.data
}

export async function deleteWorkspaceConversation(id: string): Promise<void> {
  const res = await api.delete<ApiResponse>(
    `/api/mowan/workspace/conversations/${encodeURIComponent(id)}`
  )
  requireServerSuccess(res.data)
}

export async function batchDeleteWorkspaceConversations(
  ids: string[]
): Promise<{ deleted: number }> {
  const res = await api.post<ApiResponse<{ deleted: number }>>(
    '/api/mowan/workspace/conversations/batch-delete',
    { ids }
  )
  const body = requireServerSuccess(res.data)
  return body.data ?? { deleted: 0 }
}

export async function transferWorkspaceConversation(
  id: string,
  targetModelName: string
): Promise<WorkspaceConversationItem> {
  const res = await api.post<ApiResponse<WorkspaceConversationItem>>(
    `/api/mowan/workspace/conversations/${encodeURIComponent(id)}/transfer`,
    { target_model_name: targetModelName }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing transferred conversation payload')
  return body.data
}

export async function mergeWorkspaceConversations(payload: {
  conversation_ids: string[]
  target_model_name?: string
  title?: string
}): Promise<{
  conversation: WorkspaceConversationItem
  messages: WorkspaceMessageItem[]
  merged_count: number
  deduped_out: number
}> {
  const res = await api.post<
    ApiResponse<{
      conversation: WorkspaceConversationItem
      messages: WorkspaceMessageItem[]
      merged_count: number
      deduped_out: number
    }>
  >('/api/mowan/workspace/conversations/merge', payload)
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing merged conversation payload')
  return body.data
}

export async function deleteWorkspaceMessage(
  conversationId: string,
  messageId: string
): Promise<void> {
  const res = await api.delete<ApiResponse>(
    `/api/mowan/workspace/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`
  )
  requireServerSuccess(res.data)
}

export async function batchDeleteWorkspaceTurns(
  conversationId: string,
  turnIndices: number[]
): Promise<{ deleted_messages: number }> {
  const res = await api.post<ApiResponse<{ deleted_messages: number }>>(
    `/api/mowan/workspace/conversations/${encodeURIComponent(conversationId)}/turns/batch-delete`,
    { turn_indices: turnIndices }
  )
  const body = requireServerSuccess(res.data)
  return body.data ?? { deleted_messages: 0 }
}

export async function stopWorkspaceMessageStream(
  conversationId: string,
  messageId: string
): Promise<void> {
  await api.post(
    `/api/mowan/workspace/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/stop`
  )
}

export async function stopWorkspaceCompareRun(runId: string): Promise<void> {
  await api.post(
    `/api/mowan/workspace/compare/runs/${encodeURIComponent(runId)}/stop`
  )
}

export function getConversationExportUrl(
  conversationId: string,
  format: ConversationExportFormat,
  turns?: number[]
): string {
  const params = new URLSearchParams({ format })
  if (turns && turns.length > 0) {
    params.set('turns', turns.join(','))
  }
  return `/api/mowan/workspace/conversations/${encodeURIComponent(conversationId)}/export?${params.toString()}`
}

function parseExportFilename(
  disposition: string,
  fallbackTitle: string,
  format: ConversationExportFormat
): string {
  const utf8Match = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition)
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim())
      if (decoded) return decoded
    } catch {
      // ignore malformed URI sequence
    }
  }
  const plainMatch = /filename\s*=\s*"?([^";]+)"?/i.exec(disposition)
  if (plainMatch?.[1]?.trim()) {
    return plainMatch[1].trim()
  }
  const safeBase =
    fallbackTitle
      .replaceAll(/[\r\n/\\?%*:|"<>]+/g, '_')
      .trim()
      .slice(0, 48) || 'conversation'
  return `${safeBase}.${format}`
}

export async function downloadWorkspaceConversationExport(
  conversationId: string,
  format: ConversationExportFormat,
  fallbackTitle?: string,
  turns?: number[]
): Promise<string> {
  const url = getConversationExportUrl(conversationId, format, turns)
  try {
    const res = await api.get<Blob>(url, {
      responseType: 'blob',
      disableDuplicate: true,
    })
    const contentType = String(res.headers['content-type'] || '')
    if (format !== 'json' && contentType.includes('application/json')) {
      const text = await res.data.text()
      let message = ''
      try {
        const parsed = JSON.parse(text) as {
          success?: boolean
          message?: string
        }
        if (parsed.success === false) {
          message = parsed.message || 'Export failed'
        }
      } catch {
        // non-JSON payload, proceed with download
      }
      if (message) {
        throw new Error(message)
      }
    }
    const disposition = String(res.headers['content-disposition'] || '')
    const filename = parseExportFilename(
      disposition,
      fallbackTitle || conversationId,
      format
    )
    const blobUrl = URL.createObjectURL(res.data)
    const link = document.createElement('a')
    link.href = blobUrl
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000)
    return filename
  } catch (err: unknown) {
    const responseData = (
      err as { response?: { data?: unknown } } | null | undefined
    )?.response?.data
    if (responseData instanceof Blob) {
      try {
        const text = await responseData.text()
        const parsed = JSON.parse(text) as { message?: string }
        if (parsed.message) {
          throw new Error(parsed.message)
        }
      } catch (inner) {
        if (inner instanceof Error && inner.message && !(inner instanceof SyntaxError)) {
          throw inner
        }
      }
    }
    throw err
  }
}

export async function transcribeWorkspaceAudio(
  audioBlob: Blob,
  filename = 'recording.webm'
): Promise<{ text: string; model_name: string; quota_cost: number }> {
  const form = new FormData()
  form.append('file', audioBlob, filename)
  const res = await api.post<
    ApiResponse<{ text: string; model_name: string; quota_cost: number }>
  >('/api/mowan/workspace/audio/transcriptions', form)
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing transcription payload')
  return body.data
}

export interface ParsedSSEEvent {
  event: string
  data: Record<string, unknown>
}

/**
 * Shared POST SSE stream reader backed by fetch + ReadableStream + AbortSignal.
 * Attaches fresh dashboard Bearer auth headers (refreshing once on 401) and supports immediate abort.
 */
export async function streamPostSSE(
  url: string,
  body: Record<string, unknown>,
  onEvent: (ev: ParsedSSEEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const sendRequest = async (): Promise<Response> => {
    const authHeaders = await getFreshAuthHeaders()
    return fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...authHeaders,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(body),
      signal,
    })
  }

  let response = await sendRequest()
  if (response.status === 401 && !signal?.aborted) {
    const refreshed = await refreshAuthentication()
    if (refreshed.kind === 'authenticated') {
      response = await sendRequest()
    }
  }

  if (!response.ok) {
    const errMessage = `HTTP ${response.status}`
    try {
      const json = (await response.json()) as {
        message?: string
        error?: { message?: string }
      } | null
      throw createServerError(
        json,
        json?.message || json?.error?.message || errMessage
      )
    } catch (err) {
      if (err instanceof Error && !(err instanceof SyntaxError)) {
        throw err
      }
    }
    throw new Error(errMessage)
  }

  const contentType = (
    response.headers?.get?.('content-type') || ''
  ).toLowerCase()
  if (contentType.includes('application/json')) {
    const fallback = 'Unexpected non-stream response'
    try {
      const json = (await response.json()) as {
        message?: string
        error?: { message?: string }
      } | null
      throw createServerError(
        json,
        json?.message || json?.error?.message || fallback
      )
    } catch (err) {
      if (err instanceof Error && !(err instanceof SyntaxError)) {
        throw err
      }
    }
    throw new Error(fallback)
  }
  if (contentType && !contentType.includes('text/event-stream')) {
    throw new Error(`Unexpected response content-type: ${contentType}`)
  }

  const reader = response.body?.getReader()
  if (!reader) return

  const decoder = new TextDecoder()
  let buffer = ''
  let currentEvent = 'message'

  const processBlock = (block: string) => {
    const lines = block.split(/\r?\n/)
    let eventName = currentEvent
    const dataLines: string[] = []
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim() || 'message'
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim())
      }
    }
    if (dataLines.length === 0) return
    const raw = dataLines.join('\n')
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      onEvent({ event: eventName, data: parsed })
    } catch {
      onEvent({ event: eventName, data: { raw } })
    }
    currentEvent = 'message'
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split(/\r?\n\r?\n/)
    buffer = parts.pop() ?? ''
    for (const part of parts) {
      if (part.trim()) processBlock(part)
    }
  }
  if (buffer.trim()) {
    processBlock(buffer)
  }
}

export async function streamNewConversationMessage(
  payload: {
    model_name: string
    title?: string
    prompt: string
    client_message_id: string
    attachment_ids?: string[]
    quoted_message_id?: string
    speed_tier?: string
    system_prompt?: string
  },
  onEvent: (ev: ParsedSSEEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  await streamPostSSE(
    '/api/mowan/workspace/conversations/stream',
    payload,
    onEvent,
    signal
  )
}

export async function streamConversationMessage(
  conversationId: string,
  payload: {
    prompt: string
    client_message_id: string
    attachment_ids?: string[]
    quoted_message_id?: string
    speed_tier?: string
    edit_message_id?: string
    regenerate_message_id?: string
  },
  onEvent: (ev: ParsedSSEEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  await streamPostSSE(
    `/api/mowan/workspace/conversations/${encodeURIComponent(conversationId)}/messages/stream`,
    payload,
    onEvent,
    signal
  )
}

export async function streamCompareColumn(
  payload: {
    model_name: string
    column_index: number
    prompt: string
    messages?: Array<{
      role: 'system' | 'user' | 'assistant'
      content: string
    }>
    use_advanced_settings?: boolean
    system_prompt?: string
    attachment_ids?: string[]
    speed_tier?: string
  },
  onEvent: (ev: ParsedSSEEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  await streamPostSSE(
    '/api/mowan/workspace/compare/column/stream',
    payload,
    onEvent,
    signal
  )
}
