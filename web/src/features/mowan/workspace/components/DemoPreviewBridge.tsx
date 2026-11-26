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
import { FlaskConical } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import {
  AgentsWorkspace,
  GalleryCategories,
  InspirationWorkspace,
} from '@/features/mowan/llm-demo/components/SourceWorkspaces'
import type { DemoLanguage } from '@/features/mowan/llm-demo/i18n/messages'
import { useDemoStore } from '@/features/mowan/llm-demo/store'
import { normalizeInterfaceLanguage } from '@/i18n/languages'

import { resolveWorkspaceAgentId } from '../lib/agent-catalog'

export interface DemoPreviewBridgeProps {
  mode: 'agents' | 'inspiration'
  activeAgentId: string
}

/**
 * State-isolated interactive prototype preview wrapper for `智能体` & `灵感广场` (A1).
 * Never writes to production stores or triggers real gateway billing.
 */
export function DemoPreviewBridge(props: DemoPreviewBridgeProps) {
  const { t, i18n } = useTranslation()
  const rawLang = i18n.resolvedLanguage || i18n.language
  const demoLang = normalizeInterfaceLanguage(rawLang) as DemoLanguage
  const safeAgentId = resolveWorkspaceAgentId(props.activeAgentId)

  useEffect(() => {
    const state = useDemoStore.getState()
    if (state.language !== demoLang) {
      state.setLanguage(demoLang)
    }
    if (props.mode === 'agents' && state.activeAgentId !== safeAgentId) {
      state.setActiveAgent(safeAgentId)
    }
  }, [demoLang, props.mode, safeAgentId])

  return (
    <div className='flex h-full min-h-0 flex-col overflow-hidden'>
      <div
        role='status'
        data-testid='workspace-demo-preview-banner'
        className='flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-xs'
      >
        <div className='flex items-center gap-2 font-medium text-amber-600 dark:text-amber-400'>
          <FlaskConical className='size-3.5 shrink-0' aria-hidden='true' />
          <span className='rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase'>
            {t('workspace.demo.badge')}
          </span>
          <span>{t('workspace.demo.bannerDesc')}</span>
        </div>
      </div>

      <div className='min-h-0 flex-1 overflow-y-auto'>
        {props.mode === 'agents' ? (
          <AgentsWorkspace key={safeAgentId} onOpenAssets={() => undefined} />
        ) : (
          <div className='flex min-h-full flex-col lg:flex-row'>
            <div className='border-border/60 w-full shrink-0 border-b lg:w-64 lg:border-r lg:border-b-0'>
              <GalleryCategories onSelect={() => undefined} />
            </div>
            <div className='min-w-0 flex-1'>
              <InspirationWorkspace />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
