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

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { WorkspaceModelCategory, WorkspaceModelItem } from '../types'
import { ModelAvatar } from './shared'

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
    <Dialog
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
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='relative min-w-[220px] flex-1 sm:max-w-xs'>
            <Search
              className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
              aria-hidden='true'
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('workspace.catalog.searchPlaceholder')}
              aria-label={t('workspace.catalog.searchPlaceholder')}
              className='pl-8'
            />
          </div>
          <div
            className='border-border bg-muted/40 flex flex-wrap items-center gap-1 rounded-lg border p-1'
            role='tablist'
          >
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type='button'
                role='tab'
                aria-selected={category === tab.id}
                onClick={() => setCategory(tab.id)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  category === tab.id
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t(tab.labelKey)}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className='border-border text-muted-foreground rounded-xl border border-dashed py-12 text-center text-xs'>
            {t('workspace.catalog.noMatchingModels')}
          </div>
        ) : (
          <div className='grid gap-3 sm:grid-cols-2'>
            {filtered.map((item) => {
              const isPinned = props.pinnedModels.includes(item.model_name)
              const isMine = props.mineModels.includes(item.model_name)
              const isActive = props.activeModelName === item.model_name

              return (
                <div
                  key={item.model_name}
                  className={cn(
                    'flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors',
                    isActive
                      ? 'border-sky-500/50 bg-sky-500/6'
                      : 'border-border bg-card'
                  )}
                >
                  <div className='space-y-1.5'>
                    <div className='flex items-start justify-between gap-2'>
                      <div className='flex min-w-0 items-center gap-2.5'>
                        <ModelAvatar
                          iconUrl={item.icon_url}
                          displayName={item.display_name}
                          badgeNew={item.is_new}
                        />
                        <div className='min-w-0'>
                          <div className='text-foreground truncate text-sm font-semibold'>
                            {item.display_name}
                          </div>
                          <div className='text-muted-foreground text-xs'>
                            {item.vendor} · {item.category}
                          </div>
                        </div>
                      </div>
                      {item.success_rate !== null ? (
                        <span className='shrink-0 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400'>
                          {formatNumber(item.success_rate, locale)}%
                        </span>
                      ) : null}
                    </div>
                    <p className='text-muted-foreground line-clamp-2 text-xs leading-relaxed'>
                      {item.summary}
                    </p>
                  </div>

                  <div className='flex flex-wrap items-center justify-end gap-1.5'>
                    <Button
                      type='button'
                      size='sm'
                      variant={isPinned ? 'secondary' : 'outline'}
                      onClick={() => props.onTogglePin(item.model_name)}
                      aria-pressed={isPinned}
                      className='h-7 gap-1 px-2.5 text-xs'
                    >
                      <Pin className='size-3' aria-hidden='true' />
                      {t('workspace.catalog.pinAction')}
                    </Button>
                    <Button
                      type='button'
                      size='sm'
                      variant={isMine ? 'secondary' : 'outline'}
                      onClick={() => props.onToggleMine(item.model_name)}
                      aria-pressed={isMine}
                      className='h-7 gap-1 px-2.5 text-xs'
                    >
                      {isMine ? (
                        <Check className='size-3 text-emerald-500' />
                      ) : (
                        <Plus className='size-3' />
                      )}
                      {t('workspace.catalog.mineAction')}
                    </Button>
                    <Button
                      type='button'
                      size='sm'
                      onClick={() => {
                        props.onSelectModel(item.model_name)
                        props.onOpenChange(false)
                      }}
                      className='h-7 px-3 text-xs'
                    >
                      {t('workspace.catalog.useModel')}
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Dialog>
  )
}
