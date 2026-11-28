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
import { Eraser, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

export interface FullscreenPromptDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  value: string
  placeholder?: string
  maxChars?: number
  onApply: (nextValue: string) => void
}

/**
 * Fullscreen prompt editor aligned 1:1 with 雪狼AI:
 * - Spacious near-fullscreen dark/light surface with seamless borderless textarea
 * - Auto-focuses textarea cleanly (never putting a focus ring on the × button)
 * - Click ×, backdrop, or press Ctrl/Cmd + Enter to save & close
 * - Press Esc to discard edits and exit without mutating the source draft
 * - Footer shows live character count on the left and a rounded `一键清空` button on the right
 */
export function FullscreenPromptDialog(props: FullscreenPromptDialogProps) {
  if (!props.open) return null
  return <FullscreenPromptDialogContent {...props} />
}

function FullscreenPromptDialogContent(props: FullscreenPromptDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [draft, setDraft] = useState(props.value)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft

  const { onApply, onOpenChange } = props

  const handleSaveAndClose = useCallback(() => {
    onApply(draftRef.current)
    onOpenChange(false)
  }, [onApply, onOpenChange])

  const handleDiscardAndClose = useCallback(() => {
    onOpenChange(false)
  }, [onOpenChange])

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.focus({ preventScroll: true })
    const len = el.value.length
    el.setSelectionRange(len, len)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        handleDiscardAndClose()
      } else if (
        (event.ctrlKey || event.metaKey) &&
        event.key === 'Enter'
      ) {
        event.preventDefault()
        event.stopPropagation()
        handleSaveAndClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [handleDiscardAndClose, handleSaveAndClose])

  const resolvedTitle = props.title ?? t('workspace.chat.fullscreenTitle')
  const countText =
    typeof props.maxChars === 'number' && props.maxChars > 0
      ? t('workspace.imageStudio.charCount', {
          count: formatNumber(draft.length, locale),
          max: formatNumber(props.maxChars, locale),
        })
      : t('workspace.chat.fullscreenCharCount', {
          chars: formatNumber(draft.length, locale),
        })

  const dialog = (
    <div
      className='ws-fullscreen-prompt-backdrop'
      data-testid='fullscreen-editor-backdrop'
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleSaveAndClose()
        }
      }}
    >
      <div
        role='dialog'
        aria-modal='true'
        aria-label={resolvedTitle}
        data-testid='fullscreen-editor-dialog'
        className='ws-fullscreen-prompt-dialog'
      >
        <div className='ws-fullscreen-prompt-head'>
          <div className='ws-fullscreen-prompt-title-group'>
            <h2 className='ws-fullscreen-prompt-title'>{resolvedTitle}</h2>
            <p className='ws-fullscreen-prompt-hint'>
              {t('workspace.chat.fullscreenHint')}
            </p>
          </div>
          <button
            type='button'
            data-testid='fullscreen-editor-save-close-btn'
            className='ws-fullscreen-prompt-close'
            aria-label={t('workspace.chat.fullscreenSaveCloseAria')}
            title={t('workspace.chat.fullscreenSaveCloseAria')}
            onClick={handleSaveAndClose}
          >
            <X size={16} strokeWidth={2} aria-hidden='true' />
          </button>
        </div>

        <div className='ws-fullscreen-prompt-body'>
          <textarea
            ref={textareaRef}
            data-testid='fullscreen-editor-textarea'
            className='ws-fullscreen-prompt-textarea'
            value={draft}
            placeholder={props.placeholder}
            aria-label={resolvedTitle}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                handleDiscardAndClose()
              } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault()
                e.stopPropagation()
                handleSaveAndClose()
              }
            }}
          />
        </div>

        <div className='ws-fullscreen-prompt-foot'>
          <span
            data-testid='fullscreen-editor-char-count'
            className='ws-fullscreen-prompt-count'
          >
            {countText}
          </span>
          <button
            type='button'
            data-testid='fullscreen-editor-clear-btn'
            className='ws-fullscreen-prompt-clear'
            disabled={draft.length === 0}
            onClick={() => {
              setDraft('')
              textareaRef.current?.focus({ preventScroll: true })
            }}
          >
            <Eraser size={14} strokeWidth={2} aria-hidden='true' />
            <span>{t('workspace.chat.fullscreenClearBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  )

  if (typeof document === 'undefined') {
    return dialog
  }
  return createPortal(dialog, document.body)
}
