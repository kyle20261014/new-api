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
import { MediaProcessingConfirmDialog } from './MediaProcessingConfirmDialog'
import { MediaProcessorDialog } from './MediaProcessorDialog'
import {
  closeMediaConfirm,
  openMediaConfirm,
  openMediaProcessor,
  useMediaToolsStore,
} from './store'
import type {
  MediaConfirmRequest,
  MediaKind,
  MediaSourceOrigin,
} from './types'

export const MEDIA_CONFIRM_EVENT = 'mowan-workspace:media-confirm'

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
 * or `openMediaTools(payload)`, or trigger pre-execution intent confirmation via
 * `openMediaConfirm(request)` / `mowan-workspace:media-confirm` event.
 */
export function MediaProcessorHost() {
  const confirmRequest = useMediaToolsStore((s) => s.confirmRequest)

  useEffect(() => {
    registerMediaToolsHandler(handleOpenMediaToolsPayload)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleConfirmEvent = (event: Event) => {
      const detail = (event as CustomEvent<MediaConfirmRequest>).detail
      if (!detail || !detail.initialOperationId) return
      openMediaConfirm(detail)
    }
    window.addEventListener(MEDIA_CONFIRM_EVENT, handleConfirmEvent)
    return () => {
      window.removeEventListener(MEDIA_CONFIRM_EVENT, handleConfirmEvent)
    }
  }, [])

  return (
    <>
      <MediaProcessorDialog />
      {confirmRequest ? (
        <MediaProcessingConfirmDialog
          open
          kind={confirmRequest.kind}
          targets={confirmRequest.targets}
          initialOperationId={confirmRequest.initialOperationId}
          initialParams={confirmRequest.initialParams}
          onCancel={() => {
            const onCancel = confirmRequest.onCancel
            closeMediaConfirm()
            onCancel?.()
          }}
          onConfirm={(plan) => {
            const onConfirm = confirmRequest.onConfirm
            closeMediaConfirm()
            onConfirm?.(plan)
          }}
        />
      ) : null}
    </>
  )
}
