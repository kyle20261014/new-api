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
import { useQuery } from '@tanstack/react-query'
import { Brain, Sparkles, Wrench } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import type { ChatComposerSlotContext } from '../chat/extensions'
import { AdvancedSettingsDialog } from './AdvancedSettingsDialog'
import {
  EVENT_OPEN_ADVANCED_SETTINGS,
  getActiveWorkspaceSkills,
  type OpenAdvancedSettingsDetail,
} from './api'
import { MemoryDialog } from './MemoryDialog'
import { SkillsDialog } from './SkillsDialog'
import type { ActiveSkillsSummary } from './types'

export function AgentToolbarPills(props: { ctx: ChatComposerSlotContext }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const [advOpen, setAdvOpen] = useState(false)
  const [advScrollToRow, setAdvScrollToRow] = useState<string | undefined>(
    undefined
  )
  const [advMultiModel, setAdvMultiModel] = useState(false)
  const [memoryOpen, setMemoryOpen] = useState(false)
  const [skillsOpen, setSkillsOpen] = useState(false)
  const [localSkillsSummary, setLocalSkillsSummary] =
    useState<ActiveSkillsSummary | null>(null)

  const activeSkillsQuery = useQuery({
    queryKey: ['workspace', 'agent', 'active-skills'],
    queryFn: ({ signal }) => getActiveWorkspaceSkills(signal),
    staleTime: 60_000,
    retry: false,
  })

  const activeSkills = localSkillsSummary ?? activeSkillsQuery.data ?? null

  useEffect(() => {
    const onOpenAdv = (event: Event) => {
      const detail =
        (event as CustomEvent<OpenAdvancedSettingsDetail>).detail ?? {}
      setAdvScrollToRow(detail.scrollToRow)
      setAdvMultiModel(Boolean(detail.multiModel))
      setAdvOpen(true)
    }
    window.addEventListener(EVENT_OPEN_ADVANCED_SETTINGS, onOpenAdv)
    return () => {
      window.removeEventListener(EVENT_OPEN_ADVANCED_SETTINGS, onOpenAdv)
    }
  }, [])

  return (
    <span className='inline-flex flex-wrap items-center gap-1.5'>
      {/* Advanced Settings Pill (29 settings) */}
      <Button
        type='button'
        size='sm'
        variant='outline'
        data-testid='composer-advanced-settings-pill'
        onClick={() => {
          setAdvScrollToRow(undefined)
          setAdvMultiModel(false)
          setAdvOpen(true)
        }}
        className='h-7 gap-1 rounded-full px-2.5 text-xs'
      >
        <Wrench className='size-3.5 text-sky-500' aria-hidden='true' />
        <span>{t('workspace.advancedSettings.pillLabel')}</span>
      </Button>

      {/* Long-Term Memory Pill */}
      <Button
        type='button'
        size='sm'
        variant='outline'
        data-testid='composer-memory-pill'
        onClick={() => setMemoryOpen(true)}
        className='h-7 gap-1 rounded-full px-2.5 text-xs'
      >
        <Brain className='size-3.5 text-purple-500' aria-hidden='true' />
        <span>{t('workspace.memory.pillLabel')}</span>
      </Button>

      {/* Skills Plaza Pill — live displays active Resident skill + On-Demand count! */}
      <Button
        type='button'
        size='sm'
        variant='outline'
        data-testid='composer-skills-pill'
        onClick={() => setSkillsOpen(true)}
        className='h-7 gap-1 rounded-full px-2.5 text-xs'
      >
        {activeSkills?.resident ? (
          <>
            <span aria-hidden='true'>
              {activeSkills.resident.avatar || '✨'}
            </span>
            <span className='max-w-[96px] truncate'>
              {activeSkills.resident.name}
            </span>
          </>
        ) : (
          <>
            <Sparkles className='size-3.5 text-amber-500' aria-hidden='true' />
            <span>{t('workspace.skills.pillLabel')}</span>
          </>
        )}
        {(activeSkills?.on_demand_count ?? 0) > 0 ? (
          <Badge
            variant='secondary'
            data-testid='composer-skills-ondemand-badge'
            className='ml-0.5 px-1.5 py-0 text-[10px]'
          >
            +{formatNumber(activeSkills?.on_demand_count ?? 0, locale)}
          </Badge>
        ) : null}
      </Button>

      <AdvancedSettingsDialog
        open={advOpen}
        onOpenChange={setAdvOpen}
        multiModelMode={advMultiModel}
        scrollToRow={advScrollToRow}
      />

      <MemoryDialog
        open={memoryOpen}
        onOpenChange={setMemoryOpen}
        activeModelName={props.ctx.model.model_name}
      />

      <SkillsDialog
        open={skillsOpen}
        onOpenChange={setSkillsOpen}
        activeModelName={props.ctx.model.model_name}
        onActiveSkillsChanged={(summary) => setLocalSkillsSummary(summary)}
      />
    </span>
  )
}
