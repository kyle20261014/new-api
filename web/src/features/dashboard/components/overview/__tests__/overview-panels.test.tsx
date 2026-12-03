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
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { STATUS_QUERY_KEY, type StatusData } from '@/lib/status-query'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { ApiInfoPanel } from '../api-info-panel'
import { ModelAvailabilityPanel } from '../model-availability-panel'

let client: QueryClient

beforeEach(() => {
  window.localStorage.clear()
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  useAuthStore.getState().auth.setUser({
    id: 1,
    username: 'panel-user',
    role: 1,
    quota: 500000,
    used_quota: 1000,
    request_count: 4,
  })
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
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

async function renderWithRouter(
  component: () => React.JSX.Element,
  status?: StatusData
) {
  if (status) {
    client.setQueryData(STATUS_QUERY_KEY, status)
  }
  const router = createRouter({
    routeTree: createRootRoute({ component }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('ApiInfoPanel', () => {
  it('renders primary and backup base URLs, switches active endpoint URLs, and omits Skills', async () => {
    const user = userEvent.setup()
    await renderWithRouter(() => <ApiInfoPanel />, {
      api_info_enabled: true,
      docs_link: 'https://docs.example.com',
      api_info: [
        {
          route: 'Primary',
          description: 'Main route',
          url: 'https://api.primary.test/v1',
          color: 'blue',
        },
        {
          route: 'Backup',
          description: 'Fallback route',
          url: 'https://api.backup.test',
          color: 'gray',
        },
      ],
    })

    expect(
      screen.getByText('https://api.primary.test/v1/chat/completions')
    ).toBeVisible()
    expect(
      screen.getByText('https://api.primary.test/v1/messages')
    ).toBeVisible()
    expect(
      screen.getByText(
        'https://api.primary.test/v1beta/models/{model}:generateContent'
      )
    ).toBeVisible()
    expect(
      screen.getByText('https://api.primary.test/v1/images/generations')
    ).toBeVisible()

    // Strictly verify Skills endpoint is excluded
    expect(screen.queryByText(/\/v1\/skills/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/SKILL\.md/i)).not.toBeInTheDocument()

    // Switch to backup base URL
    await user.click(screen.getByRole('button', { name: /^Backup/ }))
    expect(
      screen.getByText('https://api.backup.test/v1/chat/completions')
    ).toBeVisible()
    expect(
      screen.getByText('https://api.backup.test/v1/messages')
    ).toBeVisible()
  })
})

describe('ModelAvailabilityPanel', () => {
  it('groups models by category, switches tabs, and expands degraded models', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'get').mockImplementation(async (url) => {
      if (url === '/api/pricing') {
        return {
          data: {
            success: true,
            data: [
              {
                id: 1,
                model_name: 'gpt-4.1',
                quota_type: 0,
                model_ratio: 1,
                completion_ratio: 1,
                enable_groups: ['default'],
                tags: 'text',
              },
              {
                id: 2,
                model_name: 'deepseek-v3',
                quota_type: 0,
                model_ratio: 1,
                completion_ratio: 1,
                enable_groups: ['default'],
                tags: 'text',
              },
              {
                id: 3,
                model_name: 'gpt-image-1',
                quota_type: 1,
                model_ratio: 1,
                completion_ratio: 1,
                enable_groups: ['default'],
                tags: 'image',
              },
            ],
            vendors: [],
            group_ratio: {},
            usable_group: {},
            supported_endpoint: {},
            auto_groups: [],
          },
        }
      }
      if (url === '/api/perf-metrics/summary') {
        return {
          data: {
            success: true,
            data: {
              summary: {
                success_rate: 92.5,
                avg_latency_ms: 1200,
                avg_tps: 45,
              },
              models: [
                {
                  model_name: 'gpt-4.1',
                  success_rate: 99.4,
                  avg_latency_ms: 850,
                  avg_tps: 60,
                  request_count: 100,
                },
                {
                  model_name: 'deepseek-v3',
                  success_rate: 50.0,
                  avg_latency_ms: 3400,
                  avg_tps: 20,
                  request_count: 10,
                },
                {
                  model_name: 'gpt-image-1',
                  success_rate: 100.0,
                  avg_latency_ms: 5200,
                  avg_tps: 0,
                  request_count: 25,
                },
              ],
            },
          },
        }
      }
      throw new Error(`Unexpected request: ${url}`)
    })

    await renderWithRouter(() => <ModelAvailabilityPanel />, {
      price: 1,
    })

    expect(
      await screen.findByText('Some models under maintenance')
    ).toBeVisible()
    expect(screen.getByText('92.5%')).toBeVisible()
    expect(screen.getByText('gpt-4.1')).toBeVisible()
    expect(screen.getByText('99.4%')).toBeVisible()

    // Degraded model is collapsed under maintenance toggle
    expect(screen.queryByText('deepseek-v3')).not.toBeInTheDocument()
    const maintenanceToggle = screen.getByRole('button', {
      name: /1 more models under maintenance/,
    })
    await user.click(maintenanceToggle)
    expect(screen.getByText('deepseek-v3')).toBeVisible()
    expect(screen.getByText('50.0%')).toBeVisible()

    // Switch to Image tab
    await user.click(screen.getByRole('tab', { name: /Image/ }))
    await waitFor(() => {
      expect(screen.getByText('gpt-image-1')).toBeVisible()
    })
    expect(screen.queryByText('gpt-4.1')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /View all models/ })).toBeVisible()
  })
})
