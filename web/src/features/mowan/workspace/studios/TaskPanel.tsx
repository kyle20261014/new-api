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
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  CheckSquare,
  Download,
  Edit3,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { EmptyState } from '@/components/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { openMediaProcessor } from '../media-tools'
import {
  batchDeleteStudioTasks,
  cancelStudioTask,
  clearStudioTasks,
  listStudioTasks,
  saveTaskOutputToAssets,
} from './api'
import type {
  StudioCategory,
  StudioTaskItem,
  StudioTaskOutput,
  StudioTaskStatus,
  TaskListParams,
} from './types'

export interface TaskPanelProps {
  category: StudioCategory
  activeModelName: string
  onReEdit: (task: StudioTaskItem) => void
  onRegenerate: (task: StudioTaskItem) => void
}

function getDateGroupKey(tsSec: number, locale?: string): string {
  const date = new Date(tsSec * 1000)
  const now = new Date()
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime()
  const startOfTarget = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ).getTime()
  const diffDays = Math.round((startOfToday - startOfTarget) / 86400000)
  if (diffDays === 0) return '__today__'
  if (diffDays === 1) return '__yesterday__'
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function statusBadgeVariant(
  status: StudioTaskStatus
): 'default' | 'secondary' | 'destructive' | 'outline' {
  switch (status) {
    case 'succeeded':
      return 'default'
    case 'failed':
      return 'destructive'
    case 'queued':
    case 'running':
      return 'secondary'
    default:
      return 'outline'
  }
}

function renderOutputPreview(out: StudioTaskOutput, fallbackAlt: string) {
  if (out.kind === 'image') {
    return (
      <img
        src={out.url}
        alt={out.title || fallbackAlt}
        className='h-40 w-full rounded-lg object-cover'
      />
    )
  }
  if (out.kind === 'video') {
    return (
      <video
        src={out.url}
        controls
        className='h-40 w-full rounded-lg bg-black object-contain'
      />
    )
  }
  return <audio src={out.url} controls className='w-full' />
}

/**
 * User-Mode Unified Async Task Center (A12):
 * - Date-grouped stream (`Today`, `Yesterday`, `YYYY-MM-DD` via `toIntlLocale`)
 * - `当前模型 / 全部模型` scope toggle, prompt search, date/status/sort + dynamic category filters
 * - Multi-select -> Batch Download & Batch Delete
 * - Clear Failed / Clear All via `@/components/confirm-dialog`
 * - Automatic polling resume on reload for active (`queued|running`) tasks
 * - Cancel queued/running task, lossless `重新编辑`, `再次生成`, Save to Asset Library,
 *   `音视频处理` (`openMediaProcessor({ sourceOrigin: 'generation', ... })`),
 *   failure/refund status banner, and Image `Before -> After` comparison view
 */
export function TaskPanel(props: TaskPanelProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const [scope, setScope] = useState<'current' | 'all'>('current')
  const [search, setSearch] = useState('')
  const [dateRange, setDateRange] = useState<'all' | 'today' | '7d' | '30d'>(
    'all'
  )
  const [statusFilter, setStatusFilter] = useState<'all' | StudioTaskStatus>(
    'all'
  )
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest')

  const [aspectFilter, setAspectFilter] = useState('all')
  const [resolutionFilter, setResolutionFilter] = useState('all')
  const [refModeFilter, setRefModeFilter] = useState('all')
  const [webSearchFilter, setWebSearchFilter] = useState('all')
  const [modeFilter, setModeFilter] = useState('all')
  const [durationFilter, setDurationFilter] = useState('all')
  const [sampleRateFilter, setSampleRateFilter] = useState('all')
  const [bitrateFilter, setBitrateFilter] = useState('all')
  const [voiceGenderFilter, setVoiceGenderFilter] = useState('all')

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [clearConfirmScope, setClearConfirmScope] = useState<
    'failed' | 'all' | null
  >(null)

  const queryParams = useMemo<TaskListParams>(
    () => ({
      scope,
      model: scope === 'current' ? props.activeModelName : undefined,
      category: props.category,
      q: search.trim() || undefined,
      date_range: dateRange,
      status: statusFilter,
      sort,
      aspect_ratio: aspectFilter !== 'all' ? aspectFilter : undefined,
      resolution: resolutionFilter !== 'all' ? resolutionFilter : undefined,
      ref_mode: refModeFilter !== 'all' ? refModeFilter : undefined,
      web_search: webSearchFilter !== 'all' ? webSearchFilter : undefined,
      mode: modeFilter !== 'all' ? modeFilter : undefined,
      duration: durationFilter !== 'all' ? durationFilter : undefined,
      sample_rate: sampleRateFilter !== 'all' ? sampleRateFilter : undefined,
      bitrate: bitrateFilter !== 'all' ? bitrateFilter : undefined,
      voice_gender: voiceGenderFilter !== 'all' ? voiceGenderFilter : undefined,
    }),
    [
      scope,
      props.activeModelName,
      props.category,
      search,
      dateRange,
      statusFilter,
      sort,
      aspectFilter,
      resolutionFilter,
      refModeFilter,
      webSearchFilter,
      modeFilter,
      durationFilter,
      sampleRateFilter,
      bitrateFilter,
      voiceGenderFilter,
    ]
  )

  const tasksQuery = useQuery({
    queryKey: ['workspace', 'studios', 'tasks', queryParams],
    queryFn: ({ signal }) => listStudioTasks(queryParams, signal),
    refetchInterval: (q) => {
      const items = q.state.data?.items ?? []
      const hasActive = items.some(
        (item) => item.status === 'queued' || item.status === 'running'
      )
      return hasActive ? 4000 : false
    },
  })

  const tasks = useMemo(
    () => tasksQuery.data?.items ?? [],
    [tasksQuery.data?.items]
  )

  const groupedTasks = useMemo(() => {
    const groups: Array<{ label: string; items: StudioTaskItem[] }> = []
    const byKey = new Map<string, StudioTaskItem[]>()
    for (const item of tasks) {
      const key = getDateGroupKey(item.created_at, locale)
      let arr = byKey.get(key)
      if (!arr) {
        arr = []
        byKey.set(key, arr)
        let label = key
        if (key === '__today__') {
          label = t('workspace.tasks.groupToday')
        } else if (key === '__yesterday__') {
          label = t('workspace.tasks.groupYesterday')
        }
        groups.push({ label, items: arr })
      }
      arr.push(item)
    }
    return groups
  }, [tasks, locale, t])

  const invalidateTasks = () => {
    void queryClient.invalidateQueries({
      queryKey: ['workspace', 'studios', 'tasks'],
    })
  }

  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelStudioTask(id),
    onSuccess: () => {
      invalidateTasks()
      toast.success(t('workspace.tasks.cancelledToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const batchDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => batchDeleteStudioTasks(ids),
    onSuccess: (res) => {
      setSelectedIds([])
      invalidateTasks()
      toast.success(
        t('workspace.tasks.batchDeletedToast', {
          count: formatNumber(res.deleted, locale),
        })
      )
    },
    onError: (err) => handleServerError(err),
  })

  const clearMutation = useMutation({
    mutationFn: (clearScope: 'failed' | 'all') =>
      clearStudioTasks({
        scope: clearScope,
        category: props.category,
        model_name: scope === 'current' ? props.activeModelName : undefined,
      }),
    onSuccess: (res) => {
      setClearConfirmScope(null)
      setSelectedIds([])
      invalidateTasks()
      toast.success(
        t('workspace.tasks.clearedToast', {
          count: formatNumber(res.deleted, locale),
        })
      )
    },
    onError: (err) => handleServerError(err),
  })

  const saveAssetMutation = useMutation({
    mutationFn: (args: {
      taskId: string
      outputIndex: number
      name?: string
    }) =>
      saveTaskOutputToAssets(args.taskId, {
        output_index: args.outputIndex,
        name: args.name,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'assets'] })
      toast.success(t('workspace.tasks.savedToAssetsToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const allSelected =
    tasks.length > 0 && tasks.every((item) => selectedIds.includes(item.id))

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([])
    } else {
      setSelectedIds(tasks.map((item) => item.id))
    }
  }

  const handleBatchDownload = () => {
    const picked = tasks.filter((item) => selectedIds.includes(item.id))
    let count = 0
    for (const item of picked) {
      for (const out of item.outputs) {
        if (!out.url) continue
        const a = document.createElement('a')
        a.href = out.url
        a.download = out.title || `${item.model_name}-${item.id}`
        a.rel = 'noopener noreferrer'
        document.body.appendChild(a)
        a.click()
        a.remove()
        count++
      }
    }
    if (count > 0) {
      toast.success(
        t('workspace.tasks.batchDownloadToast', {
          count: formatNumber(count, locale),
        })
      )
    }
  }

  const renderTaskStream = () => {
    if (tasksQuery.isLoading) {
      return (
        <div className='text-muted-foreground flex items-center justify-center gap-2 py-8 text-xs'>
          <Loader2 className='size-4 animate-spin' aria-hidden='true' />
          <span>{t('workspace.tasks.loadingLabel')}</span>
        </div>
      )
    }
    if (groupedTasks.length === 0) {
      return (
        <EmptyState
          title={t('workspace.tasks.emptyTitle')}
          description={t('workspace.tasks.emptyDesc')}
        />
      )
    }
    return (
      <div className='space-y-4'>
        {groupedTasks.map((group) => (
          <div key={group.label} className='space-y-2'>
            <div className='text-muted-foreground text-[11px] font-semibold tracking-wide uppercase'>
              {group.label}
            </div>
            <div className='space-y-2.5'>
              {group.items.map((task) => {
                const isSelected = selectedIds.includes(task.id)
                const isActive =
                  task.status === 'queued' || task.status === 'running'
                const firstRefImage = task.reference_assets.find(
                  (r) =>
                    r.url && (r.kind === 'image' || task.category === 'image')
                )
                const showBeforeAfter =
                  task.category === 'image' &&
                  Boolean(firstRefImage?.url) &&
                  task.outputs.length > 0

                return (
                  <article
                    key={task.id}
                    data-testid={`studio-task-card-${task.id}`}
                    className={cn(
                      'border-border bg-card space-y-2.5 rounded-xl border p-3 text-xs transition-colors',
                      isSelected && 'border-sky-500 ring-1 ring-sky-500/30'
                    )}
                  >
                    <div className='flex flex-wrap items-start justify-between gap-2'>
                      <div className='flex min-w-0 items-start gap-2'>
                        <button
                          type='button'
                          aria-label={t('workspace.tasks.selectTaskAria')}
                          onClick={() => toggleSelect(task.id)}
                          className='text-muted-foreground hover:text-foreground mt-0.5'
                        >
                          {isSelected ? (
                            <CheckSquare
                              className='size-4 text-sky-500'
                              aria-hidden='true'
                            />
                          ) : (
                            <Square className='size-4' aria-hidden='true' />
                          )}
                        </button>
                        <div className='min-w-0 space-y-1'>
                          <div className='flex flex-wrap items-center gap-1.5'>
                            <Badge variant={statusBadgeVariant(task.status)}>
                              {t(`workspace.tasks.status.${task.status}`)}
                              {isActive && task.progress > 0
                                ? ` ${formatNumber(task.progress, locale)}%`
                                : ''}
                            </Badge>
                            <span className='text-foreground font-semibold'>
                              {task.model_name}
                            </span>
                            {task.smart_duration ? (
                              <Badge variant='outline' className='text-[10px]'>
                                {task.actual_duration_sec > 0
                                  ? t(
                                      'workspace.videoStudio.smartSettledBadge',
                                      {
                                        actual: formatNumber(
                                          task.actual_duration_sec,
                                          locale
                                        ),
                                        max: formatNumber(
                                          task.smart_duration_max_sec || 30,
                                          locale
                                        ),
                                      }
                                    )
                                  : t(
                                      'workspace.videoStudio.smartPendingBadge',
                                      {
                                        max: formatNumber(
                                          task.smart_duration_max_sec || 30,
                                          locale
                                        ),
                                      }
                                    )}
                              </Badge>
                            ) : null}
                          </div>
                          <p className='text-muted-foreground line-clamp-2 leading-relaxed'>
                            {task.prompt || t('workspace.tasks.noPromptLabel')}
                          </p>
                        </div>
                      </div>

                      <div className='flex flex-wrap items-center gap-1'>
                        {isActive ? (
                          <Button
                            type='button'
                            size='sm'
                            variant='outline'
                            disabled={cancelMutation.isPending}
                            onClick={() => cancelMutation.mutate(task.id)}
                            className='h-7 gap-1 px-2 text-[11px]'
                          >
                            <XCircle className='size-3.5' aria-hidden='true' />
                            <span>{t('workspace.tasks.cancelBtn')}</span>
                          </Button>
                        ) : null}
                        <Button
                          type='button'
                          size='sm'
                          variant='outline'
                          data-testid={`task-reedit-${task.id}`}
                          onClick={() => props.onReEdit(task)}
                          className='h-7 gap-1 px-2 text-[11px]'
                        >
                          <Edit3 className='size-3.5' aria-hidden='true' />
                          <span>{t('workspace.tasks.reEditBtn')}</span>
                        </Button>
                        <Button
                          type='button'
                          size='sm'
                          variant='outline'
                          data-testid={`task-regenerate-${task.id}`}
                          onClick={() => props.onRegenerate(task)}
                          className='h-7 gap-1 px-2 text-[11px]'
                        >
                          <RefreshCw className='size-3.5' aria-hidden='true' />
                          <span>{t('workspace.tasks.regenerateBtn')}</span>
                        </Button>
                      </div>
                    </div>

                    {task.status === 'failed' ||
                    task.refund_status !== 'none' ? (
                      <div
                        data-testid={`task-refund-banner-${task.id}`}
                        className={cn(
                          'flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-[11px]',
                          task.status === 'failed'
                            ? 'border-destructive/40 bg-destructive/10 text-destructive'
                            : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        )}
                      >
                        <div className='flex items-center gap-1.5'>
                          <AlertTriangle
                            className='size-3.5 shrink-0'
                            aria-hidden='true'
                          />
                          <span>
                            {task.upstream_error ||
                              t('workspace.tasks.refundSettledInfo')}
                          </span>
                        </div>
                        {task.refund_status !== 'none' ? (
                          <Badge variant='secondary' className='text-[10px]'>
                            {t(`workspace.tasks.refund.${task.refund_status}`)}
                            {task.refunded_quota > 0
                              ? ` (+${formatNumber(task.refunded_quota, locale)})`
                              : ''}
                          </Badge>
                        ) : null}
                      </div>
                    ) : null}

                    {showBeforeAfter && firstRefImage?.url ? (
                      <div
                        data-testid={`task-before-after-${task.id}`}
                        className='border-border/60 bg-muted/20 grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border p-2'
                      >
                        <div className='space-y-1'>
                          <span className='text-muted-foreground text-[10px] font-medium'>
                            {t('workspace.imageStudio.compareBefore')}
                          </span>
                          <img
                            src={firstRefImage.url}
                            alt={t('workspace.imageStudio.compareBefore')}
                            className='h-36 w-full rounded-lg object-cover'
                          />
                        </div>
                        <ArrowRight
                          className='text-muted-foreground size-4'
                          aria-hidden='true'
                        />
                        <div className='space-y-1'>
                          <span className='text-muted-foreground text-[10px] font-medium'>
                            {t('workspace.imageStudio.compareAfter')}
                          </span>
                          <img
                            src={task.outputs[0].url}
                            alt={t('workspace.imageStudio.compareAfter')}
                            className='h-36 w-full rounded-lg object-cover'
                          />
                        </div>
                      </div>
                    ) : null}

                    {task.outputs.length > 0 ? (
                      <div className='grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3'>
                        {task.outputs.map((out, idx) => (
                          <div
                            key={`${task.id}-${out.asset_id || out.url || out.title || out.kind}`}
                            className='border-border/70 bg-muted/20 flex flex-col gap-1.5 rounded-xl border p-2'
                          >
                            {renderOutputPreview(out, task.model_name)}

                            <div className='flex flex-wrap items-center justify-between gap-1'>
                              <Button
                                type='button'
                                size='sm'
                                variant='ghost'
                                onClick={() =>
                                  saveAssetMutation.mutate({
                                    taskId: task.id,
                                    outputIndex: idx,
                                    name: out.title,
                                  })
                                }
                                className='h-7 gap-1 px-2 text-[11px]'
                              >
                                <BookmarkPlus
                                  className='size-3.5'
                                  aria-hidden='true'
                                />
                                <span>
                                  {t('workspace.tasks.saveToAssetsBtn')}
                                </span>
                              </Button>

                              <Button
                                type='button'
                                size='sm'
                                variant='outline'
                                data-testid={`task-media-process-${task.id}-${idx}`}
                                onClick={() =>
                                  openMediaProcessor({
                                    sourceOrigin: 'generation',
                                    mediaType: out.kind,
                                    mediaUrl: out.url,
                                    assetId: out.asset_id,
                                    studioTaskId: task.id,
                                    outputIndex: idx,
                                    fileName:
                                      out.title ||
                                      `${task.model_name}-${idx + 1}`,
                                    mimeType: out.mime_type,
                                  })
                                }
                                className='h-7 gap-1 px-2 text-[11px]'
                              >
                                <SlidersHorizontal
                                  className='size-3.5'
                                  aria-hidden='true'
                                />
                                <span>
                                  {t('workspace.tasks.mediaProcessBtn')}
                                </span>
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </article>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <section
      data-testid='studio-task-panel'
      className='mowan-workspace-card flex flex-col gap-3 rounded-2xl border p-4 shadow-sm'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex flex-wrap items-center gap-1.5'>
          <button
            type='button'
            data-testid='task-scope-current'
            onClick={() => setScope('current')}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              scope === 'current'
                ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                : 'border-border text-muted-foreground hover:bg-accent'
            )}
          >
            {t('workspace.tasks.scopeCurrent')}
          </button>
          <button
            type='button'
            data-testid='task-scope-all'
            onClick={() => setScope('all')}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              scope === 'all'
                ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                : 'border-border text-muted-foreground hover:bg-accent'
            )}
          >
            {t('workspace.tasks.scopeAll')}
          </button>
        </div>

        <div className='flex flex-wrap items-center gap-1.5'>
          <div className='relative w-44 sm:w-56'>
            <Search
              className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
              aria-hidden='true'
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('workspace.tasks.searchPlaceholder')}
              className='h-8 pl-8 text-xs'
            />
          </div>

          <Button
            type='button'
            size='sm'
            variant='outline'
            data-testid='task-clear-failed-btn'
            onClick={() => setClearConfirmScope('failed')}
            className='h-8 text-xs'
          >
            {t('workspace.tasks.clearFailedBtn')}
          </Button>
          <Button
            type='button'
            size='sm'
            variant='outline'
            data-testid='task-clear-all-btn'
            onClick={() => setClearConfirmScope('all')}
            className='h-8 text-xs'
          >
            {t('workspace.tasks.clearAllBtn')}
          </Button>
        </div>
      </div>

      <div className='flex flex-wrap items-center gap-2 text-xs'>
        <select
          aria-label={t('workspace.tasks.filterDateAria')}
          value={dateRange}
          onChange={(e) =>
            setDateRange(e.target.value as 'all' | 'today' | '7d' | '30d')
          }
          className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
        >
          <option value='all'>{t('workspace.tasks.dateAll')}</option>
          <option value='today'>{t('workspace.tasks.dateToday')}</option>
          <option value='7d'>{t('workspace.tasks.date7d')}</option>
          <option value='30d'>{t('workspace.tasks.date30d')}</option>
        </select>

        <select
          aria-label={t('workspace.tasks.filterStatusAria')}
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'all' | StudioTaskStatus)
          }
          className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
        >
          <option value='all'>{t('workspace.tasks.statusAll')}</option>
          <option value='queued'>{t('workspace.tasks.status.queued')}</option>
          <option value='running'>{t('workspace.tasks.status.running')}</option>
          <option value='succeeded'>
            {t('workspace.tasks.status.succeeded')}
          </option>
          <option value='failed'>{t('workspace.tasks.status.failed')}</option>
          <option value='cancelled'>
            {t('workspace.tasks.status.cancelled')}
          </option>
        </select>

        <select
          aria-label={t('workspace.tasks.filterSortAria')}
          value={sort}
          onChange={(e) => setSort(e.target.value as 'newest' | 'oldest')}
          className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
        >
          <option value='newest'>{t('workspace.tasks.sortNewest')}</option>
          <option value='oldest'>{t('workspace.tasks.sortOldest')}</option>
        </select>

        {props.category === 'image' ? (
          <>
            <select
              data-testid='task-filter-image-ratio'
              aria-label={t('workspace.tasks.filterRatioAria')}
              value={aspectFilter}
              onChange={(e) => setAspectFilter(e.target.value)}
              className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
            >
              <option value='all'>{t('workspace.tasks.ratioAll')}</option>
              <option value='1:1'>1:1</option>
              <option value='16:9'>16:9</option>
              <option value='9:16'>9:16</option>
              <option value='4:3'>4:3</option>
              <option value='adaptive'>
                {t('workspace.imageStudio.adaptive')}
              </option>
            </select>
            <select
              data-testid='task-filter-image-res'
              aria-label={t('workspace.tasks.filterResAria')}
              value={resolutionFilter}
              onChange={(e) => setResolutionFilter(e.target.value)}
              className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
            >
              <option value='all'>{t('workspace.tasks.resAll')}</option>
              <option value='1K'>1K</option>
              <option value='2K'>2K</option>
              <option value='4K'>4K</option>
            </select>
            <select
              data-testid='task-filter-image-ref-mode'
              aria-label={t('workspace.tasks.filterRefModeAria')}
              value={refModeFilter}
              onChange={(e) => setRefModeFilter(e.target.value)}
              className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
            >
              <option value='all'>{t('workspace.tasks.refModeAll')}</option>
              <option value='reference'>
                {t('workspace.tasks.refModeWithRef')}
              </option>
              <option value='none'>{t('workspace.tasks.refModeNone')}</option>
            </select>
            <select
              data-testid='task-filter-image-web-search'
              aria-label={t('workspace.tasks.filterWebSearchAria')}
              value={webSearchFilter}
              onChange={(e) => setWebSearchFilter(e.target.value)}
              className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
            >
              <option value='all'>{t('workspace.tasks.webSearchAll')}</option>
              <option value='on'>{t('workspace.tasks.webSearchOn')}</option>
              <option value='off'>{t('workspace.tasks.webSearchOff')}</option>
            </select>
          </>
        ) : null}

        {props.category === 'video' ? (
          <>
            <select
              data-testid='task-filter-video-flow'
              aria-label={t('workspace.tasks.filterFlowAria')}
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
            >
              <option value='all'>{t('workspace.tasks.flowAll')}</option>
              <option value='text'>
                {t('workspace.videoStudio.flows.text')}
              </option>
              <option value='reference'>
                {t('workspace.videoStudio.flows.reference')}
              </option>
              <option value='first-last'>
                {t('workspace.videoStudio.flows.firstLast')}
              </option>
              <option value='edit'>
                {t('workspace.videoStudio.flows.edit')}
              </option>
              <option value='extend'>
                {t('workspace.videoStudio.flows.extend')}
              </option>
            </select>
            <select
              data-testid='task-filter-video-duration'
              aria-label={t('workspace.tasks.filterDurationAria')}
              value={durationFilter}
              onChange={(e) => setDurationFilter(e.target.value)}
              className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
            >
              <option value='all'>{t('workspace.tasks.durationAll')}</option>
              <option value='-1'>
                {t('workspace.videoStudio.smartDurationOption')}
              </option>
              <option value='5'>5s</option>
              <option value='10'>10s</option>
              <option value='15'>15s</option>
            </select>
            <select
              data-testid='task-filter-video-ref-mode'
              aria-label={t('workspace.tasks.filterRefModeAria')}
              value={refModeFilter}
              onChange={(e) => setRefModeFilter(e.target.value)}
              className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
            >
              <option value='all'>{t('workspace.tasks.refModeAll')}</option>
              <option value='reference'>
                {t('workspace.tasks.refModeWithRef')}
              </option>
              <option value='none'>{t('workspace.tasks.refModeNone')}</option>
            </select>
          </>
        ) : null}

        {props.category === 'audio' ? (
          <>
            <select
              data-testid='task-filter-audio-mode'
              aria-label={t('workspace.tasks.filterAudioModeAria')}
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
            >
              <option value='all'>{t('workspace.tasks.modeAll')}</option>
              <option value='song'>
                {t('workspace.audioStudio.modeSong')}
              </option>
              <option value='instrumental'>
                {t('workspace.audioStudio.modeInstrumental')}
              </option>
              <option value='tts'>{t('workspace.audioStudio.modeTTS')}</option>
            </select>
            <select
              data-testid='task-filter-audio-rate'
              aria-label={t('workspace.tasks.filterSampleRateAria')}
              value={sampleRateFilter}
              onChange={(e) => setSampleRateFilter(e.target.value)}
              className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
            >
              <option value='all'>{t('workspace.tasks.sampleRateAll')}</option>
              <option value='32000'>32 kHz</option>
              <option value='44100'>44.1 kHz</option>
              <option value='48000'>48 kHz</option>
            </select>
            <select
              data-testid='task-filter-audio-bitrate'
              aria-label={t('workspace.tasks.filterBitrateAria')}
              value={bitrateFilter}
              onChange={(e) => setBitrateFilter(e.target.value)}
              className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
            >
              <option value='all'>{t('workspace.tasks.bitrateAll')}</option>
              <option value='64000'>64 kbps</option>
              <option value='128000'>128 kbps</option>
              <option value='192000'>192 kbps</option>
              <option value='256000'>256 kbps</option>
            </select>
            <select
              data-testid='task-filter-audio-gender'
              aria-label={t('workspace.tasks.filterGenderAria')}
              value={voiceGenderFilter}
              onChange={(e) => setVoiceGenderFilter(e.target.value)}
              className='border-input bg-background h-8 rounded-lg border px-2 text-xs'
            >
              <option value='all'>
                {t('workspace.audioStudio.gender.all')}
              </option>
              <option value='female'>
                {t('workspace.audioStudio.gender.female')}
              </option>
              <option value='male'>
                {t('workspace.audioStudio.gender.male')}
              </option>
            </select>
          </>
        ) : null}

        {tasks.length > 0 ? (
          <div className='ml-auto flex items-center gap-1.5'>
            <Button
              type='button'
              size='sm'
              variant='ghost'
              onClick={handleToggleSelectAll}
              className='h-8 gap-1 px-2 text-xs'
            >
              {allSelected ? (
                <CheckSquare
                  className='size-3.5 text-sky-500'
                  aria-hidden='true'
                />
              ) : (
                <Square className='size-3.5' aria-hidden='true' />
              )}
              <span>{t('workspace.tasks.selectAll')}</span>
            </Button>
            {selectedIds.length > 0 ? (
              <>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  onClick={handleBatchDownload}
                  className='h-8 gap-1 text-xs'
                >
                  <Download className='size-3.5' aria-hidden='true' />
                  <span>
                    {t('workspace.tasks.batchDownload', {
                      count: formatNumber(selectedIds.length, locale),
                    })}
                  </span>
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='destructive'
                  disabled={batchDeleteMutation.isPending}
                  onClick={() => batchDeleteMutation.mutate(selectedIds)}
                  className='h-8 gap-1 text-xs'
                >
                  <Trash2 className='size-3.5' aria-hidden='true' />
                  <span>
                    {t('workspace.tasks.batchDelete', {
                      count: formatNumber(selectedIds.length, locale),
                    })}
                  </span>
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      {renderTaskStream()}

      <ConfirmDialog
        open={clearConfirmScope !== null}
        onOpenChange={(open) => {
          if (!open) setClearConfirmScope(null)
        }}
        destructive
        isLoading={clearMutation.isPending}
        title={
          clearConfirmScope === 'failed'
            ? t('workspace.tasks.clearFailedTitle')
            : t('workspace.tasks.clearAllTitle')
        }
        desc={
          clearConfirmScope === 'failed'
            ? t('workspace.tasks.clearFailedDesc')
            : t('workspace.tasks.clearAllDesc')
        }
        handleConfirm={() => {
          if (clearConfirmScope) {
            clearMutation.mutate(clearConfirmScope)
          }
        }}
      />
    </section>
  )
}
