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
import { Lightbulb } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatBillingCurrencyFromUSD } from '@/lib/currency'
import { formatNumber } from '@/lib/format'

import type { WorkspaceModelItem } from '../types'

export interface ModelGuideDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  model: WorkspaceModelItem | null
}

export function ModelGuideDialog(props: ModelGuideDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const model = props.model

  if (!model) return null

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={
        <span className='inline-flex items-center gap-2'>
          <Lightbulb className='size-4 text-amber-500' aria-hidden='true' />
          <span>
            {model.display_name} · {t('workspace.guide.title')}
          </span>
        </span>
      }
      description={`${model.vendor} · ${model.model_name}`}
      contentClassName='sm:max-w-2xl'
      footer={
        <Button type='button' onClick={() => props.onOpenChange(false)}>
          {t('workspace.guide.startUsing')}
        </Button>
      }
    >
      <div className='space-y-4 text-sm leading-relaxed'>
        <div className='border-border bg-muted/30 rounded-xl border p-3.5'>
          <div className='text-foreground text-xs font-semibold'>
            {t('workspace.guide.overviewLabel')}
          </div>
          <p className='text-muted-foreground mt-1 text-xs'>{model.summary}</p>
        </div>

        {model.guide_markdown.trim() ? (
          <div className='border-border bg-card text-foreground space-y-2 rounded-xl border p-4 text-xs whitespace-pre-wrap'>
            {model.guide_markdown}
          </div>
        ) : (
          <div className='border-border text-muted-foreground rounded-xl border border-dashed p-3.5 text-xs'>
            {t('workspace.guide.defaultHint')}
          </div>
        )}

        <div className='grid gap-3 sm:grid-cols-2'>
          <div className='border-border bg-card rounded-xl border p-3 text-xs'>
            <div className='text-foreground font-semibold'>
              {t('workspace.guide.attachmentLimitsTitle')}
            </div>
            <ul className='text-muted-foreground mt-1.5 space-y-1'>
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
          </div>

          <div className='border-border bg-card rounded-xl border p-3 text-xs'>
            <div className='text-foreground font-semibold'>
              {t('workspace.guide.pricingTitle')}
            </div>
            <div className='text-muted-foreground mt-1.5 space-y-1'>
              {model.quote.prices.length > 0 ? (
                model.quote.prices.slice(0, 3).map((p) => (
                  <div key={`${p.label}-${p.unit}`}>
                    {p.label}:{' '}
                    {p.amount !== undefined
                      ? `${formatBillingCurrencyFromUSD(p.amount, { locale })} (${p.unit})`
                      : p.rule || p.unit}
                  </div>
                ))
              ) : (
                <div>{t('workspace.routing.noData')}</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
