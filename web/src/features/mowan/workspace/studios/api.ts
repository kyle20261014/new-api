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
  AudioMusicGeneratePayload,
  AudioTTSGeneratePayload,
  ClonedVoiceItem,
  GenerateExpertPromptPayload,
  GenerateExpertPromptResult,
  ImageGeneratePayload,
  OptimizeExpertPromptPayload,
  OptimizeExpertPromptResult,
  PromptExpertHistoryItem,
  PromptExpertInput,
  PromptExpertItem,
  StructuredLyricsRequest,
  StructuredLyricsResponse,
  StudioTaskItem,
  TaskListParams,
  VideoGeneratePayload,
  VideoRemixPayload,
  VoiceCatalogResponse,
} from './types'

const BASE = '/api/mowan/workspace/studios'

export async function listStudioTasks(
  params: TaskListParams,
  signal?: AbortSignal
): Promise<{ items: StudioTaskItem[]; total: number }> {
  const res = await api.get<
    ApiResponse<{ items: StudioTaskItem[]; total: number }>
  >(`${BASE}/tasks`, {
    params,
    signal,
    disableDuplicate: true,
  })
  const body = requireServerSuccess(res.data)
  return body.data ?? { items: [], total: 0 }
}

export async function getStudioTask(
  id: string,
  signal?: AbortSignal
): Promise<StudioTaskItem> {
  const res = await api.get<ApiResponse<StudioTaskItem>>(
    `${BASE}/tasks/${encodeURIComponent(id)}`,
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing task payload')
  return body.data
}

export async function cancelStudioTask(id: string): Promise<StudioTaskItem> {
  const res = await api.post<ApiResponse<StudioTaskItem>>(
    `${BASE}/tasks/${encodeURIComponent(id)}/cancel`
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing cancelled task payload')
  return body.data
}

export async function saveTaskOutputToAssets(
  taskId: string,
  payload: {
    output_index: number
    name?: string
    description?: string
    semantic_tag?: string
  }
): Promise<{ id: string; name: string }> {
  const res = await api.post<ApiResponse<{ id: string; name: string }>>(
    `${BASE}/tasks/${encodeURIComponent(taskId)}/save-asset`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing saved asset payload')
  return body.data
}

export async function batchDeleteStudioTasks(
  ids: string[]
): Promise<{ deleted: number }> {
  const res = await api.post<ApiResponse<{ deleted: number }>>(
    `${BASE}/tasks/batch-delete`,
    { ids }
  )
  const body = requireServerSuccess(res.data)
  return body.data ?? { deleted: 0 }
}

export async function clearStudioTasks(payload: {
  scope: 'failed' | 'all'
  category?: string
  model_name?: string
}): Promise<{ deleted: number }> {
  const res = await api.post<ApiResponse<{ deleted: number }>>(
    `${BASE}/tasks/clear`,
    payload
  )
  const body = requireServerSuccess(res.data)
  return body.data ?? { deleted: 0 }
}

export async function generateStudioImage(
  payload: ImageGeneratePayload
): Promise<StudioTaskItem> {
  const res = await api.post<ApiResponse<StudioTaskItem>>(
    `${BASE}/image/generate`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing image task payload')
  return body.data
}

export async function generateStudioVideo(
  payload: VideoGeneratePayload
): Promise<StudioTaskItem> {
  const res = await api.post<ApiResponse<StudioTaskItem>>(
    `${BASE}/video/generate`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing video task payload')
  return body.data
}

export async function remixStudioVideo(
  payload: VideoRemixPayload
): Promise<StudioTaskItem> {
  const res = await api.post<ApiResponse<StudioTaskItem>>(
    `${BASE}/video/remix`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing video remix payload')
  return body.data
}

export async function generateStructuredLyrics(
  payload: StructuredLyricsRequest
): Promise<StructuredLyricsResponse> {
  const res = await api.post<ApiResponse<StructuredLyricsResponse>>(
    `${BASE}/audio/generate-lyrics`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing lyrics payload')
  return body.data
}

export async function generateStudioMusic(
  payload: AudioMusicGeneratePayload
): Promise<StudioTaskItem> {
  const res = await api.post<ApiResponse<StudioTaskItem>>(
    `${BASE}/audio/music`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing music task payload')
  return body.data
}

export async function generateStudioTTS(
  payload: AudioTTSGeneratePayload
): Promise<StudioTaskItem> {
  const res = await api.post<ApiResponse<StudioTaskItem>>(
    `${BASE}/audio/tts`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing TTS task payload')
  return body.data
}

export async function listPromptExperts(
  params: { kind?: 'image' | 'video'; scope?: 'all' | 'official' | 'user' },
  signal?: AbortSignal
): Promise<PromptExpertItem[]> {
  const res = await api.get<ApiResponse<{ items: PromptExpertItem[] }>>(
    `${BASE}/prompt-experts`,
    { params, signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function createPromptExpert(
  payload: PromptExpertInput
): Promise<PromptExpertItem> {
  const res = await api.post<ApiResponse<PromptExpertItem>>(
    `${BASE}/prompt-experts`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing prompt expert payload')
  return body.data
}

export async function updatePromptExpert(
  id: string,
  payload: PromptExpertInput
): Promise<PromptExpertItem> {
  const res = await api.put<ApiResponse<PromptExpertItem>>(
    `${BASE}/prompt-experts/${encodeURIComponent(id)}`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing updated expert payload')
  return body.data
}

export async function deletePromptExpert(id: string): Promise<void> {
  const res = await api.delete<ApiResponse<{ deleted: boolean }>>(
    `${BASE}/prompt-experts/${encodeURIComponent(id)}`
  )
  requireServerSuccess(res.data)
}

export async function listPromptExpertHistory(
  kind: 'image' | 'video',
  signal?: AbortSignal
): Promise<PromptExpertHistoryItem[]> {
  const res = await api.get<ApiResponse<{ items: PromptExpertHistoryItem[] }>>(
    `${BASE}/prompt-experts/history`,
    { params: { kind }, signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  return body.data?.items ?? []
}

export async function generateExpertPrompt(
  payload: GenerateExpertPromptPayload
): Promise<GenerateExpertPromptResult> {
  const res = await api.post<ApiResponse<GenerateExpertPromptResult>>(
    `${BASE}/prompt-experts/generate`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing generated prompt payload')
  return body.data
}

export async function optimizeExpertPrompt(
  payload: OptimizeExpertPromptPayload
): Promise<OptimizeExpertPromptResult> {
  const res = await api.post<ApiResponse<OptimizeExpertPromptResult>>(
    `${BASE}/prompt-experts/optimize`,
    payload
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing optimized prompt payload')
  return body.data
}

export async function listStudioVoices(
  signal?: AbortSignal
): Promise<VoiceCatalogResponse> {
  const res = await api.get<ApiResponse<VoiceCatalogResponse>>(
    `${BASE}/voices`,
    { signal, disableDuplicate: true }
  )
  const body = requireServerSuccess(res.data)
  const fallbackFees = {
    creation_usd: 0,
    activation_usd: 0.5,
    creation_quota: 0,
    activation_quota: 250000,
    expiry_days: 7,
  }
  const payload = body.data
  return {
    preset_voices: payload?.preset_voices ?? [],
    cloned_voices: payload?.cloned_voices ?? [],
    fees: payload?.clone_fees ?? payload?.fees ?? fallbackFees,
  }
}

export async function createClonedVoice(payload: {
  name: string
  sourceFile: File
  promptFile?: File | null
  promptWarningAcked: boolean
}): Promise<ClonedVoiceItem> {
  const form = new FormData()
  form.append('name', payload.name)
  form.append('source_audio', payload.sourceFile)
  if (payload.promptFile) {
    form.append('prompt_audio', payload.promptFile)
    form.append(
      'prompt_warning_acked',
      payload.promptWarningAcked ? 'true' : 'false'
    )
  }
  const res = await api.post<ApiResponse<ClonedVoiceItem>>(
    `${BASE}/voices/clone`,
    form
  )
  const body = requireServerSuccess(res.data)
  if (!body.data) throw new Error('Missing cloned voice payload')
  return body.data
}

export async function deleteClonedVoice(id: string): Promise<void> {
  const res = await api.delete<ApiResponse<{ deleted: boolean }>>(
    `${BASE}/voices/${encodeURIComponent(id)}`
  )
  requireServerSuccess(res.data)
}
