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
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { Check, Plus, Search, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Dialog as DialogRoot,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { ModelAvatar } from '../components/shared'
import type { WorkspaceModelItem } from '../types'

const SELECTOR_SCOPE = { 'data-v-e1d7eebe': '' } as const

export interface CompareModelConfigModalProps {
  open: boolean
  chatModels: WorkspaceModelItem[]
  selectedModels: string[]
  summaryModel: string
  disabled: boolean
  maxModels?: number
  onClose: () => void
  onConfirm: (models: string[], summaryModel: string) => void
}

/**
 * Prototype-exact Chat_Duo model configuration modal + searchable sub-picker
 * (`.modal-container[data-v-e1d7eebe]` + `.picker-container[data-v-e1d7eebe]`).
 */
export function CompareModelConfigModal(props: CompareModelConfigModalProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const maxModels = props.maxModels ?? 4

  const [draftModels, setDraftModels] = useState<string[]>(props.selectedModels)
  const [draftSummary, setDraftSummary] = useState<string>(props.summaryModel)
  const [picker, setPicker] = useState<'answer' | 'summary' | null>(null)
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const pickerTriggerRef = useRef<HTMLElement | null>(null)

  const modelByName = useMemo(
    () => new Map(props.chatModels.map((m) => [m.model_name, m])),
    [props.chatModels]
  )

  const availableModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const replacingModel =
      replaceIndex !== null ? draftModels[replaceIndex] : undefined
    return props.chatModels.filter((m) => {
      if (
        picker === 'answer' &&
        draftModels.includes(m.model_name) &&
        m.model_name !== replacingModel
      ) {
        return false
      }
      if (!q) return true
      return (
        m.display_name.toLowerCase().includes(q) ||
        m.model_name.toLowerCase().includes(q) ||
        m.vendor.toLowerCase().includes(q) ||
        (m.summary || '').toLowerCase().includes(q)
      )
    })
  }, [draftModels, picker, props.chatModels, replaceIndex, searchQuery])

  const isValid =
    draftModels.length >= 2 &&
    draftModels.length <= maxModels &&
    draftModels.every((id) => modelByName.has(id))

  let footerClass = ''
  let footerText = t('workspace.compare.configCompleted')
  if (!isValid) {
    footerClass = 'is-error'
    footerText = t('workspace.compare.selectAtLeastTip', { min: 2 })
  } else if (!draftSummary) {
    footerClass = 'is-optional'
    footerText = t('workspace.compare.noSummaryHint')
  }

  const summaryModelObj = draftSummary
    ? modelByName.get(draftSummary)
    : undefined

  if (!props.open) return null

  return (
    <DialogRoot
      open={props.open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) props.onClose()
      }}
    >
      <DialogPortal className='source-agent-host multi-model-source-portal'>
        <DialogOverlay className='modal-overlay' {...SELECTOR_SCOPE} />
        <DialogPrimitive.Popup
          data-testid='compare-config-modal'
          className='modal-container multi-model-source-modal'
          {...SELECTOR_SCOPE}
        >
          <header className='modal-header' {...SELECTOR_SCOPE}>
            <DialogTitle render={<h3 />} {...SELECTOR_SCOPE}>
              {t('workspace.compare.configTitle')}
            </DialogTitle>
            <DialogClose
              render={
                <button
                  type='button'
                  className='close-btn'
                  {...SELECTOR_SCOPE}
                />
              }
              aria-label={t('workspace.common.close')}
            >
              <X size={16} aria-hidden='true' />
            </DialogClose>
          </header>

          <DialogDescription className='sr-only'>
            {t('workspace.compare.dialogDesc')}
          </DialogDescription>

          <div className='modal-body' {...SELECTOR_SCOPE}>
            {/* Section 1: Answer Models */}
            <section className='section' {...SELECTOR_SCOPE}>
              <div className='section-header' {...SELECTOR_SCOPE}>
                <div className='section-title' {...SELECTOR_SCOPE}>
                  <span className='title-icon' {...SELECTOR_SCOPE}>
                    🤖
                  </span>
                  <span>{t('workspace.compare.answerModelsTitle')}</span>
                  <span
                    className={`count-tag ${isValid ? 'is-valid' : ''}`}
                    {...SELECTOR_SCOPE}
                  >
                    {formatNumber(draftModels.length, locale)}/
                    {formatNumber(maxModels, locale)}
                  </span>
                </div>
                <span className='section-tip' {...SELECTOR_SCOPE}>
                  {t('workspace.compare.selectAnswerModelsTip', {
                    min: 2,
                    max: maxModels,
                  })}
                </span>
              </div>

              <div className='selected-list' {...SELECTOR_SCOPE}>
                {draftModels.map((modelName, index) => {
                  const m = modelByName.get(modelName)
                  const label = m?.display_name ?? modelName
                  return (
                    <div
                      key={modelName}
                      className='selected-item'
                      {...SELECTOR_SCOPE}
                    >
                      <span className='item-index' {...SELECTOR_SCOPE}>
                        {index + 1}
                      </span>
                      <div className='item-avatar' {...SELECTOR_SCOPE}>
                        <ModelAvatar
                          iconUrl={m?.icon_url}
                          displayName={label}
                          modelName={modelName}
                          vendor={m?.vendor}
                          size='small'
                        />
                      </div>
                      <span
                        className='item-name'
                        title={label}
                        {...SELECTOR_SCOPE}
                      >
                        {label}
                      </span>
                      <button
                        type='button'
                        className='change-btn'
                        {...SELECTOR_SCOPE}
                        disabled={props.disabled}
                        onClick={(event) => {
                          pickerTriggerRef.current = event.currentTarget
                          setSearchQuery('')
                          setReplaceIndex(index)
                          setPicker('answer')
                        }}
                      >
                        {t('workspace.compare.replaceBtn')}
                      </button>
                      <button
                        type='button'
                        className='remove-btn'
                        {...SELECTOR_SCOPE}
                        disabled={props.disabled || draftModels.length <= 2}
                        aria-label={t('workspace.compare.removeModelAria', {
                          model: label,
                        })}
                        onClick={() =>
                          setDraftModels((prev) =>
                            prev.filter((id) => id !== modelName)
                          )
                        }
                      >
                        <X size={14} aria-hidden='true' />
                      </button>
                    </div>
                  )
                })}

                <button
                  type='button'
                  data-testid='compare-add-answer-model-btn'
                  className='add-model-btn'
                  {...SELECTOR_SCOPE}
                  disabled={props.disabled || draftModels.length >= maxModels}
                  onClick={(event) => {
                    pickerTriggerRef.current = event.currentTarget
                    setSearchQuery('')
                    setReplaceIndex(null)
                    setPicker('answer')
                  }}
                >
                  <Plus size={15} aria-hidden='true' />
                  <span>{t('workspace.compare.addAnswerModelBtn')}</span>
                </button>
              </div>
            </section>

            <div className='section-divider' {...SELECTOR_SCOPE} />

            {/* Section 2: Optional Summary Model */}
            <section className='section' {...SELECTOR_SCOPE}>
              <div className='section-header' {...SELECTOR_SCOPE}>
                <div className='section-title' {...SELECTOR_SCOPE}>
                  <span className='title-icon' {...SELECTOR_SCOPE}>
                    ✨
                  </span>
                  <span>{t('workspace.compare.summaryModelTitle')}</span>
                  <span className='count-tag is-optional' {...SELECTOR_SCOPE}>
                    {t('workspace.compare.optionalTag')}
                  </span>
                </div>
                <span className='section-tip' {...SELECTOR_SCOPE}>
                  {t('workspace.compare.summaryModelTip')}
                </span>
              </div>

              <div className='selected-list' {...SELECTOR_SCOPE}>
                {draftSummary ? (
                  <div
                    className='selected-item summary-item'
                    {...SELECTOR_SCOPE}
                  >
                    <span
                      className='item-index summary-index'
                      {...SELECTOR_SCOPE}
                    >
                      ★
                    </span>
                    <div
                      className='item-avatar summary-avatar-box'
                      {...SELECTOR_SCOPE}
                    >
                      <ModelAvatar
                        iconUrl={summaryModelObj?.icon_url}
                        displayName={
                          summaryModelObj?.display_name ?? draftSummary
                        }
                        modelName={draftSummary}
                        vendor={summaryModelObj?.vendor}
                        size='small'
                      />
                    </div>
                    <span
                      className='item-name'
                      title={summaryModelObj?.display_name ?? draftSummary}
                      {...SELECTOR_SCOPE}
                    >
                      {summaryModelObj?.display_name ?? draftSummary}
                    </span>
                    <button
                      type='button'
                      className='change-btn'
                      {...SELECTOR_SCOPE}
                      disabled={props.disabled}
                      onClick={(event) => {
                        pickerTriggerRef.current = event.currentTarget
                        setSearchQuery('')
                        setPicker('summary')
                      }}
                    >
                      {t('workspace.compare.replaceBtn')}
                    </button>
                    <button
                      type='button'
                      className='remove-btn summary-remove'
                      {...SELECTOR_SCOPE}
                      disabled={props.disabled}
                      aria-label={t('workspace.compare.removeModelAria', {
                        model: summaryModelObj?.display_name ?? draftSummary,
                      })}
                      onClick={() => setDraftSummary('')}
                    >
                      <X size={14} aria-hidden='true' />
                    </button>
                  </div>
                ) : (
                  <button
                    type='button'
                    data-testid='compare-add-summary-model-btn'
                    className='add-model-btn summary-add-btn'
                    {...SELECTOR_SCOPE}
                    disabled={props.disabled}
                    onClick={(event) => {
                      pickerTriggerRef.current = event.currentTarget
                      setSearchQuery('')
                      setPicker('summary')
                    }}
                  >
                    <Plus size={15} aria-hidden='true' />
                    <span>{t('workspace.compare.selectSummaryOptionalBtn')}</span>
                  </button>
                )}
              </div>
            </section>
          </div>

          <footer className='modal-footer' {...SELECTOR_SCOPE}>
            <div
              role='status'
              className={`footer-tip ${footerClass}`}
              {...SELECTOR_SCOPE}
            >
              <span {...SELECTOR_SCOPE}>{footerText}</span>
            </div>
            <button
              type='button'
              data-testid='compare-confirm-config-btn'
              className='confirm-btn'
              {...SELECTOR_SCOPE}
              disabled={!isValid || props.disabled}
              onClick={() => props.onConfirm(draftModels, draftSummary)}
            >
              {t('workspace.compare.confirmConfigBtn')}
            </button>
          </footer>

          {/* Nested Sub-Picker Modal */}
          <DialogRoot
            open={picker !== null}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) setPicker(null)
            }}
          >
            <DialogPortal className='source-agent-host multi-model-source-portal'>
              <DialogOverlay
                forceRender
                className='picker-overlay'
                {...SELECTOR_SCOPE}
              />
              <DialogPrimitive.Popup
                data-testid='compare-model-subpicker'
                className='picker-container multi-model-source-picker'
                {...SELECTOR_SCOPE}
                finalFocus={() => pickerTriggerRef.current}
              >
                <header className='picker-header' {...SELECTOR_SCOPE}>
                  <DialogTitle render={<h4 />} {...SELECTOR_SCOPE}>
                    {picker === 'summary'
                      ? t('workspace.compare.pickSummaryTitle')
                      : t('workspace.compare.pickAnswerTitle')}
                  </DialogTitle>
                  <DialogClose
                    render={
                      <button
                        type='button'
                        className='close-btn'
                        {...SELECTOR_SCOPE}
                      />
                    }
                    aria-label={t('workspace.common.close')}
                  >
                    <X size={14} aria-hidden='true' />
                  </DialogClose>
                </header>

                <DialogDescription className='sr-only'>
                  {t('workspace.compare.selectModelsHint')}
                </DialogDescription>

                <div className='picker-search-wrap' {...SELECTOR_SCOPE}>
                  <label className='picker-search-input' {...SELECTOR_SCOPE}>
                    <Search size={14} aria-hidden='true' />
                    <input
                      data-testid='compare-subpicker-search'
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t('workspace.catalog.searchPlaceholder')}
                      aria-label={t('workspace.catalog.searchPlaceholder')}
                    />
                  </label>
                </div>

                <div className='picker-body' {...SELECTOR_SCOPE}>
                  <div className='model-grid' {...SELECTOR_SCOPE}>
                    {availableModels.map((m) => {
                      const isPickedSummary =
                        picker === 'summary' && draftSummary === m.model_name
                      return (
                        <button
                          key={m.model_name}
                          type='button'
                          className={`model-option ${isPickedSummary ? 'is-selected' : ''}`}
                          {...SELECTOR_SCOPE}
                          disabled={
                            props.disabled ||
                            (picker === 'answer' &&
                              replaceIndex === null &&
                              draftModels.length >= maxModels)
                          }
                          onClick={() => {
                            if (picker === 'summary') {
                              setDraftSummary(m.model_name)
                            } else if (replaceIndex !== null) {
                              setDraftModels((prev) =>
                                prev.map((id, idx) =>
                                  idx === replaceIndex ? m.model_name : id
                                )
                              )
                            } else if (
                              draftModels.length < maxModels &&
                              !draftModels.includes(m.model_name)
                            ) {
                              setDraftModels((prev) => [...prev, m.model_name])
                            }
                            setReplaceIndex(null)
                            setPicker(null)
                          }}
                        >
                          <span className='option-avatar' {...SELECTOR_SCOPE}>
                            <ModelAvatar
                              iconUrl={m.icon_url}
                              displayName={m.display_name}
                              modelName={m.model_name}
                              vendor={m.vendor}
                              size='small'
                            />
                          </span>
                          <span className='option-info' {...SELECTOR_SCOPE}>
                            <span className='option-name' {...SELECTOR_SCOPE}>
                              {m.display_name}
                            </span>
                            <span className='option-desc' {...SELECTOR_SCOPE}>
                              {m.summary || m.vendor}
                            </span>
                          </span>
                          {isPickedSummary ? (
                            <span className='option-check' {...SELECTOR_SCOPE}>
                              <Check size={14} strokeWidth={2.5} aria-hidden='true' />
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                  {availableModels.length === 0 ? (
                    <div className='picker-empty' {...SELECTOR_SCOPE}>
                      {t('workspace.catalog.noMatchingModels')}
                    </div>
                  ) : null}
                </div>
              </DialogPrimitive.Popup>
            </DialogPortal>
          </DialogRoot>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </DialogRoot>
  )
}
