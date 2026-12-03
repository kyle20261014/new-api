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
import { Check, Copy, Loader2, Send, Sparkles, Wand2, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatTimestampToDate } from '@/lib/format'

import { CAMERA_PRESET_MAP } from './camera-presets'
import type { PromptExpertVersionCard } from './types'

export interface PromptExpertResultsColumnProps {
  versions: PromptExpertVersionCard[]
  activeVersionId: string
  isGenerating: boolean
  isRefining: boolean
  activeExpertName?: string
  activeModelDisplayName?: string
  followUpText: string
  onFollowUpChange: (next: string) => void
  onSubmitFollowUp: () => void
  onSelectActiveVersion: (id: string) => void
  onUpdateVersionPrompt: (id: string, prompt: string) => void
  onRemoveVersionCamera: (id: string, cameraKey: string) => void
  onApplyVersion: (version: PromptExpertVersionCard) => void
}

export function PromptExpertResultsColumn(
  props: PromptExpertResultsColumnProps
) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const activeVersion =
    props.versions.find((v) => v.id === props.activeVersionId) ??
    props.versions[0] ??
    null
  const canFollowUp = Boolean(activeVersion) && !props.isGenerating

  const handleCopy = (version: PromptExpertVersionCard) => {
    void navigator.clipboard?.writeText(version.prompt)
    setCopiedId(version.id)
    toast.success(t('workspace.promptExpert.copiedToast'))
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === version.id ? null : prev))
    }, 1500)
  }

  return (
    <div className='jgq-shell'>
      <div className='jgq-feed' data-testid='expert-versions-feed'>
        {props.isGenerating ? (
          <div
            data-testid='expert-generating-card'
            className='jgq-version-card'
            data-active='true'
          >
            <div className='flex items-center gap-2 text-xs font-medium text-orange-500 dark:text-orange-400'>
              <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
              <span>
                {props.isRefining
                  ? t('workspace.promptExpert.refiningStatus')
                  : t('workspace.promptExpert.writingStatus')}
              </span>
            </div>
            <div className='text-muted-foreground flex flex-wrap items-center gap-1.5 text-[11px]'>
              {props.activeExpertName ? (
                <span>{props.activeExpertName}</span>
              ) : null}
              {props.activeModelDisplayName ? (
                <span className='font-mono opacity-80'>
                  · {props.activeModelDisplayName}
                </span>
              ) : null}
            </div>
            <div className='space-y-2 py-1'>
              <div className='bg-muted/70 h-3 w-11/12 animate-pulse rounded' />
              <div className='bg-muted/60 h-3 w-full animate-pulse rounded' />
              <div className='bg-muted/50 h-3 w-4/5 animate-pulse rounded' />
            </div>
          </div>
        ) : null}

        {props.versions.length === 0 && !props.isGenerating ? (
          <div className='jgq-empty' data-testid='expert-results-empty'>
            <div className='jgq-empty-icon' aria-hidden='true'>
              <Sparkles className='size-5' />
            </div>
            <p className='text-sm font-medium text-[var(--bxgzt-text)]'>
              {t('workspace.promptExpert.emptyResultTitle')}
            </p>
            <p className='max-w-xs text-xs leading-relaxed text-[var(--bxgzt-muted)]'>
              {t('workspace.promptExpert.emptyResultSubtitle')}
            </p>
          </div>
        ) : null}

        {props.versions.map((ver, idx) => {
          const isActive = activeVersion?.id === ver.id
          const isLatest = idx === 0
          return (
            <article
              key={ver.id}
              data-testid={`expert-version-card-${ver.version}`}
              data-active={isActive ? 'true' : 'false'}
              className='jgq-version-card'
            >
              <div className='jgq-version-head'>
                <div className='flex min-w-0 flex-wrap items-center gap-1.5'>
                  <span className='jgq-version-badge'>v{ver.version}</span>
                  {isLatest ? (
                    <Badge
                      variant='secondary'
                      className='h-4 px-1.5 text-[10px] font-medium'
                    >
                      {t('workspace.promptExpert.latestBadge')}
                    </Badge>
                  ) : null}
                  {ver.restoredFromHistory ? (
                    <Badge
                      variant='outline'
                      className='h-4 px-1.5 text-[10px] font-normal'
                    >
                      {t('workspace.promptExpert.restoredBadge')}
                    </Badge>
                  ) : null}
                  <span className='truncate text-xs font-semibold text-[var(--bxgzt-text)]'>
                    {ver.expertName}
                  </span>
                  <span className='truncate font-mono text-[10px] text-[var(--bxgzt-muted)]'>
                    {ver.modelDisplayName || ver.modelName}
                  </span>
                </div>
                <span className='shrink-0 text-[10px] text-[var(--bxgzt-muted)] tabular-nums'>
                  {formatTimestampToDate(ver.createdAt)}
                </span>
              </div>

              {ver.followUpInstruction ? (
                <div className='jgq-followup-tag'>
                  <span className='font-semibold'>
                    {t('workspace.promptExpert.followUpTagPrefix')}
                  </span>{' '}
                  <span>{ver.followUpInstruction}</span>
                </div>
              ) : null}

              {isActive ? (
                <Textarea
                  data-testid='expert-generated-output'
                  value={ver.prompt}
                  onChange={(e) =>
                    props.onUpdateVersionPrompt(ver.id, e.target.value)
                  }
                  placeholder={t('workspace.promptExpert.outputPlaceholder')}
                  className='jgq-output-textarea'
                />
              ) : (
                <button
                  type='button'
                  onClick={() => props.onSelectActiveVersion(ver.id)}
                  className='w-full rounded-lg border border-[var(--bxgzt-border)] bg-[var(--bxgzt-input)] p-2.5 text-left text-xs leading-relaxed whitespace-pre-wrap text-[var(--bxgzt-text-2)] transition-colors hover:border-[var(--bxgzt-border-strong)] hover:text-[var(--bxgzt-text)]'
                >
                  <span className='line-clamp-5'>{ver.prompt}</span>
                </button>
              )}

              {ver.recommendedCameras.length > 0 ? (
                <div className='flex flex-wrap items-center gap-1'>
                  <span className='text-[11px] text-[var(--bxgzt-muted)]'>
                    {t('workspace.promptExpert.recommendedCamerasLabel')}
                  </span>
                  {ver.recommendedCameras.map((key) => {
                    const preset = CAMERA_PRESET_MAP.get(key)
                    const label = preset ? t(preset.labelKey) : key
                    return (
                      <span
                        key={key}
                        className='inline-flex items-center gap-1 rounded-full border border-[var(--bxgzt-border)] bg-[var(--bxgzt-input)] px-2 py-0.5 text-[10px] text-[var(--bxgzt-text-2)]'
                      >
                        <span>{label}</span>
                        <button
                          type='button'
                          aria-label={`${t('workspace.common.delete')} ${label}`}
                          onClick={() =>
                            props.onRemoveVersionCamera(ver.id, key)
                          }
                          className='hover:text-destructive rounded-full p-0.25'
                        >
                          <X className='size-2.5' aria-hidden='true' />
                        </button>
                      </span>
                    )
                  })}
                </div>
              ) : null}

              <div className='flex flex-wrap items-center justify-between gap-2 pt-0.5'>
                <div className='flex items-center gap-1.5'>
                  {!isActive ? (
                    <Button
                      type='button'
                      size='sm'
                      variant='ghost'
                      onClick={() => props.onSelectActiveVersion(ver.id)}
                      className='h-7 gap-1 px-2 text-[11px]'
                    >
                      <Wand2 className='size-3' aria-hidden='true' />
                      <span>
                        {t('workspace.promptExpert.selectForRefineBtn')}
                      </span>
                    </Button>
                  ) : (
                    <span className='inline-flex items-center gap-1 text-[11px] text-[var(--bxgzt-muted)] tabular-nums'>
                      {formatNumber([...ver.prompt].length, locale)}{' '}
                      {t('workspace.promptExpert.charUnit')}
                    </span>
                  )}
                </div>

                <div className='flex items-center gap-1.5'>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    disabled={!ver.prompt.trim()}
                    onClick={() => handleCopy(ver)}
                    className='h-7 gap-1 px-2.5 text-[11px]'
                  >
                    {copiedId === ver.id ? (
                      <Check className='size-3' aria-hidden='true' />
                    ) : (
                      <Copy className='size-3' aria-hidden='true' />
                    )}
                    <span>{t('workspace.common.copy')}</span>
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    data-testid={isActive ? 'expert-apply-btn' : undefined}
                    disabled={!ver.prompt.trim()}
                    onClick={() => props.onApplyVersion(ver)}
                    className='bxgzt-accent-btn h-7 px-3 text-[11px]'
                  >
                    {t('workspace.promptExpert.applyVersionBtn')}
                  </Button>
                </div>
              </div>
            </article>
          )
        })}
      </div>

      {/* Bottom Pinned Follow-Up Refinement Bar */}
      <div
        className='jgq-followup-bar'
        data-disabled={!canFollowUp ? 'true' : 'false'}
      >
        <input
          type='text'
          data-testid='expert-followup-input'
          maxLength={2000}
          disabled={!canFollowUp}
          value={props.followUpText}
          onChange={(e) => props.onFollowUpChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              if (canFollowUp && props.followUpText.trim()) {
                props.onSubmitFollowUp()
              }
            }
          }}
          placeholder={t('workspace.promptExpert.followUpPlaceholder')}
          aria-label={t('workspace.promptExpert.followUpPlaceholder')}
          className='jgq-followup-input'
        />
        <button
          type='button'
          data-testid='expert-followup-send-btn'
          disabled={!canFollowUp || !props.followUpText.trim()}
          title={t('workspace.promptExpert.followUpSendTitle')}
          aria-label={t('workspace.promptExpert.followUpSendTitle')}
          onClick={props.onSubmitFollowUp}
          className='jgq-followup-send'
        >
          {props.isGenerating && props.isRefining ? (
            <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
          ) : (
            <Send className='size-3.5' aria-hidden='true' />
          )}
        </button>
      </div>
    </div>
  )
}
