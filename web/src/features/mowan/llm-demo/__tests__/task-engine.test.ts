/* oxlint-disable typescript/no-non-null-assertion -- test assertions intentionally narrow store fixtures */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  abortAllTimers,
  cancelMediaTask,
  deleteMediaTask,
  isTaskRunning,
  resumePendingTasks,
  retryMediaTask,
  startMediaTask,
} from '../lib/task-engine'
import { useDemoStore } from '../store'

const input = {
  category: 'image' as const,
  modelId: 'image-001',
  prompt: 'local test prompt',
  params: { count: '1条', ratio: '16:9 横屏' },
  materials: [],
}

const customVoice = {
  id: 'voice-test',
  name: '测试克隆音色',
  category: '我的音色',
  gender: 'female' as const,
  languages: '中文',
  style: '自然',
  url: '/llm-demo/fixtures/voice.mp3',
  custom: true,
  createdAt: 1,
  expiresAt: Date.now() + 86_400_000,
}

const voiceInput = {
  category: 'audio' as const,
  modelId: 'audio-002',
  prompt: '本地克隆语音测试',
  params: {
    mode: '语音合成',
    voice: customVoice.name,
    voiceId: customVoice.id,
  },
  materials: [],
}

function currentTask(taskId: string) {
  return useDemoStore.getState().tasks.find((task) => task.id === taskId)
}

describe('media task lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    abortAllTimers()
    useDemoStore.getState().resetDemo()
  })

  afterEach(() => {
    abortAllTimers()
    vi.useRealTimers()
  })

  it('charges exactly one ledger entry and completes from a real local fixture', () => {
    const taskId = startMediaTask(input)
    expect(isTaskRunning(currentTask(taskId)!)).toBe(true)
    expect(useDemoStore.getState().ledger).toHaveLength(1)
    expect(useDemoStore.getState().ledger[0].status).toBe('charged')

    vi.advanceTimersByTime(30_000)
    const task = currentTask(taskId)!
    expect(task.status).toBe('succeeded')
    expect(task.progress).toBe(100)
    expect(task.artifact?.url).toContain('/llm-demo/fixtures/')
    expect(useDemoStore.getState().ledger).toHaveLength(1)
  })

  it('freezes reference method and web search from the submitted snapshot', () => {
    const imageTaskId = startMediaTask({
      category: 'video',
      modelId: 'video-009',
      prompt: 'image reference',
      params: { mode: '全能参考', webSearch: '关闭', count: '1条' },
      materials: [
        {
          id: 'image-ref',
          name: 'image.png',
          mime: 'image/png',
          size: 10,
          kind: 'image',
          url: '',
        },
      ],
    })
    const videoTaskId = startMediaTask({
      category: 'video',
      modelId: 'video-009',
      prompt: 'video reference',
      params: { mode: '全能参考', webSearch: '联网搜索', count: '1条' },
      materials: [
        {
          id: 'video-ref',
          name: 'video.mp4',
          mime: 'video/mp4',
          size: 10,
          kind: 'video',
          url: '',
        },
      ],
    })

    expect(currentTask(imageTaskId)).toMatchObject({
      referenceMethod: 'reference',
      webSearch: false,
    })
    expect(currentTask(videoTaskId)).toMatchObject({
      referenceMethod: 'reference',
      webSearch: true,
    })
  })

  it('creates one artifact per requested image and registers all of them', () => {
    const taskId = startMediaTask({
      ...input,
      params: { ...input.params, count: '3条' },
    })
    vi.advanceTimersByTime(30_000)
    const task = currentTask(taskId)!
    expect(task.status).toBe('succeeded')
    expect(task.artifacts).toHaveLength(3)
    expect(new Set(task.artifacts?.map((item) => item.id)).size).toBe(3)
    expect(
      useDemoStore
        .getState()
        .assets.filter((asset) =>
          task.artifacts?.some((item) => item.assetId === asset.id)
        )
    ).toHaveLength(3)
  })

  it.each([20, 50])(
    'honours the declared %i-audio count without silently truncating it',
    (count) => {
      const taskId = startMediaTask({
        category: 'audio',
        modelId: 'audio-001',
        prompt: `生成 ${count} 条本地音频样例`,
        params: { count: `${count}条`, format: 'MP3' },
        materials: [],
      })
      vi.advanceTimersByTime(30_000)
      const task = currentTask(taskId)!
      expect(task.status).toBe('succeeded')
      expect(task.params.count).toBe(`${count}条`)
      expect(task.artifacts).toHaveLength(count)
      expect(new Set(task.artifacts?.map((item) => item.id)).size).toBe(count)
      expect(new Set(task.artifacts?.map((item) => item.assetId)).size).toBe(
        count
      )
      expect(
        useDemoStore
          .getState()
          .assets.filter((asset) =>
            task.artifacts?.some((item) => item.assetId === asset.id)
          )
      ).toHaveLength(count)
    }
  )

  it('refunds once on cancel and never resurrects after stale timers fire', () => {
    const taskId = startMediaTask(input)
    vi.advanceTimersByTime(1_000)
    cancelMediaTask(taskId)
    expect(currentTask(taskId)?.status).toBe('cancelled')
    expect(useDemoStore.getState().ledger[0].status).toBe('refunded')
    expect(useDemoStore.getState().flags.refunds).toBe(1)

    vi.advanceTimersByTime(30_000)
    expect(currentTask(taskId)?.status).toBe('cancelled')
    expect(useDemoStore.getState().tasks).toHaveLength(1)
  })

  it('does not resurrect a task deleted while running', () => {
    const taskId = startMediaTask(input)
    deleteMediaTask(taskId)
    expect(currentTask(taskId)).toBeUndefined()
    vi.advanceTimersByTime(30_000)
    expect(currentTask(taskId)).toBeUndefined()
  })

  it('keeps previous attempts when retrying and charges only the new attempt', () => {
    useDemoStore.getState().setFlag('failNextTask', true)
    const taskId = startMediaTask(input)
    vi.advanceTimersByTime(30_000)
    expect(currentTask(taskId)?.status).toBe('failed')
    expect(useDemoStore.getState().ledger[0].status).toBe('refunded')

    retryMediaTask(taskId)
    const retried = currentTask(taskId)!
    expect(retried.attempts).toHaveLength(2)
    expect(retried.activeAttempt).toBe(1)
    expect(useDemoStore.getState().ledger).toHaveLength(2)
    vi.advanceTimersByTime(30_000)
    expect(currentTask(taskId)?.status).toBe('succeeded')
  })

  it('activates a custom voice only after a successful audio task', () => {
    useDemoStore.setState({ customVoices: [{ ...customVoice }] })
    const markVoiceUsed = vi.spyOn(useDemoStore.getState(), 'markVoiceUsed')
    const taskId = startMediaTask(voiceInput)
    expect(useDemoStore.getState().customVoices[0]?.expiresAt).toBe(
      customVoice.expiresAt
    )
    vi.advanceTimersByTime(30_000)
    expect(currentTask(taskId)?.status).toBe('succeeded')
    expect(useDemoStore.getState().customVoices[0]?.expiresAt).toBeUndefined()
    vi.advanceTimersByTime(30_000)
    expect(markVoiceUsed).toHaveBeenCalledTimes(1)
  })

  it('does not activate a custom voice on failure and activates only after retry succeeds', () => {
    useDemoStore.setState({ customVoices: [{ ...customVoice }] })
    useDemoStore.getState().setFlag('failNextTask', true)
    const taskId = startMediaTask(voiceInput)
    vi.advanceTimersByTime(30_000)
    expect(currentTask(taskId)?.status).toBe('failed')
    expect(useDemoStore.getState().customVoices[0]?.expiresAt).toBe(
      customVoice.expiresAt
    )

    retryMediaTask(taskId)
    vi.advanceTimersByTime(30_000)
    expect(currentTask(taskId)?.status).toBe('succeeded')
    expect(useDemoStore.getState().customVoices[0]?.expiresAt).toBeUndefined()
  })

  it('does not activate a custom voice when the task is cancelled', () => {
    useDemoStore.setState({ customVoices: [{ ...customVoice }] })
    const taskId = startMediaTask(voiceInput)
    vi.advanceTimersByTime(1_000)
    cancelMediaTask(taskId)
    vi.advanceTimersByTime(30_000)
    expect(currentTask(taskId)?.status).toBe('cancelled')
    expect(useDemoStore.getState().customVoices[0]?.expiresAt).toBe(
      customVoice.expiresAt
    )
  })

  it('binds the quota gate to the submitted attempt rather than an older completion', () => {
    const oldTask = startMediaTask(input)
    vi.advanceTimersByTime(500)
    expect(currentTask(oldTask)?.status).toBe('running')
    useDemoStore.getState().setFlag('quotaNextTask', true)

    const nextTask = startMediaTask(input)
    expect(useDemoStore.getState().flags.quotaNextTask).toBe(false)
    vi.advanceTimersByTime(30_000)

    expect(currentTask(oldTask)?.status).toBe('succeeded')
    expect(currentTask(nextTask)?.status).toBe('failed')
    expect(currentTask(nextTask)?.failureReason).toContain('额度不足')
  })

  it('fails and refunds exactly the quota-gated task once', () => {
    useDemoStore.getState().setFlag('quotaNextTask', true)
    const taskId = startMediaTask(input)
    vi.advanceTimersByTime(30_000)
    const task = currentTask(taskId)!
    expect(task.status).toBe('failed')
    expect(useDemoStore.getState().flags.quotaNextTask).toBe(false)
    expect(
      useDemoStore.getState().ledger.find((entry) => entry.taskId === taskId)
        ?.status
    ).toBe('refunded')
    expect(useDemoStore.getState().tasks).toHaveLength(1)
  })

  it('does not let an older completion consume the next-failure flag', () => {
    const oldTask = startMediaTask(input)
    vi.advanceTimersByTime(500)
    useDemoStore.getState().setFlag('failNextTask', true)

    const nextTask = startMediaTask(input)
    expect(useDemoStore.getState().flags.failNextTask).toBe(false)
    vi.advanceTimersByTime(30_000)

    expect(currentTask(oldTask)?.status).toBe('succeeded')
    expect(currentTask(nextTask)?.status).toBe('failed')
    expect(
      useDemoStore.getState().ledger.find((entry) => entry.taskId === nextTask)
        ?.status
    ).toBe('refunded')
  })

  it('keeps the next-failure flag available when an older task is cancelled', () => {
    const oldTask = startMediaTask(input)
    useDemoStore.getState().setFlag('failNextTask', true)
    cancelMediaTask(oldTask)
    expect(useDemoStore.getState().flags.failNextTask).toBe(true)

    const nextTask = startMediaTask(input)
    expect(useDemoStore.getState().flags.failNextTask).toBe(false)
    vi.advanceTimersByTime(30_000)
    expect(currentTask(nextTask)?.status).toBe('failed')
  })

  it('captures a freshly armed failure flag on a retry attempt', () => {
    useDemoStore.getState().setFlag('failNextTask', true)
    const taskId = startMediaTask(input)
    vi.advanceTimersByTime(30_000)
    expect(currentTask(taskId)?.status).toBe('failed')

    useDemoStore.getState().setFlag('failNextTask', true)
    retryMediaTask(taskId)
    expect(useDemoStore.getState().flags.failNextTask).toBe(false)
    vi.advanceTimersByTime(30_000)
    expect(currentTask(taskId)?.status).toBe('failed')
    expect(currentTask(taskId)?.attempts).toHaveLength(2)
  })

  it('does not let an older failure clear a newer failure flag', () => {
    useDemoStore.getState().setFlag('failNextTask', true)
    const oldTask = startMediaTask(input)
    useDemoStore.getState().setFlag('failNextTask', true)
    vi.advanceTimersByTime(30_000)
    expect(currentTask(oldTask)?.status).toBe('failed')
    expect(useDemoStore.getState().flags.failNextTask).toBe(true)

    const nextTask = startMediaTask(input)
    vi.advanceTimersByTime(30_000)
    expect(currentTask(nextTask)?.status).toBe('failed')
  })

  it('clears an armed failure flag on demo reset with no leaked timer work', () => {
    useDemoStore.getState().setFlag('failNextTask', true)
    const oldTask = startMediaTask(input)
    useDemoStore.getState().resetDemo()
    expect(useDemoStore.getState().flags.failNextTask).toBe(false)
    expect(currentTask(oldTask)).toBeUndefined()
    vi.advanceTimersByTime(30_000)
    expect(useDemoStore.getState().tasks).toHaveLength(0)
  })

  it('resumes a pending task after refresh without duplicating its ledger entry', () => {
    const taskId = startMediaTask(input)
    abortAllTimers()
    useDemoStore.getState().setFlag('slowNetwork', false)
    resumePendingTasks()
    expect(useDemoStore.getState().ledger).toHaveLength(1)
    vi.advanceTimersByTime(30_000)
    expect(currentTask(taskId)?.status).toBe('succeeded')
    expect(useDemoStore.getState().ledger).toHaveLength(1)
  })

  it('reset clears tasks, ledger and old callbacks', () => {
    const taskId = startMediaTask(input)
    useDemoStore.getState().resetDemo()
    expect(currentTask(taskId)).toBeUndefined()
    expect(useDemoStore.getState().ledger).toHaveLength(0)
    vi.advanceTimersByTime(30_000)
    expect(useDemoStore.getState().tasks).toHaveLength(0)
  })
})
