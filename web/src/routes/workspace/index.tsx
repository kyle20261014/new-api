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
import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'

import { WorkspaceApp } from '@/features/mowan/workspace'
import { resolveAuthentication } from '@/lib/auth-session'
import { useAuthStore } from '@/stores/auth-store'

const workspaceSearchSchema = z.object({
  view: z
    .enum(['llm', 'agents', 'inspiration', 'profile'])
    .optional()
    .catch(undefined),
  tab: z
    .enum(['all', 'chat', 'image', 'video', 'audio', 'mine'])
    .optional()
    .catch(undefined),
  model: z.string().optional().catch(undefined),
  conv: z.string().optional().catch(undefined),
  audioMode: z.enum(['tts', 'music']).optional().catch(undefined),
  agent: z.string().optional().catch(undefined),
})

function WorkspaceRoutePage() {
  const navigate = useNavigate({ from: Route.fullPath })
  const search = Route.useSearch()
  return (
    <WorkspaceApp
      initialView={search.view}
      initialTab={search.tab}
      initialModel={search.model}
      initialConv={search.conv}
      initialAudioMode={search.audioMode}
      initialAgentId={search.agent}
      onSyncSearch={(nextSearch) => {
        void navigate({
          search: nextSearch,
          replace: true,
        })
      }}
      onNavigateToConsole={() => {
        void navigate({ to: '/dashboard' })
      }}
      onNavigateToPath={(to) => {
        void navigate({ to })
      }}
    />
  )
}

export const Route = createFileRoute('/workspace/')({
  validateSearch: workspaceSearchSchema,
  beforeLoad: async ({ location }) => {
    await resolveAuthentication()
    const { auth } = useAuthStore.getState()
    if (!auth.user || !auth.accessToken) {
      throw redirect({
        to: '/sign-in',
        search: { redirect: location.href },
      })
    }
  },
  component: WorkspaceRoutePage,
})
