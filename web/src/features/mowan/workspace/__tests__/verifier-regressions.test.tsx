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
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import { WorkspaceAdminPage } from '@/features/mowan/workspace-admin/WorkspaceAdminPage'
import i18n, { resources } from '@/i18n/config'
import { useAuthStore } from '@/stores/auth-store'

import * as workspaceApi from '../api'
import { ModelGuideDialog } from '../components/ModelGuideDialog'
import { ModelAvatar } from '../components/shared'
import { ChannelParticipationDialog } from '../components/SmartRoutingControls'
import type {
  UserPrefs,
  WorkspaceChannelItem,
  WorkspaceModelItem,
} from '../types'
import { WorkspaceApp } from '../WorkspaceApp'

beforeEach(async () => {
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
    username: 'verifier_user',
    display_name: 'Verifier User',
    role: 10,
    quota: 2500000,
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useAuthStore.getState().auth.reset()
})

function defaultPrefs(): UserPrefs {
  return {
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
}

describe('verifier iteration-2 regression suite (Fixes 1–3)', () => {
  it('Fix 1 (A1): switching to Inspiration replaces sidebar LLM model catalog with GalleryCategories and renders zero duplicate gallery sidebars in <main>', async () => {
    const models: WorkspaceModelItem[] = [
      {
        model_name: 'gpt-4o',
        display_name: 'GPT-4o',
        category: 'chat',
        vendor: 'OpenAI',
        icon_url: 'https://cdn.example.com/gpt4o.png',
        summary: 'Flagship multimodal model',
        guide_markdown: '',
        is_new: false,
        sort_order: 1,
        success_rate: 99.1,
        samples_24h: 50,
        latency_ms: 520,
        response_samples_1h: 12,
        selectable_channel_count: 1,
        quote: {
          comparison: 'available',
          currency: 'USD',
          prices: [{ label: 'input', amount: 2.5, unit: 'USD/1M tokens' }],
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
    ]

    vi.spyOn(workspaceApi, 'getWorkspaceBootstrap').mockResolvedValue({
      prefs: defaultPrefs(),
      models,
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

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={client}>
        <WorkspaceApp />
      </QueryClientProvider>
    )

    // Initially on LLM view: LLM model listbox is in the sidebar
    expect(
      await screen.findByRole('listbox', { name: 'Available models list' })
    ).toBeInTheDocument()

    // Click Inspiration tile -> sidebar secondary area switches to GalleryCategories, LLM catalog unmounts
    const inspirationTile = document.querySelector<HTMLButtonElement>(
      'button[data-tile="inspiration"]'
    )
    if (!inspirationTile) {
      throw new Error('Expected inspiration tile button')
    }
    fireEvent.click(inspirationTile)

    const sidebarGalleryHost = await screen.findByTestId(
      'workspace-inspiration-categories'
    )
    expect(sidebarGalleryHost).toBeInTheDocument()
    expect(
      screen.queryByRole('listbox', { name: 'Available models list' })
    ).not.toBeInTheDocument()

    // Wait for lazy GalleryCategories & InspirationWorkspace chunks to mount and verify strictly 1 gallery category panel (inside sidebar, none in <main>)
    await waitFor(
      () => {
        expect(
          sidebarGalleryHost.querySelector('.linggan-fenlei-panel')
        ).not.toBeNull()
      },
      { timeout: 5000 }
    )
    const mainEl = document.querySelector('main')
    expect(mainEl?.querySelector('.linggan-fenlei-panel')).toBeNull()
    expect(document.querySelectorAll('.linggan-fenlei-panel')).toHaveLength(1)
  })

  it('Fix 2 (A3): expands tiered billing expressions, min–max ranges, and >2 itemized prices without raw DSL or currency/unit mismatch', () => {
    const tieredModel: WorkspaceModelItem = {
      model_name: 'qwen-max-long',
      display_name: 'Qwen Max Long',
      category: 'chat',
      vendor: 'Alibaba',
      icon_url: '',
      summary: 'Tiered context window pricing',
      guide_markdown: '',
      is_new: false,
      sort_order: 1,
      success_rate: null,
      samples_24h: 0,
      latency_ms: null,
      response_samples_1h: 0,
      selectable_channel_count: 2,
      quote: {
        comparison: 'unavailable',
        reason: 'request_dependent_price',
        currency: 'USD',
        prices: [
          {
            label: 'request_rule',
            unit: 'USD/1M tokens',
            rule: 'tier(in, 0, in * 0.000001 + out * 0.000004, 128000, in * 0.000002 + out * 0.000008)',
          },
        ],
        expression: {
          rule: 'tier(in, 0, in * 0.000001 + out * 0.000004, 128000, in * 0.000002 + out * 0.000008)',
          group_ratio: 1,
          task: false,
        },
      },
      attachment_limits: {
        max_count: 4,
        max_image_count: 4,
        max_doc_count: 4,
        max_single_mb: 20,
        max_total_mb: 80,
        supported_types: ['text'],
      },
    }

    const channels: WorkspaceChannelItem[] = [
      {
        id: 1,
        name: 'Tiered Channel',
        group: 'default',
        vendor: 'Alibaba',
        health: 'normal',
        participating: true,
        priority_rank: 1,
        success_rate: 99.0,
        samples_24h: 50,
        latency_ms: 420,
        response_samples_1h: 10,
        response_kind: 'ttft',
        quote: tieredModel.quote,
      },
      {
        id: 2,
        name: 'Range & Multi-Item Channel',
        group: 'enterprise',
        vendor: 'OpenAI',
        health: 'normal',
        participating: true,
        priority_rank: 2,
        success_rate: 98.5,
        samples_24h: 40,
        latency_ms: 510,
        response_samples_1h: 8,
        response_kind: 'ttft',
        quote: {
          comparison: 'unavailable',
          currency: 'USD',
          prices: [
            { label: 'input', min: 1.25, max: 2.5, unit: 'USD/1M tokens' },
            { label: 'output', amount: 10, unit: 'USD/1M tokens' },
            { label: 'cache_read', amount: 0.25, unit: 'USD/1M tokens' },
            { label: 'audio_input', amount: 32, unit: 'USD/1M tokens' },
          ],
        },
      },
    ]

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={client}>
        <ModelGuideDialog
          open
          onOpenChange={() => undefined}
          model={tieredModel}
        />
        <ChannelParticipationDialog
          open
          onOpenChange={() => undefined}
          modelName='qwen-max-long'
          channels={channels}
          currentStrategy='balanced'
        />
      </QueryClientProvider>
    )

    const bodyText = document.body.textContent ?? ''
    // Never leak raw tier(...) DSL or mismatched (USD/1M tokens)
    expect(bodyText).not.toContain('tier(in,')
    expect(bodyText).not.toContain('(USD/1M tokens)')

    // Range item ($1.25 – $2.50 / 1M token) and all 4 items (>2 items) are rendered!
    expect(bodyText).toMatch(/\$1\.25\s*–\s*\$2\.50/)
    expect(bodyText).toContain('Cache read price')
    expect(bodyText).toContain('Audio input')
  })

  it('Fix 3 (A3 & A4): renders ModelAvatar icon_url with broken-image fallback and exposes Icon URL field in WorkspaceAdminPage', async () => {
    const { rerender } = render(
      <ModelAvatar
        iconUrl='https://cdn.example.com/claude-icon.png'
        displayName='Claude Sonnet 4'
        badgeNew
      />
    )

    const img = screen.getByRole('img', { name: 'Claude Sonnet 4' })
    expect(img).toHaveAttribute(
      'src',
      'https://cdn.example.com/claude-icon.png'
    )
    expect(screen.getByText('NEW')).toBeInTheDocument()

    // Broken image falls back cleanly to initial letter 'C'
    fireEvent.error(img)
    expect(
      screen.queryByRole('img', { name: 'Claude Sonnet 4' })
    ).not.toBeInTheDocument()
    expect(screen.getByText('C')).toBeInTheDocument()

    // Changing to a new valid iconUrl recovers cleanly without manual reset
    rerender(
      <ModelAvatar
        iconUrl='https://cdn.example.com/claude-v2.png'
        displayName='Claude Sonnet 4'
      />
    )
    expect(
      screen.getByRole('img', { name: 'Claude Sonnet 4' })
    ).toHaveAttribute('src', 'https://cdn.example.com/claude-v2.png')

    cleanup()

    // Verify WorkspaceAdminPage exposes Icon URL input and sends icon_url on save
    vi.spyOn(workspaceApi, 'adminGetWorkspaceModels').mockResolvedValue([
      {
        model_name: 'gpt-4o',
        configured_active: true,
        meta: {
          id: 1,
          model_name: 'gpt-4o',
          category: 'chat',
          display_name: 'GPT-4o',
          vendor: 'OpenAI',
          icon_url: 'https://cdn.example.com/old.png',
          summary: 'Summary',
          guide_markdown: '',
          is_new: false,
          sort_order: 1,
          param_schema_json: '',
          enabled: true,
          created_at: 1,
          updated_at: 1,
        },
      },
    ])
    const upsertSpy = vi
      .spyOn(workspaceApi, 'adminUpsertWorkspaceModelMeta')
      .mockResolvedValue({
        id: 1,
        model_name: 'gpt-4o',
        category: 'chat',
        display_name: 'GPT-4o',
        vendor: 'OpenAI',
        icon_url: 'https://cdn.example.com/new-icon.png',
        summary: 'Summary',
        guide_markdown: '',
        is_new: false,
        sort_order: 1,
        param_schema_json: '',
        enabled: true,
        created_at: 1,
        updated_at: 2,
      })

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const router = createRouter({
      routeTree: createRootRoute({ component: WorkspaceAdminPage }),
      history: createMemoryHistory({
        initialEntries: ['/console/mowan/workspace/admin'],
      }),
    })
    await router.load()

    render(
      <QueryClientProvider client={client}>
        <SidebarProvider>
          <RouterProvider router={router} />
        </SidebarProvider>
      </QueryClientProvider>
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Configure' }))
    const dialog = await screen.findByRole('dialog')
    const iconInput = within(dialog).getByLabelText('Icon URL')
    expect(iconInput).toHaveValue('https://cdn.example.com/old.png')

    fireEvent.change(iconInput, {
      target: { value: 'https://cdn.example.com/new-icon.png' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(upsertSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          model_name: 'gpt-4o',
          icon_url: 'https://cdn.example.com/new-icon.png',
        })
      )
    })
  })
})

describe('verifier iteration-3 regression suite (A2 light-mode bridge & data-theme lifecycle)', () => {
  it('sets data-theme/data-tint/--tint-page on root & documentElement across light/mint/sky/light-HEX/dark, attaches light bridge hooks, and restores prior host attributes on unmount', async () => {
    const html = document.documentElement
    const originalTheme = html.getAttribute('data-theme')
    const originalTint = html.getAttribute('data-tint')
    const originalTintPage = html.style.getPropertyValue('--tint-page')
    const originalDark = html.classList.contains('dark')

    html.setAttribute('data-theme', 'previous-host-theme')
    html.setAttribute('data-tint', 'previous-host-tint')
    html.style.setProperty('--tint-page', '#abcdef')
    html.classList.add('dark')

    try {
      let currentPrefs: UserPrefs = {
        ...defaultPrefs(),
        theme_preset: 'light',
      }
      vi.spyOn(workspaceApi, 'getWorkspaceBootstrap').mockImplementation(
        async () => ({
          prefs: currentPrefs,
          models: [
            {
              model_name: 'gpt-4o',
              display_name: 'GPT-4o',
              category: 'chat',
              vendor: 'OpenAI',
              icon_url: '',
              summary: 'Flagship model',
              guide_markdown: '',
              is_new: false,
              sort_order: 1,
              success_rate: 99.1,
              samples_24h: 50,
              latency_ms: 420,
              response_samples_1h: 12,
              selectable_channel_count: 1,
              quote: {
                comparison: 'available',
                currency: 'USD',
                prices: [
                  { label: 'input', amount: 2.5, unit: 'USD/1M tokens' },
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
          ],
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
      )

      const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      })

      const { unmount } = render(
        <QueryClientProvider client={client}>
          <WorkspaceApp />
        </QueryClientProvider>
      )

      const shell = await screen.findByTestId('mowan-workspace-shell')
      await waitFor(() => {
        expect(shell).toHaveAttribute('data-theme', 'light')
        expect(html.getAttribute('data-theme')).toBe('light')
        expect(html.classList.contains('dark')).toBe(false)
        expect(html.getAttribute('data-tint')).toBeNull()
      })

      // Switch to Inspiration view -> verify both sidebar categories bridge and preview bridge attach light-theme hooks
      const inspirationTile = document.querySelector<HTMLButtonElement>(
        'button[data-tile="inspiration"]'
      )
      if (!inspirationTile) {
        throw new Error('Expected inspiration tile button')
      }
      fireEvent.click(inspirationTile)

      const sidebarBridge = await screen.findByTestId(
        'workspace-demo-categories-bridge'
      )
      expect(sidebarBridge).toHaveClass('workspace-demo-bridge')
      expect(
        sidebarBridge.querySelector(
          '.linggan-fenlei-panel.inspiration-workspace'
        )
      ).not.toBeNull()

      const previewBridge = await screen.findByTestId(
        'workspace-demo-preview-bridge'
      )
      expect(previewBridge).toHaveClass('workspace-demo-bridge')
      expect(
        previewBridge.querySelector('.inspiration-workspace')
      ).not.toBeNull()

      // Switch to Agents view -> verify AgentsWorkspace mounts inside light-aware bridge
      const agentsTile = document.querySelector<HTMLButtonElement>(
        'button[data-tile="agents"]'
      )
      if (!agentsTile) {
        throw new Error('Expected agents tile button')
      }
      fireEvent.click(agentsTile)

      await waitFor(() => {
        expect(
          screen
            .getByTestId('workspace-demo-preview-bridge')
            .querySelector('.source-agent-host')
        ).not.toBeNull()
      })

      // Mint preset -> data-theme="light", data-tint="green"
      currentPrefs = {
        ...currentPrefs,
        theme_preset: 'mint',
        custom_bg_color: '',
      }
      client.setQueryData(['workspace', 'bootstrap'], (old: unknown) =>
        old && typeof old === 'object' ? { ...old, prefs: currentPrefs } : old
      )
      await waitFor(() => {
        expect(shell).toHaveAttribute('data-theme', 'light')
        expect(shell).toHaveAttribute('data-tint', 'green')
        expect(html.getAttribute('data-theme')).toBe('light')
        expect(html.getAttribute('data-tint')).toBe('green')
        expect(html.classList.contains('dark')).toBe(false)
      })

      // Sky preset -> data-theme="light", data-tint="blue"
      currentPrefs = {
        ...currentPrefs,
        theme_preset: 'sky',
        custom_bg_color: '',
      }
      client.setQueryData(['workspace', 'bootstrap'], (old: unknown) =>
        old && typeof old === 'object' ? { ...old, prefs: currentPrefs } : old
      )
      await waitFor(() => {
        expect(shell).toHaveAttribute('data-theme', 'light')
        expect(shell).toHaveAttribute('data-tint', 'blue')
        expect(html.getAttribute('data-theme')).toBe('light')
        expect(html.getAttribute('data-tint')).toBe('blue')
      })

      // Light custom HEX -> data-theme="light", data-tint="custom", --tint-page set
      currentPrefs = {
        ...currentPrefs,
        theme_preset: 'dark',
        custom_bg_color: '#fbe9ee',
      }
      client.setQueryData(['workspace', 'bootstrap'], (old: unknown) =>
        old && typeof old === 'object' ? { ...old, prefs: currentPrefs } : old
      )
      await waitFor(() => {
        expect(shell).toHaveAttribute('data-theme', 'light')
        expect(shell).toHaveAttribute('data-tint', 'custom')
        expect(html.getAttribute('data-theme')).toBe('light')
        expect(html.getAttribute('data-tint')).toBe('custom')
        expect(html.style.getPropertyValue('--tint-page')).toBe('#fbe9ee')
        expect(html.classList.contains('dark')).toBe(false)
      })

      // Dark mode -> data-theme="dark", html.dark restored, tint cleared
      currentPrefs = {
        ...currentPrefs,
        theme_preset: 'dark',
        custom_bg_color: '',
      }
      client.setQueryData(['workspace', 'bootstrap'], (old: unknown) =>
        old && typeof old === 'object' ? { ...old, prefs: currentPrefs } : old
      )
      await waitFor(() => {
        expect(shell).toHaveAttribute('data-theme', 'dark')
        expect(shell.getAttribute('data-tint')).toBeNull()
        expect(html.getAttribute('data-theme')).toBe('dark')
        expect(html.getAttribute('data-tint')).toBeNull()
        expect(html.style.getPropertyValue('--tint-page')).toBe('')
        expect(html.classList.contains('dark')).toBe(true)
      })

      // Unmount -> restores exact prior host attributes
      unmount()
      expect(html.getAttribute('data-theme')).toBe('previous-host-theme')
      expect(html.getAttribute('data-tint')).toBe('previous-host-tint')
      expect(html.style.getPropertyValue('--tint-page')).toBe('#abcdef')
      expect(html.classList.contains('dark')).toBe(true)
    } finally {
      html.classList.toggle('dark', originalDark)
      if (originalTheme === null) {
        html.removeAttribute('data-theme')
      } else {
        html.setAttribute('data-theme', originalTheme)
      }
      if (originalTint === null) {
        html.removeAttribute('data-tint')
      } else {
        html.setAttribute('data-tint', originalTint)
      }
      if (originalTintPage) {
        html.style.setProperty('--tint-page', originalTintPage)
      } else {
        html.style.removeProperty('--tint-page')
      }
    }
  })
})
