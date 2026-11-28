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

import * as chatApi from '../chat/api'
import { CompareDialog } from '../chat/CompareDialog'
import { buildConversationExportContent } from '../chat/export-utils'
import { HistoryDrawer } from '../chat/HistoryDrawer'
import { TurnNavigator } from '../chat/TurnNavigator'
import type {
  WorkspaceConversationItem,
  WorkspaceMessageItem,
} from '../chat/types'
import type { WorkspaceModelItem } from '../types'

const CHAT_MODELS: WorkspaceModelItem[] = [
  {
    model_name: 'gpt-4o',
    display_name: 'GPT-4o',
    category: 'chat',
    vendor: 'OpenAI',
    icon_url: '',
    summary: 'Flagship',
    guide_markdown: '',
    is_new: false,
    sort_order: 1,
    success_rate: 99,
    samples_24h: 100,
    latency_ms: 500,
    response_samples_1h: 20,
    selectable_channel_count: 1,
    quote: { comparison: 'available', currency: 'USD', prices: [] },
    attachment_limits: {
      max_count: 10,
      max_image_count: 10,
      max_doc_count: 10,
      max_single_mb: 100,
      max_total_mb: 300,
      supported_types: ['image', 'document', 'text'],
    },
  },
  {
    model_name: 'claude-sonnet-4',
    display_name: 'Claude Sonnet 4',
    category: 'chat',
    vendor: 'Anthropic',
    icon_url: '',
    summary: 'Coding specialist',
    guide_markdown: '',
    is_new: false,
    sort_order: 2,
    success_rate: 99,
    samples_24h: 100,
    latency_ms: 520,
    response_samples_1h: 20,
    selectable_channel_count: 1,
    quote: { comparison: 'available', currency: 'USD', prices: [] },
    attachment_limits: {
      max_count: 10,
      max_image_count: 10,
      max_doc_count: 10,
      max_single_mb: 100,
      max_total_mb: 300,
      supported_types: ['image', 'document', 'text'],
    },
  },
]

const SAMPLE_CONVS: WorkspaceConversationItem[] = [
  {
    id: 'conv_1',
    user_id: 10,
    model_name: 'gpt-4o',
    title: 'Architecture Review',
    pinned: true,
    system_prompt: '',
    speed_tier: '',
    routing_strategy: 'balanced',
    channel_id: 0,
    meta: {},
    last_message_at: 1700001000,
    created_at: 1700001000,
    updated_at: 1700001000,
    message_count: 4,
  },
  {
    id: 'conv_2',
    user_id: 10,
    model_name: 'claude-sonnet-4',
    title: 'Database Migration',
    pinned: false,
    system_prompt: '',
    speed_tier: '',
    routing_strategy: 'balanced',
    channel_id: 0,
    meta: {},
    last_message_at: 1700002000,
    created_at: 1700002000,
    updated_at: 1700002000,
    message_count: 2,
  },
]

const SAMPLE_MESSAGES: WorkspaceMessageItem[] = [
  {
    id: 'm1',
    conversation_id: 'conv_1',
    user_id: 10,
    turn_index: 1,
    role: 'user',
    status: 'complete',
    origin_message_id: 'm1',
    content: 'Explain XSS <script>alert(1)</script>',
    reasoning_content: '',
    attachments: [],
    meta: {},
    prompt_tokens: 10,
    completion_tokens: 0,
    reasoning_tokens: 0,
    total_tokens: 10,
    quota_cost: 0,
    channel_id: 0,
    channel_name: '',
    model_name: 'gpt-4o',
    latency_ms: 0,
    created_at: 1700001000,
    updated_at: 1700001000,
  },
  {
    id: 'm2',
    conversation_id: 'conv_1',
    user_id: 10,
    turn_index: 1,
    role: 'assistant',
    status: 'complete',
    origin_message_id: 'm2',
    content: 'Always escape HTML entities.',
    reasoning_content: 'Verify OWASP guidelines.',
    attachments: [],
    meta: {},
    prompt_tokens: 10,
    completion_tokens: 8,
    reasoning_tokens: 4,
    total_tokens: 18,
    quota_cost: 120,
    channel_id: 11,
    channel_name: 'Primary',
    model_name: 'gpt-4o',
    latency_ms: 250,
    created_at: 1700001001,
    updated_at: 1700001001,
  },
  {
    id: 'm3',
    conversation_id: 'conv_1',
    user_id: 10,
    turn_index: 2,
    role: 'user',
    status: 'complete',
    origin_message_id: 'm3',
    content: 'How does PostgreSQL simple protocol handle JSON?',
    reasoning_content: '',
    attachments: [],
    meta: {},
    prompt_tokens: 12,
    completion_tokens: 0,
    reasoning_tokens: 0,
    total_tokens: 12,
    quota_cost: 0,
    channel_id: 0,
    channel_name: '',
    model_name: 'gpt-4o',
    latency_ms: 0,
    created_at: 1700002000,
    updated_at: 1700002000,
  },
]

function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
}

beforeEach(async () => {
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
})

describe('HistoryDrawer, TurnNavigator, 4-Format Export & CompareDialog (A8)', () => {
  it('supports conversation transfer, multi-conversation merge, and 4-format export escaping', async () => {
    vi.spyOn(chatApi, 'listWorkspaceConversations').mockResolvedValue(
      SAMPLE_CONVS
    )
    const transferSpy = vi
      .spyOn(chatApi, 'transferWorkspaceConversation')
      .mockResolvedValue({
        ...SAMPLE_CONVS[0],
        model_name: 'claude-sonnet-4',
      })
    const exportSpy = vi
      .spyOn(chatApi, 'downloadWorkspaceConversationExport')
      .mockResolvedValue('Architecture Review.json')
    const mergeSpy = vi
      .spyOn(chatApi, 'mergeWorkspaceConversations')
      .mockResolvedValue({
        conversation: {
          ...SAMPLE_CONVS[0],
          id: 'conv_merged',
          title: 'Merged: Architecture + DB',
        },
        messages: SAMPLE_MESSAGES,
        merged_count: 3,
        deduped_out: 1,
      })

    render(
      <QueryClientProvider client={createQueryClient()}>
        <HistoryDrawer
          open
          onOpenChange={vi.fn()}
          activeConversationId='conv_1'
          activeModelName='gpt-4o'
          chatModels={CHAT_MODELS}
          onSelectConversation={vi.fn()}
          onNewConversation={vi.fn()}
          onConversationDeleted={vi.fn()}
        />
      </QueryClientProvider>
    )

    expect(await screen.findByText('Architecture Review')).toBeInTheDocument()
    expect(screen.getByText('Database Migration')).toBeInTheDocument()

    // Open conversation transfer modal for conv_1 (gpt-4o)
    const conv1Row = screen.getByTestId('history-item-conv_1')
    fireEvent.click(
      within(conv1Row).getByRole('button', { name: 'Transfer to another model' })
    )
    expect(screen.getByTestId('transfer-dialog')).toBeInTheDocument()
    expect(
      screen.getByTestId('transfer-dialog-current-title')
    ).toHaveTextContent('Architecture Review')
    // Current model (gpt-4o) is excluded; Save starts disabled until user picks a target card
    expect(
      screen.queryByTestId('transfer-model-card-gpt-4o')
    ).not.toBeInTheDocument()
    expect(screen.getByTestId('transfer-dialog-save-btn')).toBeDisabled()

    // Search filter works and shows empty state when unmatched
    const transferSearchInput = screen.getByTestId(
      'transfer-dialog-search-input'
    )
    fireEvent.change(transferSearchInput, { target: { value: 'nonexistent' } })
    expect(screen.getByTestId('transfer-dialog-empty')).toBeInTheDocument()
    fireEvent.change(transferSearchInput, { target: { value: 'Claude' } })
    const claudeCard = screen.getByTestId('transfer-model-card-claude-sonnet-4')
    fireEvent.click(claudeCard)
    expect(claudeCard).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('transfer-dialog-save-btn')).not.toBeDisabled()

    fireEvent.click(screen.getByTestId('transfer-dialog-save-btn'))
    await waitFor(() => {
      expect(transferSpy).toHaveBeenCalledWith('conv_1', 'claude-sonnet-4')
    })

    // Open compact floating export popover for conv_1 and run authenticated export download
    fireEvent.click(
      within(conv1Row).getByRole('button', { name: 'Export conversation' })
    )
    expect(screen.getByTestId('export-popover')).toBeInTheDocument()
    expect(screen.getByTestId('export-format-md')).toHaveAttribute(
      'aria-checked',
      'true'
    )
    fireEvent.click(screen.getByTestId('export-format-json'))
    expect(screen.getByTestId('export-format-json')).toHaveAttribute(
      'aria-checked',
      'true'
    )
    fireEvent.click(screen.getByTestId('export-confirm-btn'))
    await waitFor(() => {
      expect(exportSpy).toHaveBeenCalledWith(
        'conv_1',
        'json',
        'Architecture Review'
      )
    })

    // Select both conversations and merge chronologically
    fireEvent.click(screen.getByLabelText('Architecture Review'))
    fireEvent.click(screen.getByLabelText('Database Migration'))
    fireEvent.click(screen.getByRole('button', { name: 'Merge' }))

    expect(await screen.findByTestId('merge-dialog')).toBeInTheDocument()
    const mergeTitleInput = screen.getByTestId('merge-dialog-title-input')
    fireEvent.change(mergeTitleInput, {
      target: { value: 'Merged: Architecture + DB' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(mergeSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          conversation_ids: ['conv_1', 'conv_2'],
          title: 'Merged: Architecture + DB',
        })
      )
    })

    // Verify 4-format export output including HTML XSS escaping
    const htmlExport = buildConversationExportContent(
      SAMPLE_CONVS[0],
      SAMPLE_MESSAGES,
      'html'
    )
    expect(htmlExport.content).not.toContain('<script>alert(1)</script>')
    expect(htmlExport.content).toContain(
      '&lt;script&gt;alert(1)&lt;/script&gt;'
    )
    const mdExport = buildConversationExportContent(
      SAMPLE_CONVS[0],
      SAMPLE_MESSAGES,
      'md'
    )
    expect(mdExport.content).toContain('## Turn 1 · Assistant')
    const jsonExport = buildConversationExportContent(
      SAMPLE_CONVS[0],
      SAMPLE_MESSAGES,
      'json'
    )
    expect(JSON.parse(jsonExport.content).messages).toHaveLength(3)
    const txtExport = buildConversationExportContent(
      SAMPLE_CONVS[0],
      SAMPLE_MESSAGES,
      'txt'
    )
    expect(txtExport.content).toContain('[Turn 1 - ASSISTANT]')
  })

  it('keeps HistoryDrawer mounted for smooth transitions and uses dock push mode on wide containers (>=1200px)', async () => {
    vi.spyOn(chatApi, 'listWorkspaceConversations').mockResolvedValue(
      SAMPLE_CONVS
    )
    const prevInnerWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1600,
    })

    try {
      const qc = createQueryClient()
      const { rerender } = render(
        <QueryClientProvider client={qc}>
          <HistoryDrawer
            open={false}
            onOpenChange={vi.fn()}
            activeConversationId='conv_1'
            activeModelName='gpt-4o'
            chatModels={CHAT_MODELS}
            onSelectConversation={vi.fn()}
            onNewConversation={vi.fn()}
            onConversationDeleted={vi.fn()}
          />
        </QueryClientProvider>
      )

      const root = screen.getByTestId('history-drawer-root')
      const panel = screen.getByTestId('history-drawer-panel')
      expect(root).toHaveAttribute('data-mode', 'dock')
      expect(root).not.toHaveClass('is-dock-open')
      expect(panel).toHaveClass('celan-panel--dock')
      expect(panel).not.toHaveClass('is-open')
      expect(panel).toHaveAttribute('aria-hidden', 'true')

      rerender(
        <QueryClientProvider client={qc}>
          <HistoryDrawer
            open
            onOpenChange={vi.fn()}
            activeConversationId='conv_1'
            activeModelName='gpt-4o'
            chatModels={CHAT_MODELS}
            onSelectConversation={vi.fn()}
            onNewConversation={vi.fn()}
            onConversationDeleted={vi.fn()}
          />
        </QueryClientProvider>
      )

      expect(root).toHaveClass('is-dock-open')
      expect(panel).toHaveClass('celan-panel--dock', 'is-open')
      expect(panel).toHaveAttribute('aria-hidden', 'false')
      expect(
        within(panel).getByRole('button', { name: 'Collapse sidebar' })
      ).toBeInTheDocument()
    } finally {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: prevInnerWidth,
      })
    }
  })

  it('filters turns in TurnNavigator, opens inline export popover, and triggers batch delete on selected turns', async () => {
    const onJump = vi.fn()
    const onBatchDelete = vi.fn().mockResolvedValue(undefined)

    render(
      <TurnNavigator
        conversation={SAMPLE_CONVS[0]}
        messages={SAMPLE_MESSAGES}
        onJumpToTurn={onJump}
        onBatchDeleteTurns={onBatchDelete}
      />
    )

    expect(screen.getByTestId('turn-navigator-panel')).toBeInTheDocument()
    expect(screen.getByTestId('turn-item-1')).toBeInTheDocument()
    expect(screen.getByTestId('turn-item-2')).toBeInTheDocument()
    expect(
      screen.getByText('How does PostgreSQL simple protocol handle JSON?')
    ).toBeInTheDocument()

    // Filter turns by keyword
    fireEvent.change(screen.getByLabelText('Search user input'), {
      target: { value: 'PostgreSQL' },
    })
    expect(screen.queryByTestId('turn-item-1')).not.toBeInTheDocument()
    expect(screen.getByTestId('turn-item-2')).toBeInTheDocument()

    // Click turn to jump and mark row active
    fireEvent.click(
      screen.getByText('How does PostgreSQL simple protocol handle JSON?')
    )
    expect(onJump).toHaveBeenCalledWith(2)
    expect(screen.getByTestId('turn-item-2')).toHaveAttribute(
      'data-current',
      'true'
    )

    // Select turn 2 -> open inline export popover (no inline <select> dropdown)
    fireEvent.click(screen.getByLabelText('Select turn 2'))
    fireEvent.click(screen.getByTestId('turn-export-btn'))
    expect(screen.getByTestId('turn-export-popover')).toBeInTheDocument()
    expect(screen.getByTestId('turn-export-format-md')).toHaveAttribute(
      'aria-checked',
      'true'
    )
    fireEvent.click(screen.getByTestId('turn-export-format-json'))
    expect(screen.getByTestId('turn-export-format-json')).toHaveAttribute(
      'aria-checked',
      'true'
    )
    fireEvent.click(screen.getByTestId('turn-export-cancel-btn'))
    expect(screen.queryByTestId('turn-export-popover')).not.toBeInTheDocument()

    // Batch delete selected turn 2
    fireEvent.click(
      screen.getByRole('button', { name: 'Delete Selected Turns' })
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    await waitFor(() => {
      expect(onBatchDelete).toHaveBeenCalledWith([2])
    })
  })

  it('renders Deep Research disabled notice and runs concurrent independent model streams in CompareDialog', async () => {
    const colStreamSpy = vi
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
            run_id: `run_${payload.model_name}`,
            column_index: payload.column_index,
            model_name: payload.model_name,
            delta: `Reply from ${payload.model_name}`,
          },
        })
        onEvent({
          event: 'usage',
          data: {
            run_id: `run_${payload.model_name}`,
            total_tokens: 42,
            quota_cost: 300,
            latency_ms: 180,
          },
        })
        onEvent({
          event: 'done',
          data: {
            run_id: `run_${payload.model_name}`,
            status: 'complete',
            latency_ms: 180,
          },
        })
      })

    render(
      <QueryClientProvider client={createQueryClient()}>
        <CompareDialog
          open
          onOpenChange={vi.fn()}
          chatModels={CHAT_MODELS}
          defaultModelName='gpt-4o'
          privacyMode={false}
        />
      </QueryClientProvider>
    )

    // Explicit Deep Research disabled notice must be visible
    expect(
      screen.getByTestId('compare-deep-research-notice')
    ).toHaveTextContent(/Deep Research is disabled/i)

    fireEvent.change(screen.getByTestId('compare-prompt-input'), {
      target: { value: 'Compare concurrency models' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Compare Now' }))

    expect(await screen.findByText('Reply from gpt-4o')).toBeInTheDocument()
    expect(
      await screen.findByText('Reply from claude-sonnet-4')
    ).toBeInTheDocument()
    expect(colStreamSpy).toHaveBeenCalledTimes(2)
  })

  it('supports Chat_Duo welcome quick-start, model config modal with optional summary model, and auto summary synthesis', async () => {
    const colStreamSpy = vi
      .spyOn(chatApi, 'streamCompareColumn')
      .mockImplementation(async (payload, onEvent) => {
        const isSummary = payload.column_index === -1
        onEvent({
          event: 'column_started',
          data: {
            run_id: `run_${payload.model_name}_${payload.column_index}`,
            column_index: payload.column_index,
            model_name: payload.model_name,
          },
        })
        onEvent({
          event: 'content_delta',
          data: {
            run_id: `run_${payload.model_name}_${payload.column_index}`,
            column_index: payload.column_index,
            model_name: payload.model_name,
            delta: isSummary
              ? `Synthesized final answer by ${payload.model_name}`
              : `Answer from ${payload.model_name}`,
          },
        })
        onEvent({
          event: 'usage',
          data: {
            total_tokens: isSummary ? 120 : 48,
            quota_cost: isSummary ? 500 : 200,
            latency_ms: 150,
          },
        })
        onEvent({
          event: 'done',
          data: { status: 'complete', latency_ms: 150 },
        })
      })

    render(
      <QueryClientProvider client={createQueryClient()}>
        <CompareDialog
          open
          onOpenChange={vi.fn()}
          chatModels={CHAT_MODELS}
          defaultModelName='gpt-4o'
          privacyMode={false}
        />
      </QueryClientProvider>
    )

    // Quick-start prompt button on Welcome hero fills the prompt input
    fireEvent.click(screen.getByRole('button', { name: /Code Design/i }))
    expect(
      (screen.getByTestId('compare-prompt-input') as HTMLTextAreaElement).value
    ).toMatch(/high-concurrency order processing/i)

    // Open prototype model configuration modal & pick an optional summary model
    fireEvent.click(screen.getByTestId('compare-model-trigger'))
    expect(screen.getByTestId('compare-config-modal')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('compare-add-summary-model-btn'))
    const subPicker = screen.getByTestId('compare-model-subpicker')
    fireEvent.change(screen.getByTestId('compare-subpicker-search'), {
      target: { value: 'claude' },
    })
    fireEvent.click(
      within(subPicker).getByRole('button', { name: /Claude Sonnet 4/i })
    )
    fireEvent.click(screen.getByTestId('compare-confirm-config-btn'))

    // Trigger compare -> 2 answer columns + 1 auto-triggered summary synthesis
    fireEvent.click(screen.getByTestId('compare-send-btn'))

    expect(await screen.findByText('Answer from gpt-4o')).toBeInTheDocument()
    expect(
      await screen.findByText('Answer from claude-sonnet-4')
    ).toBeInTheDocument()
    expect(
      await screen.findByText('Synthesized final answer by claude-sonnet-4')
    ).toBeInTheDocument()
    expect(screen.getByTestId('compare-summary-section')).toBeInTheDocument()
    expect(colStreamSpy).toHaveBeenCalledTimes(3)
    expect(colStreamSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        model_name: 'claude-sonnet-4',
        column_index: -1,
        system_prompt: expect.any(String),
      }),
      expect.any(Function),
      expect.any(AbortSignal)
    )
  })
})
