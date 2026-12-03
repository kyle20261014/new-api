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
import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  Bell,
  BookOpen,
  Boxes,
  Cpu,
  ExternalLink,
  Headphones,
  MessageSquareWarning,
  Mic,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Wand2,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { FadeIn } from '@/components/page-transition'
import { Button } from '@/components/ui/button'
import { IconBadge } from '@/components/ui/icon-badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

import { AdminHelpSection } from './components/AdminHelpSection'
import { AdminMessagesSection } from './components/AdminMessagesSection'
import { AdminModelsSection } from './components/AdminModelsSection'
import { AdminPromptExpertsSection } from './components/AdminPromptExpertsSection'
import { AdminRelayDefaultsSection } from './components/AdminRelayDefaultsSection'
import { AdminSkillsSection } from './components/AdminSkillsSection'
import { AdminSupportSection } from './components/AdminSupportSection'
import { AdminTicketsSection } from './components/AdminTicketsSection'
import { AdminVoiceCloneFeesSection } from './components/AdminVoiceCloneFeesSection'
import type { AdminTab } from './components/constants'

const ADMIN_TABS: ReadonlyArray<{
  id: AdminTab
  labelKey: string
  icon: LucideIcon
}> = [
  { id: 'models', labelKey: 'workspace.admin.tabModels', icon: Boxes },
  { id: 'experts', labelKey: 'workspace.admin.tabExperts', icon: Wand2 },
  { id: 'skills', labelKey: 'workspace.admin.tabSkills', icon: Sparkles },
  { id: 'voiceFees', labelKey: 'workspace.admin.tabVoiceFees', icon: Mic },
  {
    id: 'relayDefaults',
    labelKey: 'workspace.admin.tabRelayDefaults',
    icon: Cpu,
  },
  { id: 'help', labelKey: 'workspace.admin.tabHelp', icon: BookOpen },
  { id: 'messages', labelKey: 'workspace.admin.tabMessages', icon: Bell },
  {
    id: 'tickets',
    labelKey: 'workspace.admin.tabTickets',
    icon: MessageSquareWarning,
  },
  { id: 'support', labelKey: 'workspace.admin.tabSupport', icon: Headphones },
]

export function WorkspaceAdminPage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<AdminTab>('models')
  const isFetching = useIsFetching({ queryKey: ['workspace-admin'] }) > 0

  const handleRefresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['workspace-admin'] })
  }, [queryClient])

  const handleTabChange = useCallback((value: unknown) => {
    if (typeof value === 'string') {
      setTab(value as AdminTab)
    }
  }, [])

  return (
    <SectionPageLayout stackActionsOnMobile>
      <SectionPageLayout.Title>
        <span className='inline-flex min-w-0 items-center gap-2.5'>
          <IconBadge tone='primary' size='title'>
            <SlidersHorizontal className='size-4' aria-hidden='true' />
          </IconBadge>
          <span className='truncate'>{t('workspace.admin.pageTitle')}</span>
        </span>
      </SectionPageLayout.Title>

      <SectionPageLayout.Actions>
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={handleRefresh}
          aria-label={t('workspace.admin.refreshBtn')}
          className='gap-1.5 text-xs'
        >
          <RefreshCw
            className={cn('size-3.5', isFetching && 'animate-spin')}
            aria-hidden='true'
          />
          <span className='hidden sm:inline'>
            {t('workspace.admin.refreshBtn')}
          </span>
        </Button>
        <Button
          type='button'
          variant='default'
          size='sm'
          nativeButton={false}
          render={<Link to='/workspace' />}
          className='gap-1.5 text-xs'
        >
          <ExternalLink className='size-3.5' aria-hidden='true' />
          <span>{t('workspace.admin.openWorkspaceBtn')}</span>
        </Button>
      </SectionPageLayout.Actions>

      <SectionPageLayout.Content>
        <div className='mx-auto flex w-full max-w-[1440px] flex-col gap-4 pb-6'>
          <p className='text-muted-foreground text-xs sm:text-sm'>
            {t('workspace.admin.pageSubtitle')}
          </p>

          <Tabs
            value={tab}
            onValueChange={handleTabChange}
            className='w-full gap-4'
          >
            <div className='border-border/80 relative -mx-1 overflow-x-auto border-b px-1 pb-1.5'>
              <TabsList
                variant='line'
                aria-label={t('workspace.admin.pageTitle')}
                className='h-auto w-max min-w-full justify-start gap-1 bg-transparent p-0'
              >
                {ADMIN_TABS.map((item) => {
                  const Icon = item.icon
                  return (
                    <TabsTrigger
                      key={item.id}
                      value={item.id}
                      onClick={(e) => {
                        e.currentTarget.scrollIntoView?.({
                          block: 'nearest',
                          inline: 'nearest',
                        })
                      }}
                      className='data-active:bg-primary/8 data-active:text-primary flex-none cursor-pointer gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors sm:text-[13px]'
                    >
                      <Icon className='size-3.5' aria-hidden='true' />
                      <span>{t(item.labelKey)}</span>
                    </TabsTrigger>
                  )
                })}
              </TabsList>
            </div>

            <TabsContent value={tab} className='mt-0'>
              <FadeIn key={tab}>
                {tab === 'models' ? <AdminModelsSection /> : null}
                {tab === 'experts' ? <AdminPromptExpertsSection /> : null}
                {tab === 'skills' ? <AdminSkillsSection /> : null}
                {tab === 'voiceFees' ? <AdminVoiceCloneFeesSection /> : null}
                {tab === 'relayDefaults' ? <AdminRelayDefaultsSection /> : null}
                {tab === 'help' ? <AdminHelpSection /> : null}
                {tab === 'messages' ? <AdminMessagesSection /> : null}
                {tab === 'tickets' ? <AdminTicketsSection /> : null}
                {tab === 'support' ? <AdminSupportSection /> : null}
              </FadeIn>
            </TabsContent>
          </Tabs>
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
