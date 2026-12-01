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
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n, { resources } from '@/i18n/config'

import { EVENT_OPEN_CONVERSATION } from '../agent/api'
import * as assetsApi from '../assets/api'
import * as chatApi from '../chat/api'
import { ChatMessageCard } from '../chat/ChatMessageCard'
import { CloudChatStage } from '../chat/CloudChatStage'
import { WORKSPACE_ACTIVE_CONV_STORAGE_KEY } from '../constants'
import type { UserPrefs, WorkspaceModelItem } from '../types'

const MODEL_A: WorkspaceModelItem = {
  model_name: 'deepseek-r1',
  display_name: 'DeepSeek R1',
  category: 'chat',
  vendor: 'DeepSeek',
  icon_url: '',
  summary: 'Reasoning model',
  guide_markdown: '',
  is_new: true,
  sort_order: 1,
  param_schema: {
    speed_tiers: [
      { id: 'standard', label: 'Standard' },
      { id: 'turbo', label: 'Turbo' },
    ],
  },
  success_rate: 99.1,
  samples_24h: 100,
  latency_ms: 480,
  response_samples_1h: 25,
  selectable_channel_count: 1,
  quote: { comparison: 'available', currency: 'USD', prices: [] },
  attachment_limits: {
    max_count: 10,
    max_image_count: 4,
    max_doc_count: 6,
    max_single_mb: 100,
    max_total_mb: 300,
    supported_types: ['image', 'document', 'text'],
  },
}

const MODEL_B: WorkspaceModelItem = {
  ...MODEL_A,
  model_name: 'gpt-4o',
  display_name: 'GPT-4o',
  vendor: 'OpenAI',
  param_schema: undefined,
}

const DEFAULT_PREFS: UserPrefs = {
  user_id: 10,
  theme_preset: 'dark',
  custom_bg_color: '',
  custom_bg_url: '',
  locale: 'en',
  sidebar_collapsed: false,
  privacy_mode: false,
  low_balance_alert: false,
  pinned_models: [],
  mine_models: [],
  enter_to_send: true,
  routing_strategy: 'balanced',
  manual_channels: {},
  channel_exclusions: {},
  updated_at: 1,
}

function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
}

beforeEach(async () => {
  window.sessionStorage.clear()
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
  window.sessionStorage.clear()
})

describe('CloudChatStage streaming, reasoning, billing modal, composer & recovery (A6, A7)', () => {
  it('streams reasoning + content, expands usage footer, opens token billing rule modal, and recovers on reload without resending', async () => {
    const createConvSpy = vi.spyOn(chatApi, 'createWorkspaceConversation')

    const streamSpy = vi
      .spyOn(chatApi, 'streamNewConversationMessage')
      .mockImplementation(async (payload, onEvent) => {
        expect(payload.model_name).toBe('deepseek-r1')
        expect(payload.speed_tier).toBe('turbo')
        expect(payload.client_message_id).toBeTruthy()
        onEvent({
          event: 'turn_started',
          data: {
            conversation: {
              id: 'conv_stream_1',
              user_id: 10,
              model_name: 'deepseek-r1',
              title: 'Explain Go channels',
              pinned: false,
              system_prompt: '',
              speed_tier: 'turbo',
              routing_strategy: 'balanced',
              channel_id: 11,
              meta: {},
              last_message_at: 1700001000,
              created_at: 1700001000,
              updated_at: 1700001000,
            },
            conversation_id: 'conv_stream_1',
            conversation_title: 'Explain Go channels',
            user_message: {
              id: 'msg_u1',
              conversation_id: 'conv_stream_1',
              user_id: 10,
              turn_index: 1,
              role: 'user',
              status: 'complete',
              origin_message_id: 'msg_u1',
              content: payload.prompt,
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
              model_name: 'deepseek-r1',
              latency_ms: 0,
              created_at: 1700001000,
              updated_at: 1700001000,
            },
            assistant_message: {
              id: 'msg_a1',
              conversation_id: 'conv_stream_1',
              user_id: 10,
              turn_index: 1,
              role: 'assistant',
              status: 'streaming',
              origin_message_id: 'msg_a1',
              content: '',
              reasoning_content: '',
              attachments: [],
              meta: { speed_tier: 'turbo' },
              prompt_tokens: 0,
              completion_tokens: 0,
              reasoning_tokens: 0,
              total_tokens: 0,
              quota_cost: 0,
              channel_id: 0,
              channel_name: '',
              model_name: 'deepseek-r1',
              latency_ms: 0,
              created_at: 1700001001,
              updated_at: 1700001001,
            },
          },
        })
        onEvent({
          event: 'reasoning_delta',
          data: { message_id: 'msg_a1', delta: 'Thinking step 1' },
        })
        onEvent({
          event: 'content_delta',
          data: {
            message_id: 'msg_a1',
            delta: 'Channels communicate safely between goroutines.',
          },
        })
        onEvent({
          event: 'usage',
          data: {
            message_id: 'msg_a1',
            prompt_tokens: 30,
            completion_tokens: 20,
            reasoning_tokens: 8,
            total_tokens: 50,
            quota_cost: 5000,
            channel_id: 11,
            channel_name: 'DeepSeek Direct',
            latency_ms: 420,
          },
        })
        onEvent({
          event: 'done',
          data: {
            conversation_id: 'conv_stream_1',
            message: {
              id: 'msg_a1',
              conversation_id: 'conv_stream_1',
              user_id: 10,
              turn_index: 1,
              role: 'assistant',
              status: 'complete',
              origin_message_id: 'msg_a1',
              content: 'Channels communicate safely between goroutines.',
              reasoning_content: 'Thinking step 1',
              attachments: [],
              meta: { speed_tier: 'turbo' },
              prompt_tokens: 30,
              completion_tokens: 20,
              reasoning_tokens: 8,
              total_tokens: 50,
              quota_cost: 5000,
              channel_id: 11,
              channel_name: 'DeepSeek Direct',
              model_name: 'deepseek-r1',
              latency_ms: 420,
              created_at: 1700001001,
              updated_at: 1700001002,
            },
          },
        })
      })

    const { unmount } = render(
      <QueryClientProvider client={createQueryClient()}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    // Verify dynamic Speed Tier capsule renders and select Turbo
    const speedCapsule = screen.getByTestId('speed-tier-capsule')
    expect(speedCapsule).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Turbo' }))

    // Open `按 token 计费 ⓘ` modal
    fireEvent.click(
      screen.getByRole('button', { name: /Token Billing Rules/i })
    )
    expect(
      await screen.findByText(/Gateway Quota Settlement Formula/i)
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))

    // Enter prompt & send
    const textarea = screen.getByTestId('chat-composer-textarea')
    fireEvent.change(textarea, { target: { value: 'Explain Go channels' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(
      await screen.findByText('Channels communicate safely between goroutines.')
    ).toBeInTheDocument()
    expect(createConvSpy).not.toHaveBeenCalled()
    expect(streamSpy).toHaveBeenCalledTimes(1)

    // Expand reasoning panel
    fireEvent.click(screen.getByRole('button', { name: /Reasoning Process/i }))
    expect(screen.getByText('Thinking step 1')).toBeInTheDocument()

    // Expand clickable usage footer
    fireEvent.click(screen.getByTestId('usage-toggle-msg_a1'))
    const usageDetails = await screen.findByTestId('usage-details-msg_a1')
    expect(usageDetails).toHaveTextContent('DeepSeek Direct')
    expect(usageDetails).toHaveTextContent('420 ms')

    // Simulate reload: unmount + remount with saved conversation ID in sessionStorage ->
    // MUST query GET /conversations/:id and NEVER auto-resend POST!
    unmount()
    const getConvSpy = vi
      .spyOn(chatApi, 'getWorkspaceConversation')
      .mockResolvedValue({
        conversation: {
          id: 'conv_stream_1',
          user_id: 10,
          model_name: 'deepseek-r1',
          title: 'Explain Go channels',
          pinned: false,
          system_prompt: '',
          speed_tier: 'turbo',
          routing_strategy: 'balanced',
          channel_id: 11,
          meta: {},
          last_message_at: 1700001002,
          created_at: 1700001000,
          updated_at: 1700001002,
        },
        messages: [
          {
            id: 'msg_a1',
            conversation_id: 'conv_stream_1',
            user_id: 10,
            turn_index: 1,
            role: 'assistant',
            status: 'interrupted',
            origin_message_id: 'msg_a1',
            model_name: 'deepseek-r1',
            content: 'Recovered partial text',
            reasoning_content: '',
            attachments: [],
            meta: {},
            prompt_tokens: 30,
            completion_tokens: 10,
            reasoning_tokens: 0,
            total_tokens: 40,
            quota_cost: 2000,
            channel_id: 11,
            channel_name: 'DeepSeek Direct',
            latency_ms: 210,
            created_at: 1700001001,
            updated_at: 1700001002,
          },
        ],
        active_stream_ids: [],
      })

    render(
      <QueryClientProvider client={createQueryClient()}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    expect(
      await screen.findByText('Recovered partial text')
    ).toBeInTheDocument()
    expect(getConvSpy).toHaveBeenCalledWith('conv_stream_1')
    expect(streamSpy).toHaveBeenCalledTimes(1)
  })

  it('enforces attachment capability popover & unsupported type blocking, per-model draft isolation, IME guard, and fullscreen Esc discard', async () => {
    const uploadSpy = vi.spyOn(assetsApi, 'uploadWorkspaceAsset')
    const createConvSpy = vi.spyOn(chatApi, 'createWorkspaceConversation')
    const newStreamSpy = vi.spyOn(chatApi, 'streamNewConversationMessage')
    const qc = createQueryClient()

    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    // 1. Hover `+ 附件 0/10` -> shows dynamic localized model capability popover
    const attachBtn = screen.getByTestId('composer-attach-btn')
    fireEvent.mouseEnter(attachBtn)
    const popover = await screen.findByTestId('attachment-capability-popover')
    expect(popover).toHaveTextContent('Images, Documents, Text')
    fireEvent.mouseLeave(attachBtn)

    // 2. Uploading unsupported video file on model supporting only image/document/text is blocked!
    const fileInput = screen.getByTestId('composer-file-input')
    const fakeVideo = new File(['video-bytes'], 'clip.mp4', {
      type: 'video/mp4',
    })
    fireEvent.change(fileInput, { target: { files: [fakeVideo] } })
    expect(uploadSpy).not.toHaveBeenCalled()

    // 3. IME isComposing Enter guard MUST NOT submit!
    const textarea = screen.getByTestId('chat-composer-textarea')
    fireEvent.change(textarea, { target: { value: 'Draft for Model A' } })
    fireEvent.keyDown(textarea, {
      key: 'Enter',
      isComposing: true,
      keyCode: 229,
    })
    expect(createConvSpy).not.toHaveBeenCalled()
    expect(newStreamSpy).not.toHaveBeenCalled()

    // 4. Fullscreen editor: Esc discards edits, Clear All empties draft, Ctrl+Enter and × save & close!
    fireEvent.click(
      screen.getByRole('button', { name: 'Open fullscreen prompt editor' })
    )
    const fsArea = await screen.findByTestId('fullscreen-editor-textarea')
    expect(fsArea).toHaveFocus()
    fireEvent.change(fsArea, {
      target: { value: 'Unsaved fullscreen modification' },
    })
    fireEvent.keyDown(fsArea, { key: 'Escape' })
    await waitFor(() => {
      expect(
        screen.queryByTestId('fullscreen-editor-textarea')
      ).not.toBeInTheDocument()
    })
    expect(screen.getByTestId('chat-composer-textarea')).toHaveValue(
      'Draft for Model A'
    )

    // Re-open -> Clear all empties fullscreen draft -> Ctrl+Enter saves new prompt & closes
    fireEvent.click(
      screen.getByRole('button', { name: 'Open fullscreen prompt editor' })
    )
    const fsArea2 = await screen.findByTestId('fullscreen-editor-textarea')
    fireEvent.click(screen.getByTestId('fullscreen-editor-clear-btn'))
    expect(fsArea2).toHaveValue('')
    fireEvent.change(fsArea2, { target: { value: 'Saved via Ctrl+Enter' } })
    fireEvent.keyDown(fsArea2, { key: 'Enter', ctrlKey: true })
    await waitFor(() => {
      expect(
        screen.queryByTestId('fullscreen-editor-textarea')
      ).not.toBeInTheDocument()
    })
    expect(screen.getByTestId('chat-composer-textarea')).toHaveValue(
      'Saved via Ctrl+Enter'
    )

    // Re-open -> click × saves & closes back to original 'Draft for Model A'
    fireEvent.click(
      screen.getByRole('button', { name: 'Open fullscreen prompt editor' })
    )
    const fsArea3 = await screen.findByTestId('fullscreen-editor-textarea')
    fireEvent.change(fsArea3, { target: { value: 'Draft for Model A' } })
    fireEvent.click(screen.getByTestId('fullscreen-editor-save-close-btn'))
    await waitFor(() => {
      expect(
        screen.queryByTestId('fullscreen-editor-textarea')
      ).not.toBeInTheDocument()
    })
    expect(screen.getByTestId('chat-composer-textarea')).toHaveValue(
      'Draft for Model A'
    )

    // 5. Per-model draft isolation: switch Model A -> Model B -> Model A restores exact draft!
    rerender(
      <QueryClientProvider client={qc}>
        <CloudChatStage
          activeModel={MODEL_B}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )
    expect(screen.getByTestId('chat-composer-textarea')).toHaveValue('')
    fireEvent.change(screen.getByTestId('chat-composer-textarea'), {
      target: { value: 'Draft for Model B' },
    })

    rerender(
      <QueryClientProvider client={qc}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )
    expect(screen.getByTestId('chat-composer-textarea')).toHaveValue(
      'Draft for Model A'
    )
  })

  it('handles voice STT hold/release, Esc cancel, pointerLeave cancel, and early pointer release before getUserMedia resolves (A7-MODERATE-2)', async () => {
    const transcribeSpy = vi
      .spyOn(chatApi, 'transcribeWorkspaceAudio')
      .mockResolvedValue({
        text: 'Hello from voice STT',
        model_name: 'whisper-1',
        quota_cost: 50,
      })

    const createdRecorders: Array<{
      state: string
      mimeType: string
      ondataavailable: ((e: { data: Blob }) => void) | null
      onstop: (() => void) | null
      start: ReturnType<typeof vi.fn>
      stop: ReturnType<typeof vi.fn>
    }> = []

    class FakeMediaRecorder {
      state = 'inactive'
      mimeType = 'audio/webm'
      ondataavailable: ((e: { data: Blob }) => void) | null = null
      onstop: (() => void) | null = null
      start = vi.fn(() => {
        this.state = 'recording'
      })
      stop = vi.fn(() => {
        if (this.state === 'inactive') return
        this.state = 'inactive'
        this.ondataavailable?.({
          data: new Blob(['audio-data'], { type: this.mimeType }),
        })
        this.onstop?.()
      })
      constructor() {
        createdRecorders.push(this)
      }
    }

    const origMediaDevices = navigator.mediaDevices
    const origMediaRecorder = globalThis.MediaRecorder

    const trackStops: Array<ReturnType<typeof vi.fn>> = []
    const deferredResolvers: Array<() => void> = []
    let deferNextGetUserMedia = false

    const getUserMediaMock = vi.fn(() => {
      const stopFn = vi.fn()
      trackStops.push(stopFn)
      const fakeStream = {
        getTracks: () => [{ stop: stopFn }],
      } as unknown as MediaStream
      if (deferNextGetUserMedia) {
        deferNextGetUserMedia = false
        return new Promise<MediaStream>((resolve) => {
          deferredResolvers.push(() => resolve(fakeStream))
        })
      }
      return Promise.resolve(fakeStream)
    })

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: getUserMediaMock },
    })
    Object.defineProperty(globalThis, 'MediaRecorder', {
      configurable: true,
      value: FakeMediaRecorder,
    })

    try {
      render(
        <QueryClientProvider client={createQueryClient()}>
          <CloudChatStage
            activeModel={MODEL_A}
            models={[MODEL_A, MODEL_B]}
            prefs={DEFAULT_PREFS}
            sessionEpoch={1}
            onOpenGuide={vi.fn()}
            onToggleEnterToSend={vi.fn()}
          />
        </QueryClientProvider>
      )

      const voiceBtn = screen.getByTestId('voice-stt-btn')

      // (a) Pointer hold -> release -> transcribes and appends to draft
      fireEvent.pointerDown(voiceBtn)
      await waitFor(() => {
        expect(createdRecorders).toHaveLength(1)
        expect(createdRecorders[0].start).toHaveBeenCalledTimes(1)
      })
      fireEvent.pointerUp(voiceBtn)
      await waitFor(() => {
        expect(transcribeSpy).toHaveBeenCalledTimes(1)
        expect(screen.getByTestId('chat-composer-textarea')).toHaveValue(
          'Hello from voice STT'
        )
      })
      expect(trackStops[0]).toHaveBeenCalled()

      // (b) Escape cancels active recording without calling transcribe
      fireEvent.pointerDown(voiceBtn)
      await waitFor(() => {
        expect(createdRecorders).toHaveLength(2)
      })
      fireEvent.keyDown(window, { key: 'Escape' })
      expect(createdRecorders[1].stop).toHaveBeenCalled()
      expect(trackStops[1]).toHaveBeenCalled()
      expect(transcribeSpy).toHaveBeenCalledTimes(1)

      // (c) pointerLeave cancels active recording without calling transcribe
      fireEvent.pointerDown(voiceBtn)
      await waitFor(() => {
        expect(createdRecorders).toHaveLength(3)
      })
      fireEvent.pointerLeave(voiceBtn)
      expect(createdRecorders[2].stop).toHaveBeenCalled()
      expect(trackStops[2]).toHaveBeenCalled()
      expect(transcribeSpy).toHaveBeenCalledTimes(1)

      // (d) Releasing pointer BEFORE getUserMedia resolves: tracks stop immediately, MediaRecorder NEVER created!
      deferNextGetUserMedia = true
      fireEvent.pointerDown(voiceBtn)
      fireEvent.pointerUp(voiceBtn)
      expect(deferredResolvers).toHaveLength(1)
      deferredResolvers[0]()
      await waitFor(() => {
        expect(trackStops[3]).toHaveBeenCalledTimes(1)
      })
      expect(createdRecorders).toHaveLength(3)
      expect(transcribeSpy).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: origMediaDevices,
      })
      Object.defineProperty(globalThis, 'MediaRecorder', {
        configurable: true,
        value: origMediaRecorder,
      })
    }
  })

  it('validates model attachment limits when attaching from AssetsDialog and refreshes settled state on Stop (A7-MINOR-3, A6)', async () => {
    const unsupportedVideoAsset = {
      id: 'ast_vid_99',
      user_id: 10,
      kind: 'video' as const,
      semantic_tag: '' as const,
      name: 'Trailer.mp4',
      description: '',
      mime_type: 'video/mp4',
      file_ext: '.mp4',
      size_bytes: 1024 * 1024,
      url: '/api/mowan/workspace/assets/ast_vid_99/content',
      meta: {},
      pinned: false,
      locked: false,
      permanent: false,
      expires_at: '2026-12-26T00:00:00Z',
      created_at: 1700000000,
      updated_at: 1700000000,
    }
    vi.spyOn(assetsApi, 'listWorkspaceAssets').mockResolvedValue({
      items: [unsupportedVideoAsset],
      total: 1,
    })

    render(
      <QueryClientProvider client={createQueryClient()}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    // Open Assets Hub and try to select an unsupported video on MODEL_A (which only supports image/document/text)
    fireEvent.click(screen.getByRole('button', { name: 'Assets' }))
    expect(await screen.findByText('Trailer.mp4')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use' }))

    // Video attachment must NOT be added to composer draft!
    expect(
      screen.queryByRole('button', { name: /Remove Trailer\.mp4/i })
    ).not.toBeInTheDocument()
  })

  it('expands latest assistant card by default, renders live active_tool progress, and restores conversation under StrictMode reload', async () => {
    // 1. Default-expanded latest assistant message vs collapsed older assistant message
    const origScrollHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'scrollHeight'
    )
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
      configurable: true,
      get: () => 600,
    })
    try {
      const baseMsg = {
        conversation_id: 'conv_exp_1',
        user_id: 10,
        role: 'assistant' as const,
        status: 'complete' as const,
        origin_message_id: 'msg_1',
        model_name: 'deepseek-r1',
        content: 'Long generated answer with interactive HTML artifact.',
        reasoning_content: '',
        attachments: [],
        meta: {},
        prompt_tokens: 100,
        completion_tokens: 200,
        reasoning_tokens: 0,
        total_tokens: 300,
        quota_cost: 500,
        channel_id: 1,
        channel_name: 'Primary',
        latency_ms: 400,
        created_at: 1700000000,
        updated_at: 1700000001,
      }
      render(
        <div>
          <ChatMessageCard
            message={{ ...baseMsg, id: 'msg_old', turn_index: 1 }}
            model={MODEL_A}
            privacyMode={false}
            isStreaming={false}
            isLatestAssistant={false}
            onQuote={vi.fn()}
            onEditResend={vi.fn()}
            onRegenerate={vi.fn()}
            onDelete={vi.fn()}
          />
          <ChatMessageCard
            message={{ ...baseMsg, id: 'msg_latest', turn_index: 2 }}
            model={MODEL_A}
            privacyMode={false}
            isStreaming={false}
            isLatestAssistant
            onQuote={vi.fn()}
            onEditResend={vi.fn()}
            onRegenerate={vi.fn()}
            onDelete={vi.fn()}
          />
          <ChatMessageCard
            message={{
              ...baseMsg,
              id: 'msg_streaming_tool',
              turn_index: 3,
              status: 'streaming',
              content: '',
              meta: {
                active_tool: {
                  id: 'call_1',
                  name: 'render_webpage',
                  bytes: 2048,
                  status: 'generating',
                },
              },
            }}
            model={MODEL_A}
            privacyMode={false}
            isStreaming
            isLatestAssistant
            onQuote={vi.fn()}
            onEditResend={vi.fn()}
            onRegenerate={vi.fn()}
            onDelete={vi.fn()}
          />
        </div>
      )

      const oldBubble = screen
        .getByTestId('chat-message-msg_old')
        .querySelector('.qipao')
      const latestBubble = screen
        .getByTestId('chat-message-msg_latest')
        .querySelector('.qipao')
      expect(oldBubble).toHaveClass('needs-collapse')
      expect(latestBubble).not.toHaveClass('needs-collapse')

      // Live tool progress pill shows friendly label & byte count
      const toolProgress = screen.getByTestId(
        'active-tool-progress-msg_streaming_tool'
      )
      expect(toolProgress).toHaveTextContent('Building Interactive Webpage')
      expect(toolProgress).toHaveTextContent('2 KB')
    } finally {
      if (origScrollHeight) {
        Object.defineProperty(
          HTMLElement.prototype,
          'scrollHeight',
          origScrollHeight
        )
      } else {
        delete (HTMLElement.prototype as { scrollHeight?: unknown })
          .scrollHeight
      }
      cleanup()
    }

    // 2. StrictMode double-effect reload auto-restores active conversation AND syncs model selection!
    window.sessionStorage.setItem(
      'mowan-workspace-active-conversation',
      'conv_strict_reload'
    )
    const onSelectModel = vi.fn()
    vi.spyOn(chatApi, 'getWorkspaceConversation').mockResolvedValue({
      conversation: {
        id: 'conv_strict_reload',
        user_id: 10,
        model_name: MODEL_B.model_name,
        title: 'StrictMode Recovery',
        pinned: false,
        system_prompt: '',
        speed_tier: '',
        routing_strategy: 'balanced',
        channel_id: 11,
        meta: {},
        last_message_at: 1700001002,
        created_at: 1700001000,
        updated_at: 1700001002,
      },
      messages: [
        {
          id: 'msg_rec_1',
          conversation_id: 'conv_strict_reload',
          user_id: 10,
          turn_index: 1,
          role: 'assistant',
          status: 'complete',
          origin_message_id: 'msg_rec_1',
          model_name: MODEL_B.model_name,
          content: 'StrictMode recovered message',
          reasoning_content: '',
          attachments: [],
          meta: {},
          prompt_tokens: 10,
          completion_tokens: 20,
          reasoning_tokens: 0,
          total_tokens: 30,
          quota_cost: 100,
          channel_id: 11,
          channel_name: 'Primary',
          latency_ms: 120,
          created_at: 1700001001,
          updated_at: 1700001002,
        },
      ],
      active_stream_ids: [],
    })

    render(
      <StrictMode>
        <QueryClientProvider client={createQueryClient()}>
          <CloudChatStage
            activeModel={MODEL_A}
            models={[MODEL_A, MODEL_B]}
            prefs={DEFAULT_PREFS}
            sessionEpoch={1}
            onOpenGuide={vi.fn()}
            onToggleEnterToSend={vi.fn()}
            onSelectModel={onSelectModel}
          />
        </QueryClientProvider>
      </StrictMode>
    )

    expect(
      await screen.findByText('StrictMode recovered message')
    ).toBeInTheDocument()
    expect(onSelectModel).toHaveBeenCalledWith(MODEL_B.model_name)
  })

  it('auto-scrolls to bottom as content overflows, pauses when user scrolls up, and resumes at bottom', async () => {
    const streamCtrl: {
      emit?: (ev: { event: string; data: Record<string, unknown> }) => void
      finish?: () => void
    } = {}
    vi.spyOn(chatApi, 'streamNewConversationMessage').mockImplementation(
      async (_payload, onEvent) => {
        streamCtrl.emit = onEvent
        onEvent({
          event: 'turn_started',
          data: {
            conversation: {
              id: 'conv_scroll_1',
              user_id: 10,
              model_name: MODEL_A.model_name,
              title: 'Scroll Test',
              pinned: false,
              system_prompt: '',
              speed_tier: '',
              routing_strategy: 'balanced',
              channel_id: 11,
              meta: {},
              last_message_at: 1700001000,
              created_at: 1700001000,
              updated_at: 1700001000,
            },
            conversation_id: 'conv_scroll_1',
            user_message: {
              id: 'msg_u_s1',
              conversation_id: 'conv_scroll_1',
              user_id: 10,
              turn_index: 1,
              role: 'user',
              status: 'complete',
              origin_message_id: 'msg_u_s1',
              model_name: MODEL_A.model_name,
              content: 'Write a very long story',
              reasoning_content: '',
              attachments: [],
              meta: {},
              prompt_tokens: 5,
              completion_tokens: 0,
              reasoning_tokens: 0,
              total_tokens: 5,
              quota_cost: 0,
              channel_id: 0,
              channel_name: '',
              latency_ms: 0,
              created_at: 1700001000,
              updated_at: 1700001000,
            },
            assistant_message: {
              id: 'msg_a_s1',
              conversation_id: 'conv_scroll_1',
              user_id: 10,
              turn_index: 1,
              role: 'assistant',
              status: 'streaming',
              origin_message_id: 'msg_a_s1',
              model_name: MODEL_A.model_name,
              content: '',
              reasoning_content: '',
              attachments: [],
              meta: {},
              prompt_tokens: 5,
              completion_tokens: 0,
              reasoning_tokens: 0,
              total_tokens: 5,
              quota_cost: 0,
              channel_id: 11,
              channel_name: 'Primary',
              latency_ms: 0,
              created_at: 1700001001,
              updated_at: 1700001001,
            },
          },
        })
        await new Promise<void>((resolve) => {
          streamCtrl.finish = resolve
        })
      }
    )

    render(
      <QueryClientProvider client={createQueryClient()}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    const scrollEl = screen.getByTestId('chat-scroll-container')
    let mockScrollHeight = 1200
    Object.defineProperty(scrollEl, 'clientHeight', {
      configurable: true,
      get: () => 500,
    })
    Object.defineProperty(scrollEl, 'scrollHeight', {
      configurable: true,
      get: () => mockScrollHeight,
    })

    const textarea = screen.getByTestId('chat-composer-textarea')
    fireEvent.change(textarea, { target: { value: 'Write a very long story' } })
    fireEvent.keyDown(textarea, { key: 'Enter' })

    await waitFor(() => {
      expect(streamCtrl.emit).toBeDefined()
    })

    // 1. Streaming reasoning delta grows height -> auto-scrolls to bottom
    mockScrollHeight = 1600
    act(() => {
      streamCtrl.emit?.({
        event: 'reasoning_delta',
        data: { message_id: 'msg_a_s1', delta: 'Thinking step 1...' },
      })
    })
    await waitFor(() => {
      expect(scrollEl.scrollTop).toBe(1600)
    })

    // 2. User actively scrolls upward -> pauses auto-scroll even as more chunks arrive
    fireEvent.wheel(scrollEl, { deltaY: -120 })
    scrollEl.scrollTop = 300
    fireEvent.scroll(scrollEl)

    mockScrollHeight = 2200
    act(() => {
      streamCtrl.emit?.({
        event: 'content_delta',
        data: { message_id: 'msg_a_s1', delta: 'Paragraph 1 of long story.' },
      })
    })
    await waitFor(() => {
      expect(screen.getByTestId('chat-message-msg_a_s1')).toHaveTextContent(
        /Paragraph 1 of long story/
      )
    })
    expect(scrollEl.scrollTop).toBe(300)

    // 3. User scrolls back down near bottom -> resumes auto-scroll on subsequent chunks
    scrollEl.scrollTop = 1690 // distanceFromBottom = 2200 - 1690 - 500 = 10 <= 48
    fireEvent.scroll(scrollEl)

    mockScrollHeight = 2600
    act(() => {
      streamCtrl.emit?.({
        event: 'content_delta',
        data: { message_id: 'msg_a_s1', delta: ' Paragraph 2 resumes follow.' },
      })
    })
    await waitFor(() => {
      expect(scrollEl.scrollTop).toBe(2600)
    })

    act(() => {
      streamCtrl.finish?.()
    })
  })

  it('renders human-readable prototype tool call cards (never raw tool names or JSON) and expandable search sources', async () => {
    render(
      <ChatMessageCard
        message={{
          id: 'msg_tools_human',
          conversation_id: 'conv_tools_1',
          user_id: 10,
          turn_index: 1,
          role: 'assistant',
          status: 'complete',
          origin_message_id: 'msg_tools_human',
          model_name: MODEL_A.model_name,
          content: 'Created interactive pelican animation.',
          reasoning_content: '',
          attachments: [],
          meta: {
            artifacts: [
              {
                id: 'art_web_1',
                kind: 'html_sandbox',
                title: 'Pelican Ride SVG',
                html: '<html><body><svg></svg></body></html>',
              },
            ],
            tool_events: [
              {
                id: 'call_legacy_web',
                name: 'render_webpage',
                summary: '{"rendered":true,"kind":"html_sandbox"}',
              },
              {
                id: 'call_ws_1',
                name: 'web_search',
                display_args: 'Mowan AI Gateway',
                item_count: 2,
                sources: [
                  {
                    title: 'Mowan AI Docs',
                    url: 'https://docs.mowan.ai/guide',
                    snippet: 'Multi-upstream gateway guide.',
                    domain: 'docs.mowan.ai',
                  },
                  {
                    title: 'GitHub Releases',
                    url: 'https://github.com/example/mowan',
                    snippet: 'Latest release notes.',
                    domain: 'github.com',
                  },
                ],
              },
              {
                id: 'call_err_1',
                name: 'web_fetch',
                error: 'upstream timeout',
              },
            ],
          },
          prompt_tokens: 100,
          completion_tokens: 200,
          reasoning_tokens: 0,
          total_tokens: 300,
          quota_cost: 500,
          channel_id: 11,
          channel_name: 'Primary',
          latency_ms: 800,
          created_at: 1700001001,
          updated_at: 1700001002,
        }}
        model={MODEL_A}
        privacyMode={false}
        isStreaming={false}
        isLatestAssistant
        onQuote={vi.fn()}
        onEditResend={vi.fn()}
        onRegenerate={vi.fn()}
        onDelete={vi.fn()}
      />
    )

    // 1. Legacy render_webpage renders human-readable label + artifact title, NEVER raw JSON or snake_case name!
    const webPill = screen.getByTestId('tool-event-render_webpage')
    expect(webPill).toHaveTextContent('Generated interactive webpage')
    expect(webPill).toHaveTextContent('「Pelican Ride SVG」')
    expect(webPill.textContent).not.toContain('render_webpage')
    expect(webPill.textContent).not.toContain('html_sandbox')

    // 2. Duplicate raw Wrench badge container in ArtifactRenderer is gone
    expect(screen.queryByTestId('message-tool-events')).not.toBeInTheDocument()

    // 3. web_search renders prototype collapsible `.sousuo-ka` and expands clickable sources
    const searchCard = screen.getByTestId('tool-event-web_search')
    expect(searchCard).toHaveTextContent('Searched 2 web pages')
    expect(searchCard).toHaveTextContent('「Mowan AI Gateway」')
    const expandBtn = searchCard.querySelector('button.sousuo-header')
    expect(expandBtn).not.toBeNull()
    if (expandBtn) {
      fireEvent.click(expandBtn)
    }
    expect(screen.getByText('Mowan AI Docs')).toBeInTheDocument()
    expect(screen.getByText('docs.mowan.ai')).toBeInTheDocument()

    // 4. Failed tool shows clean human-readable failure title + reason
    const errPill = screen.getByTestId('tool-event-web_fetch')
    expect(errPill).toHaveTextContent('Reading Webpage failed')
    expect(errPill).toHaveTextContent('upstream timeout')
  })

  it('auto-collapses composer on scroll up, protects non-empty draft, toggles top/bottom buttons, and expands smoothly via keyboard FAB', async () => {
    window.sessionStorage.setItem(
      'mowan-workspace-active-conversation',
      'conv_long_scroll'
    )
    vi.spyOn(chatApi, 'getWorkspaceConversation').mockResolvedValue({
      conversation: {
        id: 'conv_long_scroll',
        user_id: 10,
        model_name: MODEL_A.model_name,
        title: 'Long Thread',
        pinned: false,
        system_prompt: '',
        speed_tier: '',
        routing_strategy: 'balanced',
        channel_id: 11,
        meta: {},
        last_message_at: 1700001002,
        created_at: 1700001000,
        updated_at: 1700001002,
      },
      messages: [
        {
          id: 'msg_long_u1',
          conversation_id: 'conv_long_scroll',
          user_id: 10,
          turn_index: 1,
          role: 'user',
          status: 'complete',
          origin_message_id: 'msg_long_u1',
          model_name: MODEL_A.model_name,
          content: 'Long conversation prompt',
          reasoning_content: '',
          attachments: [],
          meta: {},
          prompt_tokens: 10,
          completion_tokens: 0,
          reasoning_tokens: 0,
          total_tokens: 10,
          quota_cost: 0,
          channel_id: 11,
          channel_name: 'Primary',
          latency_ms: 0,
          created_at: 1700001000,
          updated_at: 1700001000,
        },
        {
          id: 'msg_long_a1',
          conversation_id: 'conv_long_scroll',
          user_id: 10,
          turn_index: 1,
          role: 'assistant',
          status: 'complete',
          origin_message_id: 'msg_long_a1',
          model_name: MODEL_A.model_name,
          content: 'Long detailed response body',
          reasoning_content: '',
          attachments: [],
          meta: {},
          prompt_tokens: 10,
          completion_tokens: 200,
          reasoning_tokens: 0,
          total_tokens: 210,
          quota_cost: 100,
          channel_id: 11,
          channel_name: 'Primary',
          latency_ms: 300,
          created_at: 1700001001,
          updated_at: 1700001002,
        },
      ],
      active_stream_ids: [],
    })

    const topVisibilityEvents: boolean[] = []
    const onTopVisibility = (event: Event) => {
      topVisibilityEvents.push(
        Boolean((event as CustomEvent<{ visible?: boolean }>).detail?.visible)
      )
    }
    window.addEventListener(
      'mowan-workspace:chat-scroll-top-visibility',
      onTopVisibility
    )

    try {
      render(
        <QueryClientProvider client={createQueryClient()}>
          <CloudChatStage
            activeModel={MODEL_A}
            models={[MODEL_A, MODEL_B]}
            prefs={DEFAULT_PREFS}
            sessionEpoch={1}
            onOpenGuide={vi.fn()}
            onToggleEnterToSend={vi.fn()}
          />
        </QueryClientProvider>
      )

      expect(
        await screen.findByText('Long detailed response body')
      ).toBeInTheDocument()

      const scrollEl = screen.getByTestId('chat-scroll-container')
      Object.defineProperty(scrollEl, 'scrollHeight', {
        configurable: true,
        get: () => 2600,
      })
      Object.defineProperty(scrollEl, 'clientHeight', {
        configurable: true,
        get: () => 800,
      })

      const dock = screen.getByTestId('chat-composer-dock')
      const expandFab = screen.getByTestId('composer-expand-fab')
      const companionBottomBtn = screen.getByTestId(
        'chat-scroll-bottom-companion'
      )
      const externalBottomBtn = screen.getByTestId(
        'chat-scroll-bottom-external'
      )

      // Start at bottom (scrollTop = 1800, maxScroll = 1800)
      scrollEl.scrollTop = 1800
      fireEvent.scroll(scrollEl)
      expect(dock).toHaveAttribute('data-collapsed', 'false')
      expect(externalBottomBtn).not.toHaveClass('is-visible')
      expect(topVisibilityEvents.at(-1)).toBe(true)

      // Scroll up 240px (distFromBottom = 240 >= 200, < companion threshold 360) -> composer auto-collapses, ⌨ shown alone, topbar ⤒ hides
      scrollEl.scrollTop = 1560
      fireEvent.scroll(scrollEl)
      expect(dock).toHaveAttribute('data-collapsed', 'true')
      expect(companionBottomBtn).not.toHaveClass('is-visible')
      expect(topVisibilityEvents.at(-1)).toBe(false)

      // Scroll up further to distFromBottom = 600 (>= 360) -> companion ↓ appears next to ⌨
      scrollEl.scrollTop = 1200
      fireEvent.scroll(scrollEl)
      expect(dock).toHaveAttribute('data-collapsed', 'true')
      expect(companionBottomBtn).toHaveClass('is-visible')

      // Click ⌨ FAB -> expands composer and shows external ↓ beside right rail (sticky while scrolled up!)
      fireEvent.click(expandFab)
      expect(dock).toHaveAttribute('data-collapsed', 'false')
      expect(externalBottomBtn).toHaveClass('is-visible')
      expect(companionBottomBtn).not.toHaveClass('is-visible')

      // Scrolling up further while manually expanded keeps composer expanded
      scrollEl.scrollTop = 800
      fireEvent.scroll(scrollEl)
      expect(dock).toHaveAttribute('data-collapsed', 'false')
      expect(externalBottomBtn).toHaveClass('is-visible')

      // Scrolling down +60px with scrollTop >= 180 re-shows topbar ⤒
      scrollEl.scrollTop = 860
      fireEvent.scroll(scrollEl)
      expect(topVisibilityEvents.at(-1)).toBe(true)

      // Click external ↓ -> scrolls back to bottom and hides ↓
      fireEvent.click(externalBottomBtn)
      expect(scrollEl.scrollTop).toBe(2600)
      expect(externalBottomBtn).not.toHaveClass('is-visible')

      // Typing draft text protects composer from auto-collapsing on scroll up
      fireEvent.change(screen.getByTestId('chat-composer-textarea'), {
        target: { value: 'Unsent draft message' },
      })
      scrollEl.scrollTop = 1800
      fireEvent.scroll(scrollEl)
      scrollEl.scrollTop = 900
      fireEvent.scroll(scrollEl)
      expect(dock).toHaveAttribute('data-collapsed', 'false')
      expect(externalBottomBtn).toHaveClass('is-visible')

      // Dispatching topbar ⤒ event scrolls to top (0) and hides topbar ⤒
      act(() => {
        window.dispatchEvent(new Event('mowan-workspace:scroll-chat-to-top'))
      })
      expect(scrollEl.scrollTop).toBe(0)
      expect(topVisibilityEvents.at(-1)).toBe(false)
    } finally {
      window.removeEventListener(
        'mowan-workspace:chat-scroll-top-visibility',
        onTopVisibility
      )
    }
  })

  it('displays cache hit tokens, protocol-aware hit rate %, and cache write tokens in usage details (both live SSE and persisted reload)', async () => {
    const baseMsg = {
      conversation_id: 'conv_cache_1',
      user_id: 10,
      turn_index: 1,
      role: 'assistant' as const,
      status: 'complete' as const,
      content: 'Cached reply',
      reasoning_content: '',
      attachments: [],
      reasoning_tokens: 0,
      quota_cost: 1200,
      channel_id: 11,
      channel_name: 'Primary',
      latency_ms: 350,
      created_at: 1700001001,
      updated_at: 1700001002,
    }

    render(
      <div>
        {/* Claude native: prompt_tokens (uncached)=200, cache_read=1600, cache_creation=200 => 1600 / 2000 = 80% */}
        <ChatMessageCard
          message={{
            ...baseMsg,
            id: 'msg_claude_cache',
            origin_message_id: 'msg_claude_cache',
            model_name: 'claude-sonnet-4-6',
            prompt_tokens: 200,
            completion_tokens: 100,
            total_tokens: 300,
            meta: {
              relay_protocol: 'claude_messages',
              cache_read_tokens: 1600,
              cache_creation_tokens: 200,
            },
          }}
          model={MODEL_A}
          privacyMode={false}
          isStreaming={false}
          isLatestAssistant
          onQuote={vi.fn()}
          onEditResend={vi.fn()}
          onRegenerate={vi.fn()}
          onDelete={vi.fn()}
        />
        {/* OpenAI/DeepSeek: prompt_tokens (inclusive)=1000, cache_read=750 => 750 / 1000 = 75% */}
        <ChatMessageCard
          message={{
            ...baseMsg,
            id: 'msg_openai_cache',
            origin_message_id: 'msg_openai_cache',
            model_name: 'gpt-5.6-sol',
            prompt_tokens: 1000,
            completion_tokens: 100,
            total_tokens: 1100,
            meta: {
              relay_protocol: 'openai_responses',
              cache_read_tokens: 750,
            },
          }}
          model={MODEL_B}
          privacyMode={false}
          isStreaming={false}
          isLatestAssistant
          onQuote={vi.fn()}
          onEditResend={vi.fn()}
          onRegenerate={vi.fn()}
          onDelete={vi.fn()}
        />
      </div>
    )

    fireEvent.click(screen.getByTestId('usage-toggle-msg_claude_cache'))
    const claudeCacheRead = await screen.findByTestId(
      'usage-cache-read-msg_claude_cache'
    )
    expect(claudeCacheRead).toHaveTextContent('1,600 (80%)')
    const claudeCacheWrite = screen.getByTestId(
      'usage-cache-write-msg_claude_cache'
    )
    expect(claudeCacheWrite).toHaveTextContent('200')

    fireEvent.click(screen.getByTestId('usage-toggle-msg_openai_cache'))
    const openaiCacheRead = await screen.findByTestId(
      'usage-cache-read-msg_openai_cache'
    )
    expect(openaiCacheRead).toHaveTextContent('750 (75%)')
    expect(
      screen.queryByTestId('usage-cache-write-msg_openai_cache')
    ).not.toBeInTheDocument()
  })

  it('renders optimistic bubbles at 0ms, blocks synchronous double-click, reconciles DOM without remount, and displays stream phases', async () => {
    let emitStream:
      | ((ev: { event: string; data: Record<string, unknown> }) => void)
      | undefined
    let finishStream: (() => void) | undefined
    const createConvSpy = vi.spyOn(chatApi, 'createWorkspaceConversation')
    const newStreamSpy = vi
      .spyOn(chatApi, 'streamNewConversationMessage')
      .mockImplementation(async (_payload, onEvent) => {
        emitStream = onEvent
        await new Promise<void>((resolve) => {
          finishStream = resolve
        })
      })

    render(
      <QueryClientProvider client={createQueryClient()}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    const textarea = screen.getByTestId('chat-composer-textarea')
    fireEvent.change(textarea, { target: { value: 'Instant optimistic send' } })
    const sendBtn = screen.getByRole('button', { name: 'Send' })

    // Rapid synchronous double-click / double-Enter before server responds
    fireEvent.click(sendBtn)
    fireEvent.keyDown(textarea, { key: 'Enter' })

    // 0ms synchronous UX: input cleared, user bubble + assistant placeholder visible, stop button active, single request
    expect(textarea).toHaveValue('')
    expect(screen.getByText('Instant optimistic send')).toBeInTheDocument()
    expect(screen.getByText('Thinking')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Stop' })
    ).toBeInTheDocument()
    expect(createConvSpy).not.toHaveBeenCalled()
    expect(newStreamSpy).toHaveBeenCalledTimes(1)

    // Capture exact DOM article nodes BEFORE turn_started to verify zero-flicker reconciliation
    const optUserArticle = screen
      .getByText('Instant optimistic send')
      .closest('article')
    const optAsstArticle = screen.getByText('Thinking').closest('article')
    expect(optUserArticle).not.toBeNull()
    expect(optAsstArticle).not.toBeNull()

    // Server flushes turn_started -> real IDs replace optimistic IDs on the SAME DOM nodes!
    act(() => {
      emitStream?.({
        event: 'turn_started',
        data: {
          conversation: {
            id: 'conv_opt_1',
            user_id: 10,
            model_name: MODEL_A.model_name,
            title: 'Instant optimistic send',
            pinned: false,
            system_prompt: '',
            speed_tier: '',
            routing_strategy: '',
            channel_id: 0,
            meta: {},
            last_message_at: 1700001000,
            created_at: 1700001000,
            updated_at: 1700001000,
          },
          conversation_id: 'conv_opt_1',
          user_message: {
            id: 'msg_real_u1',
            conversation_id: 'conv_opt_1',
            user_id: 10,
            turn_index: 1,
            role: 'user',
            status: 'complete',
            origin_message_id: 'msg_real_u1',
            content: 'Instant optimistic send',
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
            model_name: MODEL_A.model_name,
            latency_ms: 0,
            created_at: 1700001000,
            updated_at: 1700001000,
          },
          assistant_message: {
            id: 'msg_real_a1',
            conversation_id: 'conv_opt_1',
            user_id: 10,
            turn_index: 1,
            role: 'assistant',
            status: 'streaming',
            origin_message_id: 'msg_real_a1',
            content: '',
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
            model_name: MODEL_A.model_name,
            latency_ms: 0,
            created_at: 1700001001,
            updated_at: 1700001001,
          },
        },
      })
    })

    const realUserArticle = screen.getByTestId('chat-message-msg_real_u1')
    const realAsstArticle = screen.getByTestId('chat-message-msg_real_a1')
    expect(realUserArticle).toBe(optUserArticle)
    expect(realAsstArticle).toBe(optAsstArticle)

    // Stage status events update phase attribute while keeping the unified "Thinking..." indicator
    act(() => {
      emitStream?.({
        event: 'status',
        data: { message_id: 'msg_real_a1', phase: 'preparing_attachments' },
      })
    })
    expect(screen.getByTestId('stream-phase-msg_real_a1')).toHaveAttribute(
      'data-phase',
      'preparing_attachments'
    )
    expect(screen.getByText('Thinking')).toBeInTheDocument()

    act(() => {
      emitStream?.({
        event: 'status',
        data: { message_id: 'msg_real_a1', phase: 'routing' },
      })
    })
    expect(screen.getByTestId('stream-phase-msg_real_a1')).toHaveAttribute(
      'data-phase',
      'routing'
    )
    expect(screen.getByText('Thinking')).toBeInTheDocument()
    expect(
      screen.queryByText('Selecting optimal channel...')
    ).not.toBeInTheDocument()

    act(() => {
      emitStream?.({
        event: 'content_delta',
        data: { message_id: 'msg_real_a1', delta: 'Fast response!' },
      })
      finishStream?.()
    })
    expect(await screen.findByText('Fast response!')).toBeInTheDocument()
  })

  it('supports early Stop before turn_started and idempotent Retry / Restore to input on pre-turn_started failure', async () => {
    let capturedSignal: AbortSignal | undefined
    const seenClientIds: string[] = []
    let mode: 'hang' | 'fail' | 'succeed' = 'hang'

    vi.spyOn(chatApi, 'streamNewConversationMessage').mockImplementation(
      async (payload, onEvent, signal) => {
        seenClientIds.push(payload.client_message_id)
        capturedSignal = signal
        if (mode === 'hang') {
          await new Promise<void>((_resolve, reject) => {
            signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'))
            })
          })
          return
        }
        if (mode === 'fail') {
          throw new Error('Network temporarily offline')
        }
        onEvent({
          event: 'turn_started',
          data: {
            conversation: {
              id: 'conv_retry_1',
              user_id: 10,
              model_name: MODEL_A.model_name,
              title: payload.prompt,
              pinned: false,
              system_prompt: '',
              speed_tier: '',
              routing_strategy: '',
              channel_id: 0,
              meta: {},
              last_message_at: 1700001000,
              created_at: 1700001000,
              updated_at: 1700001000,
            },
            conversation_id: 'conv_retry_1',
            user_message: {
              id: 'msg_retry_u1',
              conversation_id: 'conv_retry_1',
              user_id: 10,
              turn_index: 1,
              role: 'user',
              status: 'complete',
              client_message_id: payload.client_message_id,
              origin_message_id: 'msg_retry_u1',
              content: payload.prompt,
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
              model_name: MODEL_A.model_name,
              latency_ms: 0,
              created_at: 1700001000,
              updated_at: 1700001000,
            },
            assistant_message: {
              id: 'msg_retry_a1',
              conversation_id: 'conv_retry_1',
              user_id: 10,
              turn_index: 1,
              role: 'assistant',
              status: 'streaming',
              origin_message_id: 'msg_retry_a1',
              content: '',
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
              model_name: MODEL_A.model_name,
              latency_ms: 0,
              created_at: 1700001001,
              updated_at: 1700001001,
            },
          },
        })
        onEvent({
          event: 'content_delta',
          data: { message_id: 'msg_retry_a1', delta: 'Recovered after retry!' },
        })
        onEvent({
          event: 'done',
          data: {
            conversation_id: 'conv_retry_1',
            message: {
              id: 'msg_retry_a1',
              conversation_id: 'conv_retry_1',
              user_id: 10,
              turn_index: 1,
              role: 'assistant',
              status: 'complete',
              origin_message_id: 'msg_retry_a1',
              content: 'Recovered after retry!',
              reasoning_content: '',
              attachments: [],
              meta: {},
              prompt_tokens: 5,
              completion_tokens: 5,
              reasoning_tokens: 0,
              total_tokens: 10,
              quota_cost: 10,
              channel_id: 1,
              channel_name: 'Primary',
              model_name: MODEL_A.model_name,
              latency_ms: 100,
              created_at: 1700001001,
              updated_at: 1700001002,
            },
          },
        })
      }
    )

    render(
      <QueryClientProvider client={createQueryClient()}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    // 1. Early Stop before turn_started aborts fetch immediately and marks interrupted
    const textarea = screen.getByTestId('chat-composer-textarea')
    fireEvent.change(textarea, { target: { value: 'Cancel me early' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(screen.getByText('Cancel me early')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(capturedSignal?.aborted).toBe(true)
    expect(await screen.findAllByText('Interrupted')).not.toHaveLength(0)

    // 2. Network failure before turn_started shows Retry + Restore buttons; Retry reuses exact same client_message_id!
    mode = 'fail'
    fireEvent.change(textarea, { target: { value: 'Please retry safely' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(
      await screen.findByText('Network temporarily offline')
    ).toBeInTheDocument()
    const failedClientId = seenClientIds.at(-1)
    expect(failedClientId).toBeTruthy()

    // Click Restore to input first? Test Restore on a fresh failure, and Retry here!
    mode = 'succeed'
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(
      await screen.findByText('Recovered after retry!')
    ).toBeInTheDocument()
    expect(seenClientIds.at(-1)).toBe(failedClientId)
  })

  it('restores failed draft back to composer and isolates pending streams across model switch', async () => {
    let staleEmit:
      | ((ev: { event: string; data: Record<string, unknown> }) => void)
      | undefined
    let firstAttempt = true

    vi.spyOn(chatApi, 'streamNewConversationMessage').mockImplementation(
      async (_payload, onEvent, signal) => {
        if (firstAttempt) {
          firstAttempt = false
          throw new Error('Temporary 503')
        }
        staleEmit = onEvent
        await new Promise<void>((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
      }
    )

    const qc = createQueryClient()
    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    // 1. Fail -> click "Restore to input" restores exact prompt and removes failed turn
    const textarea = screen.getByTestId('chat-composer-textarea')
    fireEvent.change(textarea, { target: { value: 'Restore this prompt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(await screen.findByText('Temporary 503')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Restore to input' }))
    expect(screen.getByTestId('chat-composer-textarea')).toHaveValue(
      'Restore this prompt'
    )
    expect(screen.queryByText('Temporary 503')).not.toBeInTheDocument()

    // 2. Send again on MODEL_A, then immediately switch to MODEL_B -> stale events must NOT leak into MODEL_B!
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(screen.getByText('Restore this prompt')).toBeInTheDocument()

    rerender(
      <QueryClientProvider client={qc}>
        <CloudChatStage
          activeModel={MODEL_B}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    act(() => {
      staleEmit?.({
        event: 'turn_started',
        data: {
          conversation_id: 'conv_stale',
          user_message: {
            id: 'msg_stale_u',
            conversation_id: 'conv_stale',
            user_id: 10,
            turn_index: 1,
            role: 'user',
            status: 'complete',
            origin_message_id: 'msg_stale_u',
            content: 'Leaked stale message',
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
            model_name: MODEL_A.model_name,
            latency_ms: 0,
            created_at: 1700001000,
            updated_at: 1700001000,
          },
        },
      })
    })
    expect(screen.queryByText('Leaked stale message')).not.toBeInTheDocument()
  })

  it('transitions already_streaming idempotent replay to recovery polling and protects rapid send-after-stop from stale finally', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      let streamCall = 0
      let rejectFirstAbort: (() => void) | undefined
      let finishSecondStream: (() => void) | undefined

      vi.spyOn(chatApi, 'streamNewConversationMessage').mockImplementation(
        async (payload, onEvent, signal) => {
          streamCall += 1
          if (streamCall === 1) {
            // Delay AbortError rejection by a macrotask so message B starts BEFORE message A's finally runs!
            await new Promise<void>((_resolve, reject) => {
              signal?.addEventListener('abort', () => {
                rejectFirstAbort = () =>
                  reject(new DOMException('Aborted', 'AbortError'))
              })
            })
            return
          }
          if (streamCall === 2) {
            // Hold stream 2 open so we can verify message A's delayed finally does NOT unlock/clear stream 2
            await new Promise<void>((resolve) => {
              finishSecondStream = () => {
                onEvent({
                  event: 'turn_started',
                  data: {
                    conversation: {
                      id: 'conv_replay_rec',
                      user_id: 10,
                      model_name: MODEL_A.model_name,
                      title: payload.prompt,
                      pinned: false,
                      system_prompt: '',
                      speed_tier: '',
                      routing_strategy: '',
                      channel_id: 0,
                      meta: {},
                      last_message_at: 1700001000,
                      created_at: 1700001000,
                      updated_at: 1700001000,
                    },
                    conversation_id: 'conv_replay_rec',
                    already_streaming: true,
                    idempotent_replay: true,
                    user_message: {
                      id: 'msg_rec_u1',
                      conversation_id: 'conv_replay_rec',
                      user_id: 10,
                      turn_index: 1,
                      role: 'user',
                      status: 'complete',
                      origin_message_id: 'msg_rec_u1',
                      content: payload.prompt,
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
                      model_name: MODEL_A.model_name,
                      latency_ms: 0,
                      created_at: 1700001000,
                      updated_at: 1700001000,
                    },
                    assistant_message: {
                      id: 'msg_rec_a1',
                      conversation_id: 'conv_replay_rec',
                      user_id: 10,
                      turn_index: 1,
                      role: 'assistant',
                      status: 'streaming',
                      origin_message_id: 'msg_rec_a1',
                      content: 'Partial chunk',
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
                      model_name: MODEL_A.model_name,
                      latency_ms: 0,
                      created_at: 1700001001,
                      updated_at: 1700001001,
                    },
                  },
                })
                onEvent({
                  event: 'content_delta',
                  data: {
                    message_id: 'msg_rec_a1',
                    delta: 'Partial chunk',
                  },
                })
                resolve()
              }
            })
          }
        }
      )

      const getConvSpy = vi
        .spyOn(chatApi, 'getWorkspaceConversation')
        .mockResolvedValue({
          conversation: {
            id: 'conv_replay_rec',
            user_id: 10,
            model_name: MODEL_A.model_name,
            title: 'Second message',
            pinned: false,
            system_prompt: '',
            speed_tier: '',
            routing_strategy: '',
            channel_id: 0,
            meta: {},
            last_message_at: 1700001005,
            created_at: 1700001000,
            updated_at: 1700001005,
          },
          messages: [
            {
              id: 'msg_rec_u1',
              conversation_id: 'conv_replay_rec',
              user_id: 10,
              turn_index: 1,
              role: 'user',
              status: 'complete',
              origin_message_id: 'msg_rec_u1',
              content: 'Second message',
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
              model_name: MODEL_A.model_name,
              latency_ms: 0,
              created_at: 1700001000,
              updated_at: 1700001000,
            },
            {
              id: 'msg_rec_a1',
              conversation_id: 'conv_replay_rec',
              user_id: 10,
              turn_index: 1,
              role: 'assistant',
              status: 'complete',
              origin_message_id: 'msg_rec_a1',
              content: 'Recovered full replay response!',
              reasoning_content: '',
              attachments: [],
              meta: {},
              prompt_tokens: 5,
              completion_tokens: 8,
              reasoning_tokens: 0,
              total_tokens: 13,
              quota_cost: 12,
              channel_id: 1,
              channel_name: 'Primary',
              model_name: MODEL_A.model_name,
              latency_ms: 200,
              created_at: 1700001001,
              updated_at: 1700001005,
            },
          ],
          active_stream_ids: [],
        })

      render(
        <QueryClientProvider client={createQueryClient()}>
          <CloudChatStage
            activeModel={MODEL_A}
            models={[MODEL_A, MODEL_B]}
            prefs={DEFAULT_PREFS}
            sessionEpoch={1}
            onOpenGuide={vi.fn()}
            onToggleEnterToSend={vi.fn()}
          />
        </QueryClientProvider>
      )

      // 1. Send message A, immediately click Stop -> early-stop card offers Retry + Restore without losing draft, and hides Quote on optimistic bubbles
      const textarea = screen.getByTestId('chat-composer-textarea')
      fireEvent.change(textarea, { target: { value: 'First message' } })
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
      expect(
        screen.queryByRole('button', { name: 'Quote in composer' })
      ).not.toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
      expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: 'Restore to input' })
      ).toBeInTheDocument()

      // 2. Immediately send message B BEFORE message A's AbortError rejects
      fireEvent.change(textarea, { target: { value: 'Second message' } })
      fireEvent.click(screen.getByRole('button', { name: 'Send' }))
      expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()

      // Now reject message A -> its stale finally MUST NOT clear message B's Stop/streaming state!
      await act(async () => {
        rejectFirstAbort?.()
        await Promise.resolve()
      })
      expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()

      // 3. Stream 2 ends after `turn_started(already_streaming: true)` + `content_delta` -> NO doubled text & seamless recovery polling on SAME DOM node!
      await act(async () => {
        finishSecondStream?.()
        await Promise.resolve()
      })
      expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
      const replayArticle = screen.getByTestId('chat-message-msg_rec_a1')
      expect(replayArticle).toHaveTextContent('Partial chunk')
      expect(replayArticle.textContent).not.toContain('Partial chunkPartial chunk')

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1600)
      })
      expect(getConvSpy).toHaveBeenCalledWith('conv_replay_rec')
      expect(
        await screen.findByText('Recovered full replay response!')
      ).toBeInTheDocument()
      expect(screen.getByTestId('chat-message-msg_rec_a1')).toBe(replayArticle)
    } finally {
      vi.useRealTimers()
    }
  })

  it('restores prior history snapshot on failed Edit-Resend and hides Restore-to-input on failed Regenerate', async () => {
    window.sessionStorage.setItem(
      WORKSPACE_ACTIVE_CONV_STORAGE_KEY,
      'conv_hist_rollback'
    )
    const initialConv = {
      id: 'conv_hist_rollback',
      user_id: 10,
      model_name: MODEL_A.model_name,
      title: 'Two-turn history',
      pinned: false,
      system_prompt: '',
      speed_tier: '',
      routing_strategy: '',
      channel_id: 0,
      meta: {},
      last_message_at: 1700001010,
      created_at: 1700001000,
      updated_at: 1700001010,
    }
    const initialMessages = [
      {
        id: 'msg_h_u1',
        conversation_id: 'conv_hist_rollback',
        user_id: 10,
        turn_index: 1,
        role: 'user' as const,
        status: 'complete' as const,
        origin_message_id: 'msg_h_u1',
        content: 'Turn 1 original prompt',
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
        model_name: MODEL_A.model_name,
        latency_ms: 0,
        created_at: 1700001000,
        updated_at: 1700001000,
      },
      {
        id: 'msg_h_a1',
        conversation_id: 'conv_hist_rollback',
        user_id: 10,
        turn_index: 1,
        role: 'assistant' as const,
        status: 'complete' as const,
        origin_message_id: 'msg_h_a1',
        content: 'Turn 1 original answer',
        reasoning_content: '',
        attachments: [],
        meta: {},
        prompt_tokens: 5,
        completion_tokens: 5,
        reasoning_tokens: 0,
        total_tokens: 10,
        quota_cost: 10,
        channel_id: 1,
        channel_name: 'Primary',
        model_name: MODEL_A.model_name,
        latency_ms: 100,
        created_at: 1700001001,
        updated_at: 1700001001,
      },
      {
        id: 'msg_h_u2',
        conversation_id: 'conv_hist_rollback',
        user_id: 10,
        turn_index: 2,
        role: 'user' as const,
        status: 'complete' as const,
        origin_message_id: 'msg_h_u2',
        content: 'Turn 2 follow-up',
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
        model_name: MODEL_A.model_name,
        latency_ms: 0,
        created_at: 1700001005,
        updated_at: 1700001005,
      },
      {
        id: 'msg_h_a2',
        conversation_id: 'conv_hist_rollback',
        user_id: 10,
        turn_index: 2,
        role: 'assistant' as const,
        status: 'complete' as const,
        origin_message_id: 'msg_h_a2',
        content: 'Turn 2 answer',
        reasoning_content: '',
        attachments: [],
        meta: {},
        prompt_tokens: 8,
        completion_tokens: 6,
        reasoning_tokens: 0,
        total_tokens: 14,
        quota_cost: 14,
        channel_id: 1,
        channel_name: 'Primary',
        model_name: MODEL_A.model_name,
        latency_ms: 100,
        created_at: 1700001006,
        updated_at: 1700001006,
      },
    ]

    vi.spyOn(chatApi, 'getWorkspaceConversation').mockResolvedValue({
      conversation: initialConv,
      messages: initialMessages,
      active_stream_ids: [],
    })
    vi.spyOn(chatApi, 'streamConversationMessage').mockRejectedValue(
      new Error('Upstream timeout before turn_started')
    )

    render(
      <QueryClientProvider client={createQueryClient()}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    expect(await screen.findByText('Turn 2 answer')).toBeInTheDocument()

    // 1. Failed Regenerate on Turn 1 -> shows Retry, hides Restore to input, and deleting failed card restores Turn 1 & Turn 2!
    const regenBtns = screen.getAllByRole('button', {
      name: 'Retry / Regenerate',
    })
    fireEvent.click(regenBtns[0])
    expect(
      await screen.findByText('Upstream timeout before turn_started')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Restore to input' })
    ).not.toBeInTheDocument()

    // Delete the failed optimistic assistant card -> original Turn 1 answer & Turn 2 history are restored intact!
    const delBtns = screen.getAllByRole('button', { name: 'Delete message' })
    const lastDelBtn = delBtns.at(-1)
    if (!lastDelBtn) {
      throw new Error('Expected delete message button')
    }
    fireEvent.click(lastDelBtn)
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('Turn 1 original answer')).toBeInTheDocument()
    expect(screen.getByText('Turn 2 answer')).toBeInTheDocument()

    // 2. Failed Edit-Resend on Turn 1 -> Restore to input restores edited text to composer AND restores Turn 1 & Turn 2 history!
    const editBtns = screen.getAllByRole('button', { name: 'Edit and resend' })
    fireEvent.click(editBtns[0])
    const editArea = screen.getByRole('textbox', {
      name: 'Edit message content',
    })
    fireEvent.change(editArea, { target: { value: 'Edited Turn 1 prompt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save & Resend' }))

    expect(
      await screen.findByText('Upstream timeout before turn_started')
    ).toBeInTheDocument()
    // Optimistically edited Turn 1 user card must hide Edit button until server confirms so a second edit cannot clobber the snapshot
    expect(
      screen.queryByRole('button', { name: 'Edit and resend' })
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Restore to input' }))

    expect(screen.getByTestId('chat-composer-textarea')).toHaveValue(
      'Edited Turn 1 prompt'
    )
    expect(screen.getByText('Turn 1 original prompt')).toBeInTheDocument()
    expect(screen.getByText('Turn 1 original answer')).toBeInTheDocument()
    expect(screen.getByText('Turn 2 answer')).toBeInTheDocument()
  })

  it('aborts active stream when switching conversations and surfaces error card on silent SSE EOF', async () => {
    let firstSignal: AbortSignal | undefined
    let callIdx = 0
    vi.spyOn(chatApi, 'streamNewConversationMessage').mockImplementation(
      async (_payload, _onEvent, signal) => {
        callIdx += 1
        if (callIdx === 1) {
          // Silent EOF before turn_started (e.g. proxy FIN close without any SSE event)
          return
        }
        firstSignal = signal
        await new Promise<void>((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
      }
    )

    const getConvSpy = vi
      .spyOn(chatApi, 'getWorkspaceConversation')
      .mockRejectedValueOnce(new Error('History load failed'))

    render(
      <QueryClientProvider client={createQueryClient()}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    // 1. Silent EOF before turn_started must NOT leave a blank ghost bubble; it shows Retry + Restore!
    const textarea = screen.getByTestId('chat-composer-textarea')
    fireEvent.change(textarea, { target: { value: 'Silent EOF prompt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Restore to input' })
    ).toBeInTheDocument()

    // 2. Start a fresh stream, then dispatch EVENT_OPEN_CONVERSATION that fails -> old stream aborted & composer NOT stuck in Stop!
    fireEvent.change(textarea, { target: { value: 'In-flight before switch' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()

    act(() => {
      window.dispatchEvent(
        new CustomEvent(EVENT_OPEN_CONVERSATION, {
          detail: { conversationId: 'conv_switch_fail' },
        })
      )
    })

    await waitFor(() => {
      expect(getConvSpy).toHaveBeenCalledWith('conv_switch_fail')
    })
    expect(firstSignal?.aborted).toBe(true)
    expect(
      screen.queryByRole('button', { name: 'Stop' })
    ).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
  })

  it('invalidates in-flight hydration on immediate send and prevents unmounted loads from polluting sessionStorage or model', async () => {
    window.sessionStorage.setItem(
      WORKSPACE_ACTIVE_CONV_STORAGE_KEY,
      'conv_slow_hydrate'
    )
    let resolveSlowHydrate:
      | ((val: {
          conversation: {
            id: string
            user_id: number
            model_name: string
            title: string
            pinned: boolean
            system_prompt: string
            speed_tier: string
            routing_strategy: string
            channel_id: number
            meta: Record<string, unknown>
            last_message_at: number
            created_at: number
            updated_at: number
          }
          messages: []
          active_stream_ids: []
        }) => void)
      | undefined
    let resolveUnmountedLoad:
      | ((val: {
          conversation: {
            id: string
            user_id: number
            model_name: string
            title: string
            pinned: boolean
            system_prompt: string
            speed_tier: string
            routing_strategy: string
            channel_id: number
            meta: Record<string, unknown>
            last_message_at: number
            created_at: number
            updated_at: number
          }
          messages: []
          active_stream_ids: []
        }) => void)
      | undefined

    let getCount = 0
    vi.spyOn(chatApi, 'getWorkspaceConversation').mockImplementation(
      async () => {
        getCount += 1
        if (getCount === 1) {
          return new Promise((resolve) => {
            resolveSlowHydrate = resolve
          })
        }
        return new Promise((resolve) => {
          resolveUnmountedLoad = resolve
        })
      }
    )

    vi.spyOn(chatApi, 'streamNewConversationMessage').mockImplementation(
      async (_payload, _onEvent, signal) => {
        await new Promise<void>((_resolve, reject) => {
          signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'))
          })
        })
      }
    )

    const onSelectModel = vi.fn()
    const { unmount } = render(
      <QueryClientProvider client={createQueryClient()}>
        <CloudChatStage
          activeModel={MODEL_A}
          models={[MODEL_A, MODEL_B]}
          prefs={DEFAULT_PREFS}
          sessionEpoch={1}
          onSelectModel={onSelectModel}
          onOpenGuide={vi.fn()}
          onToggleEnterToSend={vi.fn()}
        />
      </QueryClientProvider>
    )

    // 1. Send immediately BEFORE slow hydration returns -> slow hydration MUST NOT overwrite optimistic bubbles or clear Stop!
    const textarea = screen.getByTestId('chat-composer-textarea')
    fireEvent.change(textarea, { target: { value: 'Immediate send over hydration' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(
      screen.getByText('Immediate send over hydration')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()

    await act(async () => {
      resolveSlowHydrate?.({
        conversation: {
          id: 'conv_slow_hydrate',
          user_id: 10,
          model_name: MODEL_B.model_name,
          title: 'Stale hydrated conv',
          pinned: false,
          system_prompt: '',
          speed_tier: '',
          routing_strategy: '',
          channel_id: 0,
          meta: {},
          last_message_at: 1700001000,
          created_at: 1700001000,
          updated_at: 1700001000,
        },
        messages: [],
        active_stream_ids: [],
      })
      await Promise.resolve()
    })

    expect(
      screen.getByText('Immediate send over hydration')
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    expect(onSelectModel).not.toHaveBeenCalled()

    // 2. Dispatch a conversation load and immediately unmount (e.g. user switched to Studio) -> stale load MUST NOT touch sessionStorage or call onSelectModel!
    act(() => {
      window.dispatchEvent(
        new CustomEvent(EVENT_OPEN_CONVERSATION, {
          detail: { conversationId: 'conv_after_unmount' },
        })
      )
    })
    window.sessionStorage.removeItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY)
    unmount()

    await act(async () => {
      resolveUnmountedLoad?.({
        conversation: {
          id: 'conv_after_unmount',
          user_id: 10,
          model_name: MODEL_B.model_name,
          title: 'Should be ignored after unmount',
          pinned: false,
          system_prompt: '',
          speed_tier: '',
          routing_strategy: '',
          channel_id: 0,
          meta: {},
          last_message_at: 1700001000,
          created_at: 1700001000,
          updated_at: 1700001000,
        },
        messages: [],
        active_stream_ids: [],
      })
      await Promise.resolve()
    })

    expect(
      window.sessionStorage.getItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY)
    ).toBeNull()
    expect(onSelectModel).not.toHaveBeenCalled()
  })
})
