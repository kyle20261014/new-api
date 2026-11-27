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
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { resolveWorkspaceQuoteSections } from '../lib/quote-pricing'
import type { WorkspaceModelItem } from '../types'
import { ModelAvatar, PrototypeDialog } from './shared'

export interface ModelGuideDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  model: WorkspaceModelItem | null
}

/**
 * 1:1 prototype `.source-model-guide.modal-container-premium` guide dialog
 * displaying live admin guide markdown, attachment limits, and tiered pricing sections.
 */
export function ModelGuideDialog(props: ModelGuideDialogProps) {
  const { t, i18n } = useTranslation()
  const uiLang = i18n.resolvedLanguage || i18n.language
  const locale = toIntlLocale(uiLang)
  const model = props.model

  if (!model) return null

  const priceSections = resolveWorkspaceQuoteSections(model.quote, t, uiLang)

  return (
    <PrototypeDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={model.display_name}
      description={`${model.vendor} · ${model.model_name}`}
      headerIcon={
        <div className='header-icon-premium'>
          <div className='icon-ring' />
          <ModelAvatar
            iconUrl={model.icon_url}
            displayName={model.display_name}
            modelName={model.model_name}
            vendor={model.vendor}
            size='small'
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
      <div className='modal-top-line' aria-hidden='true' />
      <article className='content-html-premium space-y-4'>
        <section>
          <h3>{t('workspace.guide.overviewLabel')}</h3>
          <p>{model.summary || model.model_name}</p>
        </section>

        {model.guide_markdown.trim() ? (
          <section>
            <h3>{t('workspace.guide.title')}</h3>
            <div className='whitespace-pre-wrap'>{model.guide_markdown}</div>
          </section>
        ) : (
          <blockquote>
            <p>{t('workspace.guide.defaultHint')}</p>
          </blockquote>
        )}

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
