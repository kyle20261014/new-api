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
/* oxlint-disable react/only-export-components -- exports registerWorkspaceStageRenderer seam for Wave 2/3 studios */
import {
  CornerDownLeft,
  Eraser,
  Lightbulb,
  Paperclip,
  Send,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import { useEffect, useState, type ReactElement } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { openMediaProcessor } from '../media-tools'
import type { UserPrefs, WorkspaceModelItem } from '../types'
import { BillingRuleModal, HelpPopover, ModelAvatar } from './shared'
import { SmartRoutingPicker } from './SmartRoutingControls'

export interface WorkspaceStageProps {
  activeModel: WorkspaceModelItem | null
  models?: WorkspaceModelItem[]
  prefs: UserPrefs
  sessionEpoch: number
  onOpenGuide: () => void
  onToggleEnterToSend: (enterToSend: boolean) => void
  onSelectModel?: (modelName: string) => void
}

export type WorkspaceStageCustomRenderer = (
  props: WorkspaceStageProps
) => ReactElement | null

const customStageRenderers: WorkspaceStageCustomRenderer[] = []

/**
 * Extension seam for Wave 2 (`cloud-chat-and-assets`) & Wave 3 (`multimodal-studios`)
 * to plug full streaming chat and image/video/audio studios into `<WorkspaceStage />`.
 * Passing `null` clears all registered renderers (useful in isolated tests).
 */
export function registerWorkspaceStageRenderer(
  renderer: WorkspaceStageCustomRenderer | null
): void {
  if (renderer === null) {
    customStageRenderers.length = 0
    return
  }
  if (!customStageRenderers.includes(renderer)) {
    customStageRenderers.push(renderer)
  }
}

export function WorkspaceStage(props: WorkspaceStageProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [draftsByModel, setDraftsByModel] = useState<Record<string, string>>({})

  useEffect(() => {
    const onFillPrompt = (event: Event) => {
      const detail = (
        event as CustomEvent<{ prompt?: string; modelName?: string }>
      ).detail
      const promptText = detail?.prompt?.trim()
      if (!promptText || !props.activeModel) return
      if (detail?.modelName && detail.modelName !== props.activeModel.model_name) {
        return
      }
      const key = `${props.activeModel.model_name}:${props.sessionEpoch}`
      setDraftsByModel((prev) => ({ ...prev, [key]: promptText }))
    }
    window.addEventListener('mowan-workspace:fill-prompt', onFillPrompt)
    return () => {
      window.removeEventListener('mowan-workspace:fill-prompt', onFillPrompt)
    }
  }, [props.activeModel, props.sessionEpoch])

  for (const renderer of customStageRenderers) {
    const rendered = renderer(props)
    if (rendered !== null) {
      return rendered
    }
  }

  const model = props.activeModel
  if (!model) {
    return (
      <div className='flex h-full flex-col items-center justify-center p-8 text-center'>
        <Sparkles className='mb-3 size-10 text-sky-500/70' aria-hidden='true' />
        <h2 className='text-base font-semibold'>
          {t('workspace.stage.noActiveModelTitle')}
        </h2>
        <p className='mowan-workspace-muted mt-1 max-w-md text-xs'>
          {t('workspace.stage.noActiveModelDesc')}
        </p>
      </div>
    )
  }

  const draftKey = `${model.model_name}:${props.sessionEpoch}`
  const draft = draftsByModel[draftKey] ?? ''
  const setDraft = (next: string) => {
    setDraftsByModel((prev) => ({ ...prev, [draftKey]: next }))
  }

  return (
    <div className='mx-auto flex h-full w-full max-w-4xl flex-col justify-between gap-6 px-4 py-6 sm:px-8'>
      <div className='flex flex-1 flex-col items-center justify-center'>
        <section
          aria-label={model.display_name}
          className='mowan-workspace-card w-full max-w-2xl rounded-2xl border p-6 shadow-sm'
        >
          <div className='flex flex-wrap items-start justify-between gap-3'>
            <div className='flex items-center gap-3'>
              <ModelAvatar
                iconUrl={model.icon_url}
                displayName={model.display_name}
                className='size-12 rounded-2xl text-lg'
              />
              <div>
                <div className='flex flex-wrap items-center gap-2'>
                  <h1 className='text-lg font-bold tracking-tight'>
                    {model.display_name}
                  </h1>
                  {model.is_new ? (
                    <span className='rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-500'>
                      NEW
                    </span>
                  ) : null}
                  <span className='border-border mowan-workspace-muted rounded-full border px-2 py-0.5 text-[11px]'>
                    {model.vendor}
                  </span>
                </div>
                <div className='mowan-workspace-muted mt-0.5 text-xs'>
                  {model.model_name}
                  {model.success_rate !== null
                    ? ` · ${t('workspace.catalog.successRateLabel')} ${formatNumber(model.success_rate, locale)}%`
                    : ''}
                </div>
              </div>
            </div>

            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={props.onOpenGuide}
              className='h-8 gap-1.5 rounded-full text-xs'
            >
              <Lightbulb className='size-3.5 text-amber-500' />
              <span>{t('workspace.guide.title')}</span>
            </Button>
          </div>

          <p className='mowan-workspace-muted mt-4 text-sm leading-relaxed'>
            {model.summary}
          </p>
        </section>
      </div>

      <div className='mowan-workspace-card rounded-2xl border p-3.5 shadow-sm'>
        <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='border-border/70 bg-muted/40 mowan-workspace-muted inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs'>
              <Paperclip className='size-3.5' aria-hidden='true' />
              <span>
                {t('workspace.stage.attachmentBadge', {
                  current: 0,
                  max: formatNumber(model.attachment_limits.max_count, locale),
                })}
              </span>
            </span>
            <HelpPopover
              ariaLabel={t('workspace.stage.attachmentHelpAria')}
              title={t('workspace.stage.attachmentHelpTitle')}
            >
              <p>
                {t('workspace.stage.attachmentHelpTypes', {
                  types: model.attachment_limits.supported_types.join(', '),
                })}
              </p>
              <p>
                {t('workspace.stage.attachmentHelpCounts', {
                  imageMax: formatNumber(
                    model.attachment_limits.max_image_count,
                    locale
                  ),
                  docMax: formatNumber(
                    model.attachment_limits.max_doc_count,
                    locale
                  ),
                  singleMb: formatNumber(
                    model.attachment_limits.max_single_mb,
                    locale
                  ),
                  totalMb: formatNumber(
                    model.attachment_limits.max_total_mb,
                    locale
                  ),
                })}
              </p>
            </HelpPopover>

            <SmartRoutingPicker model={model} />

            <Button
              type='button'
              size='sm'
              variant='outline'
              data-testid='workspace-open-media-tools-btn'
              onClick={() => openMediaProcessor()}
              className='h-7 gap-1 rounded-full px-2.5 text-xs'
            >
              <SlidersHorizontal className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.mediaTools.toolbarBtn')}</span>
            </Button>
          </div>

          <BillingRuleModal
            triggerLabel={t('workspace.billing.tokenRuleButton')}
            title={t('workspace.billing.tokenModalTitle')}
            description={t('workspace.billing.tokenModalSubtitle')}
          />
        </div>

        <Textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('workspace.stage.inputPlaceholder', {
            model: model.display_name,
          })}
          aria-label={t('workspace.stage.inputPlaceholder', {
            model: model.display_name,
          })}
          className='min-h-[84px] resize-none border-0 bg-transparent px-1 py-1.5 text-sm shadow-none focus-visible:ring-0'
        />

        <div className='border-border/60 mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5'>
          <div className='flex items-center gap-1.5'>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={() =>
                props.onToggleEnterToSend(!props.prefs.enter_to_send)
              }
              className='mowan-workspace-muted h-7 gap-1 rounded-full px-2.5 text-xs'
            >
              <CornerDownLeft className='size-3.5' aria-hidden='true' />
              <span>
                {props.prefs.enter_to_send
                  ? t('workspace.stage.enterToSend')
                  : t('workspace.stage.enterNewline')}
              </span>
            </Button>
            {draft ? (
              <Button
                type='button'
                variant='ghost'
                size='sm'
                onClick={() => setDraft('')}
                aria-label={t('workspace.stage.clearDraft')}
                className='mowan-workspace-muted h-7 gap-1 rounded-full px-2 text-xs'
              >
                <Eraser className='size-3.5' aria-hidden='true' />
              </Button>
            ) : null}
          </div>

          <Button
            type='button'
            size='sm'
            disabled={!draft.trim()}
            className='h-8 gap-1.5 rounded-full px-4 text-xs'
          >
            <Send className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.stage.sendBtn')}</span>
          </Button>
        </div>
      </div>
    </div>
  )
}
