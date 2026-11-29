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
import { Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Response } from '@/components/ai-elements/response'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { resolveWorkspaceQuoteSections } from '../lib/quote-pricing'
import type { WorkspaceModelCategory, WorkspaceModelItem } from '../types'
import { ModelAvatar, PrototypeDialog } from './shared'

export interface ModelGuideDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  model: WorkspaceModelItem | null
  onTryPrompt?: (prompt: string) => void
}

const SAMPLE_PROMPT_KEYS: Record<
  WorkspaceModelCategory,
  readonly [string, string, string]
> = {
  chat: [
    'workspace.guide.tryPrompts.chat1',
    'workspace.guide.tryPrompts.chat2',
    'workspace.guide.tryPrompts.chat3',
  ],
  image: [
    'workspace.guide.tryPrompts.image1',
    'workspace.guide.tryPrompts.image2',
    'workspace.guide.tryPrompts.image3',
  ],
  video: [
    'workspace.guide.tryPrompts.video1',
    'workspace.guide.tryPrompts.video2',
    'workspace.guide.tryPrompts.video3',
  ],
  audio: [
    'workspace.guide.tryPrompts.audio1',
    'workspace.guide.tryPrompts.audio2',
    'workspace.guide.tryPrompts.audio3',
  ],
}

/**
 * 1:1 prototype `.source-model-guide.modal-container-premium` guide dialog
 * displaying rendered Markdown guide, decorative background orbs, one-click
 * try-it prompts, attachment limits, and tiered pricing sections.
 */
export function ModelGuideDialog(props: ModelGuideDialogProps) {
  const { t, i18n } = useTranslation()
  const uiLang = i18n.resolvedLanguage || i18n.language
  const locale = toIntlLocale(uiLang)
  const model = props.model

  if (!model) return null

  const priceSections = resolveWorkspaceQuoteSections(model.quote, t, uiLang)
  const samplePromptKeys = SAMPLE_PROMPT_KEYS[model.category]

  const handleTryPrompt = (promptText: string) => {
    props.onTryPrompt?.(promptText)
    props.onOpenChange(false)
  }

  return (
    <PrototypeDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={model.display_name}
      description={t('workspace.guide.quickStartSubtitle')}
      headerIcon={
        <div className='header-icon-premium'>
          <div className='icon-ring pointer-events-none z-0' aria-hidden='true' />
          <ModelAvatar
            iconUrl={model.icon_url}
            displayName={model.display_name}
            modelName={model.model_name}
            vendor={model.vendor}
            size='small'
            className='relative z-[1]'
          />
        </div>
      }
      contentClassName='source-model-guide modal-container-premium'
      headerClassName='modal-header-premium'
      headingClassName='header-text'
      titleClassName='modal-title-premium'
      descriptionClassName='modal-subtitle'
      bodyClassName='modal-content-premium'
      closeClassName='close-btn-premium'
      footerClassName='modal-footer-premium'
      footer={
        <button
          type='button'
          className='footer-btn-premium'
          onClick={() => props.onOpenChange(false)}
        >
          <span className='btn-text'>{t('workspace.guide.startUsing')}</span>
          <span className='btn-shine' aria-hidden='true' />
        </button>
      }
    >
      <div className='modal-bg-decoration' aria-hidden='true'>
        <span className='bg-orb bg-orb-1' />
        <span className='bg-orb bg-orb-2' />
        <span className='bg-orb bg-orb-3' />
      </div>
      <div className='modal-top-line' aria-hidden='true' />
      <article className='content-html-premium relative z-[1] space-y-4'>
        <section>
          <h3>{t('workspace.guide.overviewLabel')}</h3>
          <p className='text-xs opacity-75'>
            {model.vendor} · {model.model_name}
          </p>
          <p>{model.summary || model.model_name}</p>
        </section>

        {model.guide_markdown.trim() ? (
          <section>
            <h3>{t('workspace.guide.title')}</h3>
            <Response className='guide-markdown-prose text-sm leading-relaxed'>
              {model.guide_markdown}
            </Response>
          </section>
        ) : (
          <blockquote>
            <p>{t('workspace.guide.defaultHint')}</p>
          </blockquote>
        )}

        <section>
          <h3>{t('workspace.guide.tryPromptsTitle')}</h3>
          <div className='flex flex-wrap gap-2'>
            {samplePromptKeys.map((key) => {
              const promptText = t(key)
              return (
                <button
                  key={key}
                  type='button'
                  className='secondary-button inline-flex max-w-full items-center gap-1.5 text-left text-xs'
                  onClick={() => handleTryPrompt(promptText)}
                >
                  <Sparkles size={12} className='shrink-0' aria-hidden='true' />
                  <span className='truncate'>{promptText}</span>
                </button>
              )
            })}
          </div>
        </section>

        <section>
          <h3>{t('workspace.guide.attachmentLimitsTitle')}</h3>
          <ul>
            <li>
              {t('workspace.guide.supportedTypes', {
                types: model.attachment_limits.supported_types.join(', '),
              })}
            </li>
            <li>
              {t('workspace.guide.maxAttachments', {
                count: formatNumber(
                  model.attachment_limits.max_count,
                  locale
                ),
                singleMb: formatNumber(
                  model.attachment_limits.max_single_mb,
                  locale
                ),
              })}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t('workspace.guide.pricingTitle')}</h3>
          {priceSections.length > 0 ? (
            <div className='space-y-2.5'>
              {priceSections.map((section) => (
                <div
                  key={`${section.heading || 'base'}-${section.rows.map((r) => r.label).join('|')}`}
                  className='space-y-1'
                >
                  {section.heading ? (
                    <div className='text-xs font-semibold opacity-90'>
                      {section.heading}
                    </div>
                  ) : null}
                  <div className='space-y-0.5'>
                    {section.rows.map((row) => (
                      <div
                        key={`${row.label}-${row.value}`}
                        className='flex items-baseline justify-between gap-3 text-xs'
                      >
                        <span className='opacity-75'>{row.label}</span>
                        <span className='font-semibold'>{row.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p>{t('workspace.routing.noData')}</p>
          )}
        </section>
      </article>
    </PrototypeDialog>
  )
}
