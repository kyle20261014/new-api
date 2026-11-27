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
import { Check, Pin, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import type { WorkspaceModelCategory, WorkspaceModelItem } from '../types'
import { ModelAvatar, PrototypeDialog } from './shared'

export interface ModelPickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  models: WorkspaceModelItem[]
  activeModelName: string
  pinnedModels: string[]
  mineModels: string[]
  onTogglePin: (modelName: string) => void
  onToggleMine: (modelName: string) => void
  onSelectModel: (modelName: string) => void
}

const FILTER_TABS: ReadonlyArray<{
  id: 'all' | WorkspaceModelCategory
  labelKey: string
}> = [
  { id: 'all', labelKey: 'workspace.catalog.tabAll' },
  { id: 'chat', labelKey: 'workspace.catalog.tabChat' },
  { id: 'image', labelKey: 'workspace.catalog.tabImage' },
  { id: 'video', labelKey: 'workspace.catalog.tabVideo' },
  { id: 'audio', labelKey: 'workspace.catalog.tabAudio' },
]

export function ModelPickerDialog(props: ModelPickerDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [category, setCategory] = useState<'all' | WorkspaceModelCategory>(
    'all'
  )
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return props.models.filter((item) => {
      if (category !== 'all' && item.category !== category) return false
      if (!q) return true
      return (
        item.display_name.toLowerCase().includes(q) ||
        item.model_name.toLowerCase().includes(q) ||
        item.vendor.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      )
    })
  }, [category, props.models, query])

  return (
    <PrototypeDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.catalog.manageMineTitle')}
      description={t('workspace.catalog.manageMineDesc', {
        total: formatNumber(props.models.length, locale),
        mineCount: formatNumber(props.mineModels.length, locale),
      })}
      contentClassName='sm:max-w-4xl'
    >
      <div className='space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-2.5'>
          <div className='model-search min-w-[220px] sm:max-w-xs'>
            <Search size={13} aria-hidden='true' />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('workspace.catalog.searchPlaceholder')}
              aria-label={t('workspace.catalog.searchPlaceholder')}
            />
          </div>
          <div className='tab-row' role='tablist'>
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type='button'
                role='tab'
                className='tab-button'
                data-active={category === tab.id}
                aria-selected={category === tab.id}
                onClick={() => setCategory(tab.id)}
              >
                {t(tab.labelKey)}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className='empty-block'>
            <div className='empty-title'>
              {t('workspace.catalog.noMatchingModels')}
            </div>
          </div>
        ) : (
          <div className='grid max-h-[60vh] gap-3 overflow-y-auto pr-1 sm:grid-cols-2'>
            {filtered.map((item) => {
              const isPinned = props.pinnedModels.includes(item.model_name)
              const isMine = props.mineModels.includes(item.model_name)
              const isActive = props.activeModelName === item.model_name

              return (
                <div
                  key={item.model_name}
                  className='model-picker-card flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors'
                  data-active={isActive}
                >
                  <div className='space-y-1.5'>
                    <div className='flex items-start justify-between gap-2'>
                      <div className='flex min-w-0 items-center gap-2.5'>
                        <ModelAvatar
                          iconUrl={item.icon_url}
                          displayName={item.display_name}
                          modelName={item.model_name}
                          vendor={item.vendor}
                          badgeNew={item.is_new}
                        />
                        <div className='min-w-0'>
                          <div className='truncate text-sm font-semibold'>
                            {item.display_name}
                          </div>
                          <div className='mowan-workspace-muted text-xs'>
                            {item.vendor} · {item.category}
                          </div>
                        </div>
                      </div>
                      {item.success_rate !== null ? (
                        <span className='success-rate-tag'>
                          {formatNumber(item.success_rate, locale)}%
                        </span>
                      ) : null}
                    </div>
                    <p className='mowan-workspace-muted line-clamp-2 text-xs leading-relaxed'>
                      {item.summary}
                    </p>
                  </div>

                  <div className='flex flex-wrap items-center justify-end gap-1.5'>
                    <button
                      type='button'
                      className='mini-button'
                      data-active={isPinned}
                      onClick={() => props.onTogglePin(item.model_name)}
                      aria-pressed={isPinned}
                    >
                      <Pin size={11} aria-hidden='true' />
                      <span>{t('workspace.catalog.pinAction')}</span>
                    </button>
                    <button
                      type='button'
                      className='mini-button'
                      data-active={isMine}
                      onClick={() => props.onToggleMine(item.model_name)}
                      aria-pressed={isMine}
                    >
                      {isMine ? (
                        <Check size={11} aria-hidden='true' />
                      ) : (
                        <Plus size={11} aria-hidden='true' />
                      )}
                      <span>{t('workspace.catalog.mineAction')}</span>
                    </button>
                    <button
                      type='button'
                      className='primary-button'
                      onClick={() => {
                        props.onSelectModel(item.model_name)
                        props.onOpenChange(false)
                      }}
                    >
                      {t('workspace.catalog.useModel')}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </PrototypeDialog>
  )
}
