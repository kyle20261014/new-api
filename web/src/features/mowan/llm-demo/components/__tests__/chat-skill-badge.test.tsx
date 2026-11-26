import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { usedSkillNames } from '../../lib/chat-meta'
import { useDemoStore } from '../../store'
import type { ChatMessage, ChatThread, MessageMeta } from '../../types'
import { ChatView } from '../ChatView'

function meta(): MessageMeta {
  return {
    searched: 0,
    tools: [],
    memoryIds: [],
    skillIds: ['skill-b'],
    usedHistory: 0,
    deepResearch: false,
    usage: 12,
    simulated: true,
    snapshot: {
      settings: useDemoStore.getState().settings,
      memories: [],
      selectedSkillIds: ['skill-a', 'skill-b'],
      residentSkillId: null,
      speed: 'standard',
      skills: [
        { id: 'skill-a', name: 'Alpha', trigger: '', tools: [] },
        { id: 'skill-b', name: 'Beta', trigger: '', tools: [] },
      ],
    },
  }
}

describe('chat skill activation badge', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('maps only frozen request skill ids to names', () => {
    expect(usedSkillNames(meta())).toEqual(['Beta'])
  })

  it('renders the activated name without an interpolation token', () => {
    const message: ChatMessage = {
      id: 'message-b',
      role: 'assistant',
      content: 'reply',
      createdAt: Date.now(),
      status: 'done',
      meta: meta(),
    }
    const thread: ChatThread = {
      id: 'thread-skill',
      title: 'skills',
      modelId: 'chat-001',
      messages: [message],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    useDemoStore.setState({
      category: 'chat',
      activeThreadId: thread.id,
      threads: [thread],
      language: 'zhCN',
    })
    render(
      <ChatView
        onOpenPanel={() => undefined}
        onOpenProcessing={() => undefined}
      />
    )
    const badge = screen.getByText(/技能：/)
    expect(badge.textContent).toContain('Beta')
    expect(badge.textContent).not.toContain('Alpha')
    expect(badge.textContent).not.toContain('{names}')
  })
})
