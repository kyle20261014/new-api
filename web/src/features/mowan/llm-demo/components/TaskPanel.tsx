import {
  Calendar,
  Download,
  RotateCcw,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react'
import { useMemo, useState } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toIntlLocale } from '@/i18n/languages'

import { MODELS } from '../data/catalog'
import type { DemoLanguage, MessageKey } from '../i18n/messages'
import {
  downloadUrl,
  extensionForMime,
  formatDateTime,
  formatNumber,
} from '../lib/format'
import { paramLabel, paramOption } from '../lib/param-display'
import {
  cancelMediaTask,
  clearMediaTasks,
  deleteMediaTask,
  retryMediaTask,
} from '../lib/task-engine'
import {
  matchesReferenceMethod,
  matchesWebSearch,
  type ReferenceMethodFilter,
  type WebSearchFilter,
} from '../lib/task-filter'
import { useDemoStore } from '../store'
import type { MediaTask, ParamField } from '../types'
import { ModelIcon, useT } from './common'
import { Dialog } from './dialog'

type StatusFilter = 'all' | 'running' | 'succeeded' | 'failed'
type FilterMenu =
  | 'mode'
  | 'reference'
  | 'duration'
  | 'aspect'
  | 'resolution'
  | 'webSearch'

type TaskFilterOption = { value: string; label: string }

function TaskFilterSelect({
  value,
  onValueChange,
  ariaLabel,
  options,
  open,
  onOpenChange,
}: {
  value: string
  onValueChange: (value: string) => void
  ariaLabel: string
  options: TaskFilterOption[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const selected =
    options.find((option) => option.value === value) ?? options[0]
  return (
    <Select
      value={value}
      onValueChange={(next) => onValueChange(next ?? 'all')}
      open={open}
      onOpenChange={onOpenChange}
    >
      <SelectTrigger
        className='task-filter-control task-filter-select'
        aria-label={ariaLabel}
      >
        <SelectValue>{selected?.label}</SelectValue>
      </SelectTrigger>
      <SelectContent
        className='task-filter-menu'
        align='start'
        alignItemWithTrigger={false}
        sideOffset={4}
      >
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const PARAM_LABELS: Record<string, string> = {
  mode: '生成模式',
  duration: '视频时长',
  aspect: '画面宽高比',
  resolution: '分辨率',
  count: '数量',
  webSearch: '联网搜索',
  version: '版本',
  quality: '画质',
  fps: '帧率',
  genre: '流派',
  voice: '音色',
  emotion: '情感',
  format: '格式',
}

function taskCount(
  task: MediaTask,
  language: DemoLanguage,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
): string {
  const raw = task.params.count ?? ''
  const match = raw.match(/\d+/)
  const count = match ? Number(match[0]) : 1
  if (count === 1) return t('task.countOne')
  return t('task.countValue', {
    count: formatNumber(
      Number.isFinite(count) ? count : 1,
      toIntlLocale(language) ?? 'en'
    ),
  })
}

function labelForParam(key: string, language: DemoLanguage): string {
  const label = PARAM_LABELS[key] ?? key
  return paramLabel({ key, label, kind: 'text' } as ParamField, language)
}

export function TaskPanel({
  open,
  onOpenChange,
  activeModelId,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeModelId?: string
}) {
  const { t, language } = useT()
  const tasks = useDemoStore((state) => state.tasks)
  const [scope, setScope] = useState<'current' | 'all'>('current')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [prompt, setPrompt] = useState('')
  const [date, setDate] = useState('')
  const [mode, setMode] = useState('all')
  const [duration, setDuration] = useState('all')
  const [aspect, setAspect] = useState('all')
  const [resolution, setResolution] = useState('all')
  const [referenceMethod, setReferenceMethod] =
    useState<ReferenceMethodFilter>('all')
  const [webSearch, setWebSearch] = useState<WebSearchFilter>('all')
  const [openFilter, setOpenFilter] = useState<FilterMenu | null>(null)
  const [sort, setSort] = useState<'new' | 'old'>('new')
  const [detailId, setDetailId] = useState<string | null>(null)
  const [confirmClear, setConfirmClear] = useState<'failed' | 'all' | null>(
    null
  )
  const detail = tasks.find((task) => task.id === detailId) ?? null
  const currentModel = activeModelId
    ? MODELS.find((model) => model.id === activeModelId)
    : undefined
  const effectiveScope = activeModelId ? scope : 'all'

  const scopedTasks = useMemo(
    () =>
      effectiveScope === 'current' && activeModelId
        ? tasks.filter((task) => task.modelId === activeModelId)
        : tasks,
    [activeModelId, effectiveScope, tasks]
  )

  const options = useMemo(() => {
    const modes = new Set<string>()
    const durations = new Set<string>()
    const aspects = new Set<string>()
    const resolutions = new Set<string>()
    for (const task of scopedTasks) {
      if (task.params.mode) modes.add(task.params.mode)
      if (task.params.duration) durations.add(task.params.duration)
      if (task.params.aspect) aspects.add(task.params.aspect)
      if (task.params.resolution) resolutions.add(task.params.resolution)
    }
    return {
      modes: [...modes],
      durations: [...durations],
      aspects: [...aspects],
      resolutions: [...resolutions],
    }
  }, [scopedTasks])

  const modeFilterOptions: TaskFilterOption[] = [
    { value: 'all', label: t('task.allMode') },
    ...options.modes.map((item) => ({
      value: item,
      label: paramOption(item, language),
    })),
  ]
  const referenceFilterOptions: TaskFilterOption[] = [
    { value: 'all', label: t('task.allReference') },
    { value: 'reference', label: t('task.methodReference') },
    { value: 'extend', label: t('task.methodExtend') },
  ]
  const durationFilterOptions: TaskFilterOption[] = [
    { value: 'all', label: t('task.allDuration') },
    ...options.durations.map((item) => ({
      value: item,
      label: paramOption(item, language),
    })),
  ]
  const aspectFilterOptions: TaskFilterOption[] = [
    { value: 'all', label: t('task.allAspect') },
    ...options.aspects.map((item) => ({
      value: item,
      label: paramOption(item, language),
    })),
  ]
  const resolutionFilterOptions: TaskFilterOption[] = [
    { value: 'all', label: t('task.allResolution') },
    ...options.resolutions.map((item) => ({
      value: item,
      label: paramOption(item, language),
    })),
  ]
  const webSearchFilterOptions: TaskFilterOption[] = [
    { value: 'all', label: t('task.allWebSearch') },
    { value: 'off', label: t('task.searchOff') },
    { value: 'on', label: t('task.searchOn') },
  ]

  const filtered = useMemo(() => {
    const normalized = prompt.trim().toLowerCase()
    return tasks
      .filter((task) => {
        if (
          effectiveScope === 'current' &&
          activeModelId &&
          task.modelId !== activeModelId
        ) {
          return false
        }
        if (
          status === 'running' &&
          !['running', 'queued'].includes(task.status)
        ) {
          return false
        }
        if (status === 'succeeded' && task.status !== 'succeeded') return false
        if (
          status === 'failed' &&
          !['failed', 'cancelled'].includes(task.status)
        ) {
          return false
        }
        if (normalized && !task.prompt.toLowerCase().includes(normalized)) {
          return false
        }
        if (date) {
          const created = new Date(task.createdAt)
          const localDate = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`
          if (localDate !== date) return false
        }
        if (mode !== 'all' && task.params.mode !== mode) return false
        if (duration !== 'all' && task.params.duration !== duration) {
          return false
        }
        if (aspect !== 'all' && task.params.aspect !== aspect) return false
        if (resolution !== 'all' && task.params.resolution !== resolution) {
          return false
        }
        if (!matchesReferenceMethod(task, referenceMethod)) return false
        if (!matchesWebSearch(task, webSearch)) return false
        return true
      })
      .sort((left, right) =>
        sort === 'new'
          ? right.createdAt - left.createdAt
          : left.createdAt - right.createdAt
      )
  }, [
    activeModelId,
    effectiveScope,
    tasks,
    status,
    prompt,
    date,
    mode,
    duration,
    aspect,
    resolution,
    referenceMethod,
    webSearch,
    sort,
  ])

  const resetFilters = () => {
    setStatus('all')
    setPrompt('')
    setDate('')
    setMode('all')
    setDuration('all')
    setAspect('all')
    setResolution('all')
    setReferenceMethod('all')
    setWebSearch('all')
    setSort('new')
    setOpenFilter(null)
  }

  const filterMenuProps = (menu: FilterMenu) => ({
    open: openFilter === menu,
    onOpenChange: (next: boolean) => setOpenFilter(next ? menu : null),
  })

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={t('nav.taskList')}
        contentClassName='task-panel-floating'
        headerClassName='task-panel-head'
        titleClassName='task-panel-title'
        bodyClassName='task-panel-body'
      >
        <div className='task-source-panel'>
          <label className='task-panel-search'>
            <Search size={12} />
            <input
              className='task-search-input'
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder={t('task.searchPrompt')}
              aria-label={t('task.searchPrompt')}
            />
          </label>

          <div
            className='task-scope'
            role='group'
            aria-label={t('task.currentModel')}
          >
            <button
              type='button'
              className='task-scope-button'
              aria-pressed={effectiveScope === 'current'}
              disabled={!activeModelId}
              onClick={() => setScope('current')}
            >
              {t('task.currentModel')}
            </button>
            <button
              type='button'
              className='task-scope-button'
              aria-pressed={effectiveScope === 'all'}
              onClick={() => setScope('all')}
            >
              {t('task.allModels')}
            </button>
          </div>

          <div className='task-source-filters'>
            <label className='task-filter-control task-filter-date'>
              <Calendar size={12} />
              <input
                type='date'
                value={date}
                onChange={(event) => setDate(event.target.value)}
                aria-label={t('task.date')}
              />
              <span className='task-date-caption'>
                {date || t('task.date')}
              </span>
            </label>
            <TaskFilterSelect
              {...filterMenuProps('mode')}
              value={mode}
              onValueChange={setMode}
              ariaLabel={t('task.allMode')}
              options={modeFilterOptions}
            />
            <TaskFilterSelect
              {...filterMenuProps('reference')}
              value={referenceMethod}
              onValueChange={(value) =>
                setReferenceMethod(value as ReferenceMethodFilter)
              }
              ariaLabel={t('task.allReference')}
              options={referenceFilterOptions}
            />
            <TaskFilterSelect
              {...filterMenuProps('duration')}
              value={duration}
              onValueChange={setDuration}
              ariaLabel={t('task.allDuration')}
              options={durationFilterOptions}
            />
            <TaskFilterSelect
              {...filterMenuProps('aspect')}
              value={aspect}
              onValueChange={setAspect}
              ariaLabel={t('task.allAspect')}
              options={aspectFilterOptions}
            />
            <TaskFilterSelect
              {...filterMenuProps('resolution')}
              value={resolution}
              onValueChange={setResolution}
              ariaLabel={t('task.allResolution')}
              options={resolutionFilterOptions}
            />
            <TaskFilterSelect
              {...filterMenuProps('webSearch')}
              value={webSearch}
              onValueChange={(value) => setWebSearch(value as WebSearchFilter)}
              ariaLabel={t('task.allWebSearch')}
              options={webSearchFilterOptions}
            />
            <button
              type='button'
              className='task-filter-control task-filter-reset'
              onClick={resetFilters}
            >
              <RotateCcw size={12} />
              {t('task.resetFilters')}
            </button>
          </div>

          <div className='task-source-meta'>
            {tasks.length > 0 ? (
              <select
                className='task-status-select'
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as StatusFilter)
                }
                aria-label={t('nav.taskList')}
              >
                <option value='all'>{t('task.allStatus')}</option>
                <option value='running'>{t('task.running')}</option>
                <option value='succeeded'>{t('task.succeeded')}</option>
                <option value='failed'>{t('task.failed')}</option>
              </select>
            ) : null}
            <span className='task-source-model'>
              {effectiveScope === 'current'
                ? (currentModel?.name ?? t('task.currentModel'))
                : t('task.allModels')}
            </span>
            <span className='task-source-count'>
              {t('task.countValue', {
                count: formatNumber(
                  filtered.length,
                  toIntlLocale(language) ?? 'en'
                ),
              })}
            </span>
            <div className='task-source-actions'>
              <select
                className='task-sort-select'
                value={sort}
                onChange={(event) =>
                  setSort(event.target.value as 'new' | 'old')
                }
                aria-label={t('task.sort')}
              >
                <option value='new'>{t('task.newest')}</option>
                <option value='old'>{t('task.oldest')}</option>
              </select>
              <button
                type='button'
                className='task-meta-button'
                disabled={tasks.length === 0}
                aria-label={t('task.clearFailed')}
                title={t('task.clearFailed')}
                onClick={() => setConfirmClear('failed')}
              >
                <XCircle size={13} />
              </button>
              <button
                type='button'
                className='task-meta-button task-meta-danger'
                disabled={tasks.length === 0}
                aria-label={t('common.clear')}
                title={t('common.clear')}
                onClick={() => setConfirmClear('all')}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>

          <div className='task-table'>
            {filtered.length === 0 ? (
              <div className='empty-block'>
                <div className='empty-title'>
                  {tasks.length === 0 ? t('task.empty') : t('task.noMatch')}
                </div>
              </div>
            ) : null}
            {filtered.map((task) => {
              let thumb = <ModelIcon modelId={task.modelId} size='small' />
              if (task.artifact?.kind === 'image') {
                thumb = <img src={task.artifact.url} alt='' />
              }
              if (task.artifact?.kind === 'video') {
                thumb = <video src={task.artifact.url} muted />
              }
              return (
                <div
                  className='task-table-row'
                  key={task.id}
                  onClick={() => setDetailId(task.id)}
                  role='button'
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') setDetailId(task.id)
                  }}
                >
                  <div className='task-thumb'>{thumb}</div>
                  <div className='grow'>
                    <div className='task-row-title'>
                      {task.prompt || task.modelName}
                    </div>
                    <div className='task-row-meta'>
                      {task.modelName} ·{' '}
                      {formatDateTime(task.createdAt, language)} ·{' '}
                      {taskCount(task, language, t)}
                    </div>
                  </div>
                  <span className='task-status' data-status={task.status}>
                    {t(`task.status.${task.status}` as never)}
                  </span>
                  <div
                    className='task-row-actions'
                    onClick={(event) => event.stopPropagation()}
                  >
                    {task.status === 'running' || task.status === 'queued' ? (
                      <button
                        type='button'
                        className='icon-button'
                        aria-label={t('chat.stop')}
                        onClick={() => cancelMediaTask(task.id)}
                      >
                        <XCircle size={13} />
                      </button>
                    ) : (
                      <button
                        type='button'
                        className='icon-button'
                        aria-label={t('common.retry')}
                        onClick={() => retryMediaTask(task.id)}
                      >
                        <RotateCcw size={13} />
                      </button>
                    )}
                    {task.artifact ? (
                      <button
                        type='button'
                        className='icon-button'
                        aria-label={t('common.download')}
                        onClick={() =>
                          downloadUrl(
                            task.artifact?.url ?? '',
                            `${task.modelName}.${extensionForMime(task.artifact?.mime)}`
                          )
                        }
                      >
                        <Download size={13} />
                      </button>
                    ) : null}
                    <button
                      type='button'
                      className='icon-button'
                      aria-label={t('common.delete')}
                      onClick={() => deleteMediaTask(task.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </Dialog>
      <Dialog
        open={Boolean(detail)}
        onOpenChange={(next) => {
          if (!next) setDetailId(null)
        }}
        title={detail?.modelName ?? t('nav.taskList')}
        description={detail ? formatDateTime(detail.createdAt, language) : ''}
        contentClassName='sm:max-w-3xl'
      >
        {detail ? (
          <div>
            <div className='media-task-output'>
              {detail.artifact?.kind === 'image' ? (
                <img src={detail.artifact.url} alt='' />
              ) : null}
              {detail.artifact?.kind === 'video' ? (
                <video src={detail.artifact.url} controls />
              ) : null}
              {detail.artifact?.kind === 'audio' ? (
                <audio src={detail.artifact.url} controls />
              ) : null}
            </div>
            <p className='media-task-prompt'>{detail.prompt}</p>
            <div className='media-task-params'>
              {Object.entries(detail.params).map(([key, value]) => (
                <span key={key} className='setting-chip'>
                  {labelForParam(key, language)}:{' '}
                  {key === 'count'
                    ? taskCount(detail, language, t)
                    : paramOption(value, language)}
                </span>
              ))}
            </div>
            <div className='task-progress'>
              <div className='progress-track'>
                <span style={{ width: `${detail.progress}%` }} />
              </div>
              <div className='progress-meta'>
                {detail.progress}% ·{' '}
                {t(`task.status.${detail.status}` as never)}
              </div>
            </div>
            <p className='settings-footer-note'>{t('common.demoDisclaimer')}</p>
          </div>
        ) : null}
      </Dialog>
      <ConfirmDialog
        open={Boolean(confirmClear)}
        onOpenChange={(next) => {
          if (!next) setConfirmClear(null)
        }}
        title={t('common.clear')}
        desc={t('common.demoDisclaimer')}
        handleConfirm={() => {
          if (confirmClear) clearMediaTasks(confirmClear)
          setConfirmClear(null)
        }}
        cancelBtnText={t('common.cancel')}
        confirmText={t('common.clear')}
        destructive
      />
    </>
  )
}
