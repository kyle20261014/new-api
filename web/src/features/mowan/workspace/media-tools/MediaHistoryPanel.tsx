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
import { Download, FolderPlus, History, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { StatusBadge, type StatusVariant } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatTimestampToDate } from '@/lib/format'

import { getMediaJobOutputUrl } from './api'
import { MEDIA_OPERATION_MAP } from './operations'
import type { MediaJobRecord, MediaJobStatus } from './types'

export interface MediaHistoryPanelProps {
  jobs: MediaJobRecord[]
  isLoading: boolean
  savingJobId: string | null
  onSelectPreview: (job: MediaJobRecord) => void
  onSaveAsset: (jobId: string) => void
  onDeleteJob: (jobId: string) => void
}

function statusToVariant(status: MediaJobStatus): StatusVariant {
  if (status === 'succeeded') return 'success'
  if (status === 'failed') return 'danger'
  if (status === 'running' || status === 'queued') return 'warning'
  return 'neutral'
}

export function MediaHistoryPanel(props: MediaHistoryPanelProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  if (!props.isLoading && props.jobs.length === 0) {
    return (
      <EmptyState
        icon={History}
        title={t('workspace.mediaTools.history.emptyTitle')}
        description={t('workspace.mediaTools.history.emptyDesc')}
        className='min-h-[200px]'
      />
    )
  }

  return (
    <div className='space-y-2' data-testid='media-tools-history-list'>
      {props.jobs.map((job) => {
        const opDef = MEDIA_OPERATION_MAP[job.operation]
        const sizeKb = job.output_size_bytes
          ? `${formatNumber(job.output_size_bytes / 1024, locale)} KB`
          : '-'
        return (
          <div
            key={job.id}
            className='border-border bg-card flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs'
          >
            <div className='min-w-0 space-y-0.5'>
              <div className='flex flex-wrap items-center gap-2'>
                <span className='font-semibold'>
                  {opDef ? t(opDef.labelKey) : job.operation}
                </span>
                <StatusBadge
                  label={t(`workspace.mediaTools.status.${job.status}`)}
                  variant={statusToVariant(job.status)}
                  copyable={false}
                />
                <span className='bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-[10px]'>
                  {t(`workspace.mediaTools.origin.${job.source_origin}`)}
                </span>
              </div>
              <div className='text-muted-foreground flex flex-wrap items-center gap-2 text-[11px]'>
                <span className='truncate'>
                  {job.output_filename || job.id}
                </span>
                <span>·</span>
                <span>{sizeKb}</span>
                <span>·</span>
                <span>{formatTimestampToDate(job.created_at)}</span>
              </div>
              {job.error_message ? (
                <div className='text-destructive text-[11px]'>
                  {job.error_message}
                </div>
              ) : null}
            </div>

            <div className='flex shrink-0 items-center gap-1.5'>
              {job.status === 'succeeded' ? (
                <>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    onClick={() => props.onSelectPreview(job)}
                    className='h-7 px-2.5 text-[11px]'
                  >
                    {t('workspace.mediaTools.actions.preview')}
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    disabled={
                      Boolean(job.saved_asset_id) ||
                      props.savingJobId === job.id
                    }
                    onClick={() => props.onSaveAsset(job.id)}
                    className='h-7 gap-1 px-2.5 text-[11px]'
                  >
                    <FolderPlus className='size-3' aria-hidden='true' />
                    <span>
                      {job.saved_asset_id
                        ? t('workspace.mediaTools.actions.savedAsset')
                        : t('workspace.mediaTools.actions.saveAsset')}
                    </span>
                  </Button>
                  <a
                    href={
                      job.download_url || getMediaJobOutputUrl(job.id, true)
                    }
                    download={job.output_filename || undefined}
                    aria-label={t('workspace.mediaTools.actions.download')}
                    className='border-border hover:bg-accent inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px]'
                  >
                    <Download className='size-3' aria-hidden='true' />
                  </a>
                </>
              ) : null}
              <Button
                type='button'
                size='sm'
                variant='ghost'
                aria-label={t('workspace.mediaTools.actions.delete')}
                onClick={() => props.onDeleteJob(job.id)}
                className='text-muted-foreground hover:text-destructive h-7 px-2'
              >
                <Trash2 className='size-3.5' aria-hidden='true' />
              </Button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
