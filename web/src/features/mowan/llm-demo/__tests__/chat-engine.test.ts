import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  abortAllChatRuns,
  runAssistantReply,
  stopReply,
  takeSnapshot,
} from '../lib/chat-engine'
import { useDemoStore } from '../store'
import type { ChatMessage } from '../types'

function seedThread() {
  const state = useDemoStore.getState()
  const message: ChatMessage = {
    id: 'user-1',
    role: 'user',
    content: '请检索资料并回答',
    createdAt: Date.now(),
    status: 'done',
    attachments: [],
  }
  return state.createThread('chat-002', message)
}

describe('chat snapshot and streaming', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    abortAllChatRuns()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({ language: 'en' })
    useDemoStore.getState().updateAssetText('asset-seed-text', 'seed text')
  })

  afterEach(() => {
    abortAllChatRuns()
    vi.useRealTimers()
  })

  it('uses the settings captured at submit time, not later edits', () => {
    const threadId = seedThread()
    const snapshot = takeSnapshot('turbo')
    useDemoStore.getState().saveSettings({
      ...useDemoStore.getState().settings,
      webSearch: false,
      longTermMemory: false,
      deepResearch: false,
    })
    const messageId = runAssistantReply(
      threadId,
      '请检索资料并回答',
      'chat-002',
      [],
      snapshot
    )
    vi.advanceTimersByTime(20_000)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.status).toBe('done')
    expect(message?.meta?.searched).toBeGreaterThan(0)
    expect(message?.meta?.simulated).toBe(true)
  })

  it('stops a streamed reply without later chunks overwriting it', () => {
    const threadId = seedThread()
    const messageId = runAssistantReply(
      threadId,
      '写一段说明',
      'chat-002',
      [],
      takeSnapshot()
    )
    vi.advanceTimersByTime(100)
    stopReply(threadId, messageId)
    const stopped = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(stopped?.status).toBe('stopped')
    const frozen = stopped?.content
    vi.advanceTimersByTime(20_000)
    const latest = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(latest?.content).toBe(frozen)
  })

  it('does not publish a confirmed media plan after a demo reset', () => {
    const threadId = seedThread()
    const snapshot = takeSnapshot()
    snapshot.mediaProcessing = {
      operationId: 'trim',
      title: '截取',
      url: '/llm-demo/fixtures/trimmed.mp4',
      mime: 'video/mp4',
      inputName: 'clip.mp4',
      params: { start: 0, end: 2 },
    }
    runAssistantReply(
      threadId,
      '截取这个视频的 0 到 2 秒',
      'chat-002',
      [],
      snapshot
    )
    vi.advanceTimersByTime(100)
    useDemoStore.getState().resetDemo()
    vi.advanceTimersByTime(20_000)

    expect(useDemoStore.getState().threads).toHaveLength(0)
    expect(
      useDemoStore
        .getState()
        .assets.some((asset) => asset.name.includes('trimmed'))
    ).toBe(false)
  })

  it('publishes the confirmed local media plan as the chat artifact', () => {
    const threadId = seedThread()
    const snapshot = takeSnapshot()
    snapshot.mediaProcessing = {
      operationId: 'extract',
      title: '提取音轨',
      url: '/llm-demo/fixtures/extracted-audio.mp3',
      mime: 'audio/mpeg',
      inputName: 'clip.mp4',
      params: {},
    }
    const messageId = runAssistantReply(
      threadId,
      '提取这个视频的音轨',
      'chat-002',
      [],
      snapshot
    )
    vi.advanceTimersByTime(20_000)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.status).toBe('done')
    expect(message?.content).not.toContain('生成视频')
    expect(message?.artifacts).toHaveLength(1)
    expect(message?.artifacts?.[0]).toMatchObject({
      kind: 'audio',
      title: '提取音轨',
      url: '/llm-demo/fixtures/extracted-audio.mp3',
    })
  })

  it('does not report video generation as disabled for a confirmed trim plan', () => {
    const threadId = seedThread()
    const snapshot = takeSnapshot()
    snapshot.settings.videoGen = false
    snapshot.mediaProcessing = {
      operationId: 'trim',
      title: '截取',
      url: '/llm-demo/fixtures/trimmed.mp4',
      mime: 'video/mp4',
      inputName: '演示短片.mp4',
      params: { start: 0, end: 2 },
    }
    const messageId = runAssistantReply(
      threadId,
      '请做音视频处理：把演示视频截取为2秒，先让我确认参数。',
      'chat-002',
      [],
      snapshot
    )
    vi.advanceTimersByTime(20_000)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.content).not.toContain('未启用能力')
    expect(message?.content).not.toContain('生成视频')
    expect(message?.artifacts?.[0]).toMatchObject({
      kind: 'video',
      title: '截取',
      url: '/llm-demo/fixtures/trimmed.mp4',
    })
  })

  it('still reports the video-generation switch for an explicit new video request', () => {
    const threadId = seedThread()
    const snapshot = takeSnapshot()
    snapshot.settings.videoGen = false
    const messageId = runAssistantReply(
      threadId,
      '再生成一个新视频',
      'chat-002',
      [],
      snapshot
    )
    vi.advanceTimersByTime(20_000)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.content).toContain('未启用能力')
    expect(message?.content).toContain('生成视频')
    expect(message?.artifacts).toHaveLength(0)
  })

  it('keeps the generation warning for mixed trim plus explicit new video when videoGen is off', () => {
    const threadId = seedThread()
    const snapshot = takeSnapshot()
    snapshot.settings.videoGen = false
    snapshot.mediaProcessing = {
      operationId: 'trim',
      title: '截取',
      url: '/llm-demo/fixtures/trimmed.mp4',
      mime: 'video/mp4',
      inputName: '演示短片.mp4',
      params: { start: 0, end: 2 },
    }
    const messageId = runAssistantReply(
      threadId,
      '请把视频截取为2秒，确认参数后再生成一个新视频',
      'chat-002',
      [],
      snapshot
    )
    vi.advanceTimersByTime(20_000)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.content).toContain('未启用能力')
    expect(message?.content).toContain('生成视频')
    expect(message?.artifacts).toHaveLength(1)
    expect(message?.artifacts?.[0]?.title).toBe('截取')
  })

  it('adds a generated video alongside trim when the mixed request has videoGen on', () => {
    const threadId = seedThread()
    const snapshot = takeSnapshot()
    snapshot.settings.videoGen = true
    snapshot.mediaProcessing = {
      operationId: 'trim',
      title: '截取',
      url: '/llm-demo/fixtures/trimmed.mp4',
      mime: 'video/mp4',
      inputName: '演示短片.mp4',
      params: { start: 0, end: 2 },
    }
    const messageId = runAssistantReply(
      threadId,
      '请把视频截取为2秒，确认参数后再生成一个新视频',
      'chat-002',
      [],
      snapshot
    )
    vi.advanceTimersByTime(20_000)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.content).not.toContain('未启用能力')
    expect(message?.artifacts).toHaveLength(2)
    expect(message?.artifacts?.map((artifact) => artifact.title)).toEqual(
      expect.arrayContaining(['截取', '视频 1 · 本地样例'])
    )
    expect(message?.meta?.tools).toContain('media-processing')
    expect(message?.meta?.tools).toContain('video-generation')
  })

  it('catches up streamed text by wall clock when a timer callback is delayed', () => {
    const threadId = seedThread()
    const messageId = runAssistantReply(
      threadId,
      '写一段说明',
      'chat-002',
      [],
      takeSnapshot()
    )
    vi.setSystemTime(Date.now() + 5_000)
    vi.advanceTimersByTime(24)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.content.length).toBeGreaterThan(100)
  })

  it('creates a real chart artifact without dumping internal recall text', () => {
    const threadId = seedThread()
    const messageId = runAssistantReply(
      threadId,
      '用图表展示最近六个月的收入趋势',
      'chat-002',
      [],
      takeSnapshot()
    )
    vi.advanceTimersByTime(60_000)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.status).toBe('done')
    const chart = message?.artifacts?.find(
      (artifact) => artifact.kind === 'chart'
    )
    expect(chart).toBeTruthy()
    if (
      chart?.payload &&
      'categories' in chart.payload &&
      'series' in chart.payload
    ) {
      expect(chart.payload.categories.length).toBeGreaterThan(0)
      expect(chart.payload.series.length).toBeGreaterThan(0)
    }
    expect(message?.content).not.toContain('本地关键词召回')
    expect(message?.content).not.toContain('assistant:')
  })

  it('injects a chat failure once and leaves an actionable error', () => {
    const threadId = seedThread()
    useDemoStore.getState().setFlag('failNextChat', true)
    const messageId = runAssistantReply(
      threadId,
      '失败测试',
      'chat-002',
      [],
      takeSnapshot()
    )
    vi.advanceTimersByTime(1_000)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.status).toBe('error')
    expect(message?.error).toBeTruthy()
    expect(useDemoStore.getState().flags.failNextChat).toBe(false)
  })

  it('keeps partial text and a separate error when the stream disconnects', () => {
    const threadId = seedThread()
    const messageId = runAssistantReply(
      threadId,
      '断线保留测试',
      'chat-002',
      [],
      takeSnapshot()
    )
    vi.advanceTimersByTime(120)
    useDemoStore.getState().setFlag('disconnectNextChat', true)
    vi.advanceTimersByTime(200)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.status).toBe('error')
    expect(message?.content.length).toBeGreaterThan(0)
    expect(message?.error).toContain('disconnected')
  })

  it('stops at the task budget using the submit snapshot', () => {
    const threadId = seedThread()
    const snapshot = takeSnapshot()
    snapshot.settings.taskBudget = 1
    const messageId = runAssistantReply(
      threadId,
      '长回答预算测试',
      'chat-002',
      [],
      snapshot
    )
    vi.advanceTimersByTime(20_000)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.status).toBe('stopped')
    expect(message?.meta?.budgetStop).toBe(true)
  })

  it('does not write into a deleted thread', () => {
    const threadId = seedThread()
    runAssistantReply(threadId, '删除测试', 'chat-002', [], takeSnapshot())
    useDemoStore.getState().deleteThread(threadId)
    vi.advanceTimersByTime(20_000)
    expect(useDemoStore.getState().threads).toHaveLength(0)
  })

  it('reports zero carried history on the first turn and real earlier turns afterwards', () => {
    const threadId = seedThread()
    const settings = useDemoStore.getState().settings
    useDemoStore
      .getState()
      .saveSettings({ ...settings, carryHistory: true, recentTurns: '2' })
    const firstId = runAssistantReply(
      threadId,
      '第一轮',
      'chat-002',
      [],
      takeSnapshot()
    )
    vi.advanceTimersByTime(20_000)
    const first = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === firstId)
    expect(first?.meta?.usedHistory).toBe(0)

    useDemoStore.getState().addMessage(threadId, {
      id: 'user-2',
      role: 'user',
      content: '第二轮继续',
      createdAt: Date.now(),
      status: 'done',
      attachments: [],
    })
    const secondId = runAssistantReply(
      threadId,
      '第二轮继续',
      'chat-002',
      [],
      takeSnapshot()
    )
    vi.advanceTimersByTime(20_000)
    const second = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === secondId)
    expect(second?.meta?.usedHistory).toBe(1)
    expect(second?.meta?.historySamples).toHaveLength(1)
    expect(second?.meta?.historySamples?.join(' ')).toContain('请检索资料')
    expect(second?.meta?.snapshot?.settings.carryHistory).toBe(true)
  })

  it('strips generated artifacts when the task budget is exceeded', () => {
    const threadId = seedThread()
    const snapshot = takeSnapshot()
    snapshot.settings.imageGen = true
    snapshot.settings.taskBudget = 1
    const messageId = runAssistantReply(
      threadId,
      '生成一张图片',
      'chat-002',
      [],
      snapshot
    )
    vi.advanceTimersByTime(20_000)
    const message = useDemoStore
      .getState()
      .threads[0].messages.find((item) => item.id === messageId)
    expect(message?.meta?.budgetStop).toBe(true)
    expect(message?.artifacts ?? []).toHaveLength(0)
  })
})
