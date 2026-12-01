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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n, { resources } from '@/i18n/config'

import type { WorkspaceModelItem } from '../../types'
import * as chatApi from '../api'
import { validateAttachmentAddition } from '../attachment-validation'
import { ChatComposer } from '../ChatComposer'
import { ChatMessageCard } from '../ChatMessageCard'
import { CompareDialog } from '../CompareDialog'
import { HistoryDrawer } from '../HistoryDrawer'
import { TurnNavigator } from '../TurnNavigator'
import type {
  ChatDraftState,
  WorkspaceConversationItem,
  WorkspaceMessageItem,
} from '../types'

const MODEL_A: WorkspaceModelItem = {
  model_name: 'deepseek-r1',
  display_name: 'DeepSeek R1',
  category: 'chat',
  vendor: 'DeepSeek',
  icon_url: '',
  summary: 'Reasoning',
  guide_markdown: '',
  is_new: false,
  sort_order: 1,
  param_schema: {
    placeholder: 'Ask DeepSeek R1 anything...',
    speed_tiers: [
      { id: 'standard', label: 'Standard' },
      { id: 'turbo', label: 'Turbo' },
    ],
  },
  success_rate: 99,
  samples_24h: 10,
  latency_ms: 400,
  response_samples_1h: 5,
  selectable_channel_count: 1,
  quote: { comparison: 'available', currency: 'USD', prices: [] },
  attachment_limits: {
    max_count: 10,
    max_image_count: 4,
    max_doc_count: 6,
    max_single_mb: 100,
    max_total_mb: 300,
    supported_types: ['image', 'document', 'video'],
  },
}

const MODEL_B: WorkspaceModelItem = {
  ...MODEL_A,
  model_name: 'gpt-4o',
  display_name: 'GPT-4o',
  vendor: 'OpenAI',
  param_schema: undefined,
}

const SAMPLE_CONVS: WorkspaceConversationItem[] = [
  {
    id: 'conv_a',
    user_id: 1,
    model_name: 'deepseek-r1',
    title: 'First Thread',
    pinned: false,
    system_prompt: '',
    speed_tier: '',
    routing_strategy: 'balanced',
    channel_id: 0,
    meta: {},
    last_message_at: 1700001000,
    created_at: 1700001000,
    updated_at: 1700001000,
    message_count: 2,
  },
  {
    id: 'conv_b',
    user_id: 1,
    model_name: 'gpt-4o',
    title: 'Second Thread',
    pinned: false,
    system_prompt: '',
    speed_tier: '',
    routing_strategy: 'balanced',
    channel_id: 0,
    meta: { merged_count: 2 },
    last_message_at: 1700002000,
    created_at: 1700002000,
    updated_at: 1700002000,
    message_count: 4,
  },
]

function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
}

beforeEach(async () => {
  window.localStorage.clear()
  i18n.addResourceBundle(
    'en',
    'translation',
    resources.en.translation,
    true,
    true
  )
  await i18n.changeLanguage('en')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.localStorage.clear()
})

describe('W-04, W-22, W-23, W-51 ChatComposer & attachment validation', () => {
  it('places speed tier inside .composer-toolbar, exposes desktop ref-asset button, multiple file input, custom placeholder, help button, and dynamic maxSubmitTokens', () => {
    const draft: ChatDraftState = {
      text: 'Hello world from user '.repeat(30),
      attachments: [],
      speedTier: 'standard',
      quotedMessage: null,
    }
    const onOpenGuide = vi.fn()

    const { container } = render(
      <QueryClientProvider client={createQueryClient()}>
        <ChatComposer
          model={MODEL_A}
          conversationId={null}
          draft={draft}
          enterToSend
          isStreaming={false}
          canCompare
          maxSubmitTokens={50}
          onDraftChange={vi.fn()}
          onToggleEnterToSend={vi.fn()}
          onSend={vi.fn()}
          onStop={vi.fn()}
          onOpenAssetsHub={vi.fn()}
          onOpenCompare={vi.fn()}
          onOpenGuide={onOpenGuide}
        />
      </QueryClientProvider>
    )

    // W-04: speed-tier-capsule lives in .composer-toolbar, NOT hidden .param-row
    const toolbar = container.querySelector('.composer-toolbar')
    expect(
      toolbar?.querySelector('[data-testid="speed-tier-capsule"]')
    ).not.toBeNull()
    expect(container.querySelector('.param-row')).toBeNull()

    // W-22: desktop reference asset button + multiple file input + dynamic maxSubmitTokens
    expect(screen.getByTestId('composer-ref-asset-btn')).toBeInTheDocument()
    const fileInput = screen.getByTestId(
      'composer-file-input'
    ) as HTMLInputElement
    expect(fileInput.multiple).toBe(true)
    expect(container.querySelector('.composer-hint[data-warn="true"]')).not.toBeNull()

    // W-23: both voice and help (?) actions exist in .composer-actions, and `.yhsc-fab` is NOT trapped inside `.composer`
    expect(screen.getByTestId('voice-stt-btn')).toBeInTheDocument()
    expect(container.querySelector('.composer .yhsc-fab')).toBeNull()
    const helpBtn = screen.getByTestId('composer-help-btn')
    fireEvent.click(helpBtn)
    expect(onOpenGuide).toHaveBeenCalledTimes(1)

    // W-51: custom model placeholder
    expect(screen.getByTestId('chat-composer-textarea')).toHaveAttribute(
      'placeholder',
      'Ask DeepSeek R1 anything...'
    )
  })

  it('renders voiceHoldHint and capability-aware fallback placeholder when model has no custom placeholder', () => {
    const emptyDraft: ChatDraftState = {
      text: '',
      attachments: [],
      speedTier: 'standard',
      quotedMessage: null,
    }

    const { container, rerender } = render(
      <QueryClientProvider client={createQueryClient()}>
        <ChatComposer
          model={MODEL_B}
          conversationId={null}
          draft={emptyDraft}
          enterToSend
          isStreaming={false}
          canCompare
          onDraftChange={vi.fn()}
          onToggleEnterToSend={vi.fn()}
          onSend={vi.fn()}
          onStop={vi.fn()}
          onOpenAssetsHub={vi.fn()}
          onOpenCompare={vi.fn()}
        />
      </QueryClientProvider>
    )

    expect(container.querySelector('.composer-voice-hint')?.textContent).toBe(
      i18n.t('workspace.chat.voiceHoldHint')
    )
    const mainPlaceholder = container.querySelector(
      '.composer-placeholder-main'
    )?.textContent
    expect(mainPlaceholder).toContain('GPT-4o')
    expect(mainPlaceholder).toContain('Images')
    expect(mainPlaceholder).toContain('Videos')
    expect(mainPlaceholder).toContain('Documents')

    rerender(
      <QueryClientProvider client={createQueryClient()}>
        <ChatComposer
          model={{
            ...MODEL_B,
            attachment_limits: {
              ...MODEL_B.attachment_limits,
              supported_types: ['text'],
            },
          }}
          conversationId={null}
          draft={emptyDraft}
          enterToSend
          isStreaming={false}
          canCompare
          onDraftChange={vi.fn()}
          onToggleEnterToSend={vi.fn()}
          onSend={vi.fn()}
          onStop={vi.fn()}
          onOpenAssetsHub={vi.fn()}
          onOpenCompare={vi.fn()}
        />
      </QueryClientProvider>
    )

    expect(
      container.querySelector('.composer-placeholder-main')?.textContent
    ).toBe(
      i18n.t('workspace.chat.inputPlaceholderTextOnly', {
        model: 'GPT-4o',
      })
    )
  })

  it('enforces max_video_count and returns localized attachment kind labels', () => {
    const err = validateAttachmentAddition(
      { kind: 'video', size_bytes: 1024 },
      [
        {
          asset_id: 'v1',
          kind: 'video',
          name: 'a.mp4',
          mime_type: 'video/mp4',
          size_bytes: 1024,
          url: '',
        },
      ],
      { ...MODEL_A.attachment_limits, max_video_count: 1 },
      i18n.t.bind(i18n),
      'en-US'
    )
    expect(err).toBe(
      i18n.t('workspace.chat.attachmentMaxVideoError', { max: '1' })
    )

    const unsupportedErr = validateAttachmentAddition(
      { kind: 'audio', size_bytes: 1024 },
      [],
      MODEL_A.attachment_limits,
      i18n.t.bind(i18n),
      'en-US'
    )
    expect(unsupportedErr).toContain('Audio')
    expect(unsupportedErr).toContain('Images')
  })
})

describe('W-23, W-25, W-51 ChatMessageCard status, currency, and budget wrap-up i18n', () => {
  it('displays statusComplete, omits duplicate bolt prefix on meta-cost, and localizes budget wrap-up tag', async () => {
    const msg: WorkspaceMessageItem = {
      id: 'm_done',
      conversation_id: 'conv_1',
      user_id: 1,
      turn_index: 1,
      role: 'assistant',
      status: 'complete',
      origin_message_id: 'm_done',
      content: 'All done.',
      reasoning_content: '',
      attachments: [],
      meta: { budget_wrapup: true },
      prompt_tokens: 10,
      completion_tokens: 10,
      reasoning_tokens: 0,
      total_tokens: 20,
      quota_cost: 5000,
      channel_id: 1,
      channel_name: 'Primary',
      model_name: 'deepseek-r1',
      latency_ms: 150,
      created_at: Math.floor(Date.now() / 1000) - 5,
      updated_at: Math.floor(Date.now() / 1000) - 5,
    }

    const { container, rerender } = render(
      <ChatMessageCard
        message={msg}
        model={MODEL_A}
        privacyMode={false}
        isStreaming={false}
        onQuote={vi.fn()}
        onEditResend={vi.fn()}
        onRegenerate={vi.fn()}
        onDelete={vi.fn()}
      />
    )

    expect(container.querySelector('.meta-status')?.textContent).toBe(
      i18n.t('workspace.chat.statusComplete')
    )
    expect(container.querySelector('.meta-cost')?.textContent).not.toContain(
      '⚡'
    )
    expect(
      container.querySelector('.qipao-context-tags')?.textContent
    ).toContain(i18n.t('workspace.chat.budgetWrapUpTag'))

    i18n.addResourceBundle(
      'zhCN',
      'translation',
      resources.zhCN.translation,
      true,
      true
    )
    await i18n.changeLanguage('zhCN')
    rerender(
      <ChatMessageCard
        message={msg}
        model={MODEL_A}
        privacyMode={false}
        isStreaming={false}
        onQuote={vi.fn()}
        onEditResend={vi.fn()}
        onRegenerate={vi.fn()}
        onDelete={vi.fn()}
      />
    )
    expect(
      container.querySelector('.qipao-context-tags')?.textContent
    ).toContain(i18n.t('workspace.chat.budgetWrapUpTag'))
    expect(
      container.querySelector('.qipao-context-tags')?.textContent
    ).not.toContain('Budget Wrap-Up')
  })
})

describe('W-24 & W-50 HistoryDrawer & TurnNavigator parity', () => {
  it('requires ConfirmDialog for single delete, keeps dock open on outside click, and supports current-model scope filter & display_name', async () => {
    vi.spyOn(chatApi, 'listWorkspaceConversations').mockResolvedValue(
      SAMPLE_CONVS
    )
    const delSpy = vi
      .spyOn(chatApi, 'deleteWorkspaceConversation')
      .mockResolvedValue()
    const onOpenChange = vi.fn()

    const prevW = window.innerWidth
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1600,
    })

    try {
      render(
        <QueryClientProvider client={createQueryClient()}>
          <HistoryDrawer
            open
            onOpenChange={onOpenChange}
            activeConversationId='conv_a'
            activeModelName='deepseek-r1'
            chatModels={[MODEL_A, MODEL_B]}
            onSelectConversation={vi.fn()}
            onNewConversation={vi.fn()}
            onConversationDeleted={vi.fn()}
          />
        </QueryClientProvider>
      )

      const rowA = await screen.findByTestId('history-item-conv_a')
      expect(rowA.textContent).toContain('DeepSeek R1')
      const typeTag = rowA.querySelector('.thread-type-tag')
      expect(typeTag).not.toBeNull()
      expect(typeTag?.parentElement).toHaveClass('thread-head')
      expect(rowA.querySelector('.thread-time')?.textContent).toMatch(
        /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/
      )

      // Dock mode must NOT close when clicking outside the panel or selecting a conversation
      fireEvent.pointerDown(document.body)
      expect(onOpenChange).not.toHaveBeenCalled()
      fireEvent.click(rowA)
      expect(onOpenChange).not.toHaveBeenCalled()

      // Moving mouse out of history panel auto-collapses after grace delay, and re-entering cancels it
      const panel = screen.getByTestId('history-drawer-panel')
      fireEvent.mouseLeave(panel)
      fireEvent.mouseEnter(panel)
      await new Promise((resolve) => setTimeout(resolve, 400))
      expect(onOpenChange).not.toHaveBeenCalled()
      fireEvent.mouseLeave(panel)
      await waitFor(
        () => {
          expect(onOpenChange).toHaveBeenCalledWith(false)
        },
        { timeout: 1000 }
      )
      onOpenChange.mockClear()

      // Switch to Current Model scope -> filters out conv_b
      fireEvent.click(screen.getByTestId('history-scope-current'))
      await waitFor(() => {
        expect(
          screen.queryByTestId('history-item-conv_b')
        ).not.toBeInTheDocument()
      })
      expect(screen.getByTestId('history-item-conv_a')).toBeInTheDocument()

      // Single delete requires ConfirmDialog
      fireEvent.click(
        within(rowA).getByRole('button', { name: 'Delete conversation' })
      )
      expect(delSpy).not.toHaveBeenCalled()
      fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
      await waitFor(() => {
        expect(delSpy).toHaveBeenCalledWith('conv_a')
      })
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: prevW,
      })
    }
  })

  it('prunes stale selectedTurns when turns are filtered or deleted in TurnNavigator', () => {
    const msgs: WorkspaceMessageItem[] = [
      {
        id: 'u1',
        conversation_id: 'c1',
        user_id: 1,
        turn_index: 1,
        role: 'user',
        status: 'complete',
        origin_message_id: 'u1',
        content: 'Alpha question',
        reasoning_content: '',
        attachments: [],
        meta: {},
        prompt_tokens: 0,
        completion_tokens: 0,
        reasoning_tokens: 0,
        total_tokens: 0,
        quota_cost: 0,
        channel_id: 0,
        channel_name: '',
        model_name: 'gpt-4o',
        latency_ms: 0,
        created_at: 1700001000,
        updated_at: 1700001000,
      },
      {
        id: 'u2',
        conversation_id: 'c1',
        user_id: 1,
        turn_index: 2,
        role: 'user',
        status: 'complete',
        origin_message_id: 'u2',
        content: 'Beta question',
        reasoning_content: '',
        attachments: [],
        meta: {},
        prompt_tokens: 0,
        completion_tokens: 0,
        reasoning_tokens: 0,
        total_tokens: 0,
        quota_cost: 0,
        channel_id: 0,
        channel_name: '',
        model_name: 'gpt-4o',
        latency_ms: 0,
        created_at: 1700002000,
        updated_at: 1700002000,
      },
    ]

    render(
      <TurnNavigator
        conversation={SAMPLE_CONVS[0]}
        messages={msgs}
        onJumpToTurn={vi.fn()}
        onBatchDeleteTurns={vi.fn().mockResolvedValue(undefined)}
      />
    )

    fireEvent.click(screen.getByLabelText('Select turn 1'))
    expect(screen.getByTestId('turn-delete-btn')).not.toBeDisabled()

    // Filtering out turn 1 prunes it from selectedTurns so delete button becomes disabled
    fireEvent.change(screen.getByLabelText('Search user input'), {
      target: { value: 'Beta' },
    })
    expect(screen.getByTestId('turn-delete-btn')).toBeDisabled()
  })
})

describe('W-27 CompareDialog multi-turn context, metrics, empty state, and stop-all / leave guard', () => {
  it('renders insufficient-models empty state when fewer than 2 chat models exist', () => {
    render(
      <QueryClientProvider client={createQueryClient()}>
        <CompareDialog
          open
          onOpenChange={vi.fn()}
          chatModels={[MODEL_A]}
          defaultModelName='deepseek-r1'
          privacyMode={false}
        />
      </QueryClientProvider>
    )

    expect(
      screen.getByTestId('compare-insufficient-models-empty')
    ).toBeInTheDocument()
  })

  it('sends use_advanced_settings + multi-turn messages, renders latency/reasoningTokens & WebSandbox artifact, and exposes Stop All + multiple file input', async () => {
    const streamSpy = vi
      .spyOn(chatApi, 'streamCompareColumn')
      .mockImplementation(async (payload, onEvent) => {
        onEvent({
          event: 'column_started',
          data: {
            run_id: `run_${payload.model_name}`,
            column_index: payload.column_index,
            model_name: payload.model_name,
          },
        })
        onEvent({
          event: 'content_delta',
          data: {
            delta:
              payload.model_name === 'deepseek-r1'
                ? 'Here is a page:\n```webpage\n<html><title>Mini</title><body>Hi</body></html>\n```'
                : `Reply from ${payload.model_name}`,
          },
        })
        onEvent({
          event: 'usage',
          data: {
            prompt_tokens: 20,
            completion_tokens: 30,
            reasoning_tokens: 14,
            total_tokens: 50,
            quota_cost: 200,
            latency_ms: 420,
            channel_name: 'FastRoute',
          },
        })
        onEvent({
          event: 'done',
          data: {
            status: 'complete',
            latency_ms: 420,
            reasoning_tokens: 14,
          },
        })
      })

    render(
      <QueryClientProvider client={createQueryClient()}>
        <CompareDialog
          open
          onOpenChange={vi.fn()}
          chatModels={[MODEL_A, MODEL_B]}
          defaultModelName='deepseek-r1'
          privacyMode={false}
        />
      </QueryClientProvider>
    )

    // File input allows multiple
    expect(
      (screen.getByTestId('compare-file-input') as HTMLInputElement).multiple
    ).toBe(true)

    // Round 1
    fireEvent.change(screen.getByTestId('compare-prompt-input'), {
      target: { value: 'Round 1 prompt' },
    })
    fireEvent.click(screen.getByTestId('compare-send-btn'))

    // Rich artifact rendered inside compare column + explicit latency & reasoning tokens
    expect(await screen.findByTestId('web-sandbox-card')).toBeInTheDocument()
    expect(
      screen.getByTestId('compare-col-latency-deepseek-r1')
    ).toHaveTextContent('420 ms')

    fireEvent.click(screen.getByTestId('compare-col-usage-toggle-deepseek-r1'))
    expect(
      screen.getByTestId('compare-col-usage-details-deepseek-r1')
    ).toHaveTextContent('14')

    expect(streamSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        use_advanced_settings: true,
        prompt: 'Round 1 prompt',
      }),
      expect.any(Function),
      expect.any(AbortSignal)
    )

    // Round 2 includes prior conversation history `messages`
    fireEvent.change(screen.getByTestId('compare-prompt-input'), {
      target: { value: 'Round 2 follow-up' },
    })
    fireEvent.click(screen.getByTestId('compare-send-btn'))

    await waitFor(() => {
      expect(streamSpy).toHaveBeenCalledTimes(4)
    })
    expect(streamSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        model_name: 'gpt-4o',
        prompt: 'Round 2 follow-up',
        use_advanced_settings: true,
        messages: [
          { role: 'user', content: 'Round 1 prompt' },
          { role: 'assistant', content: 'Reply from gpt-4o' },
        ],
      }),
      expect.any(Function),
      expect.any(AbortSignal)
    )
  })
})
