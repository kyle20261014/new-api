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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { PrototypeDialog as Dialog } from '../components/shared'

export interface FullscreenPromptDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  value: string
  placeholder?: string
  maxChars?: number
  onApply: (nextValue: string) => void
}

export function FullscreenPromptDialog(props: FullscreenPromptDialogProps) {
  if (!props.open) return null
  return <FullscreenPromptDialogContent {...props} />
}

function FullscreenPromptDialogContent(props: FullscreenPromptDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [draft, setDraft] = useState(props.value)

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.title ?? t('workspace.imageStudio.fullscreenTitle')}
      description={t('workspace.imageStudio.fullscreenDesc')}
      contentClassName='media-prompt-editor sm:max-w-3xl'
      footer={
        <>
          <span className='text-muted-foreground mr-auto text-xs'>
            {t('workspace.imageStudio.charCount', {
              count: formatNumber(draft.length, locale),
              max: formatNumber(props.maxChars ?? 6000, locale),
            })}
          </span>
          <Button
            type='button'
            variant='outline'
            onClick={() => props.onOpenChange(false)}
          >
            {t('workspace.common.cancel')}
          </Button>
          <Button
            type='button'
            onClick={() => {
              props.onApply(draft)
              props.onOpenChange(false)
            }}
          >
            {t('workspace.imageStudio.fullscreenApplyBtn')}
          </Button>
        </>
      }
    >
      <Textarea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder={props.placeholder}
        className='min-h-[320px] resize-y text-sm leading-relaxed'
      />
    </Dialog>
  )
}
