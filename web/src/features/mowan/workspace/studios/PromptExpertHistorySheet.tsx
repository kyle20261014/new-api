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
import {
  Check,
  Copy,
  History,
  Image as ImageIcon,
  RotateCcw,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatTimestampToDate } from '@/lib/format'

import { CAMERA_PRESET_MAP } from './camera-presets'
import type { PromptExpertHistoryItem } from './types'

export interface PromptExpertHistorySheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: PromptExpertHistoryItem[]
  isLoading?: boolean
  embedded?: boolean
  onRestore: (item: PromptExpertHistoryItem) => void
  onApplyDirectly?: (item: PromptExpertHistoryItem) => void
}

export function PromptExpertHistorySheet(props: PromptExpertHistorySheetProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const handleCopy = (item: PromptExpertHistoryItem) => {
    void navigator.clipboard?.writeText(item.generated_prompt)
    setCopiedId(item.id)
    toast.success(t('workspace.promptExpert.copiedToast'))
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === item.id ? null : prev))
    }, 1500)
  }

  const listContent = (
    <div className='min-h-0 flex-1 overflow-y-auto p-3.5'>
      {props.isLoading && props.items.length === 0 ? (
        <div className='text-muted-foreground py-12 text-center text-xs'>
          {t('workspace.common.loading')}
        </div>
      ) : null}

      {!props.isLoading && props.items.length === 0 ? (
        <div className='border-border/70 text-muted-foreground rounded-xl border border-dashed px-4 py-12 text-center text-xs'>
          {t('workspace.promptExpert.historyEmpty')}
        </div>
      ) : null}

      {props.items.length > 0 ? (
        <div className='space-y-2.5'>
          {props.items.map((item, idx) => {
            const versionNum = props.items.length - idx
            const cameras = item.recommended_cameras ?? []
            return (
              <article
                key={item.id}
                className='border-border bg-card space-y-2 rounded-xl border p-3 text-xs transition-colors hover:border-orange-500/45'
              >
                <div className='flex items-start justify-between gap-2'>
                  <div className='min-w-0 space-y-0.5'>
                    <div className='flex flex-wrap items-center gap-1.5'>
                      <Badge
                        variant='secondary'
                        className='px-1.5 py-0 text-[10px] tabular-nums'
                      >
                        v{versionNum}
                      </Badge>
                      <span className='text-foreground truncate font-semibold'>
                        {item.expert_name}
                      </span>
                    </div>
                    <div className='text-muted-foreground flex flex-wrap items-center gap-2 text-[11px]'>
                      <span className='truncate font-mono'>
                        {item.model_name}
                      </span>
                      {item.ref_count > 0 ? (
                        <span className='inline-flex items-center gap-0.5'>
                          <ImageIcon className='size-3' aria-hidden='true' />
                          {formatNumber(item.ref_count, locale)}
                        </span>
                      ) : null}
                      {item.target_duration_sec > 0 ? (
                        <span>{item.target_duration_sec}s</span>
                      ) : null}
                    </div>
                  </div>
                  <span className='text-muted-foreground shrink-0 text-[10px] tabular-nums'>
                    {formatTimestampToDate(item.created_at)}
                  </span>
                </div>

                {item.idea ? (
                  <p className='text-muted-foreground bg-muted/40 line-clamp-2 rounded-md px-2 py-1 text-[11px]'>
                    {item.idea}
                  </p>
                ) : (
                  <p className='text-muted-foreground/80 bg-muted/30 rounded-md px-2 py-1 text-[11px] italic'>
                    {t('workspace.promptExpert.historyRefOnlyTag')}
                  </p>
                )}

                <p className='text-foreground/90 line-clamp-4 leading-relaxed whitespace-pre-wrap'>
                  {item.generated_prompt}
                </p>

                {cameras.length > 0 ? (
                  <div className='flex flex-wrap items-center gap-1'>
                    {cameras.map((key) => {
                      const preset = CAMERA_PRESET_MAP.get(key)
                      return (
                        <Badge
                          key={key}
                          variant='outline'
                          className='text-[10px]'
                        >
                          {preset ? t(preset.labelKey) : key}
                        </Badge>
                      )
                    })}
                  </div>
                ) : null}

                <div className='border-border/60 flex items-center justify-end gap-1.5 border-t pt-2'>
                  <Button
                    type='button'
                    size='sm'
                    variant='ghost'
                    onClick={() => handleCopy(item)}
                    className='h-7 gap-1 px-2 text-[11px]'
                  >
                    {copiedId === item.id ? (
                      <Check className='size-3' aria-hidden='true' />
                    ) : (
                      <Copy className='size-3' aria-hidden='true' />
                    )}
                    <span>{t('workspace.common.copy')}</span>
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    data-testid={`expert-history-item-${idx}`}
                    onClick={() => {
                      props.onRestore(item)
                      props.onOpenChange(false)
                    }}
                    className='h-7 gap-1 px-2.5 text-[11px]'
                  >
                    <RotateCcw className='size-3' aria-hidden='true' />
                    <span>{t('workspace.promptExpert.historyRestoreBtn')}</span>
                  </Button>
                  {props.onApplyDirectly ? (
                    <Button
                      type='button'
                      size='sm'
                      onClick={() => {
                        props.onApplyDirectly?.(item)
                        props.onOpenChange(false)
                      }}
                      className='bxgzt-accent-btn h-7 px-2.5 text-[11px]'
                    >
                      {t('workspace.promptExpert.applyVersionBtn')}
                    </Button>
                  ) : null}
                </div>
              </article>
            )
          })}
        </div>
      ) : null}
    </div>
  )

  if (props.embedded) {
    if (!props.open) return null
    return (
      <aside
        data-testid='expert-history-sheet'
        aria-label={t('workspace.promptExpert.historyTitle')}
        className='bxgzt-history-drawer'
      >
        <div className='flex items-center justify-between gap-2 border-b border-[var(--bxgzt-border)] px-4 py-3'>
          <div className='flex items-center gap-2 text-sm font-semibold text-[var(--bxgzt-text)]'>
            <History
              className='size-4 text-orange-500 dark:text-orange-400'
              aria-hidden='true'
            />
            <span>{t('workspace.promptExpert.historyTitle')}</span>
            <span className='text-xs font-medium text-[var(--bxgzt-muted)] tabular-nums'>
              {formatNumber(props.items.length, locale)}
            </span>
          </div>
          <button
            type='button'
            aria-label={t('workspace.common.close')}
            onClick={() => props.onOpenChange(false)}
            className='text-muted-foreground hover:text-foreground inline-flex size-7 items-center justify-center rounded-md transition-colors'
          >
            <X className='size-4' aria-hidden='true' />
          </button>
        </div>
        <div className='border-b border-[var(--bxgzt-border)] px-4 py-2 text-[11px] text-[var(--bxgzt-muted)]'>
          {t('workspace.promptExpert.historySheetDesc')}
        </div>
        {listContent}
      </aside>
    )
  }

  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent
        side='right'
        data-testid='expert-history-sheet'
        className='ws-nested-dialog z-[70] flex w-full flex-col gap-0 p-0 sm:max-w-md'
      >
        <SheetHeader className='border-border border-b px-4 py-3.5 pr-12'>
          <SheetTitle className='flex items-center gap-2 text-sm font-semibold'>
            <History className='size-4 text-orange-500' aria-hidden='true' />
            <span>{t('workspace.promptExpert.historyTitle')}</span>
            <Badge variant='secondary' className='text-[11px] tabular-nums'>
              {formatNumber(props.items.length, locale)}
            </Badge>
          </SheetTitle>
          <SheetDescription className='text-xs'>
            {t('workspace.promptExpert.historySheetDesc')}
          </SheetDescription>
        </SheetHeader>
        {listContent}
      </SheetContent>
    </Sheet>
  )
}
