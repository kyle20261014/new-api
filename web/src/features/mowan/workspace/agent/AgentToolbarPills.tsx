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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Brain, Settings2, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import type { ChatComposerSlotContext } from '../chat/extensions'
import { AdvancedSettingsDialog } from './AdvancedSettingsDialog'
import {
  EVENT_OPEN_ADVANCED_SETTINGS,
  EVENT_OPEN_MEMORY,
  EVENT_OPEN_SKILLS,
  getActiveWorkspaceSkills,
  type OpenAdvancedSettingsDetail,
} from './api'
import { MemoryDialog } from './MemoryDialog'
import { SkillsDialog } from './SkillsDialog'
import type { ActiveSkillsSummary } from './types'

export function AgentToolbarPills(props: { ctx: ChatComposerSlotContext }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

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

  const handleActiveSkillsChanged = useCallback(
    (summary: ActiveSkillsSummary) => {
      setLocalSkillsSummary(summary)
      queryClient.setQueryData(['workspace', 'agent', 'active-skills'], summary)
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'agent', 'active-skills'],
      })
    },
    [queryClient]
  )

  const activeSkills = localSkillsSummary ?? activeSkillsQuery.data ?? null
  const resident = activeSkills?.resident ?? null
  const onDemandCount = activeSkills?.on_demand_count ?? 0
  const hasActiveSkills = Boolean(resident) || onDemandCount > 0

  useEffect(() => {
    const onOpenAdv = (event: Event) => {
      const detail =
        (event as CustomEvent<OpenAdvancedSettingsDetail>).detail ?? {}
      setAdvScrollToRow(detail.scrollToRow)
      setAdvMultiModel(Boolean(detail.multiModel))
      setAdvOpen(true)
    }
    const onOpenMemory = () => {
      setMemoryOpen(true)
    }
    const onOpenSkills = () => {
      setSkillsOpen(true)
    }
    window.addEventListener(EVENT_OPEN_ADVANCED_SETTINGS, onOpenAdv)
    window.addEventListener(EVENT_OPEN_MEMORY, onOpenMemory)
    window.addEventListener(EVENT_OPEN_SKILLS, onOpenSkills)
    return () => {
      window.removeEventListener(EVENT_OPEN_ADVANCED_SETTINGS, onOpenAdv)
      window.removeEventListener(EVENT_OPEN_MEMORY, onOpenMemory)
      window.removeEventListener(EVENT_OPEN_SKILLS, onOpenSkills)
    }
  }, [])

  const isAvatarUrl = Boolean(
    resident?.avatar &&
    (resident.avatar.startsWith('http://') ||
      resident.avatar.startsWith('https://') ||
      resident.avatar.startsWith('/'))
  )

  return (
    <>
      {/* Prototype `.tool-pill[data-tool='advanced']` */}
      <button
        type='button'
        className='tool-pill'
        data-tool='advanced'
        data-testid='composer-advanced-settings-pill'
        onClick={() => {
          setAdvScrollToRow(undefined)
          setAdvMultiModel(false)
          setAdvOpen(true)
        }}
      >
        <Settings2 size={13} aria-hidden='true' />
        <span>{t('workspace.advancedSettings.pillLabel')}</span>
      </button>

      {/* Prototype `.tool-pill[data-tool='memory']` */}
      <button
        type='button'
        className='tool-pill'
        data-tool='memory'
        data-testid='composer-memory-pill'
        onClick={() => setMemoryOpen(true)}
      >
        <Brain size={13} aria-hidden='true' />
        <span>{t('workspace.memory.pillLabel')}</span>
      </button>

      {/* Prototype `.tool-pill.jsby-btn[data-tool='skills']` */}
      <button
        type='button'
        className={cn('tool-pill jsby-btn', hasActiveSkills && 'is-active')}
        data-tool='skills'
        data-testid='composer-skills-pill'
        title={
          resident
            ? `${t('workspace.skills.residentBadge')} · ${resident.name}`
            : t('workspace.skills.pillLabel')
        }
        onClick={() => setSkillsOpen(true)}
      >
        {resident ? (
          <>
            <span className='jsby-btn-avatar' aria-hidden='true'>
              {isAvatarUrl ? (
                <img src={resident.avatar} alt='' />
              ) : (
                resident.avatar || resident.name.slice(0, 1)
              )}
            </span>
            <span className='jsby-btn-text'>{resident.name}</span>
          </>
        ) : (
          <>
            <Sparkles size={13} className='jsby-btn-icon' aria-hidden='true' />
            <span className='jsby-btn-text'>
              {t('workspace.skills.pillLabel')}
            </span>
          </>
        )}
        {onDemandCount > 0 ? (
          <span
            data-testid='composer-skills-ondemand-badge'
            className='jsby-btn-count'
          >
            +{formatNumber(onDemandCount, locale)}
          </span>
        ) : null}
      </button>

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
        onActiveSkillsChanged={handleActiveSkillsChanged}
      />
    </>
  )
}
