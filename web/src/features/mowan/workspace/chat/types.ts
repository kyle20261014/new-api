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
import type { MessageAttachmentRef } from '../assets/types'

export type ChatMessageRole = 'user' | 'assistant' | 'system'

export type ChatMessageStatus =
  | 'pending'
  | 'streaming'
  | 'complete'
  | 'interrupted'
  | 'error'

export type ConversationExportFormat = 'md' | 'json' | 'txt' | 'html'

export interface WorkspaceConversationItem {
  id: string
  user_id: number
  model_name: string
  title: string
  pinned: boolean
  system_prompt: string
  speed_tier: string
  routing_strategy: string
  channel_id: number
  meta: Record<string, unknown>
  last_message_at: number
  created_at: number
  updated_at: number
  message_count?: number
  snippet?: string
}

export interface FailedSendRetryPayload {
  convId: string | null
  modelName: string
  prompt: string
  attachments: MessageAttachmentRef[]
  quotedMessage: WorkspaceMessageItem | null
  speedTier: string
  clientMessageId: string
  editMessageId?: string
  regenerateMessageId?: string
  userLocalKey?: string
  optimisticUserId?: string
  /** Snapshot of messages prior to optimistic edit/regenerate truncation so cancel/restore never loses history */
  preMutationMessages?: WorkspaceMessageItem[]
}

export interface WorkspaceMessageItem {
  id: string
  /** Client-only stable React reconciliation key preserved across optimistic -> server ID handoff */
  local_key?: string
  conversation_id: string
  user_id: number
  turn_index: number
  role: ChatMessageRole
  status: ChatMessageStatus
  client_message_id?: string
  origin_message_id: string
  content: string
  reasoning_content: string
  attachments: MessageAttachmentRef[]
  meta: Record<string, unknown>
  prompt_tokens: number
  completion_tokens: number
  reasoning_tokens: number
  total_tokens: number
  quota_cost: number
  channel_id: number
  channel_name: string
  model_name: string
  latency_ms: number
  created_at: number
  updated_at: number
}

export interface ConversationDetailResponse {
  conversation: WorkspaceConversationItem
  messages: WorkspaceMessageItem[]
  active_stream_ids: string[]
}

export interface SpeedTierOption {
  id: string
  label: string
  description?: string
}

export interface ChatDraftState {
  text: string
  attachments: MessageAttachmentRef[]
  speedTier: string
  quotedMessage: WorkspaceMessageItem | null
}

export interface CompareHistoryMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface CompareColumnState {
  columnIndex: number
  modelName: string
  displayName: string
  runId: string | null
  status: 'idle' | 'streaming' | 'complete' | 'interrupted' | 'error'
  reasoning: string
  content: string
  error: string
  promptTokens: number
  completionTokens: number
  reasoningTokens: number
  cacheReadTokens?: number
  cacheCreationTokens?: number
  relayProtocol?: string
  totalTokens: number
  quotaCost: number
  latencyMs: number
  channelName: string
  artifacts?: unknown[]
  toolEvents?: unknown[]
  budgetWrapup?: boolean
}
