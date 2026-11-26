import {
  ChevronDown,
  Download,
  Pencil,
  RotateCcw,
  Trash2,
  Wand2,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'

import { MODELS } from '../data/catalog'
import type { DemoLanguage } from '../i18n/messages'
import { downloadUrl, extensionForMime, formatDateTime } from '../lib/format'
import { paramOption } from '../lib/param-display'
import {
  deleteMediaTask,
  retryMediaTask,
  cancelMediaTask,
  startMediaTask,
} from '../lib/task-engine'
import { useDemoStore } from '../store'
import type { MediaTask } from '../types'
import { ModelIcon, useT } from './common'
import { MediaComposer } from './Composer'

export function MediaView({
  category,
  onOpenProcessing,
  onOpenGuide,
}: {
  category: 'image' | 'video' | 'audio'
  onOpenProcessing: (assetId?: string) => void
  onOpenGuide?: () => void
}) {
  const { t, language } = useT()
  const activeModelId = useDemoStore((state) => state.activeModelId)
  const [guideOpen, setGuideOpen] = useState(false)
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([])
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false)
  const channelStrategy = useDemoStore((state) => state.channelStrategy)
  const channelId = useDemoStore((state) => state.channelId)
  const beginTaskEdit = useDemoStore((state) => state.beginTaskEdit)
  const setActiveModel = useDemoStore((state) => state.setActiveModel)
  const tasks = useDemoStore((state) => state.tasks)
  const model = MODELS.find((item) => item.id === activeModelId)
  const categoryTasks = useMemo(
    () =>
      tasks
        .filter((task) => task.category === category)
        .sort((left, right) => right.createdAt - left.createdAt),
    [tasks, category]
  )
  const scrollRef = useRef<HTMLDivElement>(null)
  const visibleTasks = categoryTasks
  const allVisibleSelected =
    visibleTasks.length > 0 &&
    visibleTasks.every((task) => selectedTaskIds.includes(task.id))

  const downloadSelected = () => {
    for (const task of visibleTasks.filter((item) =>
      selectedTaskIds.includes(item.id)
    )) {
      const output = task.artifact
      if (output?.url) {
        downloadUrl(
          output.url,
          `${task.modelName}-${task.id}.${extensionForMime(output.mime ?? '')}`
        )
      }
    }
  }

  const generate = (payload: {
    prompt: string
    params: Record<string, string>
    materials: import('../types').AttachmentRef[]
  }) => {
    startMediaTask({
      category,
      modelId: activeModelId,
      prompt: payload.prompt,
      params: { ...payload.params, channel: channelId ?? channelStrategy },
      materials: payload.materials,
    })
    window.setTimeout(
      () => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' }),
      50
    )
  }

  const groups = visibleTasks.reduce<Record<string, MediaTask[]>>(
    (accumulator, task) => {
      const key = new Date(task.createdAt).toDateString()
      accumulator[key] = [...(accumulator[key] ?? []), task]
      return accumulator
    },
    {}
  )

  return (
    <div className='media-layout'>
      <div className='media-scroll' ref={scrollRef}>
        {visibleTasks.length === 0 ? (
          <div className='media-welcome' data-category={category}>
            <div className='media-welcome-icon'>
              <ModelIcon modelId={activeModelId} />
            </div>
            <div className='media-guide-wrap' data-open={guideOpen}>
              <div className='guide-card media-guide'>
                {category === 'audio' && model
                  ? `${model.name.startsWith(model.vendor) ? model.name : `${model.vendor} ${model.name}`} 模型，${model.description}`
                  : model?.description}
              </div>
              <button
                type='button'
                className='guide-expand'
                aria-expanded={guideOpen}
                onClick={() => setGuideOpen((value) => !value)}
              >
                {guideOpen ? t('common.collapse') : t('common.expand')}
                <ChevronDown size={12} aria-hidden='true' />
              </button>
            </div>
          </div>
        ) : null}

        {Object.entries(groups).map(([date, groupTasks]) => (
          <div key={date} className='task-group'>
            <div className='date-separator'>
              <span>
                {date === new Date().toDateString() ? t('common.today') : date}
              </span>
            </div>
            {groupTasks.map((task) => (
              <TaskCard
                key={task.id}
                task={task}
                selected={selectedTaskIds.includes(task.id)}
                onSelect={() =>
                  setSelectedTaskIds((current) =>
                    current.includes(task.id)
                      ? current.filter((id) => id !== task.id)
                      : [...current, task.id]
                  )
                }
                onRetry={() => retryMediaTask(task.id)}
                onDelete={() => {
                  deleteMediaTask(task.id)
                  setSelectedTaskIds((current) =>
                    current.filter((id) => id !== task.id)
                  )
                }}
                onCancel={() => cancelMediaTask(task.id)}
                onProcess={() => onOpenProcessing(task.artifact?.assetId)}
                onEdit={() => {
                  setActiveModel(task.modelId)
                  beginTaskEdit(task)
                  scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                language={language}
              />
            ))}
          </div>
        ))}
        <div style={{ height: 20 }} />
      </div>
      {visibleTasks.length > 0 ? (
        <div className='task-select-bar'>
          <label>
            <input
              type='checkbox'
              checked={allVisibleSelected}
              aria-label={t('task.selectAll')}
              onChange={() =>
                setSelectedTaskIds(
                  allVisibleSelected ? [] : visibleTasks.map((task) => task.id)
                )
              }
            />
            {allVisibleSelected
              ? t('chat.clearSelection')
              : t('task.selectAll')}
          </label>
          <span>{t('task.selected', { count: selectedTaskIds.length })}</span>
          <button
            type='button'
            className='mini-button'
            disabled={selectedTaskIds.length === 0}
            onClick={downloadSelected}
          >
            <Download size={11} /> {t('task.downloadSelected')}
          </button>
          <button
            type='button'
            className='mini-button'
            data-tone='danger'
            disabled={selectedTaskIds.length === 0}
            onClick={() => setConfirmBatchDelete(true)}
          >
            <Trash2 size={11} /> {t('task.deleteSelected')}
          </button>
        </div>
      ) : null}
      <MediaComposer
        onGenerate={generate}
        onOpenProcessing={() => onOpenProcessing()}
        onOpenGuide={onOpenGuide}
      />
      <ConfirmDialog
        open={confirmBatchDelete}
        onOpenChange={setConfirmBatchDelete}
        title={t('task.deleteSelected')}
        desc={t('task.deleteSelectedDesc', { count: selectedTaskIds.length })}
        cancelBtnText={t('common.cancel')}
        confirmText={t('common.delete')}
        destructive
        handleConfirm={() => {
          for (const id of selectedTaskIds) deleteMediaTask(id)
          setSelectedTaskIds([])
          setConfirmBatchDelete(false)
        }}
      />
    </div>
  )
}

function TaskCard({
  task,
  selected,
  onSelect,
  onRetry,
  onDelete,
  onCancel,
  onProcess,
  onEdit,
  language,
}: {
  task: MediaTask
  selected: boolean
  onSelect: () => void
  onRetry: () => void
  onDelete: () => void
  onCancel: () => void
  onProcess: () => void
  onEdit: () => void
  language: DemoLanguage
}) {
  const { t } = useT()
  const running = task.status === 'running' || task.status === 'queued'
  const priority: Record<string, string[]> = {
    image: ['ratio', 'resolution', 'quality'],
    video: ['mode', 'duration', 'aspect', 'resolution'],
    audio: ['mode', 'format', 'sampleRate'],
  }
  const keys = priority[task.category] ?? []
  const params = keys.flatMap((key) => {
    const value = task.params[key]
    return value ? [[key, value] as const] : []
  })
  const artifacts = task.artifacts ?? (task.artifact ? [task.artifact] : [])
  return (
    <article className='media-task'>
      <header className='media-task-head'>
        <input
          type='checkbox'
          checked={selected}
          onChange={onSelect}
          aria-label={t('task.selectOne', { name: task.modelName })}
        />
        <ModelIcon modelId={task.modelId} size='small' />
        <div className='grow'>
          <div className='media-task-name'>{task.modelName}</div>
          <div className='media-task-time'>
            {formatDateTime(task.createdAt, language)}
          </div>
        </div>
        <span className='task-status' data-status={task.status}>
          {t(`task.status.${task.status}` as never)}
        </span>
      </header>
      <p className='media-task-prompt'>{task.prompt || t('common.unknown')}</p>
      <div className='media-task-params'>
        {params.map(([key, value]) => (
          <span key={key} className='setting-chip'>
            {paramOption(value, language)}
          </span>
        ))}
        {task.materials.length > 0 ? (
          <span className='setting-chip'>
            {t('media.referenceCount', { count: task.materials.length })}
          </span>
        ) : null}
      </div>
      {running ? (
        <div className='task-progress'>
          <div className='progress-track'>
            <span style={{ width: `${task.progress}%` }} />
          </div>
          <div className='progress-meta'>
            <span>{task.progress}%</span>
            <button type='button' className='text-button' onClick={onCancel}>
              {t('chat.stop')}
            </button>
          </div>
        </div>
      ) : null}
      {task.status === 'failed' ? (
        <div className='error-card'>
          {task.failureReason ?? task.error ?? t('chat.messageError')}
          <button
            type='button'
            className='text-button'
            style={{ marginLeft: 8 }}
            onClick={onRetry}
          >
            {t('common.retry')}
          </button>
        </div>
      ) : null}
      {task.status === 'cancelled' ? (
        <div className='message-status'>{t('chat.messageStopped')}</div>
      ) : null}
      {artifacts.length > 0 ? (
        <div
          className='media-task-output'
          data-multiple={artifacts.length > 1}
          style={
            artifacts.length > 1
              ? { display: 'flex', flexWrap: 'wrap', gap: 6 }
              : undefined
          }
        >
          {artifacts.map((item) => (
            <span
              className='media-task-result'
              key={item.id}
              style={{ display: 'block' }}
            >
              {item.kind === 'image' ? (
                <img src={item.url} alt={item.title} loading='lazy' />
              ) : null}
              {item.kind === 'video' ? (
                <video src={item.url} controls preload='metadata' />
              ) : null}
              {item.kind === 'audio' ? (
                <audio src={item.url} controls preload='metadata' />
              ) : null}
            </span>
          ))}
        </div>
      ) : null}
      {task.category === 'image' &&
      task.materials.some((item) => item.kind === 'image') &&
      artifacts.some((item) => item.kind === 'image') ? (
        <div className='image-before-after'>
          <figure>
            <img
              src={task.materials.find((item) => item.kind === 'image')?.url}
              alt={t('task.before')}
            />
            <figcaption>{t('task.before')}</figcaption>
          </figure>
          <span aria-hidden='true'>→</span>
          <figure>
            <img
              src={artifacts.find((item) => item.kind === 'image')?.url}
              alt={t('task.after')}
            />
            <figcaption>{t('task.after')}</figcaption>
          </figure>
        </div>
      ) : null}
      <footer className='media-task-foot'>
        <span className='media-task-disclaimer'>
          {t('common.demoDisclaimer')}
        </span>
        <div className='task-actions'>
          {artifacts.map((item, index) => (
            <button
              type='button'
              className='mini-button'
              key={item.id}
              onClick={() =>
                downloadUrl(
                  item.url ?? '',
                  `${task.modelName}-${task.id}-${index + 1}.${extensionForMime(item.mime ?? '')}`
                )
              }
            >
              <Download size={11} /> {t('common.download')}
              {artifacts.length > 1 ? ` ${index + 1}` : ''}
            </button>
          ))}
          {task.artifact ? (
            <button type='button' className='mini-button' onClick={onProcess}>
              <Wand2 size={11} /> {t('processing.title')}
            </button>
          ) : null}
          <button type='button' className='mini-button' onClick={onEdit}>
            <Pencil size={11} /> {t('image.editAgain')}
          </button>
          {task.status === 'succeeded' ? (
            <button type='button' className='mini-button' onClick={onRetry}>
              <RotateCcw size={11} /> {t('common.regenerate')}
            </button>
          ) : null}
          <button
            type='button'
            className='mini-button'
            data-tone='danger'
            onClick={onDelete}
          >
            <Trash2 size={11} /> {t('common.delete')}
          </button>
        </div>
      </footer>
    </article>
  )
}
