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
import { Link } from '@tanstack/react-router'
import {
  Activity,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  RotateCw,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { IconBadge } from '@/components/ui/icon-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { getPerfMetricsSummary } from '@/features/performance-metrics/api'
import {
  formatLatency,
  getSuccessRateDotClass,
  getSuccessRateTextClass,
} from '@/features/performance-metrics/lib/format'
import type { PerfModelSummary } from '@/features/performance-metrics/types'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'
import { filterByCategory } from '@/features/pricing/lib/filters'
import type { PricingModel } from '@/features/pricing/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { PanelWrapper } from '../ui/panel-wrapper'

type AvailabilityCategory = 'chat' | 'image' | 'video' | 'audio'

const CATEGORY_TABS: Array<{ id: AvailabilityCategory; labelKey: string }> = [
  { id: 'chat', labelKey: 'Chat' },
  { id: 'image', labelKey: 'Image' },
  { id: 'video', labelKey: 'Video' },
  { id: 'audio', labelKey: 'Audio' },
]

const PERFORMANCE_WINDOW_HOURS = 24
const DEGRADED_SUCCESS_RATE_THRESHOLD = 70

interface AvailabilityModelEntry {
  model: PricingModel
  category: AvailabilityCategory
  perf?: PerfModelSummary
  isDegraded: boolean
}

function classifyModelCategory(model: PricingModel): AvailabilityCategory {
  if (
    filterByCategory([model], 'video').length > 0 ||
    model.output_modalities?.includes('video') ||
    model.supported_endpoint_types?.some((ep) => ep.includes('video'))
  ) {
    return 'video'
  }
  if (
    filterByCategory([model], 'image').length > 0 ||
    model.output_modalities?.includes('image') ||
    model.supported_endpoint_types?.some(
      (ep) => ep.includes('image') || ep === 'midjourney'
    )
  ) {
    return 'image'
  }
  if (
    filterByCategory([model], 'audio').length > 0 ||
    model.output_modalities?.includes('audio') ||
    model.supported_endpoint_types?.some(
      (ep) => ep.includes('audio') || ep.includes('suno')
    )
  ) {
    return 'audio'
  }
  return 'chat'
}

function formatSuccessPct(rate?: number): string {
  if (rate == null || !Number.isFinite(rate)) return '—'
  return `${rate.toFixed(1)}%`
}

function ModelAvailabilityRow(props: { entry: AvailabilityModelEntry }) {
  const { t } = useTranslation()
  const model = props.entry.model
  const perf = props.entry.perf
  const iconKey = model.icon || model.vendor_icon
  const iconNode = iconKey ? getLobeIcon(iconKey, 18) : null
  const initial = model.model_name.charAt(0).toUpperCase() || '?'

  const hasRate = perf != null && Number.isFinite(perf.success_rate)
  const hasLatency =
    perf != null &&
    Number.isFinite(perf.avg_latency_ms) &&
    perf.avg_latency_ms > 0

  let dotClass = 'bg-emerald-500'
  if (hasRate) {
    dotClass = getSuccessRateDotClass(perf.success_rate)
  }

  return (
    <Link
      to='/pricing/$modelId'
      params={{ modelId: model.model_name }}
      className='hover:bg-muted/50 focus-visible:ring-ring flex items-center justify-between gap-2.5 rounded-lg px-2 py-2 transition-colors outline-none focus-visible:ring-2'
    >
      <span className='flex min-w-0 flex-1 items-center gap-2'>
        <span
          className={cn('size-1.5 shrink-0 rounded-full', dotClass)}
          aria-hidden='true'
        />
        <span className='bg-muted/70 flex size-5 shrink-0 items-center justify-center rounded-md text-[10px] font-semibold'>
          {iconNode ?? initial}
        </span>
        <span className='truncate text-xs font-medium'>{model.model_name}</span>
      </span>

      <span className='flex shrink-0 items-center gap-2.5 font-mono text-xs tabular-nums'>
        <span
          className={cn(
            'font-medium',
            hasRate
              ? getSuccessRateTextClass(perf.success_rate)
              : 'text-muted-foreground'
          )}
        >
          {formatSuccessPct(perf?.success_rate)}
        </span>
        <span className='text-muted-foreground w-14 text-right'>
          {hasLatency ? formatLatency(perf.avg_latency_ms) : t('N/A')}
        </span>
      </span>
    </Link>
  )
}

export function ModelAvailabilityPanel() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [activeCategory, setActiveCategory] =
    useState<AvailabilityCategory>('chat')
  const [degradedExpanded, setDegradedExpanded] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const pricing = usePricingData(true)

  const perfQuery = useQuery({
    queryKey: ['dashboard', 'overview', 'model-availability-perf'],
    queryFn: async () =>
      requireServerSuccess(
        await getPerfMetricsSummary(PERFORMANCE_WINDOW_HOURS)
      ),
    staleTime: 60 * 1000,
    retry: false,
  })

  const perfByModel = useMemo(() => {
    const map = new Map<string, PerfModelSummary>()
    for (const item of perfQuery.data?.data.models ?? []) {
      map.set(item.model_name, item)
    }
    return map
  }, [perfQuery.data?.data.models])

  const entries = useMemo<AvailabilityModelEntry[]>(() => {
    return pricing.models
      .map((model) => {
        const perf = perfByModel.get(model.model_name)
        const isDegraded =
          perf != null &&
          Number.isFinite(perf.success_rate) &&
          perf.success_rate < DEGRADED_SUCCESS_RATE_THRESHOLD
        return {
          model,
          category: classifyModelCategory(model),
          perf,
          isDegraded,
        }
      })
      .sort((left, right) => {
        const leftHasPerf = left.perf != null ? 1 : 0
        const rightHasPerf = right.perf != null ? 1 : 0
        if (leftHasPerf !== rightHasPerf) return rightHasPerf - leftHasPerf
        const leftRequests = left.perf?.request_count ?? 0
        const rightRequests = right.perf?.request_count ?? 0
        if (leftRequests !== rightRequests) return rightRequests - leftRequests
        const leftRate = left.perf?.success_rate ?? -1
        const rightRate = right.perf?.success_rate ?? -1
        if (leftRate !== rightRate) return rightRate - leftRate
        return left.model.model_name.localeCompare(right.model.model_name)
      })
  }, [perfByModel, pricing.models])

  const countsByCategory = useMemo(() => {
    const counts: Record<AvailabilityCategory, number> = {
      chat: 0,
      image: 0,
      video: 0,
      audio: 0,
    }
    for (const entry of entries) {
      counts[entry.category] += 1
    }
    return counts
  }, [entries])

  const effectiveCategory = useMemo<AvailabilityCategory>(() => {
    if (countsByCategory[activeCategory] > 0) return activeCategory
    const firstNonEmpty = CATEGORY_TABS.find(
      (tab) => countsByCategory[tab.id] > 0
    )
    return firstNonEmpty?.id ?? activeCategory
  }, [activeCategory, countsByCategory])

  const categoryEntries = useMemo(
    () => entries.filter((entry) => entry.category === effectiveCategory),
    [effectiveCategory, entries]
  )

  const healthyCategoryEntries = useMemo(
    () => categoryEntries.filter((entry) => !entry.isDegraded),
    [categoryEntries]
  )

  const degradedCategoryEntries = useMemo(
    () => categoryEntries.filter((entry) => entry.isDegraded),
    [categoryEntries]
  )

  const totalDegradedCount = useMemo(
    () => entries.filter((entry) => entry.isDegraded).length,
    [entries]
  )

  const totalHealthyCount = entries.length - totalDegradedCount
  const overallSuccessRate = perfQuery.data?.data.summary?.success_rate

  const categorySuccessRate = useMemo(() => {
    const withRate = categoryEntries.filter(
      (entry) => entry.perf != null && Number.isFinite(entry.perf.success_rate)
    )
    if (!withRate.length) return undefined
    let weightedSum = 0
    let weightTotal = 0
    for (const entry of withRate) {
      const weight = Math.max(1, entry.perf?.request_count ?? 1)
      weightedSum += (entry.perf?.success_rate ?? 0) * weight
      weightTotal += weight
    }
    return weightTotal > 0 ? weightedSum / weightTotal : undefined
  }, [categoryEntries])

  const handleRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      await Promise.allSettled([pricing.refetch(), perfQuery.refetch()])
    } finally {
      setRefreshing(false)
    }
  }

  const isLoading = pricing.isLoading

  let bodyContent: ReactNode
  if (isLoading) {
    bodyContent = (
      <div className='space-y-3'>
        <Skeleton className='h-14 w-full rounded-xl' />
        <Skeleton className='h-8 w-full rounded-full' />
        <Skeleton className='h-64 w-full rounded-xl' />
      </div>
    )
  } else if (entries.length === 0) {
    bodyContent = (
      <div className='text-muted-foreground flex flex-1 items-center justify-center py-12 text-sm'>
        {t('No models available')}
      </div>
    )
  } else {
    bodyContent = (
      <>
        <div className='space-y-2'>
          <div className='flex items-center gap-2 text-xs font-medium'>
            <span
              className={cn(
                'size-2 rounded-full',
                totalDegradedCount > 0 ? 'bg-warning' : 'bg-emerald-500'
              )}
              aria-hidden='true'
            />
            <span>
              {totalDegradedCount > 0
                ? t('Some models under maintenance')
                : t('All models operational')}
            </span>
          </div>

          <div className='flex flex-wrap items-center gap-x-5 gap-y-1 text-xs'>
            <span className='text-muted-foreground'>
              {t('Available models')}{' '}
              <strong className='text-foreground font-mono tabular-nums'>
                {formatNumber(totalHealthyCount, locale)}
              </strong>
            </span>
            {overallSuccessRate != null &&
              Number.isFinite(overallSuccessRate) && (
                <span className='text-muted-foreground'>
                  {t('Overall success rate')}{' '}
                  <strong className='text-foreground font-mono tabular-nums'>
                    {formatSuccessPct(overallSuccessRate)}
                  </strong>
                </span>
              )}
          </div>
        </div>

        <div
          role='tablist'
          aria-label={t('Model categories')}
          className='flex flex-wrap items-center gap-1.5'
        >
          {CATEGORY_TABS.map((tab) => {
            const count = countsByCategory[tab.id]
            const selected = effectiveCategory === tab.id
            return (
              <button
                key={tab.id}
                type='button'
                role='tab'
                aria-selected={selected}
                disabled={count === 0}
                onClick={() => {
                  setActiveCategory(tab.id)
                  setDegradedExpanded(false)
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors disabled:pointer-events-none disabled:opacity-40',
                  selected
                    ? 'bg-foreground text-background'
                    : 'bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <span>{t(tab.labelKey)}</span>
                <span className='font-mono text-[11px] tabular-nums opacity-80'>
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        <div className='text-muted-foreground text-xs'>
          {categorySuccessRate != null
            ? t('Available {{count}} · Success rate {{rate}}', {
                count: formatNumber(healthyCategoryEntries.length, locale),
                rate: formatSuccessPct(categorySuccessRate),
              })
            : t('Available {{count}}', {
                count: formatNumber(healthyCategoryEntries.length, locale),
              })}
        </div>

        <div className='max-h-[20rem] flex-1 overflow-y-auto pr-1'>
          <div className='space-y-0.5'>
            {healthyCategoryEntries.map((entry) => (
              <ModelAvailabilityRow
                key={entry.model.model_name}
                entry={entry}
              />
            ))}

            {degradedCategoryEntries.length > 0 && (
              <div className='mt-2 border-t pt-2'>
                <button
                  type='button'
                  aria-expanded={degradedExpanded}
                  onClick={() => setDegradedExpanded((prev) => !prev)}
                  className='text-muted-foreground hover:text-foreground flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors'
                >
                  <span className='flex items-center gap-1.5'>
                    {degradedExpanded ? (
                      <ChevronDown className='size-3.5' aria-hidden='true' />
                    ) : (
                      <ChevronRight className='size-3.5' aria-hidden='true' />
                    )}
                    <span>
                      {t('{{count}} more models under maintenance', {
                        count: degradedCategoryEntries.length,
                      })}
                    </span>
                  </span>
                </button>

                {degradedExpanded && (
                  <div className='mt-1 space-y-0.5'>
                    {degradedCategoryEntries.map((entry) => (
                      <ModelAvailabilityRow
                        key={entry.model.model_name}
                        entry={entry}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className='border-t pt-3 text-center'>
          <Link
            to='/pricing'
            className='text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs font-medium transition-colors'
          >
            <span>{t('View all models')}</span>
            <ArrowRight className='size-3.5' aria-hidden='true' />
          </Link>
        </div>
      </>
    )
  }

  return (
    <PanelWrapper
      title={
        <span className='flex items-center gap-2'>
          <IconBadge tone='success' size='sm'>
            <Activity />
          </IconBadge>
          {t('Model Availability')}
        </span>
      }
      description={t('How many models are available and how well they perform')}
      headerActions={
        <Button
          variant='ghost'
          size='sm'
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          className='size-7 rounded-full p-0'
          aria-label={t('Refresh')}
        >
          <RotateCw
            className={cn('size-3.5', refreshing && 'animate-spin')}
            aria-hidden='true'
          />
        </Button>
      }
      className='flex h-full flex-col'
      contentClassName='flex flex-1 flex-col gap-3 p-4 sm:p-5'
    >
      {bodyContent}
    </PanelWrapper>
  )
}
