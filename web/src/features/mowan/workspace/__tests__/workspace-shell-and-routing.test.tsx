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
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n, { resources } from '@/i18n/config'
import { useAuthStore } from '@/stores/auth-store'

import * as workspaceApi from '../api'
import * as chatApi from '../chat/api'
import {
  WORKSPACE_ACTIVE_CONV_STORAGE_KEY,
  WORKSPACE_ACTIVE_MODEL_STORAGE_KEY,
} from '../constants'
import type { ModelRoutingView, UserPrefs, WorkspaceModelItem } from '../types'
import { WorkspaceApp } from '../WorkspaceApp'

type BootstrapData = Awaited<
  ReturnType<typeof workspaceApi.getWorkspaceBootstrap>
>

function createSampleModels(): WorkspaceModelItem[] {
  return [
    {
      model_name: 'gpt-4o',
      display_name: 'GPT-4o Flagship',
      category: 'chat',
      vendor: 'OpenAI',
      icon_url: '',
      summary: 'Multimodal flagship model',
      guide_markdown: '## Usage\nHello',
      is_new: true,
      sort_order: 1,
      success_rate: 99.4,
      samples_24h: 128,
      latency_ms: 620,
      response_samples_1h: 42,
      selectable_channel_count: 2,
      quote: {
        comparison: 'available',
        currency: 'USD',
        prices: [
          { label: 'Input', amount: 2.5, unit: '1M tokens' },
          { label: 'Output', amount: 10, unit: '1M tokens' },
        ],
      },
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
      model_name: 'flux-pro',
      display_name: 'Flux Pro Studio',
      category: 'image',
      vendor: 'Black Forest Labs',
      icon_url: '',
      summary: 'High-fidelity image generation',
      guide_markdown: '',
      is_new: false,
      sort_order: 2,
      success_rate: null,
      samples_24h: 0,
      latency_ms: null,
      response_samples_1h: 0,
      selectable_channel_count: 1,
      quote: {
        comparison: 'available',
        currency: 'USD',
        prices: [{ label: 'Per image', amount: 0.04, unit: 'image' }],
      },
      attachment_limits: {
        max_count: 4,
        max_image_count: 4,
        max_doc_count: 0,
        max_single_mb: 20,
        max_total_mb: 80,
        supported_types: ['image'],
      },
    },
  ]
}

function createSampleRoutingView(): ModelRoutingView {
  return {
    model: 'gpt-4o',
    strategy: 'balanced',
    auto_strategy: 'balanced',
    manual_channel_id: null,
    excluded_channel_ids: [],
    participating_channel_ids: [11, 12],
    selectable_channel_count: 2,
    effective_first_channel: {
      id: 11,
      name: 'OpenAI Primary',
      group: 'default',
      vendor: 'OpenAI',
      health: 'normal',
      participating: true,
      priority_rank: 1,
      success_rate: 99.5,
      samples_24h: 100,
      latency_ms: 580,
      response_samples_1h: 30,
      response_kind: 'ttft',
      quote: {
        comparison: 'available',
        currency: 'USD',
        prices: [{ label: 'Input', amount: 2.5, unit: '1M tokens' }],
      },
    },
    channels: [
      {
        id: 11,
        name: 'OpenAI Primary',
        group: 'default',
        vendor: 'OpenAI',
        health: 'normal',
        participating: true,
        priority_rank: 1,
        success_rate: 99.5,
        samples_24h: 100,
        latency_ms: 580,
        response_samples_1h: 30,
        response_kind: 'ttft',
        quote: {
          comparison: 'available',
          currency: 'USD',
          prices: [{ label: 'Input', amount: 2.5, unit: '1M tokens' }],
        },
      },
      {
        id: 12,
        name: 'OpenAI Backup',
        group: 'default',
        vendor: 'OpenAI',
        health: 'normal',
        participating: true,
        priority_rank: 2,
        success_rate: null,
        samples_24h: 0,
        latency_ms: null,
        response_samples_1h: 0,
        response_kind: 'ttft',
        quote: {
          comparison: 'available',
          currency: 'USD',
          prices: [{ label: 'Input', amount: 2.8, unit: '1M tokens' }],
        },
      },
    ],
  }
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
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
  useAuthStore.getState().auth.setUser({
    id: 10,
    username: 'alice_dev',
    display_name: 'Alice Chen',
    role: 1,
    quota: 5000000,
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.sessionStorage.clear()
  useAuthStore.getState().auth.reset()
})

describe('WorkspaceApp shell, privacy masking, independent pin/mine, and smart routing (A1, A3, A4)', () => {
  it('renders 4-tile nav, enforces strictly 9 top menu items, masks sensitive info in privacy mode, and omits excluded UI', async () => {
    let currentPrefs: UserPrefs = {
      user_id: 10,
      theme_preset: 'dark',
      custom_bg_color: '',
      custom_bg_url: '',
      locale: 'en',
      sidebar_collapsed: false,
      privacy_mode: false,
      low_balance_alert: false,
      pinned_models: [],
      mine_models: ['flux-pro'],
      enter_to_send: true,
      routing_strategy: 'balanced',
      manual_channels: {},
      channel_exclusions: {},
      updated_at: 1,
    }

    const bootstrapData: BootstrapData = {
      prefs: currentPrefs,
      models: createSampleModels(),
      vendors: [
        { vendor: 'OpenAI', count: 1 },
        { vendor: 'Black Forest Labs', count: 1 },
      ],
      support: {
        online_enabled: true,
        hours: '09:30 - 22:00',
        channels: [],
        contact_wechat: '',
        contact_email: 'support@mowan.ai',
        qr_url: '',
        notice: 'Official support',
      },
      unread_message_count: 2,
    }

    vi.spyOn(workspaceApi, 'getWorkspaceBootstrap').mockImplementation(
      async () => ({
        ...bootstrapData,
        prefs: currentPrefs,
      })
    )
    const updatePrefsSpy = vi
      .spyOn(workspaceApi, 'updateWorkspacePrefs')
      .mockImplementation(async (patch) => {
        currentPrefs = { ...currentPrefs, ...(patch as Partial<UserPrefs>) }
        return currentPrefs
      })
    vi.spyOn(workspaceApi, 'getWorkspaceRouting').mockResolvedValue(
      createSampleRoutingView()
    )

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={client}>
        <WorkspaceApp />
      </QueryClientProvider>
    )

    expect(
      await screen.findByTestId('mowan-workspace-shell')
    ).toBeInTheDocument()
    expect(screen.getByTestId('mobile-quick-fab')).toBeInTheDocument()
    expect(screen.getByText('Alice Chen')).toBeInTheDocument()

    // Zero excluded UI: no recharge / invite / desktop pet / debug buttons
    expect(
      screen.queryByRole('button', { name: /recharge|top up|充值/i })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /invite|邀请|桌宠/i })
    ).not.toBeInTheDocument()

    // Open top-right 4-dot menu -> strictly ONLY 9 authorized items!
    const moreTrigger = screen.getByRole('button', {
      name: 'More workspace actions',
    })
    fireEvent.click(moreTrigger)

    const menuContainer = await screen.findByTestId('workspace-authorized-menu')
    const menuItems = within(menuContainer).getAllByRole('menuitem')
    expect(menuItems).toHaveLength(9)

    // Toggle Privacy Mode -> masks nickname & balance as 🔒••••
    const privacyItem = menuItems.find(
      (el) => el.getAttribute('data-menu-id') === 'privacy'
    )
    if (!privacyItem) {
      throw new Error('Expected privacy menu item')
    }
    fireEvent.click(privacyItem)

    await waitFor(() => {
      expect(updatePrefsSpy).toHaveBeenCalledWith({ privacy_mode: true })
    })
    expect(
      (await screen.findAllByText('🔒••••')).length
    ).toBeGreaterThanOrEqual(1)

    // Collapse desktop sidebar (>=1367px) -> floating expand button appears, receives focus, and persists!
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1440,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    const floatingExpand = await screen.findByTestId(
      'sidebar-floating-expand-btn'
    )
    expect(floatingExpand).toBeInTheDocument()
    expect(floatingExpand).toHaveFocus()
    await waitFor(() => {
      expect(updatePrefsSpy).toHaveBeenCalledWith({ sidebar_collapsed: true })
    })
  })

  it('navigates to console overview on Open API click, shows SmartRoutingPicker only on multi-channel models (>1), hides when <= 1 channel exists, and guards >= 1 participating channel', async () => {
    const prefs: UserPrefs = {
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

    const baseModels = createSampleModels()
    const zeroChannelModel: WorkspaceModelItem = {
      ...baseModels[1],
      model_name: 'offline-model',
      display_name: 'Offline Model',
      sort_order: 3,
      selectable_channel_count: 0,
    }

    vi.spyOn(workspaceApi, 'getWorkspaceBootstrap').mockResolvedValue({
      prefs,
      models: [...baseModels, zeroChannelModel],
      vendors: [
        { vendor: 'OpenAI', count: 1 },
        { vendor: 'Black Forest Labs', count: 2 },
      ],
      support: {
        online_enabled: true,
        hours: '09:30 - 22:00',
        channels: [],
        contact_wechat: '',
        contact_email: '',
        qr_url: '',
        notice: '',
      },
      unread_message_count: 0,
    })
    vi.spyOn(workspaceApi, 'getWorkspaceRouting').mockResolvedValue(
      createSampleRoutingView()
    )
    const saveRoutingSpy = vi
      .spyOn(workspaceApi, 'saveWorkspaceRouting')
      .mockResolvedValue(createSampleRoutingView())

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    const onNavigateToConsole = vi.fn()
    render(
      <QueryClientProvider client={client}>
        <WorkspaceApp onNavigateToConsole={onNavigateToConsole} />
      </QueryClientProvider>
    )

    // Clicking the "Open API" quick tile navigates directly to the console overview (/dashboard) without opening a dialog
    const openApiTile = await screen.findByRole('button', {
      name: /Open API/i,
    })
    fireEvent.click(openApiTile)
    expect(onNavigateToConsole).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Switching category tabs resets the sidebar model-list scrollTop back to 0
    const modelList = screen.getByRole('listbox')
    modelList.scrollTop = 480
    expect(modelList.scrollTop).toBe(480)
    fireEvent.click(screen.getByRole('tab', { name: 'Chat' }))
    expect(modelList.scrollTop).toBe(0)
    modelList.scrollTop = 320
    fireEvent.click(screen.getByRole('tab', { name: 'All' }))
    expect(modelList.scrollTop).toBe(0)

    // Active model defaults to GPT-4o (selectable_channel_count: 2) -> Balanced Optimal picker button is visible
    const routingTrigger = await screen.findByRole('button', {
      name: 'Balanced Optimal',
    })
    expect(routingTrigger).toBeInTheDocument()

    // Open SmartRoutingPicker -> distinct popup header ("Select Channel") & smart section title ("Smart Routing"), and accurate success-rate tone classes
    fireEvent.click(routingTrigger)
    expect(await screen.findByText('Select Channel')).toBeInTheDocument()
    expect(screen.getByText('Smart Routing')).toBeInTheDocument()
    expect(screen.getByText('★ 99.5%')).toHaveClass('rate-high')
    const backupBtn = screen.getByRole('button', { name: /OpenAI Backup/i })
    expect(within(backupBtn).getAllByText('No samples')[0]).toHaveClass(
      'rate-none'
    )

    // Open "What is Smart Routing?" guide modal -> shows all 4 strategies
    fireEvent.click(
      screen.getByRole('button', { name: 'What is Smart Routing?' })
    )
    expect(await screen.findByText('Price Priority')).toBeInTheDocument()
    expect(screen.getByText('Speed Priority')).toBeInTheDocument()
    expect(screen.getByText('Reliability Priority')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))

    // Re-open SmartRoutingPicker -> open Participating Channels dialog -> enforce >= 1 channel guard!
    fireEvent.click(screen.getByRole('button', { name: 'Balanced Optimal' }))
    fireEvent.click(
      await screen.findByRole('button', { name: 'Participating Channels' })
    )

    const chPrimary = await screen.findByRole('checkbox', {
      name: 'OpenAI Primary',
    })
    const chBackup = screen.getByRole('checkbox', { name: 'OpenAI Backup' })
    expect(chPrimary).toBeChecked()
    expect(chBackup).toBeChecked()

    // Unchecking first channel leaves 1 active channel -> allowed
    fireEvent.click(chPrimary)
    expect(chPrimary).not.toBeChecked()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    // Attempting to uncheck the LAST remaining channel -> blocked with alert!
    fireEvent.click(chBackup)
    expect(chBackup).toBeChecked()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'At least 1 participating channel must remain selected'
    )
    expect(saveRoutingSpy).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    // Switch to single-channel model Flux Pro (selectable_channel_count: 1) -> SmartRoutingPicker hides (W-25)!
    fireEvent.click(screen.getByText('Flux Pro Studio'))
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Balanced Optimal' })
      ).not.toBeInTheDocument()
    })

    // Switch to zero-channel model (selectable_channel_count: 0) -> SmartRoutingPicker stays hidden!
    fireEvent.click(screen.getByText('Offline Model'))
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Balanced Optimal' })
      ).not.toBeInTheDocument()
    })
  })

  it('preserves selected multi-channel model and SmartRoutingPicker across page reload even after switching from a single-channel conversation', async () => {
    const prefs: UserPrefs = {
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
    const multiModelA = createSampleModels()[0]
    const multiModelB: WorkspaceModelItem = {
      ...multiModelA,
      model_name: 'claude-sonnet-5-5',
      display_name: 'Claude Sonnet 5.5',
      vendor: 'Anthropic',
      sort_order: 2,
      selectable_channel_count: 3,
    }
    const singleModel: WorkspaceModelItem = {
      ...multiModelA,
      model_name: 'gpt-6.1-sol',
      display_name: 'gpt-6.1-sol',
      vendor: 'OpenAI',
      sort_order: 3,
      selectable_channel_count: 1,
    }

    vi.spyOn(workspaceApi, 'getWorkspaceBootstrap').mockResolvedValue({
      prefs,
      models: [multiModelA, multiModelB, singleModel],
      vendors: [
        { vendor: 'OpenAI', count: 2 },
        { vendor: 'Anthropic', count: 1 },
      ],
      support: {
        online_enabled: true,
        hours: '09:30 - 22:00',
        channels: [],
        contact_wechat: '',
        contact_email: '',
        qr_url: '',
        notice: '',
      },
      unread_message_count: 0,
    })
    const routingSpy = vi
      .spyOn(workspaceApi, 'getWorkspaceRouting')
      .mockImplementation(async (modelName) => ({
        ...createSampleRoutingView(),
        model: modelName,
      }))
    vi.spyOn(chatApi, 'listWorkspaceConversations').mockResolvedValue([])
    vi.spyOn(chatApi, 'getWorkspaceConversation').mockResolvedValue({
      conversation: {
        id: 'conv_single_1',
        user_id: 10,
        model_name: 'gpt-6.1-sol',
        title: 'Single channel conv',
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
      messages: [
        {
          id: 'msg_single_1',
          conversation_id: 'conv_single_1',
          user_id: 10,
          turn_index: 1,
          role: 'assistant',
          status: 'complete',
          origin_message_id: 'msg_single_1',
          model_name: 'gpt-6.1-sol',
          content: 'Single channel answer',
          reasoning_content: '',
          attachments: [],
          meta: {},
          prompt_tokens: 10,
          completion_tokens: 10,
          reasoning_tokens: 0,
          total_tokens: 20,
          quota_cost: 0,
          channel_id: 11,
          channel_name: 'roi claude+gpt',
          latency_ms: 100,
          created_at: 1700001000,
          updated_at: 1700001000,
        },
      ],
      active_stream_ids: [],
    })

    // Seed sessionStorage as if user was previously viewing a single-channel gpt-6.1-sol conversation
    window.sessionStorage.setItem(
      WORKSPACE_ACTIVE_CONV_STORAGE_KEY,
      'conv_single_1'
    )
    window.sessionStorage.setItem(
      WORKSPACE_ACTIVE_MODEL_STORAGE_KEY,
      'gpt-6.1-sol'
    )

    const client1 = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const { unmount } = render(
      <QueryClientProvider client={client1}>
        <WorkspaceApp />
      </QueryClientProvider>
    )

    // Restores directly into single-channel gpt-6.1-sol (SmartRoutingPicker hides on <=1 channel and NEVER falls back to models[0] gpt-4o)
    expect(await screen.findByText('Single channel answer')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Balanced Optimal' })
    ).not.toBeInTheDocument()
    expect(routingSpy).not.toHaveBeenCalledWith('gpt-4o', expect.anything())
    expect(routingSpy).not.toHaveBeenCalledWith(
      'gpt-6.1-sol',
      expect.anything()
    )

    // Now user switches to multi-channel model Claude Sonnet 5.5 in the sidebar
    fireEvent.click(screen.getByText('Claude Sonnet 5.5'))
    expect(
      await screen.findByRole('button', { name: 'Balanced Optimal' })
    ).toBeInTheDocument()
    expect(routingSpy).toHaveBeenCalledWith(
      'claude-sonnet-5-5',
      expect.anything()
    )
    expect(
      window.sessionStorage.getItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY)
    ).toBeNull()
    expect(
      window.sessionStorage.getItem(WORKSPACE_ACTIVE_MODEL_STORAGE_KEY)
    ).toBe('claude-sonnet-5-5')

    // Simulate full page reload (unmount + fresh QueryClient + mount)
    unmount()
    const client2 = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={client2}>
        <WorkspaceApp />
      </QueryClientProvider>
    )

    // After reload, workspace MUST stay on Claude Sonnet 5.5 with SmartRoutingPicker intact!
    expect(
      await screen.findByRole('button', { name: 'Balanced Optimal' })
    ).toBeInTheDocument()
    expect(screen.getByTestId('chat-model-chip')).toHaveTextContent(
      'Claude Sonnet 5.5'
    )
    expect(screen.queryByText('Single channel answer')).not.toBeInTheDocument()
  })

  it('displays 魔丸 AI as the top-left workspace brand name in zhCN and zhTW and Mowan AI in en', async () => {
    const prefs: UserPrefs = {
      user_id: 10,
      theme_preset: 'dark',
      custom_bg_color: '',
      custom_bg_url: '',
      locale: 'zh',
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

    vi.spyOn(workspaceApi, 'getWorkspaceBootstrap').mockResolvedValue({
      prefs,
      models: createSampleModels(),
      vendors: [{ vendor: 'OpenAI', count: 1 }],
      support: {
        online_enabled: true,
        hours: '09:30 - 22:00',
        channels: [],
        contact_wechat: '',
        contact_email: '',
        qr_url: '',
        notice: '',
      },
      unread_message_count: 0,
    })
    vi.spyOn(workspaceApi, 'getWorkspaceRouting').mockResolvedValue(
      createSampleRoutingView()
    )

    i18n.addResourceBundle(
      'zhCN',
      'translation',
      resources.zhCN.translation,
      true,
      true
    )
    i18n.addResourceBundle(
      'zhTW',
      'translation',
      resources.zhTW.translation,
      true,
      true
    )
    await i18n.changeLanguage('zhCN')

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={client}>
        <WorkspaceApp />
      </QueryClientProvider>
    )

    expect(await screen.findByText('魔丸 AI')).toBeInTheDocument()
    expect(screen.getByAltText('魔丸 AI')).toBeInTheDocument()
    expect(screen.queryByText('墨玩 AI')).not.toBeInTheDocument()

    await i18n.changeLanguage('zhTW')
    expect(await screen.findByText('魔丸 AI')).toBeInTheDocument()
    expect(screen.getByAltText('魔丸 AI')).toBeInTheDocument()
    expect(screen.queryByText('墨玩 AI')).not.toBeInTheDocument()

    await i18n.changeLanguage('en')
    expect(await screen.findByText('Mowan AI')).toBeInTheDocument()
    expect(screen.getByAltText('Mowan AI')).toBeInTheDocument()
  })

  it('honors initialTab, initialAudioMode, initialModel, and initialView deep-link props without leaking stale chat sessions', async () => {
    const prefs: UserPrefs = {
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
    const baseModels = createSampleModels()
    const ttsModel: WorkspaceModelItem = {
      ...baseModels[1],
      model_name: 'cosyvoice-v2',
      display_name: 'CosyVoice V2',
      category: 'audio',
      vendor: 'Alibaba',
      sort_order: 3,
    }
    const musicModel: WorkspaceModelItem = {
      ...baseModels[1],
      model_name: 'suno-v4',
      display_name: 'Suno V4 Music',
      category: 'audio',
      vendor: 'Suno',
      sort_order: 4,
    }

    vi.spyOn(workspaceApi, 'getWorkspaceBootstrap').mockResolvedValue({
      prefs,
      models: [...baseModels, ttsModel, musicModel],
      vendors: [
        { vendor: 'OpenAI', count: 1 },
        { vendor: 'Black Forest Labs', count: 1 },
        { vendor: 'Alibaba', count: 1 },
        { vendor: 'Suno', count: 1 },
      ],
      support: {
        online_enabled: true,
        hours: '09:30 - 22:00',
        channels: [],
        contact_wechat: '',
        contact_email: '',
        qr_url: '',
        notice: '',
      },
      unread_message_count: 0,
    })
    vi.spyOn(workspaceApi, 'getWorkspaceRouting').mockResolvedValue(
      createSampleRoutingView()
    )

    // Seed stale chat conversation in sessionStorage
    window.sessionStorage.setItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY, 'conv_old')
    window.sessionStorage.setItem(WORKSPACE_ACTIVE_MODEL_STORAGE_KEY, 'gpt-4o')

    // 1. Deep-link to audio tab + music sub-mode selects Suno V4 and clears stale chat conv
    const client1 = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const { unmount: unmountMusic } = render(
      <QueryClientProvider client={client1}>
        <WorkspaceApp initialTab='audio' initialAudioMode='music' />
      </QueryClientProvider>
    )
    expect(await screen.findByRole('tab', { name: 'Audio' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await waitFor(() => {
      expect(
        window.sessionStorage.getItem(WORKSPACE_ACTIVE_MODEL_STORAGE_KEY)
      ).toBe('suno-v4')
    })
    expect(
      window.sessionStorage.getItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY)
    ).toBeNull()
    unmountMusic()

    // 2. Deep-link to specific model (case-insensitive) selects that model directly
    const client2 = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const { unmount: unmountModel } = render(
      <QueryClientProvider client={client2}>
        <WorkspaceApp initialModel='FLUX-PRO' />
      </QueryClientProvider>
    )
    await waitFor(() => {
      expect(
        window.sessionStorage.getItem(WORKSPACE_ACTIVE_MODEL_STORAGE_KEY)
      ).toBe('flux-pro')
    })
    unmountModel()

    // 3. Deep-link to temporarily closed views (inspiration / agents) stays on LLM and prompts "暂未开放"
    const toastInfoSpy = vi.spyOn(toast, 'info').mockImplementation(() => '')
    const client3 = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const { unmount: unmountInsp } = render(
      <QueryClientProvider client={client3}>
        <WorkspaceApp initialView='inspiration' />
      </QueryClientProvider>
    )
    const llmTile = await screen.findByRole('button', {
      name: /Models|大模型/i,
    })
    const inspirationTile = screen.getByRole('button', {
      name: /Inspiration/i,
    })
    const agentsTile = screen.getByRole('button', {
      name: /Agents/i,
    })
    expect(llmTile).toHaveAttribute('data-active', 'true')
    expect(inspirationTile).toHaveAttribute('data-active', 'false')
    expect(agentsTile).toHaveAttribute('data-active', 'false')
    await waitFor(() => {
      expect(toastInfoSpy).toHaveBeenCalledWith('Not available yet')
    })

    // Clicking either closed tile stays on LLM and shows toast
    toastInfoSpy.mockClear()
    fireEvent.click(agentsTile)
    expect(agentsTile).toHaveAttribute('data-active', 'false')
    expect(llmTile).toHaveAttribute('data-active', 'true')
    expect(toastInfoSpy).toHaveBeenCalledWith('Not available yet')

    toastInfoSpy.mockClear()
    fireEvent.click(inspirationTile)
    expect(inspirationTile).toHaveAttribute('data-active', 'false')
    expect(llmTile).toHaveAttribute('data-active', 'true')
    expect(toastInfoSpy).toHaveBeenCalledWith('Not available yet')
    unmountInsp()
    toastInfoSpy.mockRestore()
  })
})
