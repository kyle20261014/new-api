import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  abortAllChatRuns,
  historyFor,
  restoreChatSnapshot,
  runAssistantReply,
  takeSnapshot,
} from '../lib/chat-engine'
import { useDemoStore } from '../store'
import type { AttachmentRef, ChatMessage } from '../types'

function user(id: string, content: string): ChatMessage {
  return { id, role: 'user', content, createdAt: Date.now(), status: 'done' }
}
function assistant(id: string, content: string): ChatMessage {
  return {
    id,
    role: 'assistant',
    content,
    createdAt: Date.now(),
    status: 'done',
  }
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
  vi.runAllTimers()
  const result = useDemoStore
    .getState()
    .threads.find((thread) => thread.id === threadId)
    ?.messages.find((message) => message.id === id)
  expect(result).toBeDefined()
  if (!result) throw new Error('Expected the local reply in its source thread')
  return result
}

beforeEach(() => {
  vi.useFakeTimers()
  abortAllChatRuns()
  useDemoStore.getState().resetDemo()
  useDemoStore.getState().saveSettings({
    ...useDemoStore.getState().settings,
    webSearch: false,
    autoRecall: false,
    historyRecall: false,
  })
})
afterEach(() => {
  abortAllChatRuns()
  vi.useRealTimers()
})

describe('request context and tool execution bounds', () => {
  it('includes the latest complete old round when called before the next user is appended', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'old user '.repeat(8)))
    useDemoStore
      .getState()
      .addMessage(id, assistant('a1', 'old answer '.repeat(8)))
    const thread = useDemoStore
      .getState()
      .threads.find((item) => item.id === id)
    const history = historyFor(thread, {
      ...useDemoStore.getState().settings,
      recentTurns: '1',
    })
    expect(history.turns).toBe(1)
    expect(history.samples.join('\n')).toContain('old user '.repeat(8))
    expect(history.samples.join('\n')).toContain('old answer '.repeat(8))
  })

  it('persists the exact original history and cross-thread samples for retry', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'first request'))
    const snapshot = takeSnapshot()
    snapshot.history = {
      turns: 1,
      samples: ['original complete previous round'],
    }
    snapshot.otherThreadSamples = ['cross thread at submit']
    const reply = finish(id, 'first request', snapshot)
    expect(reply.meta?.snapshot?.history).toEqual(snapshot.history)
    expect(reply.meta?.snapshot?.otherThreadSamples).toEqual(
      snapshot.otherThreadSamples
    )
  })

  it('does not let one search operation plus one generation exceed a one-operation limit', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', '生成图片'))
    const snapshot = takeSnapshot()
    snapshot.settings = {
      ...snapshot.settings,
      webSearch: true,
      maxToolLoops: 1,
      imageGen: true,
    }
    const reply = finish(id, '生成图片', snapshot)
    expect(reply.meta?.tools).toEqual(['web-search'])
    expect(reply.artifacts ?? []).toHaveLength(0)
    expect(useDemoStore.getState().tasks).toHaveLength(0)
  })

  it('does not publish memory and search usage when task budget prevents their calls', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', '生成图片'))
    const snapshot = takeSnapshot()
    snapshot.memories = [
      {
        id: 'm',
        content: 'private preference',
        category: 'x',
        source: 'manual',
        createdAt: 1,
        updatedAt: 1,
      },
    ]
    snapshot.settings = {
      ...snapshot.settings,
      webSearch: true,
      imageGen: true,
      taskBudget: 1,
    }
    const reply = finish(id, '生成图片', snapshot)
    expect(reply.meta?.tools).toEqual([])
    expect(reply.meta?.searched).toBe(0)
    expect(reply.meta?.memoryIds).toEqual([])
    expect(reply.artifacts ?? []).toHaveLength(0)
  })

  it('does not claim research search rounds when search is disabled', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', '研究本地资料'))
    const snapshot = takeSnapshot()
    snapshot.settings.deepResearch = true
    const reply = finish(id, '研究本地资料', snapshot)
    expect(reply.meta?.searched).toBe(0)
    expect(
      reply.reasoning?.some(
        (step) => step.id === 'round1' || step.id === 'round2'
      )
    ).toBe(false)
    expect(reply.content).not.toContain('做两轮检索')
  })

  it('reads a URL independently of web search when pageRead is enabled', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', '阅读 https://example.test/docs'))
    const reply = finish(id, '阅读 https://example.test/docs')
    expect(reply.meta?.searched).toBe(0)
    expect(reply.meta?.pagesRead).toBe(1)
    expect(reply.meta?.tools).toContain('page-read')
  })

  it('does not fake document chunking from binary attachment byte sizes', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', '分析本地文档'))
    const snapshot = takeSnapshot()
    snapshot.settings.docThreshold = 10
    const reply = finish(id, '分析本地文档', snapshot, [
      {
        id: 'pdf',
        name: 'not-extracted.pdf',
        mime: 'application/pdf',
        kind: 'document',
        size: 200_000,
        url: '',
      },
    ])
    expect(reply.meta?.docChunks ?? 0).toBe(0)
    expect(reply.meta?.tools).not.toContain('context-chunks')
    expect(reply.content).not.toContain('分块压缩')
  })

  it('retains the recent round instead of the oldest when a full history cannot fit', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'current'))
    const snapshot = takeSnapshot()
    snapshot.settings.taskBudget = 1000
    snapshot.history = {
      turns: 2,
      samples: ['old '.repeat(2000), 'latest short context'],
    }
    const reply = finish(id, 'current', snapshot)
    expect(reply.meta?.historySamples).toEqual(['latest short context'])
    expect(reply.meta?.usedHistory).toBe(1)
  })

  it('uses exactly the latest N complete rounds and keeps first-turn history empty', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'first'))
    let thread = useDemoStore.getState().threads.find((item) => item.id === id)
    expect(historyFor(thread, useDemoStore.getState().settings, true)).toEqual({
      turns: 0,
      samples: [],
    })
    useDemoStore.getState().addMessage(id, assistant('a1', 'answer one'))
    useDemoStore.getState().addMessage(id, user('u2', 'second'))
    useDemoStore.getState().addMessage(id, assistant('a2', 'answer two'))
    thread = useDemoStore.getState().threads.find((item) => item.id === id)
    expect(
      historyFor(thread, {
        ...useDemoStore.getState().settings,
        recentTurns: '1',
      }).samples
    ).toEqual(['user: second\nassistant: answer two'])
    expect(
      historyFor(thread, {
        ...useDemoStore.getState().settings,
        carryHistory: false,
      }).samples
    ).toEqual([])
  })

  it('freezes full memory and selected skill bodies before later edits', () => {
    const state = useDemoStore.getState()
    const id = state.createThread('chat-002', user('u1', 'write it'))
    const memory = {
      id: 'm1',
      content: 'keep precise source citations '.repeat(10),
      category: 'preference',
      source: 'manual' as const,
      createdAt: 1,
      updatedAt: 1,
    }
    state.addMemory(memory)
    state.createSkill({
      name: 'specific writing',
      content: 'write with exact examples '.repeat(20),
      trigger: '',
      tools: [],
      category: 'writing',
      mode: 'ondemand',
    })
    const skill = useDemoStore.getState().customSkills[0]
    const snapshot = takeSnapshot()
    useDemoStore
      .getState()
      .updateMemory('m1', { content: 'later unrelated preference' })
    useDemoStore.getState().updateSkill(skill.id, {
      name: skill.name,
      content: 'later unrelated body',
      trigger: '',
      tools: [],
      category: skill.category,
      mode: 'ondemand',
    })
    const reply = finish(id, 'write it', snapshot)
    expect(reply.meta?.snapshot?.context?.memories[0].content).toBe(
      memory.content
    )
    expect(reply.meta?.snapshot?.context?.skills[0].content).toBe(skill.content)
    expect(reply.content).toContain('keep precise')
    expect(reply.content).toContain('write with exact examples')
    expect(reply.content).not.toContain('later unrelated')
  })

  it('retries the original request and source context after later thread and asset changes', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'original request'))
    const snapshot = takeSnapshot()
    snapshot.history = { turns: 1, samples: ['earlier frozen context'] }
    const first = finish(id, 'original request', snapshot)
    useDemoStore
      .getState()
      .addMessage(id, user('u2', 'later history must not leak'))
    const saved = first.meta?.snapshot
    if (!saved) throw new Error('Expected persisted request snapshot')
    const replay = restoreChatSnapshot(saved)
    const reply = finish(id, 'mutated original message text', replay)
    expect(reply.meta?.historySamples).toEqual(['earlier frozen context'])
    expect(reply.meta?.snapshot?.request?.prompt).toBe('original request')
    expect(reply.content).toContain('original request')
    expect(reply.content).not.toContain('later history must not leak')
    expect(reply.content).not.toContain('mutated original')
  })

  it('freezes actual document chunks and uses a matching block instead of byte-size metadata', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'needle'))
    const text = `${'a'.repeat(100)}needle is in the second block${'b'.repeat(71)}`
    useDemoStore.getState().addAsset({
      id: 'text1',
      name: 'facts.txt',
      kind: 'text',
      mime: 'text/plain',
      size: 999_999,
      createdAt: 1,
      text,
      source: 'upload',
    })
    const snapshot = takeSnapshot()
    snapshot.settings.docThreshold = 160
    useDemoStore.getState().updateAssetText('text1', 'changed later')
    const reply = finish(id, 'needle', snapshot, [
      {
        id: 'attachment',
        assetId: 'text1',
        name: 'facts.txt',
        kind: 'text',
        mime: 'text/plain',
        size: 999_999,
        url: '',
      },
    ])
    const document = reply.meta?.snapshot?.context?.documents[0]
    expect(document?.chunks.join('')).toBe(text)
    expect(document?.chunks.map((chunk) => chunk.length)).toEqual([100, 100])
    expect(document?.usedChunks).toEqual([1])
    expect(reply.meta?.docChunks).toBe(2)
    expect(reply.meta?.docTruncated).toBe(true)
    expect(reply.content).toContain('needle is in the second block')
  })

  it('sends full available document text with optimization disabled', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'read'))
    const snapshot = takeSnapshot()
    snapshot.documents = [{ id: 't', name: 'text', text: 'abcdef'.repeat(100) }]
    snapshot.settings = {
      ...snapshot.settings,
      contextOptimize: false,
      docThreshold: 10,
    }
    const reply = finish(id, 'read', snapshot, [
      {
        id: 't',
        name: 'text',
        kind: 'text',
        mime: 'text/plain',
        size: 1,
        url: '',
      },
    ])
    expect(reply.meta?.snapshot?.context?.documents[0].chunks).toEqual([
      'abcdef'.repeat(100),
    ])
    expect(reply.meta?.snapshot?.context?.documents[0].usedChunks).toEqual([0])
    expect(reply.meta?.docTruncated).toBe(false)
  })

  it('keeps completed generation and blocks later generation at the loop limit', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', '图片 视频'))
    const snapshot = takeSnapshot()
    snapshot.settings = {
      ...snapshot.settings,
      imageGen: true,
      videoGen: true,
      maxToolLoops: 1,
    }
    const reply = finish(id, '图片 视频', snapshot)
    expect(reply.meta?.tools).toEqual(['image-generation'])
    expect(reply.artifacts?.map((artifact) => artifact.kind)).toEqual(['image'])
    expect(useDemoStore.getState().tasks.map((task) => task.category)).toEqual([
      'image',
    ])
    expect(reply.status).toBe('stopped')
    expect(reply.meta?.toolLimitStop).toBe(true)
  })

  it('chunks actual tool output by toolThreshold instead of attachment size', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'query'))
    const snapshot = takeSnapshot()
    snapshot.settings = {
      ...snapshot.settings,
      webSearch: true,
      toolThreshold: 16,
    }
    const reply = finish(id, 'a query with enough text to split', snapshot)
    const search = reply.meta?.snapshot?.context?.toolResults.find(
      (result) => result.tool === 'web-search'
    )
    expect(search?.chunks.length).toBeGreaterThan(1)
    expect(search?.chunks.every((chunk) => chunk.length <= 10)).toBe(true)
    expect(search?.usedChunks).toEqual([0])
  })

  it('does not recover unrelated live history when restoring a legacy snapshot without history', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'later content'))
    const original = finish(id, 'later content')
    const saved = original.meta?.snapshot
    if (!saved) throw new Error('Expected snapshot')
    delete saved.history
    delete saved.request
    const reply = finish(id, 'legacy request', restoreChatSnapshot(saved))
    expect(reply.meta?.usedHistory).toBe(0)
    expect(reply.meta?.historySamples).toEqual([])
  })

  it('does not inject the active old thread into a newly created model thread', () => {
    useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'old model secret'))
    const snapshot = takeSnapshot()
    snapshot.history = { turns: 1, samples: ['old model secret'] }
    const newId = useDemoStore
      .getState()
      .createThread('chat-003', user('u2', 'new topic'))
    const reply = finish(newId, 'new topic', snapshot)
    expect(reply.meta?.historySamples).toEqual([])
    expect(reply.content).not.toContain('old model secret')
  })

  it('drops oldest carried context before adding readable documents under the submit cap', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'read'))
    const snapshot = takeSnapshot()
    snapshot.settings = {
      ...snapshot.settings,
      maxSubmitTokens: 120,
      contextOptimize: false,
    }
    snapshot.history = { turns: 2, samples: ['oldest '.repeat(8), 'recent'] }
    snapshot.documents = [
      { id: 't', name: 'text', text: 'document '.repeat(5) },
    ]
    const reply = finish(id, 'read', snapshot, [
      {
        id: 't',
        name: 'text',
        kind: 'text',
        mime: 'text/plain',
        size: 1,
        url: '',
      },
    ])
    expect(reply.meta?.historySamples).toEqual(['recent'])
    expect(reply.meta?.snapshot?.context?.documents[0].chunks).toEqual([
      'document '.repeat(5),
    ])
    expect(reply.meta?.tools).toContain('document-read')
  })

  it('counts the selected full document block against the input cap even with a smaller tool threshold', () => {
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', 'read'))
    const snapshot = takeSnapshot()
    snapshot.settings = {
      ...snapshot.settings,
      maxSubmitTokens: 80,
      docThreshold: 1000,
      toolThreshold: 8,
    }
    snapshot.documents = [
      { id: 't', name: 'text', text: 'document '.repeat(20) },
    ]
    const reply = finish(id, 'read', snapshot, [
      {
        id: 't',
        name: 'text',
        kind: 'text',
        mime: 'text/plain',
        size: 1,
        url: '',
      },
    ])
    expect(reply.meta?.snapshot?.context?.documents).toEqual([])
    expect(reply.meta?.tools).not.toContain('document-read')
    expect(reply.status).toBe('stopped')
  })

  it('exposes a deterministic copyable fenced TypeScript example', () => {
    const prompt = '请写一个 debounce 函数，并说明如何使用'
    const id = useDemoStore
      .getState()
      .createThread('chat-002', user('u1', prompt))

    const reply = finish(id, prompt)

    expect(reply.content).toContain('```ts')
    expect(reply.content).toContain('export function debounce')
    expect(reply.content).toContain('```')
    expect(reply.content).not.toContain('先写出一页 brief')
  })
})
