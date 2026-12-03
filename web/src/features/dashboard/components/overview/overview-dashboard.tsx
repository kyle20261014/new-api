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
import { ChevronDown, ChevronUp, ListChecks } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import {
  CardStaggerContainer,
  CardStaggerItem,
} from '@/components/page-transition'
import { Button } from '@/components/ui/button'
import { getApiKeys } from '@/features/keys/api'
import { useResolvedApiAddresses } from '@/features/keys/lib/use-resolved-api-addresses'
import { useStatus } from '@/hooks/use-status'
import { getUserModels } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import {
  useApiInfo,
  useDashboardContentVisibility,
} from '../../hooks/use-status-data'
import { ApiInfoPanel } from './api-info-panel'
import { ModelAvailabilityPanel } from './model-availability-panel'
import { SetupGuideCard } from './setup-guide-card'
import { SummaryCards } from './summary-cards'

const SETUP_GUIDE_VISIBILITY_STORAGE_KEY =
  'dashboard_overview_setup_guide_expanded'
const TOTAL_SETUP_STEPS = 3

function getSavedSetupGuideExpanded(): boolean | null {
  if (typeof window === 'undefined') return null
  const saved = window.localStorage.getItem(SETUP_GUIDE_VISIBILITY_STORAGE_KEY)
  if (saved === 'expanded') return true
  if (saved === 'collapsed') return false
  return null
}

function saveSetupGuideExpanded(expanded: boolean): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(
    SETUP_GUIDE_VISIBILITY_STORAGE_KEY,
    expanded ? 'expanded' : 'collapsed'
  )
}

export function OverviewDashboard() {
  const { t } = useTranslation()
  const setupGuideId = useId()
  const setupGuideToggleRef = useRef<HTMLButtonElement>(null)
  const user = useAuthStore((state) => state.auth.user)
  const { status } = useStatus()
  const { items: configuredApiInfo } = useApiInfo()
  const { addresses } = useResolvedApiAddresses()
  const { apiInfo: showApiInfoPanel } = useDashboardContentVisibility()

  const [manualSetupGuideExpanded, setManualSetupGuideExpanded] = useState<
    boolean | null
  >(() => getSavedSetupGuideExpanded())

  const requestCount = Number(user?.request_count ?? 0)
  const remainQuota = Number(user?.quota ?? 0)
  const usedQuota = Number(user?.used_quota ?? 0)

  const apiKeysQuery = useQuery({
    queryKey: ['dashboard', 'overview', 'api-keys'],
    queryFn: async () => {
      const result = requireServerSuccess(await getApiKeys({ p: 1, size: 10 }))
      return result.success ? (result.data?.items ?? []) : []
    },
    staleTime: 60 * 1000,
  })

  const modelsQuery = useQuery({
    queryKey: ['dashboard', 'overview', 'user-models'],
    queryFn: async () => {
      const result = requireServerSuccess(await getUserModels())
      return result.success ? (result.data ?? []) : []
    },
    staleTime: 5 * 60 * 1000,
  })

  const apiKeys = apiKeysQuery.data ?? []
  const models = modelsQuery.data ?? []

  const completedStepCount = useMemo(() => {
    let count = 0
    if (remainQuota > 0 || usedQuota > 0) count += 1
    if (apiKeys.length > 0) count += 1
    if (requestCount > 0) count += 1
    return count
  }, [apiKeys.length, remainQuota, requestCount, usedQuota])

  const setupComplete = completedStepCount === TOTAL_SETUP_STEPS
  const setupStatusReady = apiKeysQuery.isFetched && Boolean(user)
  const setupGuideExpanded =
    manualSetupGuideExpanded ?? (setupStatusReady && !setupComplete)

  const primaryBaseUrl =
    addresses[0]?.url ??
    (typeof window !== 'undefined' ? window.location.origin : '')

  const docsLink =
    typeof status?.docs_link === 'string' && status.docs_link.trim()
      ? status.docs_link.trim()
      : undefined

  const handleSetupGuideToggle = () => {
    const nextExpanded = !setupGuideExpanded
    setManualSetupGuideExpanded(nextExpanded)
    saveSetupGuideExpanded(nextExpanded)
    if (!nextExpanded) {
      setupGuideToggleRef.current?.focus()
    }
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Overview')}</SectionPageLayout.Title>
      <SectionPageLayout.TitleAside>
        {setupStatusReady && (
          <Button
            ref={setupGuideToggleRef}
            variant='outline'
            size='sm'
            className='bg-muted/50 text-muted-foreground hover:text-foreground h-7 gap-1.5 rounded-full px-2.5 text-xs font-medium'
            aria-expanded={setupGuideExpanded}
            aria-controls={setupGuideId}
            aria-label={t('Setup guide')}
            onClick={handleSetupGuideToggle}
          >
            <ListChecks className='size-3.5' aria-hidden='true' />
            <span>{t('Setup guide')}</span>
            <span className='font-mono tabular-nums'>
              {completedStepCount}/{TOTAL_SETUP_STEPS}
            </span>
            {setupGuideExpanded ? (
              <ChevronUp className='size-3.5' aria-hidden='true' />
            ) : (
              <ChevronDown className='size-3.5' aria-hidden='true' />
            )}
          </Button>
        )}
      </SectionPageLayout.TitleAside>

      <SectionPageLayout.Content>
        <div className='flex flex-col gap-4'>
          <div id={setupGuideId} hidden={!setupGuideExpanded}>
            {setupGuideExpanded && (
              <SetupGuideCard
                setupGuideId={setupGuideId}
                setupGuideExpanded={setupGuideExpanded}
                onHideGuide={handleSetupGuideToggle}
                remainQuota={remainQuota}
                usedQuota={usedQuota}
                requestCount={requestCount}
                apiKeys={apiKeys}
                models={models}
                primaryBaseUrl={primaryBaseUrl}
                hasConfiguredRoute={configuredApiInfo.length > 0}
                docsLink={docsLink}
              />
            )}
          </div>

          <SummaryCards />

          <CardStaggerContainer
            className={cn(
              'grid grid-cols-1 gap-4',
              showApiInfoPanel && 'xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]'
            )}
          >
            {showApiInfoPanel && (
              <CardStaggerItem className='min-w-0'>
                <ApiInfoPanel />
              </CardStaggerItem>
            )}
            <CardStaggerItem className='min-w-0'>
              <ModelAvailabilityPanel />
            </CardStaggerItem>
          </CardStaggerContainer>
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
