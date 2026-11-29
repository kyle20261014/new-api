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
  BookmarkPlus,
  ChevronDown,
  Download,
  Pencil,
  RotateCcw,
  Shuffle,
  Trash2,
  Wand2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { ModelAvatar, PrototypeDialog } from '../components/shared'
import { openMediaProcessor } from '../media-tools'
import type { WorkspaceModelItem } from '../types'
import {
  batchDeleteStudioTasks,
  cancelStudioTask,
  listStudioTasks,
  saveTaskOutputToAssets,
} from './api'
import {
  getStudioTaskPollIntervalForView,
  mergeStudioTasksForView,
  upsertServerTaskInCache,
  useStudioOptimisticTasksStore,
} from './optimistic-tasks'
import {
  clearPendingStudioTaskAction,
  consumePendingStudioTaskAction,
  formatTaskTimestamp,
  getTaskDateGroupKey,
  STUDIO_TASK_ACTION_EVENT,
  type StudioTaskActionDetail,
} from './task-feed-utils'
import type { StudioCategory, StudioTaskItem, StudioTaskOutput } from './types'

function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener noreferrer'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function renderTaskOutputElement(
  out: StudioTaskOutput,
  fallbackAlt: string,
  onPreviewImage?: (url: string, title: string) => void
) {
  if (out.kind === 'image') {
    const label = out.title || fallbackAlt
    if (onPreviewImage && out.url) {
      return (
        <button
          type='button'
          className='block cursor-zoom-in border-0 bg-transparent p-0'
          aria-label={label}
          onClick={() => onPreviewImage(out.url, label)}
        >
          <img src={out.url} alt={label} loading='lazy' />
        </button>
      )
    }
    return <img src={out.url} alt={label} loading='lazy' />
  }
  if (out.kind === 'video') {
    return <video src={out.url} controls preload='metadata' />
  }
  return <audio src={out.url} controls preload='metadata' />
}

function extractTaskParamChips(
  task: StudioTaskItem
): Array<{ key: string; text: string }> {
  const p = task.params ?? {}
  const chips: Array<{ key: string; text: string }> = []
  const priorityMap: Record<StudioCategory, string[]> = {
    image: ['aspect_ratio', 'ratio', 'resolution', 'quality', 'output_format'],
    video: ['flow', 'mode', 'duration', 'aspect_ratio', 'resolution'],
    audio: ['mode', 'version', 'sample_rate', 'bitrate', 'output_format'],
  }
  for (const key of priorityMap[task.category]) {
    const val = p[key]
    if (val === undefined || val === null || val === '') continue
    if (key === 'duration') {
      const n = Number(val)
      if (n === -1) continue
      chips.push({ key, text: `${n}s` })
      continue
    }
    if (key === 'sample_rate') {
      const n = Number(val)
      if (n > 0) chips.push({ key, text: `${n / 1000} kHz` })
      continue
    }
    if (key === 'bitrate') {
      const n = Number(val)
      if (n > 0) chips.push({ key, text: `${Math.round(n / 1000)} kbps` })
      continue
    }
    chips.push({ key, text: String(val) })
  }
  return chips.slice(0, 5)
}

export interface StudioTaskCardProps {
  task: StudioTaskItem
  modelDisplayName?: string
  selected: boolean
  locale?: string
  isCancelling: boolean
  isSavingAsset: boolean
  isDeleting: boolean
  onToggleSelect: () => void
  onCancel: () => void
  onReEdit: () => void
  onRegenerate: () => void
  onRemix?: () => void
  onSaveAsset: (outputIndex: number, name?: string) => void
  onDelete: () => void
  onPreviewImage?: (url: string, title: string) => void
  onRetryOptimistic?: () => void
  onRestoreOptimistic?: () => void
  onDismissOptimistic?: () => void
}

export function StudioTaskCard(props: StudioTaskCardProps) {
  const { t } = useTranslation()
  const { task, locale } = props
  const isOptimistic = Boolean(task._optimistic)
  const isSubmitting = Boolean(task._submitting)
  const isActive = task.status === 'queued' || task.status === 'running'
  const friendlyModelName = props.modelDisplayName || task.model_name
  const firstRefImage = task.reference_assets.find(
    (r) => r.url && (r.kind === 'image' || task.category === 'image')
  )
  const showBeforeAfter =
    task.category === 'image' &&
    Boolean(firstRefImage?.url) &&
    task.outputs.length > 0
  const paramChips = extractTaskParamChips(task)

  return (
    <article
      data-testid={`studio-task-card-${task.id}`}
      className='media-task'
    >
      <header className='media-task-head'>
        <input
          type='checkbox'
          checked={props.selected}
          disabled={isOptimistic}
          onChange={props.onToggleSelect}
          aria-label={t('workspace.tasks.selectTaskAria')}
        />
        <ModelAvatar
          displayName={friendlyModelName}
          modelName={task.model_name}
          size='small'
        />
        <div className='grow'>
          <div className='media-task-name'>{friendlyModelName}</div>
          <div className='media-task-time'>
            {formatTaskTimestamp(task.created_at, locale)}
          </div>
        </div>
        {task.smart_duration ? (
          <span className='setting-chip'>
            {task.actual_duration_sec > 0
              ? t('workspace.videoStudio.smartSettledBadge', {
                  actual: formatNumber(task.actual_duration_sec, locale),
                  max: formatNumber(task.smart_duration_max_sec || 30, locale),
                })
              : t('workspace.videoStudio.smartPendingBadge', {
                  max: formatNumber(task.smart_duration_max_sec || 30, locale),
                })}
          </span>
        ) : null}
        <span className='task-status' data-status={task.status}>
          {t(`workspace.tasks.status.${task.status}`)}
          {isActive && task.progress > 0
            ? ` ${formatNumber(task.progress, locale)}%`
            : ''}
        </span>
      </header>

      <p className='media-task-prompt'>
        {task.prompt || t('workspace.tasks.noPromptLabel')}
      </p>

      {paramChips.length > 0 || task.reference_assets.length > 0 ? (
        <div className='media-task-params'>
          {paramChips.map((chip) => (
            <span key={chip.key} className='setting-chip'>
              {chip.text}
            </span>
          ))}
          {task.reference_assets.length > 0 ? (
            <span className='setting-chip'>
              {t('workspace.tasks.refCountBadge', {
                count: formatNumber(task.reference_assets.length, locale),
                defaultValue: 'Refs {{count}}',
              })}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* W-13 (P0): Use block <div className='progress-fill'> instead of 0px <span> */}
      {isActive ? (
        <div className='task-progress'>
          <div className='progress-track'>
            <div
              className='progress-fill'
              data-queued={task.status === 'queued' ? 'true' : undefined}
              style={{ width: `${Math.max(6, task.progress)}%` }}
            />
          </div>
          <div className='progress-meta'>
            <span>{formatNumber(task.progress, locale)}%</span>
            {!isSubmitting ? (
              <button
                type='button'
                className='text-button'
                disabled={props.isCancelling}
                onClick={props.onCancel}
              >
                {t('workspace.tasks.cancelBtn')}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {task.status === 'failed' || task.refund_status !== 'none' ? (
        <div
          data-testid={`task-refund-banner-${task.id}`}
          className='ws-task-refund-banner'
          data-settled={task.status !== 'failed'}
        >
          <div className='flex items-center gap-1.5'>
            <AlertTriangle size={13} aria-hidden='true' />
            <span>
              {task.upstream_error || t('workspace.tasks.refundSettledInfo')}
            </span>
          </div>
          {task.refund_status !== 'none' ? (
            <span className='setting-chip'>
              {t(`workspace.tasks.refund.${task.refund_status}`)}
              {task.refunded_quota > 0
                ? ` (+${formatNumber(task.refunded_quota, locale)})`
                : ''}
            </span>
          ) : null}
        </div>
      ) : null}

      {task.outputs.length > 0 ? (
        <div
          className='media-task-output'
          data-multiple={task.outputs.length > 1}
        >
          {task.outputs.map((out, idx) => (
            <span
              className='media-task-result'
              key={`${task.id}-${out.asset_id || out.url || out.title || idx}`}
              style={{ display: 'block' }}
            >
              {renderTaskOutputElement(
                out,
                friendlyModelName,
                props.onPreviewImage
              )}
            </span>
          ))}
        </div>
      ) : null}

      {showBeforeAfter && firstRefImage?.url ? (
        <div
          data-testid={`task-before-after-${task.id}`}
          className='image-before-after'
        >
          <figure>
            <img
              src={firstRefImage.url}
              alt={t('workspace.imageStudio.compareBefore')}
            />
            <figcaption>{t('workspace.imageStudio.compareBefore')}</figcaption>
          </figure>
          <span aria-hidden='true'>→</span>
          <figure>
            <img
              src={task.outputs[0].url}
              alt={t('workspace.imageStudio.compareAfter')}
            />
            <figcaption>{t('workspace.imageStudio.compareAfter')}</figcaption>
          </figure>
        </div>
      ) : null}

      <footer className='media-task-foot'>
        <div className='task-actions'>
          {isOptimistic && task.status === 'failed' ? (
            <>
              {props.onRetryOptimistic ? (
                <button
                  type='button'
                  className='mini-button'
                  data-testid={`task-optimistic-retry-${task.id}`}
                  onClick={props.onRetryOptimistic}
                >
                  <RotateCcw size={11} aria-hidden='true' />{' '}
                  {t('workspace.chat.retrySendBtn')}
                </button>
              ) : null}
              {props.onRestoreOptimistic ? (
                <button
                  type='button'
                  className='mini-button'
                  data-testid={`task-optimistic-restore-${task.id}`}
                  onClick={props.onRestoreOptimistic}
                >
                  <Pencil size={11} aria-hidden='true' />{' '}
                  {t('workspace.chat.restoreDraftBtn')}
                </button>
              ) : null}
              {props.onDismissOptimistic ? (
                <button
                  type='button'
                  className='mini-button'
                  data-tone='danger'
                  data-testid={`task-optimistic-dismiss-${task.id}`}
                  onClick={props.onDismissOptimistic}
                >
                  <Trash2 size={11} aria-hidden='true' />{' '}
                  {t('workspace.common.delete')}
                </button>
              ) : null}
            </>
          ) : null}
          {!isOptimistic ? (
            <>
              {task.outputs.map((out, idx) => (
                <span
                  key={`${task.id}-act-${out.asset_id || out.url || idx}`}
                  className='inline-flex items-center gap-1.5'
                >
                  {out.url ? (
                    <button
                      type='button'
                      className='mini-button'
                      onClick={() =>
                        triggerDownload(
                          out.url,
                          out.title || `${task.model_name}-${task.id}-${idx + 1}`
                        )
                      }
                    >
                      <Download size={11} aria-hidden='true' />{' '}
                      {t('workspace.common.download')}
                      {task.outputs.length > 1 ? ` ${idx + 1}` : ''}
                    </button>
                  ) : null}
                  <button
                    type='button'
                    className='mini-button'
                    disabled={props.isSavingAsset}
                    onClick={() => props.onSaveAsset(idx, out.title)}
                  >
                    <BookmarkPlus size={11} aria-hidden='true' />{' '}
                    {t('workspace.tasks.saveToAssetsBtn')}
                  </button>
                  <button
                    type='button'
                    className='mini-button'
                    data-testid={`task-media-process-${task.id}-${idx}`}
                    onClick={() =>
                      openMediaProcessor({
                        sourceOrigin: 'generation',
                        mediaType: out.kind,
                        mediaUrl: out.url,
                        assetId: out.asset_id,
                        studioTaskId: task.id,
                        outputIndex: idx,
                        fileName: out.title || `${task.model_name}-${idx + 1}`,
                        mimeType: out.mime_type,
                      })
                    }
                  >
                    <Wand2 size={11} aria-hidden='true' />{' '}
                    {t('workspace.tasks.mediaProcessBtn')}
                  </button>
                </span>
              ))}

              <button
                type='button'
                className='mini-button'
                data-testid={`task-reedit-${task.id}`}
                onClick={props.onReEdit}
              >
                <Pencil size={11} aria-hidden='true' />{' '}
                {t('workspace.tasks.reEditBtn')}
              </button>

              <button
                type='button'
                className='mini-button'
                data-testid={`task-regenerate-${task.id}`}
                onClick={props.onRegenerate}
              >
                <RotateCcw size={11} aria-hidden='true' />{' '}
                {t('workspace.tasks.regenerateBtn')}
              </button>

              {/* W-40(①): Video Remix entry on succeeded video result cards */}
              {task.category === 'video' &&
              task.status === 'succeeded' &&
              props.onRemix ? (
                <button
                  type='button'
                  className='mini-button'
                  data-testid={`task-remix-${task.id}`}
                  onClick={props.onRemix}
                >
                  <Shuffle size={11} aria-hidden='true' />{' '}
                  {t('workspace.videoStudio.remixBtn', {
                    defaultValue: 'Remix',
                  })}
                </button>
              ) : null}

              <button
                type='button'
                className='mini-button'
                data-tone='danger'
                disabled={props.isDeleting}
                onClick={props.onDelete}
              >
                <Trash2 size={11} aria-hidden='true' />{' '}
                {t('workspace.common.delete')}
              </button>
            </>
          ) : null}
        </div>
      </footer>
    </article>
  )
}

export interface MediaTaskFeedProps {
  category: StudioCategory
  model: WorkspaceModelItem
  models?: WorkspaceModelItem[]
  onReEdit: (task: StudioTaskItem) => void
  onRegenerate: (task: StudioTaskItem) => void
  onRemix?: (task: StudioTaskItem) => void
}

/**
 * Prototype-aligned `.media-scroll` + `.media-welcome` + date-grouped `.media-task` gallery
 * + `.task-select-bar` shared across Image, Video, and Audio studios.
 */
export function MediaTaskFeed(props: MediaTaskFeedProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const scrollRef = useRef<HTMLDivElement>(null)

  const [guideOpen, setGuideOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false)
  const [previewImg, setPreviewImg] = useState<{
    url: string
    title: string
  } | null>(null)
  const [lastPreviewImg, setLastPreviewImg] = useState<{
    url: string
    title: string
  } | null>(null)
  const activePreviewImg = previewImg ?? lastPreviewImg

  const modelNameMap = useMemo(() => {
    const map = new Map<string, string>()
    map.set(props.model.model_name, props.model.display_name)
    for (const m of props.models ?? []) {
      map.set(m.model_name, m.display_name)
    }
    return map
  }, [props.model.display_name, props.model.model_name, props.models])

  // Deterministic cross-model re-edit/regenerate handoff without setTimeout race (W-43)
  const callbacksRef = useRef({
    onReEdit: props.onReEdit,
    onRegenerate: props.onRegenerate,
  })
  callbacksRef.current = {
    onReEdit: props.onReEdit,
    onRegenerate: props.onRegenerate,
  }

  const scrollFeedToTop = () => {
    const el = scrollRef.current
    if (!el) return
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: 0, behavior: 'smooth' })
    } else {
      el.scrollTop = 0
    }
  }

  useEffect(() => {
    const applyDetail = (detail: StudioTaskActionDetail) => {
      if (detail.action === 'reedit') {
        callbacksRef.current.onReEdit(detail.task)
      } else if (detail.action === 'regenerate') {
        callbacksRef.current.onRegenerate(detail.task)
      }
      scrollFeedToTop()
    }

    // Consume any queued action waiting for this model stage to mount
    const pending = consumePendingStudioTaskAction(
      props.category,
      props.model.model_name
    )
    if (pending) {
      applyDetail(pending)
    }

    const handler = (event: Event) => {
      const detail = (event as CustomEvent<StudioTaskActionDetail>).detail
      if (!detail || detail.category !== props.category) return
      if (
        detail.targetModelName &&
        detail.targetModelName !== props.model.model_name
      ) {
        return
      }
      clearPendingStudioTaskAction()
      applyDetail(detail)
    }
    window.addEventListener(STUDIO_TASK_ACTION_EVENT, handler)
    return () => window.removeEventListener(STUDIO_TASK_ACTION_EVENT, handler)
  }, [props.category, props.model.model_name])

  const optimisticEntries = useStudioOptimisticTasksStore((s) => s.entries)
  const recentlyReconciled = useStudioOptimisticTasksStore(
    (s) => s.recentlyReconciled
  )
  const localKeyByServerId = useStudioOptimisticTasksStore(
    (s) => s.localKeyByServerId
  )
  const scrollSignal = useStudioOptimisticTasksStore(
    (s) => s.scrollSignalByCategory[props.category]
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
  const lastScrollSignalRef = useRef(scrollSignal)

  useEffect(() => {
    if (scrollSignal !== lastScrollSignalRef.current) {
      lastScrollSignalRef.current = scrollSignal
      scrollFeedToTop()
    }
  }, [scrollSignal])

  const tasksQuery = useQuery({
    queryKey: [
      'workspace',
      'studios',
      'tasks',
      {
        scope: 'current',
        model: props.model.model_name,
        category: props.category,
        sort: 'newest',
      },
    ],
    queryFn: ({ signal }) =>
      listStudioTasks(
        {
          scope: 'current',
          model: props.model.model_name,
          category: props.category,
          sort: 'newest',
        },
        signal
      ),
    refetchInterval: (q) =>
      getStudioTaskPollIntervalForView(q.state.data?.items ?? [], {
        category: props.category,
        scope: 'current',
        modelName: props.model.model_name,
      }),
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

  const tasks = useMemo(
    () =>
      mergeStudioTasksForView({
        serverTasks: serverItems,
        entries: optimisticEntries,
        recentlyReconciled,
        localKeyByServerId,
        category: props.category,
        scope: 'current',
        modelName: props.model.model_name,
        sort: 'newest',
      }),
    [
      serverItems,
      optimisticEntries,
      recentlyReconciled,
      localKeyByServerId,
      props.category,
      props.model.model_name,
    ]
  )

  const optimisticEntryByKey = useMemo(() => {
    const map = new Map<string, (typeof optimisticEntries)[number]>()
    for (const entry of optimisticEntries) {
      map.set(entry.localKey, entry)
    }
    return map
  }, [optimisticEntries])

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
      setSelectedIds([])
      setConfirmBatchDelete(false)
      invalidateTasks()
      toast.success(
        t('workspace.tasks.batchDeletedToast', {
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

  const selectableTasks = useMemo(
    () => tasks.filter((item) => !item._optimistic),
    [tasks]
  )
  const allSelected =
    selectableTasks.length > 0 &&
    selectableTasks.every((item) => selectedIds.includes(item.id))

  const handleBatchDownload = () => {
    const picked = tasks.filter((item) => selectedIds.includes(item.id))
    let count = 0
    for (const item of picked) {
      for (const out of item.outputs) {
        if (!out.url) continue
        triggerDownload(out.url, out.title || `${item.model_name}-${item.id}`)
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

  const guideSummary =
    props.model.summary?.trim() ||
    `${props.model.vendor ? `${props.model.vendor} ` : ''}${props.model.display_name}`

  return (
    <>
      <div className='media-scroll' ref={scrollRef}>
        {tasks.length === 0 ? (
          <div className='media-welcome' data-category={props.category}>
            <div className='media-welcome-icon'>
              <ModelAvatar
                iconUrl={props.model.icon_url}
                displayName={props.model.display_name}
                modelName={props.model.model_name}
                vendor={props.model.vendor}
                size='hero'
              />
            </div>
            <div className='media-guide-wrap' data-open={guideOpen}>
              <div className='guide-card media-guide'>{guideSummary}</div>
              <button
                type='button'
                className='guide-expand'
                aria-expanded={guideOpen}
                onClick={() => setGuideOpen((v) => !v)}
              >
                {guideOpen
                  ? t('workspace.common.collapse')
                  : t('workspace.common.expand')}
                <ChevronDown size={12} aria-hidden='true' />
              </button>
            </div>
          </div>
        ) : null}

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
                  modelDisplayName={
                    modelNameMap.get(task.model_name) || task.model_name
                  }
                  selected={selectedIds.includes(task.id)}
                  locale={locale}
                  isCancelling={cancelMutation.isPending}
                  isSavingAsset={saveAssetMutation.isPending}
                  isDeleting={batchDeleteMutation.isPending}
                  onToggleSelect={() =>
                    setSelectedIds((prev) =>
                      prev.includes(task.id)
                        ? prev.filter((id) => id !== task.id)
                        : [...prev, task.id]
                    )
                  }
                  onCancel={() => cancelMutation.mutate(task.id)}
                  onReEdit={() => props.onReEdit(task)}
                  onRegenerate={() => props.onRegenerate(task)}
                  onRemix={
                    props.onRemix ? () => props.onRemix?.(task) : undefined
                  }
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
                  onPreviewImage={(url, title) => {
                    const next = { url, title }
                    setLastPreviewImg(next)
                    setPreviewImg(next)
                  }}
                />
              )
            })}
          </div>
        ))}
        <div style={{ height: 20 }} />
      </div>

      {selectableTasks.length > 0 ? (
        <div className='task-select-bar'>
          <label>
            <input
              type='checkbox'
              checked={allSelected}
              aria-label={t('workspace.tasks.selectAll')}
              onChange={() =>
                setSelectedIds(
                  allSelected ? [] : selectableTasks.map((item) => item.id)
                )
              }
            />
            {t('workspace.tasks.selectAll')}
          </label>
          <span>
            {t('workspace.profile.selectedCount', {
              count: selectedIds.length,
            })}
          </span>
          <button
            type='button'
            className='mini-button'
            disabled={selectedIds.length === 0}
            onClick={handleBatchDownload}
          >
            <Download size={11} aria-hidden='true' />{' '}
            {t('workspace.tasks.batchDownload', {
              count: formatNumber(selectedIds.length, locale),
            })}
          </button>
          <button
            type='button'
            className='mini-button'
            data-tone='danger'
            disabled={selectedIds.length === 0 || batchDeleteMutation.isPending}
            onClick={() => setConfirmBatchDelete(true)}
          >
            <Trash2 size={11} aria-hidden='true' />{' '}
            {t('workspace.tasks.batchDelete', {
              count: formatNumber(selectedIds.length, locale),
            })}
          </button>
        </div>
      ) : null}

      <PrototypeDialog
        open={previewImg !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewImg(null)
        }}
        title={activePreviewImg?.title || props.model.display_name}
        contentClassName='sm:max-w-4xl'
        footer={
          activePreviewImg ? (
            <>
              <button
                type='button'
                className='secondary-button'
                onClick={() => setPreviewImg(null)}
              >
                {t('workspace.common.close')}
              </button>
              <button
                type='button'
                className='primary-button'
                onClick={() =>
                  triggerDownload(
                    activePreviewImg.url,
                    activePreviewImg.title
                  )
                }
              >
                <Download size={13} aria-hidden='true' />{' '}
                {t('workspace.common.download')}
              </button>
            </>
          ) : null
        }
      >
        {activePreviewImg ? (
          <div className='flex max-h-[72vh] items-center justify-center overflow-auto'>
            <img
              src={activePreviewImg.url}
              alt={activePreviewImg.title}
              className='max-h-[70vh] max-w-full rounded-xl object-contain'
            />
          </div>
        ) : null}
      </PrototypeDialog>

      {/* W-43: Dedicated batch delete confirmation copy (replaces clearAllDesc) */}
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
    </>
  )
}
