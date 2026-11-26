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
import { useQuery } from '@tanstack/react-query'
import { Check, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { getWorkspaceModels } from '../api'
import type { WorkspaceModelItem } from '../types'

export interface ModelMultiSelectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  category: 'image' | 'video' | 'audio'
  selected: string[]
  modelsOverride?: WorkspaceModelItem[]
  onConfirm: (models: string[]) => void
}

/**
 * Multi-select modal for choosing user-authorized Image / Video / Audio generation
 * models in Advanced Settings (A16), featuring Select All, Clear, search, and selected count.
 */
export function ModelMultiSelectDialog(props: ModelMultiSelectDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const [draft, setDraft] = useState<string[]>(props.selected)
  const [query, setQuery] = useState('')
  const [prevOpenKey, setPrevOpenKey] = useState('')

  const syncKey = `${props.open}-${props.category}-${props.selected.join(',')}`
  if (props.open && syncKey !== prevOpenKey) {
    setPrevOpenKey(syncKey)
    setDraft(props.selected)
    setQuery('')
  }

  const modelsQuery = useQuery({
    queryKey: ['workspace', 'models'],
    queryFn: ({ signal }) => getWorkspaceModels(signal),
    enabled: props.open && !props.modelsOverride,
  })

  const availableModels = useMemo(() => {
    const source = props.modelsOverride ?? modelsQuery.data?.items ?? []
    return source.filter((m) => m.category === props.category)
  }, [modelsQuery.data?.items, props.category, props.modelsOverride])

  const filtered = useMemo(() => {
    const kw = query.trim().toLowerCase()
    if (!kw) return availableModels
    return availableModels.filter(
      (m) =>
        m.display_name.toLowerCase().includes(kw) ||
        m.model_name.toLowerCase().includes(kw) ||
        m.vendor.toLowerCase().includes(kw)
    )
  }, [availableModels, query])

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((m) => draft.includes(m.model_name))

  const toggleItem = (modelName: string) => {
    setDraft((prev) =>
      prev.includes(modelName)
        ? prev.filter((item) => item !== modelName)
        : [...prev, modelName]
    )
  }

  const handleToggleAll = () => {
    if (allFilteredSelected) {
      const removeSet = new Set(filtered.map((m) => m.model_name))
      setDraft((prev) => prev.filter((item) => !removeSet.has(item)))
    } else {
      const merged = new Set(draft)
      for (const m of filtered) {
        merged.add(m.model_name)
      }
      setDraft([...merged])
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.advancedSettings.modelPickerTitle', {
        kind: t(`workspace.advancedSettings.kind.${props.category}`),
      })}
      description={t('workspace.advancedSettings.modelPickerDesc')}
      contentClassName='sm:max-w-lg'
      footer={
        <div className='flex w-full items-center justify-between gap-2'>
          <span className='text-muted-foreground text-xs'>
            {t('workspace.advancedSettings.selectedCount', {
              count: formatNumber(draft.length, locale),
            })}
          </span>
          <div className='flex items-center gap-2'>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={() => props.onOpenChange(false)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              size='sm'
              data-testid='adv-model-picker-confirm'
              onClick={() => {
                props.onConfirm(draft)
                props.onOpenChange(false)
              }}
            >
              {t('workspace.advancedSettings.confirmSelection')}
            </Button>
          </div>
        </div>
      }
    >
      <div className='space-y-3 text-xs'>
        <div className='flex items-center gap-2'>
          <div className='relative flex-1'>
            <Search
              className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
              aria-hidden='true'
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(
                'workspace.advancedSettings.searchModelsPlaceholder'
              )}
              className='h-8 pl-8 text-xs'
            />
          </div>
          <Button
            type='button'
            size='sm'
            variant='outline'
            data-testid='adv-model-picker-select-all'
            disabled={filtered.length === 0}
            onClick={handleToggleAll}
            className='h-8 text-xs'
          >
            {allFilteredSelected
              ? t('workspace.advancedSettings.deselectAll')
              : t('workspace.advancedSettings.selectAll')}
          </Button>
        </div>

        {filtered.length === 0 ? (
          <div className='border-border text-muted-foreground rounded-xl border border-dashed p-6 text-center'>
            {t('workspace.advancedSettings.noAvailableModels')}
          </div>
        ) : (
          <div className='max-h-72 space-y-1.5 overflow-y-auto pr-1'>
            {filtered.map((m) => {
              const checked = draft.includes(m.model_name)
              return (
                <button
                  key={m.model_name}
                  type='button'
                  role='checkbox'
                  aria-checked={checked}
                  data-testid={`adv-model-option-${m.model_name}`}
                  onClick={() => toggleItem(m.model_name)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors',
                    checked
                      ? 'border-sky-500 bg-sky-500/10'
                      : 'border-border hover:bg-accent/50'
                  )}
                >
                  <div className='min-w-0'>
                    <div className='flex items-center gap-1.5'>
                      <span className='truncate font-medium'>
                        {m.display_name}
                      </span>
                      <Badge
                        variant='secondary'
                        className='px-1.5 py-0 text-[10px]'
                      >
                        {m.vendor}
                      </Badge>
                    </div>
                    <div className='text-muted-foreground truncate text-[11px]'>
                      {m.model_name}
                    </div>
                  </div>
                  <span
                    className={cn(
                      'flex size-4 shrink-0 items-center justify-center rounded border',
                      checked
                        ? 'border-sky-500 bg-sky-500 text-white'
                        : 'border-border'
                    )}
                  >
                    {checked ? (
                      <Check className='size-3' aria-hidden='true' />
                    ) : null}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </Dialog>
  )
}
