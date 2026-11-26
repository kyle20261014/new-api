import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  abortAllChatRuns,
  historyFor,
  restoreChatSnapshot,
  runAssistantReply,
  takeSnapshot,
} from '../lib/chat-engine'
import { clearDocumentSummaryCache } from '../lib/document-summary-cache'
import { useDemoStore } from '../store'
import type { AttachmentRef, ChatMessage } from '../types'

function message(
  id: string,
  role: ChatMessage['role'],
  content: string
): ChatMessage {
  return { id, role, content, createdAt: 1, status: 'done', attachments: [] }
}
function seed() {
  const state = useDemoStore.getState()
  state.saveSettings({
    ...state.settings,
    webSearch: false,
    pageRead: false,
    longTermMemory: false,
    autoRecall: false,
    carryHistory: false,
    historyRecall: true,
  })
  const id = state.createThread(
    'chat-002',
    message('old-user', 'user', 'Project kestrel launch date is May 19.')
  )
  state.addMessage(
    id,
    message(
      'old-assistant',
      'assistant',
      'Confirmed kestrel launch date May 19.'
    )
  )
  return id
}
function replyIn(threadId: string, id: string): ChatMessage {
  const reply = useDemoStore
    .getState()
    .threads.find((t) => t.id === threadId)
    ?.messages.find((m) => m.id === id)
  if (!reply) throw new Error('Expected reply in original thread')
  return reply
}
function finish(
  threadId: string,
  prompt: string,
  snapshot = takeSnapshot(),
  attachments: AttachmentRef[] = []
) {
  const id = runAssistantReply(
    threadId,
    prompt,
    'chat-002',
    attachments,
    snapshot
  )
  vi.advanceTimersByTime(30_000)
  return replyIn(threadId, id)
}

describe('A11 recall sources and A22 partial failures', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    abortAllChatRuns()
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({ language: 'en' })
  })
  afterEach(() => {
    abortAllChatRuns()
    vi.useRealTimers()
    localStorage.clear()
  })

  it('preserves already streamed content when disconnection is injected later', () => {
    const threadId = seed()
    useDemoStore
      .getState()
      .addMessage(threadId, message('current', 'user', 'continue'))
    const id = runAssistantReply(
      threadId,
      'continue',
      'chat-002',
      [],
      takeSnapshot()
    )
    vi.advanceTimersByTime(100)
    const partial = replyIn(threadId, id).content
    expect(partial.length).toBeGreaterThan(0)
    useDemoStore.getState().setFlag('disconnectNextChat', true)
    vi.advanceTimersByTime(20)
    const failed = replyIn(threadId, id)
    expect(failed.content).toBe(partial)
    expect(failed.error).toContain('disconnected')
    expect(failed.status).toBe('error')
    expect(failed.reasoningDone).toBe(true)
    vi.advanceTimersByTime(30_000)
    expect(replyIn(threadId, id).content).toBe(partial)
  })

  it('recalls related older text with carry OFF without reporting it as carried history', () => {
    const threadId = seed()
    const snapshot = takeSnapshot()
    snapshot.history = historyFor(
      useDemoStore.getState().threads[0],
      snapshot.settings
    )
    const reply = finish(threadId, 'When is kestrel launch?', snapshot)
    expect(reply.meta?.usedHistory).toBe(0)
    expect(reply.meta?.tools).toContain('history-recall')
    expect(reply.content).toContain('May 19')
    expect(reply.meta?.snapshot?.context?.recall?.history[0].source).toBe(
      'history'
    )
  })

  it('auto recall uses a related frozen document and current conversation without long term memory', () => {
    const threadId = seed()
    useDemoStore.getState().addAsset({
      id: 'doc',
      kind: 'text',
      name: 'Launch notes',
      text: 'kestrel budget is 42 units',
      mime: 'text/plain',
      size: 27,
      source: 'upload',
      createdAt: 1,
    })
    const snapshot = takeSnapshot()
    snapshot.settings.autoRecall = true
    const reply = finish(threadId, 'kestrel launch budget', snapshot)
    expect(reply.meta?.tools).toContain('auto-recall')
    const used = reply.meta?.snapshot?.context?.recall?.used ?? []
    expect(used.map((s) => s.source)).toContain('history')
    expect(used.map((s) => s.source)).toContain('document')
    expect(reply.content).toContain('42 units')
  })

  it('retry uses original history and unattached document candidates after later edits', () => {
    const threadId = seed()
    useDemoStore.getState().addAsset({
      id: 'doc',
      kind: 'text',
      name: 'Launch notes',
      text: 'kestrel budget is 42 units',
      mime: 'text/plain',
      size: 27,
      source: 'upload',
      createdAt: 1,
    })
    const snapshot = takeSnapshot()
    snapshot.settings.autoRecall = true
    const original = finish(threadId, 'kestrel launch budget', snapshot)
    const saved = original.meta?.snapshot
    if (!saved) throw new Error('Expected saved request')
    useDemoStore
      .getState()
      .addMessage(
        threadId,
        message('future', 'user', 'kestrel launch date moved to December')
      )
    useDemoStore
      .getState()
      .addMessage(
        threadId,
        message('future-answer', 'assistant', 'kestrel costs 999 units now')
      )
    useDemoStore
      .getState()
      .updateAssetText('doc', 'kestrel budget is 999 units now')
    const replay = finish(threadId, 'mutated input', restoreChatSnapshot(saved))
    expect(replay.meta?.snapshot?.context?.recall).toEqual(
      original.meta?.snapshot?.context?.recall
    )
    expect(replay.content).toContain('42 units')
    expect(replay.content).not.toContain('999 units')
    expect(replay.content).not.toContain('December')
  })

  it('auto recall bounds actual admitted snippets by its estimated 2500 token allowance', () => {
    const threadId = seed()
    useDemoStore.getState().addAsset({
      id: 'big-doc',
      kind: 'text',
      name: 'Large kestrel notes',
      text: 'kestrel '.repeat(5000),
      mime: 'text/plain',
      size: 40000,
      source: 'upload',
      createdAt: 1,
    })
    const snapshot = takeSnapshot()
    snapshot.settings.autoRecall = true
    const reply = finish(threadId, 'kestrel', snapshot)
    const recall = reply.meta?.snapshot?.context?.recall
    expect(recall?.used.length).toBeGreaterThan(0)
    expect(recall?.tokens).toBeGreaterThan(0)
    expect(recall?.tokens).toBeLessThanOrEqual(2500)
    const actual = (recall?.used ?? [])
      .map((s) => `${s.source}:${s.label}\n${s.text}`)
      .join('\n')
    expect(recall?.tokens).toBe(Math.ceil(actual.length * 1.6))
    expect(
      reply.meta?.snapshot?.context?.toolResults.find(
        (result) => result.tool === 'auto-recall'
      )?.chunks
    ).toEqual([actual])
  })

  it('searches the frozen memory pool beyond the first three carried preferences', () => {
    const threadId = seed()
    const snapshot = takeSnapshot()
    snapshot.settings.autoRecall = true
    snapshot.settings.longTermMemory = true
    snapshot.memories = [
      'irrelevant-a',
      'irrelevant-b',
      'irrelevant-c',
      'kestrel budget is 42 units',
    ].map((content, index) => ({
      id: `memory-${index}`,
      content,
      category: 'preference',
      createdAt: 1,
      updatedAt: 1,
      source: 'manual',
    }))
    const reply = finish(threadId, 'kestrel budget', snapshot)
    expect(
      reply.meta?.snapshot?.context?.recall?.used.some(
        (source) => source.source === 'memory' && source.sourceId === 'memory-3'
      )
    ).toBe(true)
    expect(reply.content).toContain('42 units')
  })

  it('does not recall unrelated text or disabled history sources', () => {
    const threadId = seed()
    const unrelated = finish(threadId, 'astronomy nebula')
    expect(unrelated.meta?.tools).not.toContain('history-recall')
    const snapshot = takeSnapshot()
    snapshot.settings.historyRecall = false
    snapshot.settings.autoRecall = true
    const disabled = finish(threadId, 'kestrel', snapshot)
    expect(disabled.meta?.tools).not.toContain('history-recall')
    expect(disabled.meta?.snapshot?.context?.recall?.used).toEqual([])
  })

  it('records candidates but no actual auto usage when the tool loop cap blocks recall', () => {
    const threadId = seed()
    const snapshot = takeSnapshot()
    snapshot.settings.autoRecall = true
    snapshot.settings.maxToolLoops = 0
    const reply = finish(threadId, 'kestrel', snapshot)
    const recall = reply.meta?.snapshot?.context?.recall
    expect(recall?.candidates.length).toBeGreaterThan(0)
    expect(recall?.used).toEqual([])
    expect(recall?.history).toEqual([])
    expect(recall?.tokens).toBe(0)
    expect(reply.content).not.toContain('May 19')
  })

  it('restores a legacy snapshot without reading subsequently added history', () => {
    const threadId = seed()
    const original = finish(threadId, 'kestrel')
    const saved = original.meta?.snapshot
    if (!saved) throw new Error('Expected saved request')
    delete saved.recallHistory
    const reply = finish(threadId, 'kestrel', restoreChatSnapshot(saved))
    expect(reply.meta?.tools).not.toContain('history-recall')
    expect(reply.meta?.snapshot?.recallHistory).toEqual([])
  })

  it('does not transfer active-thread recall candidates to a new model thread', () => {
    seed()
    const snapshot = takeSnapshot()
    snapshot.settings.autoRecall = true
    const newThread = useDemoStore
      .getState()
      .createThread('chat-003', message('new-model', 'user', 'kestrel'))
    const reply = finish(newThread, 'kestrel', snapshot)
    expect(reply.meta?.snapshot?.recallHistory).toEqual([])
    expect(reply.meta?.tools).not.toContain('history-recall')
    expect(reply.content).not.toContain('May 19')
  })

  it('keeps real media reference names in recalled source text', () => {
    const threadId = seed()
    useDemoStore.getState().addMessage(threadId, {
      ...message('media', 'user', 'kestrel picture'),
      attachments: [
        {
          id: 'image',
          assetId: 'asset-1',
          kind: 'image',
          name: 'kestrel-launch.png',
          mime: 'image/png',
          size: 3,
          url: '/local/kestrel.png',
        },
      ],
    })
    useDemoStore
      .getState()
      .addMessage(
        threadId,
        message('media-answer', 'assistant', 'kestrel image received')
      )
    const reply = finish(threadId, 'kestrel picture')
    expect(reply.content).toContain('kestrel-launch.png')
    expect(
      reply.meta?.snapshot?.context?.recall?.history.some(
        (source) => source.sourceId === 'media'
      )
    ).toBe(true)
  })

  it('matches Chinese keywords in original document chunks without requiring spaces', () => {
    const threadId = seed()
    useDemoStore.getState().addAsset({
      id: 'zh-doc',
      kind: 'text',
      name: '发布记录',
      text: `${'无关段落。'.repeat(500)}猎隼发布的预算是四十二单位。`,
      mime: 'text/plain',
      size: 2600,
      source: 'upload',
      createdAt: 1,
    })
    const snapshot = takeSnapshot()
    snapshot.settings.autoRecall = true
    const reply = finish(threadId, '请问猎隼发布预算是多少', snapshot)
    expect(reply.content).toContain('四十二单位')
    expect(reply.meta?.snapshot?.context?.recall?.used[0].sourceId).toBe(
      'zh-doc'
    )
  })

  it.each(['failNextChat', 'timeoutNextChat'] as const)(
    'keeps an empty body when %s fails before streaming',
    (flag) => {
      const threadId = seed()
      useDemoStore.getState().setFlag(flag, true)
      const reply = finish(threadId, 'kestrel')
      expect(reply.content).toBe('')
      expect(reply.status).toBe('error')
      expect(reply.error).toBeTruthy()
      expect(reply.reasoningDone).toBe(true)
    }
  )

  it('reuses a document summary until the source text changes', () => {
    clearDocumentSummaryCache()
    const threadId = seed()
    const snapshot = takeSnapshot()
    snapshot.settings.docSummary = true
    snapshot.settings.contextOptimize = true
    snapshot.settings.docThreshold = 40
    snapshot.settings.maxSubmitTokens = 4000
    snapshot.documents = [
      {
        id: 'doc-cache',
        name: 'brief.txt',
        text: `Project kestrel launch brief. ${'Budget detail. '.repeat(30)}`,
      },
    ]
    const attachment: AttachmentRef = {
      id: 'doc-attachment',
      assetId: 'doc-cache',
      name: 'brief.txt',
      mime: 'text/plain',
      size: 800,
      kind: 'text',
      url: '',
    }

    useDemoStore
      .getState()
      .addMessage(threadId, message('doc-user-1', 'user', 'summarize brief'))
    const first = finish(threadId, 'summarize brief', snapshot, [attachment])
    expect(first.meta?.tools).toContain('document-summary')
    expect(first.content).toContain('已保存')

    useDemoStore
      .getState()
      .addMessage(threadId, message('doc-user-2', 'user', 'summarize brief'))
    const second = finish(threadId, 'summarize brief', snapshot, [attachment])
    expect(second.meta?.tools).not.toContain('document-summary')
    expect(second.content).toContain('已保存，复用')

    snapshot.documents[0].text = `${snapshot.documents[0].text} Budget revised.`
    useDemoStore
      .getState()
      .addMessage(threadId, message('doc-user-3', 'user', 'summarize brief'))
    const third = finish(threadId, 'summarize brief', snapshot, [attachment])
    expect(third.meta?.tools).toContain('document-summary')
  })

  it('filters unrelated cross-chat canaries and names the source thread', () => {
    const threadId = seed()
    const state = useDemoStore.getState()
    const other = state.createThread(
      'chat-002',
      message(
        'other-user',
        'user',
        'Project kestrel budget is forty-two units.'
      )
    )
    state.addMessage(
      other,
      message('other-reply', 'assistant', 'Kestrel budget confirmed.')
    )
    const unrelated = state.createThread(
      'chat-002',
      message(
        'canary-user',
        'user',
        'UNRELATED_BICYCLE_CANARY rides a bicycle in the park.'
      )
    )
    state.addMessage(
      unrelated,
      message('canary-reply', 'assistant', 'Bicycle note.')
    )
    state.setActiveThread(threadId)
    const snapshot = takeSnapshot()
    snapshot.settings.crossChatRecall = true
    snapshot.settings.carryHistory = false
    snapshot.settings.historyRecall = false
    snapshot.settings.autoRecall = false
    snapshot.settings.longTermMemory = false

    const reply = finish(threadId, 'What is the kestrel budget?', snapshot)

    expect(reply.meta?.tools).toContain('cross-chat')
    expect(reply.content).toContain('跨对话参考')
    expect(reply.content).toContain('Project kestrel budget')
    expect(reply.content).toContain('other-user')
    expect(reply.content).not.toContain('UNRELATED_BICYCLE_CANARY')
  })

  it('creates the requested video task count with a text-flow model', () => {
    const threadId = seed()
    const state = useDemoStore.getState()
    state.saveSettings({
      ...state.settings,
      videoGen: true,
      imageGen: false,
      audioGen: false,
      videoGenMax: 3,
    })
    state.addMessage(
      threadId,
      message('video-user', 'user', '生成3个视频：夜航灯塔')
    )
    finish(threadId, '生成3个视频：夜航灯塔')

    const tasks = useDemoStore
      .getState()
      .tasks.filter((task) => task.category === 'video')
    expect(tasks).toHaveLength(3)
    expect(tasks[0].modelId).not.toBe('video-001')
    expect(tasks[0].modelId).toBe('video-025')
  })

  it('creates the requested audio music task count with the music model', () => {
    const threadId = seed()
    const state = useDemoStore.getState()
    state.saveSettings({
      ...state.settings,
      videoGen: false,
      imageGen: false,
      audioGen: true,
      audioGenMax: 3,
    })
    state.addMessage(
      threadId,
      message('audio-user', 'user', '生成3段音乐：雨夜爵士')
    )
    finish(threadId, '生成3段音乐：雨夜爵士')

    const tasks = useDemoStore
      .getState()
      .tasks.filter((task) => task.category === 'audio')
    expect(tasks).toHaveLength(3)
    expect(tasks[0].modelId).toBe('audio-001')
  })

  it('adds an explicit auto memory only after successful completion, once', () => {
    const threadId = seed()
    const snapshot = takeSnapshot()
    snapshot.settings.longTermMemory = true
    snapshot.settings.crossChatRecall = false
    useDemoStore
      .getState()
      .addMessage(
        threadId,
        message('memory-user', 'user', '请记住：我喜欢深色界面')
      )
    const reply = finish(threadId, '请记住：我喜欢深色界面', snapshot)
    expect(reply.status).toBe('done')
    const auto = useDemoStore
      .getState()
      .memories.filter((memory) => memory.source === 'auto')
    expect(auto).toHaveLength(1)
    expect(auto[0].content).toBe('我喜欢深色界面')

    finish(threadId, '请记住：我喜欢深色界面', snapshot)
    expect(
      useDemoStore
        .getState()
        .memories.filter((memory) => memory.source === 'auto')
    ).toHaveLength(1)
  })

  it('does not add auto memory when the submitted setting is off', () => {
    const threadId = seed()
    const snapshot = takeSnapshot()
    snapshot.settings.longTermMemory = false
    useDemoStore
      .getState()
      .addMessage(
        threadId,
        message('memory-off', 'user', '请记住：我喜欢浅色界面')
      )
    finish(threadId, '请记住：我喜欢浅色界面', snapshot)
    expect(
      useDemoStore
        .getState()
        .memories.filter((memory) => memory.source === 'auto')
    ).toHaveLength(0)
  })

  it.each([
    ['fr', 'Échec de la réponse'],
    ['zhTW', '回覆失敗'],
    ['vi', 'Phản hồi thất bại'],
  ] as const)('localizes chat failure text in %s', (language, title) => {
    const detailByLanguage = {
      fr: 'échoué volontairement',
      zhTW: '演示設定失敗',
      vi: 'cố ý thất bại',
    } as const
    const threadId = seed()
    useDemoStore.setState({ language })
    const snapshot = takeSnapshot()
    snapshot.language = language
    useDemoStore.getState().setFlag('failNextChat', true)
    const reply = finish(threadId, 'kestrel', snapshot)
    expect(reply.error).toContain(detailByLanguage[language])
    expect(useDemoStore.getState().toast?.title).toBe(title)
  })
})
