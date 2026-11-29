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
import { Check, Film, Image as ImageIcon, Info, Music } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { PrototypeDialog as Dialog } from '../components/shared'
import { MediaParamControls } from './MediaParamControls'
import {
  getDefaultParamsForOperation,
  MEDIA_OPERATION_MAP,
  MEDIA_OPERATIONS,
} from './operations'
import type {
  ChatMediaTarget,
  MediaConfirmPlan,
  MediaKind,
  MediaOperationId,
  MediaOperationParams,
} from './types'

export interface MediaProcessingConfirmDialogProps {
  open: boolean
  kind?: MediaKind
  targets?: ChatMediaTarget[]
  initialOperationId: MediaOperationId
  initialParams?: Partial<MediaOperationParams>
  onCancel: () => void
  onConfirm: (plan: MediaConfirmPlan) => void
}

function getKindIcon(kind: MediaKind) {
  if (kind === 'video') return Film
  if (kind === 'audio') return Music
  return ImageIcon
}

/**
 * Pre-execution intent confirmation modal for in-chat media processing (W-43).
 * Displays bound chat target(s), lets users verify or adjust the operation and
 * parameters, and requires explicit confirmation before dispatching ffmpeg work.
 */
export function MediaProcessingConfirmDialog(
  props: MediaProcessingConfirmDialogProps
) {
  if (!props.open) return null
  return <MediaProcessingConfirmDialogContent {...props} />
}

function MediaProcessingConfirmDialogContent(
  props: MediaProcessingConfirmDialogProps
) {
  const { t } = useTranslation()

  const [operation, setOperation] = useState<MediaOperationId>(
    props.initialOperationId
  )
  const [params, setParams] = useState<MediaOperationParams>(() => ({
    ...getDefaultParamsForOperation(props.initialOperationId),
    ...props.initialParams,
  }))
  const [showAllOps, setShowAllOps] = useState(false)

  const inferredKind: MediaKind | undefined =
    props.kind ?? props.targets?.[0]?.media_type

  const candidateOps = useMemo(() => {
    if (showAllOps || !inferredKind) {
      return MEDIA_OPERATIONS
    }
    return MEDIA_OPERATIONS.filter(
      (op) => op.inputMedia === 'any' || op.inputMedia === inferredKind
    )
  }, [inferredKind, showAllOps])

  const selectedSpec = MEDIA_OPERATION_MAP[operation]

  const handleSelectOp = (nextOp: MediaOperationId) => {
    setOperation(nextOp)
    setParams(getDefaultParamsForOperation(nextOp))
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (!next) props.onCancel()
      }}
      title={t('workspace.mediaTools.confirm.title')}
      description={t('workspace.mediaTools.confirm.desc')}
      contentClassName='ws-nested-dialog sm:max-w-3xl'
      footer={
        <div className='flex w-full items-center justify-end gap-2'>
          <Button
            type='button'
            size='sm'
            variant='outline'
            data-testid='media-confirm-cancel-btn'
            onClick={props.onCancel}
          >
            {t('workspace.common.cancel')}
          </Button>
          <Button
            type='button'
            size='sm'
            data-testid='media-confirm-submit-btn'
            onClick={() =>
              props.onConfirm({
                operation,
                params,
                targets: props.targets,
              })
            }
            className='gap-1.5'
          >
            <Check className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.mediaTools.confirm.confirmBtn')}</span>
          </Button>
        </div>
      }
    >
      <div
        data-testid='media-processing-confirm-dialog'
        className='space-y-4 text-xs'
      >
        {/* Bound Target Summary */}
        {props.targets && props.targets.length > 0 ? (
          <div className='border-border bg-muted/30 space-y-2 rounded-xl border p-3'>
            <div className='text-muted-foreground font-medium'>
              {t('workspace.mediaTools.confirm.boundTargetsLabel')}
            </div>
            <div className='flex flex-wrap gap-2'>
              {props.targets.map((target) => {
                const Icon = getKindIcon(target.media_type)
                return (
                  <div
                    key={target.id}
                    data-testid={`media-confirm-target-${target.id}`}
                    className='border-border bg-card flex items-center gap-2 rounded-lg border px-2.5 py-1.5'
                  >
                    {target.url && target.media_type === 'image' ? (
                      <img
                        src={target.url}
                        alt={target.file_name}
                        className='size-7 rounded object-cover'
                      />
                    ) : (
                      <Icon
                        className='text-muted-foreground size-4 shrink-0'
                        aria-hidden='true'
                      />
                    )}
                    <div className='min-w-0'>
                      <div className='max-w-[180px] truncate font-medium'>
                        {target.file_name}
                      </div>
                      <Badge
                        variant='secondary'
                        className='mt-0.5 text-[10px] font-normal'
                      >
                        {t(
                          `workspace.mediaTools.origin.${target.source_origin}`
                        )}
                      </Badge>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}

        {/* Operation Picker */}
        <div className='space-y-2'>
          <div className='flex items-center justify-between gap-2'>
            <span className='font-semibold'>
              {t('workspace.mediaTools.confirm.operationLabel')}
            </span>
            {inferredKind ? (
              <button
                type='button'
                onClick={() => setShowAllOps((prev) => !prev)}
                className='text-primary hover:underline'
              >
                {showAllOps
                  ? t('workspace.mediaTools.confirm.showCompatibleOps')
                  : t('workspace.mediaTools.confirm.showAllOps')}
              </button>
            ) : null}
          </div>
          <div className='grid grid-cols-2 gap-1.5 sm:grid-cols-4'>
            {candidateOps.map((op) => {
              const active = op.id === operation
              return (
                <button
                  key={op.id}
                  type='button'
                  data-testid={`media-confirm-op-${op.id}`}
                  aria-pressed={active}
                  onClick={() => handleSelectOp(op.id)}
                  className={cn(
                    'border-border rounded-lg border px-2.5 py-1.5 text-left transition-colors',
                    active
                      ? 'border-sky-500 bg-sky-500/10 text-foreground font-semibold'
                      : 'bg-card hover:bg-accent/60 text-muted-foreground'
                  )}
                >
                  {t(op.labelKey)}
                </button>
              )
            })}
          </div>
          {selectedSpec ? (
            <div className='text-muted-foreground flex items-start gap-1.5 text-[11px]'>
              <Info className='mt-0.5 size-3.5 shrink-0' aria-hidden='true' />
              <span>{t(selectedSpec.helpDescKey)}</span>
            </div>
          ) : null}
        </div>

        {/* Editable Parameters */}
        <div className='border-border bg-card rounded-xl border p-3.5'>
          <div className='mb-2.5 font-semibold'>
            {t('workspace.mediaTools.confirm.paramsLabel')}
          </div>
          <MediaParamControls
            operation={operation}
            params={params}
            onChange={(patch) =>
              setParams((prev) => ({
                ...prev,
                ...patch,
              }))
            }
          />
        </div>
      </div>
    </Dialog>
  )
}
