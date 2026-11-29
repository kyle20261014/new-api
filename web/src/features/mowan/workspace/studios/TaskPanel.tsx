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
  CheckSquare,
  Download,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  Square,
  Trash2,
  XCircle,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { ModelAvatar, PrototypeDialog } from '../components/shared'
import type { WorkspaceModelItem } from '../types'
import {
  batchDeleteStudioTasks,
  cancelStudioTask,
  clearStudioTasks,
  listStudioTasks,
  saveTaskOutputToAssets,
} from './api'
import { StudioTaskCard } from './MediaTaskFeed'
import { VIDEO_FLOW_SPECS } from './studio-schemas'
import {
  getStudioTaskPollIntervalForView,
  mergeStudioTasksForView,
  upsertServerTaskInCache,
  useStudioOptimisticTasksStore,
} from './optimistic-tasks'
import {
  enqueueStudioTaskAction,
  formatTaskTimestamp,
  getTaskDateGroupKey,
} from './task-feed-utils'
import type {
  StudioCategory,
  StudioTaskItem,
  StudioTaskStatus,
  TaskListParams,
} from './types'

export interface TaskPanelProps {
  category: StudioCategory
  activeModelName: string
  /** When defined, renders as prototype floating modal (topbar `任务列表` button) with compact rows + detail modal. When undefined, renders inline. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  models?: WorkspaceModelItem[]
  privacyMode?: boolean
  onSelectModel?: (modelName: string) => void
  onReEdit?: (task: StudioTaskItem) => void
  onRegenerate?: (task: StudioTaskItem) => void
}

const DEFAULT_AUDIO_VERSIONS = [
  'music-2.5+',
  'music-2.5',
  'chirp-v4',
  'chirp-v3-5',
  'chirp-v3-0',
] as const

/**
 * User-Mode Unified Async Task Center (W-43 / A12):
 * - Floating modal mode (`open !== undefined`): compact `.task-table-row` rows + click to open Detail Dialog
 * - Inline mode (`open === undefined`): full `<StudioTaskCard>` list for embedded views & tests
 * - Native `<input type="date">` filter, all 12 Video flows + 4/5/8/10/15/20/30s + ratio/resolution/web_search,
 *   Audio `model_version` + 16/24/32/44.1/48 kHz filters
 * - Dedicated batch-delete `ConfirmDialog` and deterministic cross-model re-edit queue (zero 30ms setTimeout race)
 */
export function TaskPanel(props: TaskPanelProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const isDialogMode = props.open !== undefined
  const queryEnabled = isDialogMode ? Boolean(props.open) : true

  const [scope, setScope] = useState<'current' | 'all'>('current')
  const [search, setSearch] = useState('')
  const [selectedDate, setSelectedDate] = useState('')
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
  const [modelVersionFilter, setModelVersionFilter] = useState('all')

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false)
  const [clearConfirmScope, setClearConfirmScope] = useState<
    'failed' | 'all' | null
  >(null)
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null)

  const queryParams = useMemo<TaskListParams>(
    () => ({
      scope,
      model: scope === 'current' ? props.activeModelName : undefined,
      category: props.category,
      q: search.trim() || undefined,
      date: selectedDate || undefined,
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
      model_version:
        modelVersionFilter !== 'all' ? modelVersionFilter : undefined,
    }),
    [
      scope,
      props.activeModelName,
      props.category,
      search,
      selectedDate,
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
      modelVersionFilter,
    ]
  )

  const optimisticEntries = useStudioOptimisticTasksStore((s) => s.entries)
  const recentlyReconciled = useStudioOptimisticTasksStore(
    (s) => s.recentlyReconciled
  )
  const localKeyByServerId = useStudioOptimisticTasksStore(
    (s) => s.localKeyByServerId
  )
  const removeOptimistic = useStudioOptimisticTasksStore(
    (s) => s.removeOptimistic
  )
  const acknowledgeServerTasks = useStudioOptimisticTasksStore(
    (s) => s.acknowledgeServerTasks
  )
  const forgetServerTasks = useStudioOptimisticTasksStore(
    (s) => s.forgetServerTasks
  )
  const clearOptimisticScope = useStudioOptimisticTasksStore(
    (s) => s.clearScope
  )

  const tasksQuery = useQuery({
    queryKey: ['workspace', 'studios', 'tasks', queryParams],
    queryFn: ({ signal }) => listStudioTasks(queryParams, signal),
    enabled: queryEnabled,
    refetchInterval: (q) => {
      if (!queryEnabled) return false
      return getStudioTaskPollIntervalForView(q.state.data?.items ?? [], {
        category: props.category,
        scope,
        modelName: scope === 'current' ? props.activeModelName : undefined,
      })
    },
  })

  const serverItems = useMemo(
    () => tasksQuery.data?.items ?? [],
    [tasksQuery.data?.items]
  )

  useEffect(() => {
    if (serverItems.length > 0) {
      acknowledgeServerTasks(serverItems.map((item) => item.id))
    }
  }, [serverItems, acknowledgeServerTasks])

  const mergedTasks = useMemo(
    () =>
      mergeStudioTasksForView({
        serverTasks: serverItems,
        entries: optimisticEntries,
        recentlyReconciled,
        localKeyByServerId,
        category: props.category,
        scope,
        modelName: scope === 'current' ? props.activeModelName : undefined,
        statusFilter,
        search,
        sort,
      }),
    [
      serverItems,
      optimisticEntries,
      recentlyReconciled,
      localKeyByServerId,
      props.category,
      scope,
      props.activeModelName,
      statusFilter,
      search,
      sort,
    ]
  )

  const optimisticEntryByKey = useMemo(() => {
    const map = new Map<string, (typeof optimisticEntries)[number]>()
    for (const entry of optimisticEntries) {
      map.set(entry.localKey, entry)
    }
    return map
  }, [optimisticEntries])

  // Client-side guard for audio model_version in case backend ignores extra param
  const tasks = useMemo(() => {
    if (props.category !== 'audio' || modelVersionFilter === 'all') {
      return mergedTasks
    }
    return mergedTasks.filter((item) => {
      const ver = String(item.params?.version ?? '')
      return ver.toLowerCase() === modelVersionFilter.toLowerCase()
    })
  }, [mergedTasks, props.category, modelVersionFilter])

  const audioVersionOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_AUDIO_VERSIONS)
    for (const item of serverItems) {
      const ver = String(item.params?.version ?? '').trim()
      if (ver) set.add(ver)
    }
    return [...set]
  }, [serverItems])

  const modelDisplayMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const m of props.models ?? []) {
      map.set(m.model_name, m.display_name)
    }
    return map
  }, [props.models])

  const resolveModelDisplayName = (modelName: string): string =>
    modelDisplayMap.get(modelName) ?? modelName

  const detailTask = useMemo(
    () =>
      detailTaskId
        ? (tasks.find((item) => item.id === detailTaskId) ?? null)
        : null,
    [detailTaskId, tasks]
  )

  const groupedTasks = useMemo(() => {
    const groups: Array<{ label: string; items: StudioTaskItem[] }> = []
    const byKey = new Map<string, StudioTaskItem[]>()
    for (const item of tasks) {
      const key = getTaskDateGroupKey(item.created_at, locale)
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
    onSuccess: (cancelled) => {
      forgetServerTasks([cancelled.id])
      upsertServerTaskInCache(cancelled, queryClient)
      invalidateTasks()
      toast.success(t('workspace.tasks.cancelledToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const batchDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => batchDeleteStudioTasks(ids),
    onSuccess: (res, ids) => {
      forgetServerTasks(ids)
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)))
      setConfirmBatchDelete(false)
      if (detailTaskId && ids.includes(detailTaskId)) {
        setDetailTaskId(null)
      }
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
    onSuccess: (res, clearScope) => {
      clearOptimisticScope(
        clearScope,
        props.category,
        scope === 'current' ? props.activeModelName : undefined
      )
      setClearConfirmScope(null)
      setSelectedIds([])
      setDetailTaskId(null)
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

  const selectableTasks = useMemo(
    () => tasks.filter((item) => !item._optimistic),
    [tasks]
  )

  const allSelected =
    selectableTasks.length > 0 &&
    selectableTasks.every((item) => selectedIds.includes(item.id))

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([])
    } else {
      setSelectedIds(selectableTasks.map((item) => item.id))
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

  const resetFilters = () => {
    setSearch('')
    setSelectedDate('')
    setStatusFilter('all')
    setSort('newest')
    setAspectFilter('all')
    setResolutionFilter('all')
    setRefModeFilter('all')
    setWebSearchFilter('all')
    setModeFilter('all')
    setDurationFilter('all')
    setSampleRateFilter('all')
    setBitrateFilter('all')
    setVoiceGenderFilter('all')
    setModelVersionFilter('all')
  }

  // W-43: Deterministic state queue replaces fragile 30ms setTimeout race
  const handleReEditAction = (task: StudioTaskItem) => {
    setDetailTaskId(null)
    if (props.onReEdit) {
      props.onReEdit(task)
      return
    }
    if (task.model_name && task.model_name !== props.activeModelName) {
      props.onSelectModel?.(task.model_name)
    }
    props.onOpenChange?.(false)
    enqueueStudioTaskAction({
      action: 'reedit',
      category: task.category,
      task,
      targetModelName: task.model_name || undefined,
    })
  }

  const handleRegenerateAction = (task: StudioTaskItem) => {
    setDetailTaskId(null)
    if (props.onRegenerate) {
      props.onRegenerate(task)
      return
    }
    if (task.model_name && task.model_name !== props.activeModelName) {
      props.onSelectModel?.(task.model_name)
    }
    props.onOpenChange?.(false)
    enqueueStudioTaskAction({
      action: 'regenerate',
      category: task.category,
      task,
      targetModelName: task.model_name || undefined,
    })
  }

  const currentModelDisplay = resolveModelDisplayName(props.activeModelName)

  const renderCompactFloatingRow = (task: StudioTaskItem) => {
    const isActive = task.status === 'queued' || task.status === 'running'
    const firstOut = task.outputs[0]
    const friendlyName = resolveModelDisplayName(task.model_name)

    let thumb = (
      <ModelAvatar
        displayName={friendlyName}
        modelName={task.model_name}
        size='small'
      />
    )
    if (firstOut?.kind === 'image' && firstOut.url) {
      thumb = <img src={firstOut.url} alt='' loading='lazy' />
    } else if (firstOut?.kind === 'video' && firstOut.url) {
      thumb = <video src={firstOut.url} muted preload='metadata' />
    }

    return (
      <div
        key={task.id}
        data-testid={`task-compact-row-${task.id}`}
        className='task-table-row'
        role='button'
        tabIndex={0}
        onClick={() => setDetailTaskId(task.id)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            setDetailTaskId(task.id)
          }
        }}
      >
        <input
          type='checkbox'
          checked={selectedIds.includes(task.id)}
          aria-label={t('workspace.tasks.selectTaskAria')}
          onClick={(e) => e.stopPropagation()}
          onChange={() => toggleSelect(task.id)}
        />
        <div className='task-thumb'>{thumb}</div>
        <div className='min-w-0 grow'>
          <div className='task-row-title truncate'>
            {task.prompt || friendlyName}
          </div>
          <div className='task-row-meta truncate'>
            {friendlyName} · {formatTaskTimestamp(task.created_at, locale)}
            {task.reference_assets.length > 0
              ? ` · ${t('workspace.tasks.refCountBadge', {
                  count: formatNumber(task.reference_assets.length, locale),
                  defaultValue: 'Refs {{count}}',
                })}`
              : ''}
          </div>
        </div>
        <span className='task-status shrink-0' data-status={task.status}>
          {t(`workspace.tasks.status.${task.status}`)}
          {isActive && task.progress > 0
            ? ` ${formatNumber(task.progress, locale)}%`
            : ''}
        </span>
        <div
          className='task-row-actions'
          onClick={(event) => event.stopPropagation()}
        >
          {isActive ? (
            <button
              type='button'
              className='icon-button'
              disabled={cancelMutation.isPending}
              aria-label={t('workspace.tasks.cancelBtn')}
              title={t('workspace.tasks.cancelBtn')}
              onClick={() => cancelMutation.mutate(task.id)}
            >
              <XCircle size={13} aria-hidden='true' />
            </button>
          ) : (
            <>
              <button
                type='button'
                className='icon-button'
                data-testid={`task-reedit-${task.id}`}
                aria-label={t('workspace.tasks.reEditBtn')}
                title={t('workspace.tasks.reEditBtn')}
                onClick={() => handleReEditAction(task)}
              >
                <Pencil size={13} aria-hidden='true' />
              </button>
              <button
                type='button'
                className='icon-button'
                data-testid={`task-regenerate-${task.id}`}
                aria-label={t('workspace.tasks.regenerateBtn')}
                title={t('workspace.tasks.regenerateBtn')}
                onClick={() => handleRegenerateAction(task)}
              >
                <RotateCcw size={13} aria-hidden='true' />
              </button>
            </>
          )}
          {firstOut?.url ? (
            <button
              type='button'
              className='icon-button'
              aria-label={t('workspace.common.download')}
              title={t('workspace.common.download')}
              onClick={() => {
                const a = document.createElement('a')
                a.href = firstOut.url
                a.download = firstOut.title || `${task.model_name}-${task.id}`
                a.rel = 'noopener noreferrer'
                document.body.appendChild(a)
                a.click()
                a.remove()
              }}
            >
              <Download size={13} aria-hidden='true' />
            </button>
          ) : null}
          <button
            type='button'
            className='icon-button'
            disabled={batchDeleteMutation.isPending}
            aria-label={t('workspace.common.delete')}
            title={t('workspace.common.delete')}
            onClick={() => batchDeleteMutation.mutate([task.id])}
          >
            <Trash2 size={13} aria-hidden='true' />
          </button>
        </div>
      </div>
    )
  }

  const renderTaskStream = () => {
    if (tasksQuery.isLoading) {
      return (
        <div className='empty-block'>
          <Loader2 className='size-4 animate-spin' aria-hidden='true' />
          <div className='empty-title'>{t('workspace.tasks.loadingLabel')}</div>
        </div>
      )
    }
    if (groupedTasks.length === 0) {
      return (
        <div className='empty-block'>
          <div className='empty-title'>{t('workspace.tasks.emptyTitle')}</div>
          <p className='mowan-workspace-muted text-xs'>
            {t('workspace.tasks.emptyDesc')}
          </p>
        </div>
      )
    }

    // Floating narrow panel uses compact rows + click-for-detail modal (W-43)
    if (isDialogMode) {
      return (
        <div className='space-y-2'>
          {groupedTasks.map((group) => (
            <div key={group.label} className='task-group'>
              <div className='date-separator'>
                <span>{group.label}</span>
              </div>
              {group.items.map(renderCompactFloatingRow)}
            </div>
          ))}
        </div>
      )
    }

    return (
      <div className='space-y-3'>
        {groupedTasks.map((group) => (
          <div key={group.label} className='task-group'>
            <div className='date-separator'>
              <span>{group.label}</span>
            </div>
            {group.items.map((task) => {
              const optEntry = task._optimistic
                ? optimisticEntryByKey.get(task.local_key ?? task.id)
                : undefined
              return (
                <StudioTaskCard
                  key={localKeyByServerId[task.id] ?? task.local_key ?? task.id}
                  task={task}
                  modelDisplayName={resolveModelDisplayName(task.model_name)}
                  selected={selectedIds.includes(task.id)}
                  locale={locale}
                  isCancelling={cancelMutation.isPending}
                  isSavingAsset={saveAssetMutation.isPending}
                  isDeleting={batchDeleteMutation.isPending}
                  onToggleSelect={() => toggleSelect(task.id)}
                  onCancel={() => cancelMutation.mutate(task.id)}
                  onReEdit={() => handleReEditAction(task)}
                  onRegenerate={() => handleRegenerateAction(task)}
                  onSaveAsset={(idx, name) =>
                    saveAssetMutation.mutate({
                      taskId: task.id,
                      outputIndex: idx,
                      name,
                    })
                  }
                  onDelete={() => batchDeleteMutation.mutate([task.id])}
                  onRetryOptimistic={optEntry?.onRetry}
                  onRestoreOptimistic={optEntry?.onRestore}
                  onDismissOptimistic={
                    optEntry
                      ? () => removeOptimistic(optEntry.localKey)
                      : undefined
                  }
                />
              )
            })}
          </div>
        ))}
      </div>
    )
  }

  const panelBody = (
    <section data-testid='studio-task-panel' className='task-source-panel'>
      <label className='task-panel-search'>
        <Search size={12} aria-hidden='true' />
        <input
          className='task-search-input'
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('workspace.tasks.searchPlaceholder')}
          aria-label={t('workspace.tasks.searchPlaceholder')}
        />
      </label>

      <div className='task-scope' role='group'>
        <button
          type='button'
          className='task-scope-button'
          data-testid='task-scope-current'
          aria-pressed={scope === 'current'}
          onClick={() => setScope('current')}
        >
          {t('workspace.tasks.scopeCurrent')}
        </button>
        <button
          type='button'
          className='task-scope-button'
          data-testid='task-scope-all'
          aria-pressed={scope === 'all'}
          onClick={() => setScope('all')}
        >
          {t('workspace.tasks.scopeAll')}
        </button>
      </div>

      <div className='task-source-filters'>
        {/* W-43: Native date picker */}
        <input
          type='date'
          data-testid='task-filter-date'
          aria-label={t('workspace.tasks.filterDateAria')}
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          className='task-filter-control task-filter-date'
        />

        <select
          aria-label={t('workspace.tasks.filterStatusAria')}
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'all' | StudioTaskStatus)
          }
          className='task-filter-control task-filter-select'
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

        {props.category === 'image' ? (
          <>
            <select
              data-testid='task-filter-image-ratio'
              aria-label={t('workspace.tasks.filterRatioAria')}
              value={aspectFilter}
              onChange={(e) => setAspectFilter(e.target.value)}
              className='task-filter-control task-filter-select'
            >
              <option value='all'>{t('workspace.tasks.ratioAll')}</option>
              <option value='1:1'>1:1</option>
              <option value='16:9'>16:9</option>
              <option value='9:16'>9:16</option>
              <option value='4:3'>4:3</option>
              <option value='3:4'>3:4</option>
              <option value='21:9'>21:9</option>
              <option value='adaptive'>
                {t('workspace.imageStudio.adaptive')}
              </option>
            </select>
            <select
              data-testid='task-filter-image-res'
              aria-label={t('workspace.tasks.filterResAria')}
              value={resolutionFilter}
              onChange={(e) => setResolutionFilter(e.target.value)}
              className='task-filter-control task-filter-select'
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
              className='task-filter-control task-filter-select'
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
              className='task-filter-control task-filter-select'
            >
              <option value='all'>{t('workspace.tasks.webSearchAll')}</option>
              <option value='on'>{t('workspace.tasks.webSearchOn')}</option>
              <option value='off'>{t('workspace.tasks.webSearchOff')}</option>
            </select>
          </>
        ) : null}

        {/* W-43: All 12 Video flows, 4/5/8/10/15/20/30s durations, ratio, resolution & web_search */}
        {props.category === 'video' ? (
          <>
            <select
              data-testid='task-filter-video-flow'
              aria-label={t('workspace.tasks.filterFlowAria')}
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className='task-filter-control task-filter-select'
            >
              <option value='all'>{t('workspace.tasks.flowAll')}</option>
              {VIDEO_FLOW_SPECS.map((spec) => (
                <option key={spec.id} value={spec.id}>
                  {t(spec.labelKey)}
                </option>
              ))}
            </select>
            <select
              data-testid='task-filter-video-duration'
              aria-label={t('workspace.tasks.filterDurationAria')}
              value={durationFilter}
              onChange={(e) => setDurationFilter(e.target.value)}
              className='task-filter-control task-filter-select'
            >
              <option value='all'>{t('workspace.tasks.durationAll')}</option>
              <option value='-1'>
                {t('workspace.videoStudio.smartDurationOption')}
              </option>
              {[4, 5, 8, 10, 15, 20, 30].map((d) => (
                <option key={d} value={String(d)}>
                  {d}s
                </option>
              ))}
            </select>
            <select
              data-testid='task-filter-video-ratio'
              aria-label={t('workspace.tasks.filterRatioAria')}
              value={aspectFilter}
              onChange={(e) => setAspectFilter(e.target.value)}
              className='task-filter-control task-filter-select'
            >
              <option value='all'>{t('workspace.tasks.ratioAll')}</option>
              {['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'].map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              data-testid='task-filter-video-res'
              aria-label={t('workspace.tasks.filterResAria')}
              value={resolutionFilter}
              onChange={(e) => setResolutionFilter(e.target.value)}
              className='task-filter-control task-filter-select'
            >
              <option value='all'>{t('workspace.tasks.resAll')}</option>
              <option value='720p'>720p</option>
              <option value='1080p'>1080p</option>
              <option value='4K'>4K</option>
            </select>
            <select
              data-testid='task-filter-video-ref-mode'
              aria-label={t('workspace.tasks.filterRefModeAria')}
              value={refModeFilter}
              onChange={(e) => setRefModeFilter(e.target.value)}
              className='task-filter-control task-filter-select'
            >
              <option value='all'>{t('workspace.tasks.refModeAll')}</option>
              <option value='reference'>
                {t('workspace.tasks.refModeWithRef')}
              </option>
              <option value='none'>{t('workspace.tasks.refModeNone')}</option>
            </select>
            <select
              data-testid='task-filter-video-web-search'
              aria-label={t('workspace.tasks.filterWebSearchAria')}
              value={webSearchFilter}
              onChange={(e) => setWebSearchFilter(e.target.value)}
              className='task-filter-control task-filter-select'
            >
              <option value='all'>{t('workspace.tasks.webSearchAll')}</option>
              <option value='on'>{t('workspace.tasks.webSearchOn')}</option>
              <option value='off'>{t('workspace.tasks.webSearchOff')}</option>
            </select>
          </>
        ) : null}

        {/* W-43: Audio model_version + 16/24/32/44.1/48 kHz filters */}
        {props.category === 'audio' ? (
          <>
            <select
              data-testid='task-filter-audio-mode'
              aria-label={t('workspace.tasks.filterAudioModeAria')}
              value={modeFilter}
              onChange={(e) => setModeFilter(e.target.value)}
              className='task-filter-control task-filter-select'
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
              data-testid='task-filter-audio-version'
              aria-label={t('workspace.tasks.filterModelVersionAria', {
                defaultValue: 'Filter by model version',
              })}
              value={modelVersionFilter}
              onChange={(e) => setModelVersionFilter(e.target.value)}
              className='task-filter-control task-filter-select'
            >
              <option value='all'>
                {t('workspace.tasks.modelVersionAll', {
                  defaultValue: 'All Versions',
                })}
              </option>
              {audioVersionOptions.map((ver) => (
                <option key={ver} value={ver}>
                  {ver}
                </option>
              ))}
            </select>
            <select
              data-testid='task-filter-audio-rate'
              aria-label={t('workspace.tasks.filterSampleRateAria')}
              value={sampleRateFilter}
              onChange={(e) => setSampleRateFilter(e.target.value)}
              className='task-filter-control task-filter-select'
            >
              <option value='all'>{t('workspace.tasks.sampleRateAll')}</option>
              <option value='16000'>16 kHz</option>
              <option value='24000'>24 kHz</option>
              <option value='32000'>32 kHz</option>
              <option value='44100'>44.1 kHz</option>
              <option value='48000'>48 kHz</option>
            </select>
            <select
              data-testid='task-filter-audio-bitrate'
              aria-label={t('workspace.tasks.filterBitrateAria')}
              value={bitrateFilter}
              onChange={(e) => setBitrateFilter(e.target.value)}
              className='task-filter-control task-filter-select'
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
              className='task-filter-control task-filter-select'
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

        <button
          type='button'
          className='task-filter-control task-filter-reset'
          onClick={resetFilters}
        >
          <RotateCcw size={12} aria-hidden='true' />
          <span>{t('workspace.common.reset')}</span>
        </button>
      </div>

      <div className='task-source-meta'>
        <span className='task-source-model'>
          {scope === 'current'
            ? currentModelDisplay
            : t('workspace.tasks.scopeAll')}
        </span>
        <span className='task-source-count'>
          {formatNumber(tasks.length, locale)}
        </span>

        {tasks.length > 0 ? (
          <button
            type='button'
            className='mini-button'
            onClick={handleToggleSelectAll}
          >
            {allSelected ? (
              <CheckSquare size={12} aria-hidden='true' />
            ) : (
              <Square size={12} aria-hidden='true' />
            )}
            <span>{t('workspace.tasks.selectAll')}</span>
          </button>
        ) : null}

        {selectedIds.length > 0 ? (
          <>
            <button
              type='button'
              className='mini-button'
              onClick={handleBatchDownload}
            >
              <Download size={12} aria-hidden='true' />
              <span>
                {t('workspace.tasks.batchDownload', {
                  count: formatNumber(selectedIds.length, locale),
                })}
              </span>
            </button>
            <button
              type='button'
              data-testid='task-panel-batch-delete-btn'
              className='mini-button'
              data-tone='danger'
              disabled={batchDeleteMutation.isPending}
              onClick={() => setConfirmBatchDelete(true)}
            >
              <Trash2 size={12} aria-hidden='true' />
              <span>
                {t('workspace.tasks.batchDelete', {
                  count: formatNumber(selectedIds.length, locale),
                })}
              </span>
            </button>
          </>
        ) : null}

        <div className='task-source-actions'>
          <select
            className='task-sort-select'
            aria-label={t('workspace.tasks.filterSortAria')}
            value={sort}
            onChange={(e) => setSort(e.target.value as 'newest' | 'oldest')}
          >
            <option value='newest'>{t('workspace.tasks.sortNewest')}</option>
            <option value='oldest'>{t('workspace.tasks.sortOldest')}</option>
          </select>
          <button
            type='button'
            className='task-meta-button'
            data-testid='task-clear-failed-btn'
            aria-label={t('workspace.tasks.clearFailedBtn')}
            title={t('workspace.tasks.clearFailedBtn')}
            onClick={() => setClearConfirmScope('failed')}
          >
            <XCircle size={13} aria-hidden='true' />
          </button>
          <button
            type='button'
            className='task-meta-button task-meta-danger'
            data-testid='task-clear-all-btn'
            aria-label={t('workspace.tasks.clearAllBtn')}
            title={t('workspace.tasks.clearAllBtn')}
            onClick={() => setClearConfirmScope('all')}
          >
            <Trash2 size={13} aria-hidden='true' />
          </button>
        </div>
      </div>

      <div className='task-table'>{renderTaskStream()}</div>

      {/* W-43: Independent batch delete ConfirmDialog */}
      <ConfirmDialog
        open={confirmBatchDelete}
        onOpenChange={setConfirmBatchDelete}
        destructive
        isLoading={batchDeleteMutation.isPending}
        title={t('workspace.tasks.batchDelete', {
          count: formatNumber(selectedIds.length, locale),
        })}
        desc={t('workspace.tasks.batchDeleteDesc', {
          count: formatNumber(selectedIds.length, locale),
          defaultValue:
            'Permanently delete the {{count}} selected task(s)? Assets already saved to your library will not be affected.',
        })}
        handleConfirm={() => {
          if (selectedIds.length > 0) {
            batchDeleteMutation.mutate(selectedIds)
          }
        }}
      />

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

      {/* W-43: Nested Task Detail Dialog when clicking a compact row in floating TaskPanel */}
      <PrototypeDialog
        open={detailTask !== null}
        onOpenChange={(open) => {
          if (!open) setDetailTaskId(null)
        }}
        title={
          detailTask
            ? resolveModelDisplayName(detailTask.model_name)
            : t('workspace.studios.taskListTitle')
        }
        description={
          detailTask ? formatTaskTimestamp(detailTask.created_at, locale) : ''
        }
        contentClassName='ws-nested-dialog sm:max-w-3xl'
      >
        {detailTask ? (
          <StudioTaskCard
            task={detailTask}
            modelDisplayName={resolveModelDisplayName(detailTask.model_name)}
            selected={selectedIds.includes(detailTask.id)}
            locale={locale}
            isCancelling={cancelMutation.isPending}
            isSavingAsset={saveAssetMutation.isPending}
            isDeleting={batchDeleteMutation.isPending}
            onToggleSelect={() => toggleSelect(detailTask.id)}
            onCancel={() => cancelMutation.mutate(detailTask.id)}
            onReEdit={() => handleReEditAction(detailTask)}
            onRegenerate={() => handleRegenerateAction(detailTask)}
            onSaveAsset={(idx, name) =>
              saveAssetMutation.mutate({
                taskId: detailTask.id,
                outputIndex: idx,
                name,
              })
            }
            onDelete={() => batchDeleteMutation.mutate([detailTask.id])}
          />
        ) : null}
      </PrototypeDialog>
    </section>
  )

  if (isDialogMode) {
    return (
      <PrototypeDialog
        open={Boolean(props.open)}
        onOpenChange={(next) => props.onOpenChange?.(next)}
        title={t('workspace.studios.taskListTitle')}
        contentClassName='task-panel-floating'
        headerClassName='task-panel-head'
        titleClassName='task-panel-title'
        bodyClassName='task-panel-body'
      >
        {panelBody}
      </PrototypeDialog>
    )
  }

  return panelBody
}
