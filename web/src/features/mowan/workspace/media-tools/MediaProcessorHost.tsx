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
import { useEffect } from 'react'

import {
  registerMediaToolsHandler,
  type MediaToolsOpenPayload,
} from '../chat/extensions'
import { MediaProcessorDialog } from './MediaProcessorDialog'
import { openMediaProcessor } from './store'
import type { MediaKind, MediaSourceOrigin } from './types'

function handleOpenMediaToolsPayload(payload: MediaToolsOpenPayload): void {
  const mediaType: MediaKind | undefined =
    payload.kind === 'image' ||
    payload.kind === 'video' ||
    payload.kind === 'audio'
      ? payload.kind
      : undefined
  const sourceOrigin: MediaSourceOrigin =
    payload.sourceOrigin ??
    (payload.conversationId ? 'chat_attachment' : 'asset')

  openMediaProcessor({
    sourceOrigin,
    mediaType,
    mediaUrl: payload.url || undefined,
    fileName: payload.name || undefined,
    assetId: payload.assetId || undefined,
    studioTaskId: payload.studioTaskId || undefined,
    outputIndex: payload.outputIndex,
    conversationId: payload.conversationId || undefined,
  })
}

// Bind immediately at module load so sibling Asset Library, Chat Attachment, and
// AI-Generated Chat Media cards see `hasMediaToolsHandler() === true` on first render.
registerMediaToolsHandler(handleOpenMediaToolsPayload)

/**
 * Global host mounted once inside `<WorkspaceApp />` so any toolbar button,
 * Asset Library item, Image/Video/Audio generation result card, or inline chat
 * card can launch the 18-op Media Processor via `openMediaProcessor(prefill)`
 * or `openMediaTools(payload)`.
 */
export function MediaProcessorHost() {
  useEffect(() => {
    registerMediaToolsHandler(handleOpenMediaToolsPayload)
  }, [])

  return <MediaProcessorDialog />
}
