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
import { useMutation } from '@tanstack/react-query'
import { Download, FolderPlus, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { saveMediaJobToAssets } from './api'
import { MEDIA_OPERATION_MAP } from './operations'
import { openMediaProcessor } from './store'
import type { ChatMediaExecutionResult, MediaKind } from './types'

export interface ChatMediaResultCardProps {
  result: ChatMediaExecutionResult
  onSavedToAssets?: (assetId: string, assetUrl: string) => void
}

function inferMediaKindFromMime(mime: string): MediaKind {
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('audio/')) return 'audio'
  return 'image'
}

/**
 * Inline chat card rendering processed media results produced from EITHER
 * user-uploaded attachments (`chat_attachment`) OR AI-generated media cards
 * (`chat_generated`) inside the conversation (spec A11).
 */
export function ChatMediaResultCard(props: ChatMediaResultCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const {
    job,
    bound_targets,
    source_origin,
    output_url,
    download_url,
    output_mime,
  } = props.result

  const [savedAssetId, setSavedAssetId] = useState(job.saved_asset_id || '')

  const saveMutation = useMutation({
    mutationFn: () => saveMediaJobToAssets(job.id),
    onSuccess: (res) => {
      setSavedAssetId(res.asset_id)
      toast.success(t('workspace.mediaTools.toast.savedToAssets'))
      props.onSavedToAssets?.(res.asset_id, res.asset_url)
    },
    onError: (err) => handleServerError(err),
  })

  const opDef = MEDIA_OPERATION_MAP[job.operation]
  const probe = props.result.output_meta?.probe

  return (
    <div
      data-testid='chat-media-result-card'
      data-source-origin={source_origin}
      className='border-border bg-card space-y-2.5 rounded-2xl border p-3.5 text-xs shadow-sm'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap items-center gap-1.5'>
          <Badge variant='default' className='text-[10px]'>
            {opDef ? t(opDef.labelKey) : job.operation}
          </Badge>
          <Badge
            variant='secondary'
            data-testid='chat-media-source-badge'
            className='text-[10px]'
          >
            {t(`workspace.mediaTools.origin.${source_origin}`)}
          </Badge>
          {bound_targets.length > 0 ? (
            <span className='text-muted-foreground truncate text-[11px]'>
              {bound_targets.map((b) => b.file_name).join(' + ')}
            </span>
          ) : null}
        </div>

        <span className='text-muted-foreground text-[11px]'>
          {formatNumber(job.output_size_bytes / 1024, locale)} KB
        </span>
      </div>

      {output_mime.startsWith('image/') ? (
        <img
          src={output_url}
          alt={job.output_filename}
          className='max-h-60 rounded-xl object-contain'
        />
      ) : null}

      {output_mime.startsWith('video/') ? (
        <video
          controls
          src={output_url}
          className='max-h-64 w-full rounded-xl bg-black'
        />
      ) : null}

      {output_mime.startsWith('audio/') ? (
        <audio controls src={output_url} className='w-full' />
      ) : null}

      {output_mime === 'application/json' && probe ? (
        <div className='bg-muted/40 grid grid-cols-2 gap-1.5 rounded-lg p-2 text-[11px]'>
          <div>
            {t('workspace.mediaTools.probe.format')}: {probe.format_name || '-'}
          </div>
          <div>
            {t('workspace.mediaTools.probe.duration')}:{' '}
            {probe.duration_sec != null
              ? `${formatNumber(probe.duration_sec, locale)} s`
              : '-'}
          </div>
          {probe.width && probe.height ? (
            <div>
              {t('workspace.mediaTools.probe.resolution')}: {probe.width}×
              {probe.height}
            </div>
          ) : null}
          {probe.video_codec || probe.audio_codec ? (
            <div>
              {probe.video_codec || ''}
              {probe.video_codec && probe.audio_codec ? ' / ' : ''}
              {probe.audio_codec || ''}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className='flex flex-wrap items-center gap-2 pt-1'>
        <Button
          type='button'
          size='sm'
          variant='outline'
          disabled={Boolean(savedAssetId) || saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
          className='h-7 gap-1 text-[11px]'
        >
          <FolderPlus className='size-3' aria-hidden='true' />
          <span>
            {savedAssetId
              ? t('workspace.mediaTools.actions.savedAsset')
              : t('workspace.mediaTools.actions.saveAsset')}
          </span>
        </Button>

        <a
          href={download_url}
          download={job.output_filename || undefined}
          className='border-border hover:bg-accent inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px]'
        >
          <Download className='size-3' aria-hidden='true' />
          <span>{t('workspace.mediaTools.actions.download')}</span>
        </a>

        {output_mime !== 'application/json' ? (
          <Button
            type='button'
            size='sm'
            variant='ghost'
            onClick={() =>
              openMediaProcessor({
                sourceOrigin: source_origin,
                mediaType: inferMediaKindFromMime(output_mime),
                mediaUrl: output_url,
                fileName: job.output_filename,
                mimeType: output_mime,
                jobId: job.id,
                conversationId: props.result.conversation_id,
              })
            }
            className='h-7 gap-1 text-[11px]'
          >
            <SlidersHorizontal className='size-3' aria-hidden='true' />
            <span>{t('workspace.mediaTools.actions.continueEdit')}</span>
          </Button>
        ) : null}
      </div>
    </div>
  )
}
