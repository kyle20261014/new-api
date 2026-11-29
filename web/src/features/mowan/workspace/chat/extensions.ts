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
import type { ReactNode } from 'react'

import type { AssetKind } from '../assets/types'
import type { WorkspaceModelItem } from '../types'
import type { WorkspaceMessageItem } from './types'

export interface ChatComposerSlotContext {
  model: WorkspaceModelItem
  conversationId: string | null
  isStreaming: boolean
  insertPromptText: (text: string) => void
}

export interface ChatComposerSlotRegistration {
  id: string
  order?: number
  render: (ctx: ChatComposerSlotContext) => ReactNode
}

export interface ChatMessageActionContext {
  message: WorkspaceMessageItem
  model: WorkspaceModelItem
  conversationId: string
}

export interface ChatMessageActionRegistration {
  id: string
  order?: number
  render: (ctx: ChatMessageActionContext) => ReactNode
}

export interface MediaToolsOpenPayload {
  assetId?: string
  studioTaskId?: string
  outputIndex?: number
  kind: AssetKind
  url: string
  name: string
  conversationId?: string
  messageId?: string
  sourceOrigin?: 'asset' | 'chat_attachment' | 'chat_generated' | 'generation'
}

export type OpenMediaToolsHandler = (payload: MediaToolsOpenPayload) => void

export interface ChatMessageArtifactSettings {
  mindmap?: boolean
  chart?: boolean
  webpage?: boolean
}

export interface ChatMessageArtifactContext {
  message: WorkspaceMessageItem
  isStreaming: boolean
  artifactSettings?: ChatMessageArtifactSettings
}

export type ChatMessageArtifactRenderer = (
  ctx: ChatMessageArtifactContext
) => ReactNode

const composerSlots = new Map<string, ChatComposerSlotRegistration>()
const messageActions = new Map<string, ChatMessageActionRegistration>()
const artifactRenderers = new Map<string, ChatMessageArtifactRenderer>()
let mediaToolsHandler: OpenMediaToolsHandler | null = null

/**
 * Extension seam for Wave 3 (`chat-agent-enhancements`) to mount Advanced Settings,
 * Long-Term Memory, and Skills pills directly inside the chat composer toolbar.
 */
export function registerChatComposerSlot(
  slot: ChatComposerSlotRegistration
): () => void {
  composerSlots.set(slot.id, slot)
  return () => {
    composerSlots.delete(slot.id)
  }
}

export function getChatComposerSlots(): ChatComposerSlotRegistration[] {
  return [...composerSlots.values()].sort(
    (a, b) => (a.order ?? 100) - (b.order ?? 100)
  )
}

/**
 * Extension seam for Wave 2 (`docmedia-sidecar-and-processing`) & Wave 3 to mount
 * custom per-message actions (e.g. "Process in Media Tools", rich artifact actions).
 */
export function registerChatMessageAction(
  action: ChatMessageActionRegistration
): () => void {
  messageActions.set(action.id, action)
  return () => {
    messageActions.delete(action.id)
  }
}

export function getChatMessageActions(): ChatMessageActionRegistration[] {
  return [...messageActions.values()].sort(
    (a, b) => (a.order ?? 100) - (b.order ?? 100)
  )
}

/**
 * Extension seam for Wave 2 (`docmedia-sidecar-and-processing`) to open the 18-tool
 * Media Toolbox prefilled with an asset or chat attachment/generated media item.
 */
export function registerMediaToolsHandler(
  handler: OpenMediaToolsHandler | null
): void {
  mediaToolsHandler = handler
}

export function hasMediaToolsHandler(): boolean {
  return mediaToolsHandler !== null
}

export function openMediaTools(payload: MediaToolsOpenPayload): boolean {
  if (!mediaToolsHandler) return false
  mediaToolsHandler(payload)
  return true
}

/**
 * Extension seam for Wave 3 (`chat-agent-enhancements`) to render rich artifacts
 * (markmap mind maps, 12-type VChart charts, stoppable sandboxed HTML previews).
 */
export function registerChatMessageArtifactRenderer(
  id: string,
  renderer: ChatMessageArtifactRenderer
): () => void {
  artifactRenderers.set(id, renderer)
  return () => {
    artifactRenderers.delete(id)
  }
}

export function getChatMessageArtifactRenderers(): ChatMessageArtifactRenderer[] {
  return [...artifactRenderers.values()]
}

export function getChatMessageArtifactRendererEntries(): Array<
  [string, ChatMessageArtifactRenderer]
> {
  return [...artifactRenderers.entries()]
}
