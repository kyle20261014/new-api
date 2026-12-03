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
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { OverviewDashboard } from '../overview-dashboard'

const storageKey = 'dashboard_overview_setup_guide_expanded'
let client: QueryClient
let keyLookupError: Error | null
let mockedKeys: Array<{ id: number; name: string; key: string; status: number }>

beforeEach(() => {
  window.localStorage.clear()
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  useAuthStore.getState().auth.setUser({
    id: 1,
    username: 'dashboard-user',
    role: 1,
    quota: 1000000,
    used_quota: 1000,
    request_count: 1,
  })
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  keyLookupError = null
  mockedKeys = [{ id: 1, name: 'App key', key: 'masked1234567890', status: 1 }]

  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    switch (url) {
      case '/api/token/?p=1&size=10':
        if (keyLookupError) throw keyLookupError
        return {
          data: {
            success: true,
            data: {
              items: mockedKeys,
            },
          },
        }
      case '/api/status':
        return {
          data: {
            data: {
              server_address: 'https://api.example.com',
              api_info_enabled: false,
              announcements_enabled: true,
              faq_enabled: true,
              uptime_kuma_enabled: true,
            },
          },
        }
      case '/api/user/models':
        return { data: { success: true, data: ['gpt-4o-mini', 'claude-3-7'] } }
      case '/api/data/self':
        return { data: { success: true, data: [] } }
      case '/api/pricing':
        return {
          data: {
            success: true,
            data: [],
            vendors: [],
            group_ratio: {},
            usable_group: {},
            supported_endpoint: {},
            auto_groups: [],
          },
        }
      case '/api/perf-metrics/summary':
        return {
          data: {
            success: true,
            data: { summary: null, models: [] },
          },
        }
      default:
        throw new Error(`Unexpected dashboard request: ${url}`)
    }
  })

  vi.spyOn(api, 'post').mockImplementation(async (url, payload) => {
    if (url === '/api/token/') {
      const body = payload as { name: string }
      const created = {
        id: mockedKeys.length + 1,
        name: body.name,
        key: 'created1234567890',
        status: 1,
      }
      mockedKeys = [created, ...mockedKeys]
      return { data: { success: true, data: created } }
    }
    if (url.startsWith('/api/token/') && url.endsWith('/key')) {
      return {
        data: { success: true, data: { key: 'real-secret-token-value' } },
      }
    }
    throw new Error(`Unexpected POST request: ${url}`)
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  client.clear()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  window.localStorage.clear()
})

async function renderOverview() {
  const router = createRouter({
    routeTree: createRootRoute({ component: OverviewDashboard }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('overview setup guide', () => {
  it('shows usage first and a collapsed 3/3 header toggle when setup is complete', async () => {
    await renderOverview()

    const toggle = await screen.findByRole('button', { name: 'Setup guide' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveTextContent('3/3')
    expect(
      screen.getAllByRole('heading').map((heading) => heading.textContent)
    ).toEqual(['Overview', 'Usage at a glance'])
    expect(screen.queryByText('Announcements')).not.toBeInTheDocument()
    expect(screen.queryByText('FAQ')).not.toBeInTheDocument()
    expect(screen.queryByText('Uptime')).not.toBeInTheDocument()

    const controlsId = toggle.getAttribute('aria-controls') ?? ''
    const panel = document.querySelector(`[id="${controlsId}"]`)
    expect(panel).toBeInTheDocument()
    expect(panel).not.toBeVisible()
  })

  it('toggles the guide via keyboard and restores focus after clicking Hide setup guide', async () => {
    const user = userEvent.setup()
    await renderOverview()
    const toggle = await screen.findByRole('button', { name: 'Setup guide' })

    await user.tab()
    expect(toggle).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(
      screen.getByRole('heading', { name: 'Start calling the API in 3 steps' })
    ).toBeVisible()

    await user.keyboard(' ')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()

    await user.click(toggle)
    await user.click(screen.getByRole('button', { name: 'Hide setup guide' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
  })

  it('restores the guide visibility preference after remounting', async () => {
    const user = userEvent.setup()
    const first = await renderOverview()
    await user.click(await screen.findByRole('button', { name: 'Setup guide' }))
    first.unmount()

    const second = await renderOverview()
    expect(
      await screen.findByRole('button', { name: 'Setup guide' })
    ).toHaveAttribute('aria-expanded', 'true')
    await user.click(screen.getByRole('button', { name: 'Hide setup guide' }))
    second.unmount()

    await renderOverview()
    expect(
      await screen.findByRole('button', { name: 'Setup guide' })
    ).toHaveAttribute('aria-expanded', 'false')
  })

  it('expands automatically for incomplete setup, creates a key inline, and opens the client dialog', async () => {
    const user = userEvent.setup()
    mockedKeys = []
    useAuthStore.getState().auth.setUser({
      id: 1,
      username: 'new-user',
      role: 1,
      quota: 500000,
      used_quota: 0,
      request_count: 0,
    })
    await renderOverview()

    const toggle = await screen.findByRole('button', { name: 'Setup guide' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveTextContent('1/3')

    const nameInput = screen.getByLabelText('API key name')
    await user.type(nameInput, 'My test bot')
    await user.click(screen.getByRole('button', { name: 'Create key' }))

    await waitFor(() => {
      expect(screen.getByText('My test bot')).toBeVisible()
    })
    expect(toggle).toHaveTextContent('2/3')

    const connectBtn = await screen.findByRole('button', {
      name: 'Connect to client',
    })
    expect(
      screen.queryByRole('link', { name: 'Playground' })
    ).not.toBeInTheDocument()
    await user.click(connectBtn)

    const dialog = await screen.findByRole('dialog', {
      name: 'Connect to client',
    })
    expect(within(dialog).getByText('CC Switch')).toBeVisible()

    await user.click(
      within(dialog).getByRole('button', {
        name: 'OpenAI Compatible (General)',
      })
    )
    expect(
      await within(dialog).findByText('https://api.example.com/v1')
    ).toBeVisible()
    expect(
      await within(dialog).findByText('sk-real-secret-token-value')
    ).toBeVisible()

    await user.click(
      within(dialog).getByRole('button', { name: 'Claude Code' })
    )
    expect(
      within(dialog).getByText(
        /export ANTHROPIC_BASE_URL="https:\/\/api\.example\.com"/
      )
    ).toBeVisible()
  })

  it('updates header step count live when the final step completes', async () => {
    useAuthStore.getState().auth.setUser({
      id: 1,
      username: 'dashboard-user',
      role: 1,
      quota: 1000000,
      used_quota: 0,
      request_count: 0,
    })
    window.localStorage.setItem(storageKey, 'collapsed')
    await renderOverview()

    const toggle = await screen.findByRole('button', { name: 'Setup guide' })
    expect(toggle).toHaveTextContent('2/3')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    act(() => {
      useAuthStore.getState().auth.setUser({
        id: 1,
        username: 'dashboard-user',
        role: 1,
        quota: 1000000,
        used_quota: 100,
        request_count: 1,
      })
    })
    expect(toggle).toHaveTextContent('3/3')
  })

  it('keeps the setup guide expanded when the key lookup fails', async () => {
    keyLookupError = new Error('Key lookup unavailable')
    await renderOverview()

    expect(
      await screen.findByRole('button', { name: 'Hide setup guide' })
    ).toBeVisible()
  })
})
