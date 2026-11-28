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
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { GalleryCategories } from '@/features/mowan/llm-demo/components/SourceWorkspaces'
import type { DemoLanguage } from '@/features/mowan/llm-demo/i18n/messages'
import { useDemoStore } from '@/features/mowan/llm-demo/store'
import { normalizeInterfaceLanguage } from '@/i18n/languages'

import '@/features/mowan/llm-demo/source-light-theme.css'

export interface DemoCategoriesSidebarBridgeProps {
  onSelect: () => void
}

/**
 * State-isolated sidebar secondary-area wrapper for `灵感广场` gallery categories (A1).
 * Shares `useDemoStore` filter state with `InspirationWorkspace` without duplicating sidebars in `<main>`.
 */
export function DemoCategoriesSidebarBridge(
  props: DemoCategoriesSidebarBridgeProps
) {
  const { i18n } = useTranslation()
  const rawLang = i18n.resolvedLanguage || i18n.language
  const demoLang = normalizeInterfaceLanguage(rawLang) as DemoLanguage

  useEffect(() => {
    const state = useDemoStore.getState()
    if (state.language !== demoLang) {
      state.setLanguage(demoLang)
    }
  }, [demoLang])

  return (
    <div
      className='workspace-demo-bridge'
      data-testid='workspace-demo-categories-bridge'
    >
      <GalleryCategories onSelect={props.onSelect} />
    </div>
  )
}
