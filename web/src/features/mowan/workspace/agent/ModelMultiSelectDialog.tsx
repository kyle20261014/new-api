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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { getWorkspaceModels } from '../api'
import { ModelAvatar, PrototypeDialog } from '../components/shared'
import type { WorkspaceBootstrapData, WorkspaceModelItem } from '../types'

export interface ModelMultiSelectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  category: 'image' | 'video' | 'audio'
  selected: string[]
  modelsOverride?: WorkspaceModelItem[]
  onConfirm: (models: string[]) => void
}

/**
 * Prototype-styled multi-select modal for choosing user-authorized Image / Video / Audio
 * generation models in Advanced Settings (A16).
 */
export function ModelMultiSelectDialog(props: ModelMultiSelectDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const [draft, setDraft] = useState<string[]>(props.selected)
  const [query, setQuery] = useState('')
  const [prevOpenKey, setPrevOpenKey] = useState('')

  const syncKey = `${props.open}-${props.category}-${props.selected.join(',')}`
  if (props.open && syncKey !== prevOpenKey) {
    setPrevOpenKey(syncKey)
    setDraft(props.selected)
    setQuery('')
  }

  const cachedBootstrapModels = queryClient.getQueryData<WorkspaceBootstrapData>(
    ['workspace', 'bootstrap']
  )?.models

  const modelsQuery = useQuery({
    queryKey: ['workspace', 'models'],
    queryFn: ({ signal }) => getWorkspaceModels(signal),
    enabled: props.open && !props.modelsOverride,
  })

  const availableModels = useMemo(() => {
    const source =
      props.modelsOverride ??
      modelsQuery.data?.items ??
      cachedBootstrapModels ??
      []
    return source.filter((m) => m.category === props.category)
  }, [
    cachedBootstrapModels,
    modelsQuery.data?.items,
    props.category,
    props.modelsOverride,
  ])

  const isLoadingModels =
    !props.modelsOverride &&
    modelsQuery.isPending &&
    availableModels.length === 0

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

  let listContent = (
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
              'model-picker-card flex w-full items-center gap-2.5 text-left',
              checked && '!border-sky-500/60 !bg-sky-500/10'
            )}
          >
            <ModelAvatar
              iconUrl={m.icon_url}
              displayName={m.display_name}
              modelName={m.model_name}
              vendor={m.vendor}
              size='small'
            />
            <div className='min-w-0 flex-1'>
              <div className='flex items-center gap-1.5'>
                <span className='truncate font-medium'>{m.display_name}</span>
                <Badge
                  variant='secondary'
                  className='h-4 shrink-0 px-1.5 py-0 text-[10px] font-medium'
                >
                  {m.vendor}
                </Badge>
              </div>
              <div className='mowan-workspace-muted truncate text-[11px]'>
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
              {checked ? <Check size={11} aria-hidden='true' /> : null}
            </span>
          </button>
        )
      })}
    </div>
  )
  if (isLoadingModels) {
    listContent = (
      <div className='empty-block'>
        <div className='empty-desc'>{t('Loading...')}</div>
      </div>
    )
  } else if (filtered.length === 0) {
    listContent = (
      <div className='empty-block'>
        <div className='empty-desc'>
          {t('workspace.advancedSettings.noAvailableModels')}
        </div>
      </div>
    )
  }

  return (
    <PrototypeDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      nested
      title={t('workspace.advancedSettings.modelPickerTitle', {
        kind: t(`workspace.advancedSettings.kind.${props.category}`),
      })}
      description={t('workspace.advancedSettings.modelPickerDesc')}
      contentClassName='ws-nested-dialog sm:max-w-lg'
      footer={
        <div className='stack-row w-full items-center'>
          <span className='settings-footer-note'>
            {t('workspace.advancedSettings.selectedCount', {
              count: formatNumber(draft.length, locale),
            })}
          </span>
          <button
            type='button'
            className='secondary-button ml-auto'
            onClick={() => props.onOpenChange(false)}
          >
            {t('workspace.common.cancel')}
          </button>
          <button
            type='button'
            className='primary-button'
            data-testid='adv-model-picker-confirm'
            onClick={() => {
              props.onConfirm(draft)
              props.onOpenChange(false)
            }}
          >
            {t('workspace.advancedSettings.confirmSelection')}
          </button>
        </div>
      }
    >
      <div className='space-y-3 text-xs'>
        <div className='flex items-center gap-2'>
          <label className='model-search flex-1'>
            <Search size={13} aria-hidden='true' />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(
                'workspace.advancedSettings.searchModelsPlaceholder'
              )}
              aria-label={t(
                'workspace.advancedSettings.searchModelsPlaceholder'
              )}
            />
          </label>
          <button
            type='button'
            className='secondary-button !px-3 !py-1.5 !text-xs'
            data-testid='adv-model-picker-select-all'
            disabled={filtered.length === 0}
            onClick={handleToggleAll}
          >
            {allFilteredSelected
              ? t('workspace.advancedSettings.deselectAll')
              : t('workspace.advancedSettings.selectAll')}
          </button>
        </div>

        {listContent}
      </div>
    </PrototypeDialog>
  )
}
