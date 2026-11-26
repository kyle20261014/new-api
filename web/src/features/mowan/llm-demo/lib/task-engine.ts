import { FIXTURES } from '../data/artifacts'
import { MODELS } from '../data/catalog'
import { translate } from '../i18n/messages'
import { useDemoStore } from '../store'
import type {
  ArtifactRef,
  AttachmentRef,
  MediaTask,
  TaskAttempt,
  TaskStatus,
} from '../types'
import { newId } from './format'
import { deriveReferenceMethod, parseWebSearch } from './task-filter'

interface MediaTaskInput {
  category: 'image' | 'video' | 'audio'
  modelId: string
  prompt: string
  params: Record<string, string>
  materials: AttachmentRef[]
}

const timers = new Map<
  string,
  { timer: number; attemptId: string; epoch: number }
>()

export function taskEstimate(category: 'image' | 'video' | 'audio'): number {
  if (category === 'video') return 7.27
  if (category === 'audio') return 1.89
  return 0.28
}

function fixtureForCategory(
  category: MediaTaskInput['category'],
  params: Record<string, string>
): string {
  if (category === 'image') {
    if (params.format?.includes('GIF')) return 'image-gif'
    if (params.background === '透明' || params.transparent === '要透明背景') {
      return 'image-transparent'
    }
    if (
      params.ratio?.includes('9:16') ||
      params.ratio?.includes('2:3') ||
      params.ratio?.includes('3:4')
    ) {
      return 'image-portrait'
    }
    return 'image-landscape'
  }
  if (category === 'video') {
    if (params.aspect === '9:16') return 'video-portrait'
    return 'video-landscape'
  }
  const mode = params.mode ?? ''
  if ((params.format ?? '').includes('WAV')) return 'audio-instrumental'
  if ((params.format ?? '').includes('OGG')) return 'audio-clone-sample'
  if (mode.includes('语音') || mode.includes('克隆') || params.voice) {
    return 'audio-voice'
  }
  if (mode.includes('纯音乐')) return 'audio-instrumental'
  return 'audio-song'
}

function buildArtifact(
  category: MediaTaskInput['category'],
  params: Record<string, string>
): ArtifactRef {
  const fixtureId = fixtureForCategory(category, params)
  const fixture = FIXTURES.find((item) => item.id === fixtureId)
  const fallback = FIXTURES[0]
  const chosen = fixture ?? fallback
  if (!chosen) {
    return {
      id: newId('artifact'),
      kind: category,
      title: translate('task.localSample', useDemoStore.getState().language),
      createdAt: Date.now(),
    }
  }
  const kind = category
  return {
    id: newId('artifact'),
    kind,
    title: chosen.title,
    url: chosen.url,
    mime: chosen.mime,
    createdAt: Date.now(),
  }
}

function clearTimer(taskId: string): void {
  const entry = timers.get(taskId)
  if (entry) {
    window.clearTimeout(entry.timer)
    timers.delete(taskId)
  }
}

function schedule(taskId: string, attemptId: string): void {
  const entry = timers.get(taskId)
  if (entry && entry.attemptId === attemptId) {
    window.clearTimeout(entry.timer)
  }
  const state = useDemoStore.getState()
  const task = state.tasks.find((item) => item.id === taskId)
  if (
    !task ||
    task.activeAttempt !== attemptsIndexOf(task, attemptId) ||
    task.attempts.at(-1)?.id !== attemptId
  ) {
    return
  }
  if (task.status !== 'queued' && task.status !== 'running') return
  const epoch = state.epoch
  const delay = state.flags.slowNetwork ? 1_400 : 420
  const timer = window.setTimeout(() => {
    const current = useDemoStore.getState()
    const latest = current.tasks.find((item) => item.id === taskId)
    if (
      !latest ||
      current.epoch !== epoch ||
      latest.activeAttempt !== task.activeAttempt
    ) {
      return
    }
    const attempt = latest.attempts[latest.activeAttempt]
    if (!attempt || attempt.id !== attemptId) return
    if (
      latest.status === 'cancelled' ||
      latest.status === 'failed' ||
      latest.status === 'succeeded'
    ) {
      return
    }
    if (latest.status === 'queued') {
      current.updateTask(taskId, {
        status: 'running',
        progress: 8,
        attempts: latest.attempts.map((item) =>
          item.id === attemptId ? { ...item, status: 'running' } : item
        ),
      })
      schedule(taskId, attemptId)
      return
    }
    const tick = 9 + Math.floor(Math.random() * 15)
    const nextProgress = Math.min(100, latest.progress + tick)
    if (nextProgress < 100) {
      current.updateTask(taskId, {
        progress: nextProgress,
        attempts: latest.attempts.map((item) =>
          item.id === attemptId ? { ...item, status: 'running' } : item
        ),
      })
      schedule(taskId, attemptId)
      return
    }
    completeTask(taskId, attemptId)
  }, delay)
  timers.set(taskId, { timer, attemptId, epoch })
}

function attemptsIndexOf(task: MediaTask, attemptId: string): number {
  return task.attempts.findIndex((attempt) => attempt.id === attemptId)
}

function completeTask(taskId: string, attemptId: string): void {
  const state = useDemoStore.getState()
  const task = state.tasks.find((item) => item.id === taskId)
  if (!task || task.attempts[task.activeAttempt]?.id !== attemptId) return
  if (
    task.status === 'cancelled' ||
    task.status === 'failed' ||
    task.status === 'succeeded'
  ) {
    return
  }
  const attempt = task.attempts[task.activeAttempt]
  if (!attempt) return
  if (attempt.failNext) {
    failTask(taskId, attemptId, 'Injected demo failure')
    return
  }
  if (attempt.quotaNext) {
    failTask(taskId, attemptId, '演示额度不足：本次任务未扣费')
    return
  }
  const requested = Number(/(\d+)/.exec(task.params.count ?? '1')?.[1] ?? 1)
  let maxCount = 4
  if (task.category === 'image') maxCount = 50
  if (task.category === 'audio') maxCount = 50
  const count = Math.max(
    1,
    Math.min(Number.isFinite(requested) ? requested : 1, maxCount)
  )
  const artifacts = Array.from({ length: count }, () =>
    buildArtifact(task.category, task.params)
  )
  const artifact = artifacts[0]
  if (!artifact) return
  const now = Date.now()
  const generated = artifacts.map((item, index) => {
    const fixture = FIXTURES.find((entry) => entry.url === item.url)
    return fixture ? { item, fixture, assetId: newId('asset'), index } : null
  })
  const withAssets = artifacts.map((item) => {
    const match = generated.find((entry) => entry?.item === item)
    return match ? { ...item, assetId: match.assetId } : item
  })
  state.updateTask(taskId, {
    status: 'succeeded',
    progress: 100,
    finishedAt: now,
    artifact: withAssets[0] ?? artifact,
    artifacts: withAssets,
    attempts: task.attempts.map((attempt) =>
      attempt.id === attemptId
        ? { ...attempt, status: 'succeeded', finishedAt: now, error: undefined }
        : attempt
    ),
  })
  generated.forEach((entry) => {
    if (!entry) return
    const { fixture, assetId, index } = entry
    state.addAsset({
      id: assetId,
      name: `${task.modelName} · ${fixture.title}${count > 1 ? ` ${index + 1}` : ''}`,
      mime: fixture.mime,
      size: fixture.bytes,
      kind: task.category,
      createdAt: now + index,
      url: fixture.url,
      source: 'generated',
    })
  })
  if (task.category === 'audio' && task.params.voiceId) {
    state.markVoiceUsed(task.params.voiceId)
  }
  clearTimer(taskId)
  state.setToast({
    id: newId('toast'),
    title: translate('task.toastCompleted', state.language),
    description: `${task.modelName} · ${artifact.title}`,
    variant: 'success',
  })
}

function failTask(taskId: string, attemptId: string, reason: string): void {
  const state = useDemoStore.getState()
  const task = state.tasks.find((item) => item.id === taskId)
  if (!task || task.attempts[task.activeAttempt]?.id !== attemptId) return
  const now = Date.now()
  state.updateTask(taskId, {
    status: 'failed',
    failureReason: reason,
    finishedAt: now,
    attempts: task.attempts.map((attempt) =>
      attempt.id === attemptId
        ? { ...attempt, status: 'failed', finishedAt: now, error: reason }
        : attempt
    ),
  })
  state.refundLedger(taskId, attemptId)
  clearTimer(taskId)
  state.setToast({
    id: newId('toast'),
    title: translate('task.toastFailedRefunded', state.language),
    description: reason,
    variant: 'error',
  })
}

function prepareAttempt(task: MediaTask): TaskAttempt {
  const index = task.attempts.length
  const quotaNext = useDemoStore.getState().flags.quotaNextTask
  if (quotaNext) useDemoStore.getState().setFlag('quotaNextTask', false)
  const failNext = useDemoStore.getState().flags.failNextTask
  if (failNext) useDemoStore.getState().setFlag('failNextTask', false)
  const attempt: TaskAttempt = {
    id: newId('attempt'),
    index,
    status: 'queued',
    startedAt: Date.now(),
    ledgerId: newId('ledger'),
    quotaNext,
    failNext,
  }
  const ledger = {
    id: attempt.ledgerId ?? newId('ledger'),
    taskId: task.id,
    attemptId: attempt.id,
    amount: taskEstimate(task.category),
    createdAt: Date.now(),
    status: 'charged' as const,
    reason: `${task.category} · ${task.modelName}`,
  }
  useDemoStore.getState().addLedger(ledger)
  return attempt
}

export function startMediaTask(input: MediaTaskInput): string {
  const model = MODELS.find((item) => item.id === input.modelId)
  const id = newId('task')
  const now = Date.now()
  const base: MediaTask = {
    id,
    category: input.category,
    modelId: input.modelId,
    modelName: model?.name ?? input.modelId,
    prompt: input.prompt,
    status: 'queued',
    progress: 0,
    createdAt: now,
    params: input.params,
    materials: input.materials,
    referenceMethod: deriveReferenceMethod(input.params, input.materials),
    webSearch: parseWebSearch(input.params),
    attempts: [],
    activeAttempt: 0,
    charged: false,
  }
  const attempt = prepareAttempt(base)
  const task: MediaTask = {
    ...base,
    status: 'queued',
    attempts: [attempt],
    activeAttempt: 0,
  }
  const state = useDemoStore.getState()
  state.addTask(task)
  schedule(id, attempt.id)
  return id
}

export function retryMediaTask(taskId: string): void {
  const state = useDemoStore.getState()
  const task = state.tasks.find((item) => item.id === taskId)
  if (!task) return
  clearTimer(taskId)
  const attempt = prepareAttempt(task)
  const attempts = task.attempts.map((item) =>
    item.status === 'running'
      ? { ...item, status: 'cancelled' as TaskStatus, finishedAt: Date.now() }
      : item
  )
  const next: MediaTask = {
    ...task,
    status: 'queued',
    progress: 0,
    finishedAt: undefined,
    error: undefined,
    failureReason: undefined,
    attempts: [...attempts, attempt],
    activeAttempt: attempts.length,
  }
  state.updateTask(taskId, next)
  schedule(taskId, attempt.id)
}

export function cancelMediaTask(taskId: string): void {
  const state = useDemoStore.getState()
  const task = state.tasks.find((item) => item.id === taskId)
  if (!task) return
  const attempt = task.attempts[task.activeAttempt]
  clearTimer(taskId)
  state.updateTask(taskId, {
    status: 'cancelled',
    finishedAt: Date.now(),
    attempts: task.attempts.map((item) =>
      item.id === attempt?.id
        ? { ...item, status: 'cancelled', finishedAt: Date.now() }
        : item
    ),
  })
  if (attempt?.id) state.refundLedger(taskId, attempt.id)
}

export function deleteAgentRunWithTasks(id: string): void {
  const state = useDemoStore.getState()
  const run = state.agentRuns.find((item) => item.id === id)
  if (!run) return
  if (
    typeof run.id === 'string' &&
    run.id.trim() &&
    typeof run.agentId === 'string' &&
    run.agentId.trim()
  ) {
    for (const task of state.tasks) {
      if (
        (task.status === 'queued' || task.status === 'running') &&
        task.params.sourceAgent === run.agentId &&
        task.params.sourceRunId === run.id
      ) {
        cancelMediaTask(task.id)
      }
    }
  }
  state.deleteAgentRun(run.id)
}

export function deleteMediaTask(taskId: string): void {
  const state = useDemoStore.getState()
  const task = state.tasks.find((item) => item.id === taskId)
  if (task && (task.status === 'running' || task.status === 'queued')) {
    cancelMediaTask(taskId)
  }
  clearTimer(taskId)
  state.deleteTask(taskId)
}

export function clearMediaTasks(mode: 'failed' | 'all'): void {
  const state = useDemoStore.getState()
  const targets =
    mode === 'all'
      ? state.tasks
      : state.tasks.filter(
          (task) => task.status === 'failed' || task.status === 'cancelled'
        )
  for (const task of targets) {
    clearTimer(task.id)
    if (task.status === 'running' || task.status === 'queued') {
      const attempt = task.attempts[task.activeAttempt]
      if (attempt?.id) state.refundLedger(task.id, attempt.id)
    }
  }
  state.clearTasks(mode)
}

export function abortAllTimers(): void {
  for (const entry of timers.values()) window.clearTimeout(entry.timer)
  timers.clear()
}

export function resumePendingTasks(): void {
  const state = useDemoStore.getState()
  for (const task of state.tasks) {
    if (task.status !== 'running' && task.status !== 'queued') continue
    const attempt = task.attempts[task.activeAttempt]
    if (!attempt) continue
    if (!state.ledger.some((entry) => entry.attemptId === attempt.id)) {
      state.addLedger({
        id: attempt.ledgerId ?? newId('ledger'),
        taskId: task.id,
        attemptId: attempt.id,
        amount: taskEstimate(task.category),
        createdAt: Date.now(),
        status: 'charged',
        reason: `${task.category} · ${task.modelName}`,
      })
    }
    schedule(task.id, attempt.id)
  }
}

export function isTaskRunning(task: MediaTask): boolean {
  return task.status === 'queued' || task.status === 'running'
}
