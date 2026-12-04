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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AudioLines,
  Ban,
  BookOpen,
  Boxes,
  Braces,
  CheckCircle2,
  EyeOff,
  Image as ImageIcon,
  Layers,
  MessageSquare,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Video,
  type LucideIcon,
} from 'lucide-react'
import {
  useDeferredValue,
  useId,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ComboboxInput } from '@/components/ui/combobox-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  adminDeleteWorkspaceModelMeta,
  adminGetDisabledModels,
  adminGetWorkspaceModels,
  adminUpdateDisabledModels,
  adminUpsertWorkspaceModelMeta,
} from '@/features/mowan/workspace/api'
import { ModelAvatar } from '@/features/mowan/workspace/components/shared'
import type {
  AdminModelListItem,
  WorkspaceModelCategory,
} from '@/features/mowan/workspace/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import {
  isWildcardDisabledRule,
  matchDisabledModelRule,
  mergeDisabledModelPatterns,
  removeDisabledModelPattern,
} from '../lib/disabled-models'
import { AdminDisabledModelsCard } from './AdminDisabledModelsCard'
import { AdminImageUploadField } from './AdminImageUploadField'
import {
  AdminCardsSkeleton,
  AdminMarkdownField,
  AdminPresetPills,
  AdminSearchInput,
  AdminSegmentedFilter,
  AdminSelectField,
  AdminStatStrip,
  AdminStatusPill,
  AdminSwitchCard,
  AdminToolbar,
} from './AdminShared'
import {
  MODEL_BUILTIN_ICON_PRESETS,
  MODEL_CATEGORIES,
  MODEL_CATEGORY_LABEL_KEYS,
  MODEL_VENDOR_PRESETS,
  SORT_ORDER_PRESETS,
  isWorkspaceModelCategory,
} from './constants'
import { ModelParamSchemaEditor } from './ModelParamSchemaEditor'

type CategoryFilter = 'all' | WorkspaceModelCategory
type StatusFilter =
  | 'all'
  | 'active'
  | 'inactive'
  | 'customized'
  | 'disabled'
  | 'hidden'

const CATEGORY_ICONS: Record<WorkspaceModelCategory, LucideIcon> = {
  chat: MessageSquare,
  image: ImageIcon,
  video: Video,
  audio: AudioLines,
}

const EMPTY_MODELS: AdminModelListItem[] = []
const EMPTY_PATTERNS: string[] = []

function getModelCategory(item: AdminModelListItem): WorkspaceModelCategory {
  if (isWorkspaceModelCategory(item.meta?.category)) {
    return item.meta.category
  }
  return 'chat'
}

export function AdminModelsSection() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const [searchQuery, setSearchQuery] = useState('')
  const deferredSearch = useDeferredValue(searchQuery.trim().toLowerCase())
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const [editing, setEditing] = useState<AdminModelListItem | null>(null)
  const [resetTarget, setResetTarget] = useState<AdminModelListItem | null>(
    null
  )
  const [editDisabledRulesOpen, setEditDisabledRulesOpen] = useState(false)

  const [category, setCategory] = useState<WorkspaceModelCategory>('chat')
  const [displayName, setDisplayName] = useState('')
  const [vendor, setVendor] = useState('')
  const [iconUrl, setIconUrl] = useState('')
  const [iconPreviewUrl, setIconPreviewUrl] = useState('')
  const [summary, setSummary] = useState('')
  const [guideMarkdown, setGuideMarkdown] = useState('')
  const [paramSchemaJson, setParamSchemaJson] = useState('')
  const [isNew, setIsNew] = useState(false)
  const [sortOrder, setSortOrder] = useState(0)
  const [enabled, setEnabled] = useState(true)

  const formIdPrefix = useId()

  const modelsQuery = useQuery({
    queryKey: ['workspace-admin', 'models'],
    queryFn: ({ signal }) => adminGetWorkspaceModels(signal),
  })

  const disabledModelsQuery = useQuery({
    queryKey: ['workspace-admin', 'disabled-models'],
    queryFn: ({ signal }) => adminGetDisabledModels(signal),
  })

  const disabledPatterns = disabledModelsQuery.data?.patterns ?? EMPTY_PATTERNS

  const saveDisabledModelsMutation = useMutation({
    mutationFn: (patterns: string[]) => adminUpdateDisabledModels({ patterns }),
    onSuccess: (saved) => {
      queryClient.setQueryData(['workspace-admin', 'disabled-models'], saved)
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'bootstrap'],
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'models'],
      })
      toast.success(t('workspace.admin.disabledModelsSavedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const handleSaveDisabledPatterns = async (
    nextPatterns: string[]
  ): Promise<boolean> => {
    try {
      await saveDisabledModelsMutation.mutateAsync(nextPatterns)
      return true
    } catch {
      return false
    }
  }

  const openEditor = (item: AdminModelListItem) => {
    setEditing(item)
    setCategory(getModelCategory(item))
    setDisplayName(item.meta?.display_name || item.model_name)
    setVendor(item.meta?.vendor || '')
    setIconUrl(item.meta?.icon_url || '')
    setIconPreviewUrl(item.meta?.icon_url || '')
    setSummary(item.meta?.summary || '')
    setGuideMarkdown(item.meta?.guide_markdown || '')
    setParamSchemaJson(item.meta?.param_schema_json || '')
    setIsNew(Boolean(item.meta?.is_new))
    setSortOrder(item.meta?.sort_order ?? 0)
    setEnabled(item.meta ? item.meta.enabled : true)
  }

  const schemaValidationError = useMemo(() => {
    const trimmed = paramSchemaJson.trim()
    if (!trimmed) return null
    try {
      JSON.parse(trimmed)
      return null
    } catch (err) {
      return err instanceof Error
        ? err.message
        : t('workspace.admin.invalidJson')
    }
  }, [paramSchemaJson, t])

  const formatSchemaJson = () => {
    const trimmed = paramSchemaJson.trim()
    if (!trimmed) return
    try {
      const parsed = JSON.parse(trimmed) as unknown
      setParamSchemaJson(JSON.stringify(parsed, null, 2))
    } catch {
      toast.error(t('workspace.admin.invalidJson'))
    }
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!editing) throw new Error('No model selected')
      return adminUpsertWorkspaceModelMeta({
        model_name: editing.model_name,
        category,
        display_name: displayName,
        vendor,
        icon_url: iconUrl,
        summary,
        guide_markdown: guideMarkdown,
        is_new: isNew,
        sort_order: sortOrder,
        param_schema_json: paramSchemaJson,
        enabled,
      })
    },
    onSuccess: () => {
      setEditing(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'models'],
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'bootstrap'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const resetMutation = useMutation({
    mutationFn: (id: number) => adminDeleteWorkspaceModelMeta(id),
    onSuccess: () => {
      setResetTarget(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'models'],
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'bootstrap'],
      })
      toast.success(t('workspace.admin.modelResetToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const items = modelsQuery.data ?? EMPTY_MODELS

  const stats = useMemo(() => {
    let activeCount = 0
    let customizedCount = 0
    let disabledCount = 0
    let metaHiddenCount = 0
    let hiddenCount = 0
    const byCategory: Record<WorkspaceModelCategory, number> = {
      chat: 0,
      image: 0,
      video: 0,
      audio: 0,
    }
    for (const item of items) {
      if (item.configured_active) activeCount += 1
      if (item.meta) customizedCount += 1
      const isDisabled = Boolean(
        matchDisabledModelRule(disabledPatterns, item.model_name)
      )
      const isMetaHidden = Boolean(item.meta && !item.meta.enabled)
      if (isDisabled) disabledCount += 1
      if (isMetaHidden) metaHiddenCount += 1
      if (isDisabled || isMetaHidden) hiddenCount += 1
      byCategory[getModelCategory(item)] += 1
    }
    return {
      total: items.length,
      activeCount,
      customizedCount,
      disabledCount,
      metaHiddenCount,
      hiddenCount,
      byCategory,
    }
  }, [items, disabledPatterns])

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (
        categoryFilter !== 'all' &&
        getModelCategory(item) !== categoryFilter
      ) {
        return false
      }
      if (statusFilter === 'active' && !item.configured_active) return false
      if (statusFilter === 'inactive' && item.configured_active) return false
      if (statusFilter === 'customized' && !item.meta) return false
      if (
        statusFilter === 'disabled' &&
        !matchDisabledModelRule(disabledPatterns, item.model_name)
      ) {
        return false
      }
      if (statusFilter === 'hidden' && !(item.meta && !item.meta.enabled)) {
        return false
      }
      if (!deferredSearch) return true
      const haystack = [
        item.model_name,
        item.meta?.display_name ?? '',
        item.meta?.vendor ?? '',
        item.meta?.summary ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredSearch)
    })
  }, [items, disabledPatterns, categoryFilter, statusFilter, deferredSearch])

  const hasActiveFilter =
    categoryFilter !== 'all' || statusFilter !== 'all' || Boolean(searchQuery)

  const categoryFilterOptions = useMemo(
    () => [
      {
        value: 'all' as const,
        label: t('workspace.admin.filterAll'),
        count: stats.total,
      },
      ...MODEL_CATEGORIES.map((cat) => ({
        value: cat,
        label: t(MODEL_CATEGORY_LABEL_KEYS[cat]),
        count: stats.byCategory[cat],
      })),
    ],
    [stats.byCategory, stats.total, t]
  )

  const statusFilterOptions = useMemo(
    () => [
      { value: 'all' as const, label: t('workspace.admin.modelStatusAll') },
      { value: 'active' as const, label: t('workspace.admin.activeBadge') },
      {
        value: 'inactive' as const,
        label: t('workspace.admin.unconfiguredBadge'),
      },
      {
        value: 'customized' as const,
        label: t('workspace.admin.modelStatusCustomized'),
      },
      {
        value: 'disabled' as const,
        label: t('workspace.admin.modelStatusDisabled'),
      },
      {
        value: 'hidden' as const,
        label: t('workspace.admin.modelStatusHidden'),
      },
    ],
    [t]
  )

  const modelCategorySelectOptions = useMemo(
    () =>
      MODEL_CATEGORIES.map((cat) => ({
        value: cat,
        label: t(MODEL_CATEGORY_LABEL_KEYS[cat]),
      })),
    [t]
  )

  const vendorComboOptions = useMemo(() => {
    const seen = new Set<string>()
    const list: { value: string; label: string }[] = []
    for (const preset of MODEL_VENDOR_PRESETS) {
      seen.add(preset)
      list.push({ value: preset, label: preset })
    }
    for (const item of items) {
      const trimmed = item.meta?.vendor?.trim()
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed)
        list.push({ value: trimmed, label: trimmed })
      }
    }
    return list
  }, [items])

  const sortPresetOptions = useMemo(
    () =>
      SORT_ORDER_PRESETS.map((n) => ({
        value: n,
        label: formatNumber(n, locale),
      })),
    [locale]
  )

  if (modelsQuery.isError && !modelsQuery.data) {
    return (
      <ErrorState
        title={t('workspace.admin.loadFailed')}
        onRetry={() => void modelsQuery.refetch()}
      />
    )
  }

  let modelsListContent: ReactNode
  if (modelsQuery.isLoading) {
    modelsListContent = <AdminCardsSkeleton count={6} />
  } else if (filteredItems.length === 0) {
    modelsListContent = (
      <EmptyState
        bordered
        icon={Boxes}
        title={
          hasActiveFilter
            ? t('workspace.admin.noMatchingResults')
            : t('workspace.admin.modelsEmpty')
        }
        description={
          hasActiveFilter
            ? t('workspace.admin.noMatchingResultsHint')
            : t('workspace.admin.modelMetaSubtitle')
        }
        action={
          hasActiveFilter ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => {
                setCategoryFilter('all')
                setStatusFilter('all')
                setSearchQuery('')
              }}
            >
              {t('workspace.admin.resetFiltersBtn')}
            </Button>
          ) : undefined
        }
      />
    )
  } else {
    modelsListContent = (
      <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
        {filteredItems.map((item) => {
          const itemCategory = getModelCategory(item)
          const CategoryIcon = CATEGORY_ICONS[itemCategory]
          const matchedDisabledRule = matchDisabledModelRule(
            disabledPatterns,
            item.model_name
          )
          const isDisabledByList = Boolean(matchedDisabledRule)
          const isDisabledByWildcard = Boolean(
            matchedDisabledRule && isWildcardDisabledRule(matchedDisabledRule)
          )
          const isHidden = Boolean(item.meta && !item.meta.enabled)
          const displayLabel = item.meta?.display_name || item.model_name
          const hasGuide = Boolean(item.meta?.guide_markdown?.trim())
          const hasSchema = Boolean(item.meta?.param_schema_json?.trim())

          let disabledActionButton: ReactNode
          if (!isDisabledByList) {
            disabledActionButton = (
              <Button
                type='button'
                size='sm'
                variant='ghost'
                disabled={saveDisabledModelsMutation.isPending}
                onClick={() =>
                  void handleSaveDisabledPatterns(
                    mergeDisabledModelPatterns(disabledPatterns, [
                      item.model_name,
                    ])
                  )
                }
                className='text-muted-foreground hover:text-destructive h-7 gap-1 px-2 text-xs'
              >
                <Ban className='size-3' aria-hidden='true' />
                <span>{t('workspace.admin.disableInWorkspaceBtn')}</span>
              </Button>
            )
          } else if (isDisabledByWildcard) {
            disabledActionButton = (
              <Button
                type='button'
                size='sm'
                variant='ghost'
                title={t('workspace.admin.disabledByWildcardHint', {
                  pattern: matchedDisabledRule ?? '',
                })}
                onClick={() => setEditDisabledRulesOpen(true)}
                className='text-warning hover:text-foreground h-7 gap-1 px-2 text-xs'
              >
                <span>{t('workspace.admin.disabledModelsEditRulesBtn')}</span>
              </Button>
            )
          } else {
            disabledActionButton = (
              <Button
                type='button'
                size='sm'
                variant='ghost'
                disabled={saveDisabledModelsMutation.isPending}
                onClick={() =>
                  void handleSaveDisabledPatterns(
                    removeDisabledModelPattern(
                      disabledPatterns,
                      matchedDisabledRule ?? item.model_name
                    )
                  )
                }
                className='text-success hover:text-success h-7 gap-1 px-2 text-xs'
              >
                <Undo2 className='size-3' aria-hidden='true' />
                <span>{t('workspace.admin.enableInWorkspaceBtn')}</span>
              </Button>
            )
          }

          return (
            <article
              key={item.model_name}
              data-testid={`admin-model-card-${item.model_name}`}
              className={cn(
                'group/model bg-card ring-foreground/10 hover:ring-primary/35 flex flex-col justify-between gap-3 rounded-xl p-4 ring-1 transition-all duration-150 hover:shadow-sm',
                (isHidden || isDisabledByList) && 'opacity-75',
                isDisabledByList && 'ring-destructive/25'
              )}
            >
              <div className='space-y-3'>
                <div className='flex items-start justify-between gap-2.5'>
                  <div className='flex min-w-0 items-center gap-2.5'>
                    <ModelAvatar
                      iconUrl={item.meta?.icon_url}
                      displayName={displayLabel}
                      modelName={item.model_name}
                      vendor={item.meta?.vendor}
                      badgeNew={Boolean(item.meta?.is_new)}
                      className='size-10 rounded-xl text-sm shadow-xs'
                    />
                    <div className='min-w-0'>
                      <h3 className='text-foreground truncate text-sm font-semibold'>
                        {displayLabel}
                      </h3>
                      <div className='flex items-center gap-1'>
                        <code className='text-muted-foreground truncate font-mono text-xs'>
                          {item.model_name}
                        </code>
                        <CopyButton
                          value={item.model_name}
                          size='icon'
                          className='size-5 opacity-60 transition-opacity group-hover/model:opacity-100'
                          iconClassName='size-3'
                          aria-label={`${t('workspace.common.copy')} ${item.model_name}`}
                        />
                      </div>
                    </div>
                  </div>
                  <AdminStatusPill
                    tone={item.configured_active ? 'success' : 'neutral'}
                    label={
                      item.configured_active
                        ? t('workspace.admin.activeBadge')
                        : t('workspace.admin.unconfiguredBadge')
                    }
                  />
                </div>

                <div className='flex flex-wrap items-center gap-1.5'>
                  <Badge variant='secondary' className='gap-1 text-[11px]'>
                    <CategoryIcon className='size-3' aria-hidden='true' />
                    <span>{t(MODEL_CATEGORY_LABEL_KEYS[itemCategory])}</span>
                  </Badge>
                  {item.meta?.vendor ? (
                    <Badge variant='outline' className='text-[11px]'>
                      {item.meta.vendor}
                    </Badge>
                  ) : null}
                  {item.meta ? (
                    <Badge
                      variant='outline'
                      className='text-muted-foreground text-[11px] tabular-nums'
                    >
                      #{formatNumber(item.meta.sort_order, locale)}
                    </Badge>
                  ) : null}
                  {isDisabledByList ? (
                    <AdminStatusPill
                      tone='destructive'
                      icon={Ban}
                      label={t('workspace.admin.statusDisabled')}
                    />
                  ) : null}
                  {isDisabledByWildcard && matchedDisabledRule ? (
                    <Badge
                      variant='outline'
                      className='border-warning/35 text-muted-foreground font-mono text-[10px]'
                    >
                      {matchedDisabledRule}
                    </Badge>
                  ) : null}
                  {isHidden ? (
                    <AdminStatusPill
                      tone='warning'
                      icon={EyeOff}
                      label={t('workspace.admin.statusHidden')}
                    />
                  ) : null}
                  {hasGuide ? (
                    <Badge
                      variant='outline'
                      className='text-muted-foreground gap-1 text-[11px]'
                    >
                      <BookOpen className='size-2.5' aria-hidden='true' />
                      <span>{t('workspace.admin.badgeGuide')}</span>
                    </Badge>
                  ) : null}
                  {hasSchema ? (
                    <Badge
                      variant='outline'
                      className='text-muted-foreground gap-1 text-[11px]'
                    >
                      <Braces className='size-2.5' aria-hidden='true' />
                      <span>{t('workspace.admin.badgeSchema')}</span>
                    </Badge>
                  ) : null}
                </div>

                {item.meta?.summary ? (
                  <p className='text-muted-foreground line-clamp-2 text-xs leading-relaxed'>
                    {item.meta.summary}
                  </p>
                ) : (
                  <p className='text-muted-foreground/70 text-xs italic'>
                    {t('workspace.admin.modelSummaryEmpty')}
                  </p>
                )}
              </div>

              <footer className='border-border/60 flex items-center justify-between gap-2 border-t pt-3'>
                <div className='flex min-w-0 items-center gap-1'>
                  {item.meta?.id ? (
                    <Button
                      type='button'
                      size='sm'
                      variant='ghost'
                      onClick={() => setResetTarget(item)}
                      className='text-muted-foreground hover:text-destructive h-7 gap-1 px-2 text-xs'
                    >
                      <RotateCcw className='size-3' aria-hidden='true' />
                      <span>{t('workspace.admin.modelResetBtn')}</span>
                    </Button>
                  ) : (
                    <span className='text-muted-foreground truncate text-[11px]'>
                      {t('workspace.admin.modelDefaultDisplayHint')}
                    </span>
                  )}
                </div>
                <div className='flex shrink-0 items-center gap-1.5'>
                  {disabledActionButton}
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    onClick={() => openEditor(item)}
                    className='h-7 gap-1.5 text-xs'
                  >
                    <SlidersHorizontal className='size-3' aria-hidden='true' />
                    <span>{t('workspace.admin.configureBtn')}</span>
                  </Button>
                </div>
              </footer>
            </article>
          )
        })}
      </div>
    )
  }

  return (
    <div data-testid='admin-models-section' className='space-y-4'>
      <AdminStatStrip
        items={[
          {
            id: 'total',
            label: t('workspace.admin.statModelsTotal'),
            value: stats.total,
            icon: Boxes,
            tone: 'primary',
          },
          {
            id: 'active',
            label: t('workspace.admin.statModelsActive'),
            value: stats.activeCount,
            icon: CheckCircle2,
            tone: 'success',
          },
          {
            id: 'customized',
            label: t('workspace.admin.statModelsCustomized'),
            value: stats.customizedCount,
            icon: Layers,
            tone: 'info',
          },
          {
            id: 'hidden',
            label: t('workspace.admin.statModelsHidden'),
            value: stats.hiddenCount,
            icon: EyeOff,
            tone: stats.hiddenCount > 0 ? 'warning' : 'neutral',
            hint:
              stats.disabledCount > 0
                ? t('workspace.admin.statModelsHiddenHint', {
                    disabled: formatNumber(stats.disabledCount, locale),
                    metaHidden: formatNumber(stats.metaHiddenCount, locale),
                  })
                : undefined,
          },
        ]}
      />

      <AdminDisabledModelsCard
        patterns={disabledPatterns}
        models={items}
        isLoading={disabledModelsQuery.isLoading}
        isError={disabledModelsQuery.isError && !disabledModelsQuery.data}
        isSaving={saveDisabledModelsMutation.isPending}
        onRetry={() => void disabledModelsQuery.refetch()}
        onSavePatterns={handleSaveDisabledPatterns}
        editDialogOpen={editDisabledRulesOpen}
        onEditDialogOpenChange={setEditDisabledRulesOpen}
      />

      <AdminToolbar ariaLabel={t('workspace.admin.tabModels')}>
        <div className='flex flex-wrap items-center gap-2'>
          <AdminSegmentedFilter
            value={categoryFilter}
            onChange={setCategoryFilter}
            options={categoryFilterOptions}
            ariaLabel={t('workspace.admin.fieldCategory')}
          />
          <div className='w-40'>
            <AdminSelectField
              size='sm'
              value={statusFilter}
              onValueChange={setStatusFilter}
              options={statusFilterOptions}
              ariaLabel={t('workspace.admin.fieldStatus')}
            />
          </div>
        </div>
        <div className='flex w-full items-center gap-2 sm:w-auto'>
          <AdminSearchInput
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder={t('workspace.admin.modelsSearchPlaceholder')}
            inputTestId='admin-models-search'
          />
        </div>
      </AdminToolbar>

      {modelsListContent}

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        title={
          <span className='flex items-center gap-2'>
            <Sparkles className='text-primary size-4' aria-hidden='true' />
            <span className='font-mono text-sm'>{editing?.model_name}</span>
          </span>
        }
        description={t('workspace.admin.modelMetaSubtitle')}
        contentClassName='sm:max-w-3xl max-h-[88vh]'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setEditing(null)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              disabled={
                saveMutation.isPending || Boolean(schemaValidationError)
              }
              onClick={() => saveMutation.mutate()}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
        <div className='space-y-5'>
          {/* Live card preview */}
          <Card
            size='sm'
            className='bg-muted/30 flex-row items-center gap-3 p-3.5'
          >
            <ModelAvatar
              iconUrl={iconPreviewUrl || iconUrl}
              displayName={displayName || editing?.model_name || '?'}
              modelName={editing?.model_name}
              vendor={vendor}
              badgeNew={isNew}
              className='size-11 rounded-xl text-base'
            />
            <div className='min-w-0 flex-1'>
              <div className='flex flex-wrap items-center gap-2'>
                <span className='text-foreground truncate text-sm font-semibold'>
                  {displayName.trim() || editing?.model_name}
                </span>
                <Badge variant='secondary' className='text-[11px]'>
                  {t(MODEL_CATEGORY_LABEL_KEYS[category])}
                </Badge>
                {vendor.trim() ? (
                  <Badge variant='outline' className='text-[11px]'>
                    {vendor.trim()}
                  </Badge>
                ) : null}
                {!enabled ? (
                  <AdminStatusPill
                    tone='warning'
                    icon={EyeOff}
                    label={t('workspace.admin.statusHidden')}
                  />
                ) : null}
              </div>
              <p className='text-muted-foreground mt-0.5 truncate text-xs'>
                {summary.trim() || t('workspace.admin.modelPreviewHint')}
              </p>
            </div>
          </Card>

          {editing &&
          matchDisabledModelRule(disabledPatterns, editing.model_name) ? (
            <div
              role='status'
              className='border-destructive/30 bg-destructive/8 text-destructive flex items-center gap-2 rounded-lg border px-3 py-2 text-xs'
            >
              <Ban className='size-3.5 shrink-0' aria-hidden='true' />
              <span>
                {t('workspace.admin.disabledInEditorNotice', {
                  pattern:
                    matchDisabledModelRule(
                      disabledPatterns,
                      editing.model_name
                    ) ?? '',
                })}
              </span>
            </div>
          ) : null}

          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-display-name`}>
                {t('workspace.admin.fieldDisplayName')}
              </Label>
              <Input
                id={`${formIdPrefix}-display-name`}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-category`}>
                {t('workspace.admin.fieldCategory')}
              </Label>
              <AdminSelectField
                id={`${formIdPrefix}-category`}
                value={category}
                onValueChange={setCategory}
                options={modelCategorySelectOptions}
              />
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-vendor`}>
                {t('workspace.admin.fieldVendor')}
              </Label>
              <ComboboxInput
                id={`${formIdPrefix}-vendor`}
                options={vendorComboOptions}
                value={vendor}
                onValueChange={setVendor}
                allowCustomValue
                placeholder='OpenAI / Anthropic / Google'
              />
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-sort`}>
                {t('workspace.admin.fieldSortOrder')}
              </Label>
              <Input
                id={`${formIdPrefix}-sort`}
                type='number'
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
              />
              <AdminPresetPills
                value={sortOrder}
                onSelect={setSortOrder}
                options={sortPresetOptions}
                ariaLabel={t('workspace.admin.fieldSortOrder')}
              />
            </div>

            <div className='space-y-2 sm:col-span-2'>
              <AdminImageUploadField
                id={`${formIdPrefix}-icon-url`}
                label={t('workspace.admin.fieldIconUrl')}
                value={iconUrl}
                onChange={setIconUrl}
                previewUrl={iconPreviewUrl}
                onPreviewUrlChange={setIconPreviewUrl}
                placeholder='https://...'
                clearLabel={t('workspace.admin.iconAutoMatchBtn')}
                uploadTestId='admin-model-icon-upload'
              >
                <div
                  role='group'
                  aria-label={t('workspace.admin.builtinIconsLabel')}
                  className='flex flex-wrap items-center gap-1.5'
                >
                  <button
                    type='button'
                    aria-pressed={!iconUrl.trim()}
                    onClick={() => {
                      setIconUrl('')
                      setIconPreviewUrl('')
                    }}
                    className={cn(
                      'focus-visible:ring-ring/50 inline-flex h-8 cursor-pointer items-center rounded-lg border px-2 text-[11px] font-medium transition-all outline-none focus-visible:ring-2',
                      !iconUrl.trim()
                        ? 'border-primary/50 bg-primary/10 text-primary'
                        : 'border-border/70 bg-background text-muted-foreground hover:border-border hover:text-foreground'
                    )}
                  >
                    {t('workspace.admin.iconAutoOption')}
                  </button>
                  {MODEL_BUILTIN_ICON_PRESETS.map((preset) => {
                    const active = iconUrl.trim() === preset.url
                    return (
                      <button
                        key={preset.url}
                        type='button'
                        aria-pressed={active}
                        title={preset.label}
                        onClick={() => {
                          setIconUrl(preset.url)
                          setIconPreviewUrl(preset.url)
                        }}
                        className={cn(
                          'focus-visible:ring-ring/50 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2 text-[11px] transition-all outline-none focus-visible:ring-2',
                          active
                            ? 'border-primary bg-primary/10 text-foreground font-medium shadow-2xs'
                            : 'border-border/70 bg-background text-muted-foreground hover:border-border hover:bg-muted/40 hover:text-foreground'
                        )}
                      >
                        <img
                          src={preset.url}
                          alt=''
                          aria-hidden='true'
                          className='size-4 shrink-0 rounded-xs object-contain'
                        />
                        <span>{preset.label}</span>
                      </button>
                    )
                  })}
                </div>
              </AdminImageUploadField>
            </div>

            <div className='space-y-1.5 sm:col-span-2'>
              <Label htmlFor={`${formIdPrefix}-summary`}>
                {t('workspace.admin.fieldSummary')}
              </Label>
              <Textarea
                id={`${formIdPrefix}-summary`}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                className='min-h-[68px]'
              />
            </div>

            <div className='sm:col-span-2'>
              <AdminMarkdownField
                id={`${formIdPrefix}-guide`}
                label={t('workspace.admin.fieldGuide')}
                value={guideMarkdown}
                onChange={setGuideMarkdown}
                minHeightClassName='min-h-[120px]'
              />
            </div>

            <div className='sm:col-span-2'>
              <ModelParamSchemaEditor
                category={category}
                value={paramSchemaJson}
                onChange={setParamSchemaJson}
                validationError={schemaValidationError}
                inputId={`${formIdPrefix}-schema`}
                onFormatJson={formatSchemaJson}
              />
            </div>

            <AdminSwitchCard
              id={`${formIdPrefix}-is-new`}
              checked={isNew}
              onCheckedChange={setIsNew}
              label={t('workspace.admin.fieldIsNewLabel')}
              description={t('workspace.admin.fieldIsNewHint')}
            />
            <AdminSwitchCard
              id={`${formIdPrefix}-enabled`}
              checked={enabled}
              onCheckedChange={setEnabled}
              label={t('workspace.admin.fieldEnabled')}
              description={t('workspace.admin.fieldEnabledHint')}
            />
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(resetTarget)}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null)
        }}
        title={t('workspace.admin.modelResetConfirmTitle')}
        desc={t('workspace.admin.modelResetConfirmDesc', {
          model: resetTarget?.model_name ?? '',
        })}
        confirmText={t('workspace.admin.modelResetBtn')}
        destructive
        isLoading={resetMutation.isPending}
        handleConfirm={() => {
          if (resetTarget?.meta?.id) {
            resetMutation.mutate(resetTarget.meta.id)
          }
        }}
      />
    </div>
  )
}
