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
import { HugeiconsIcon } from '@hugeicons/react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'
import { flexRender, type Table as TanstackTable } from '@tanstack/react-table'
import { Database, Globe } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { CopyButton } from '@/components/copy-button'
import {
  DISABLED_ROW_DESKTOP,
  DISABLED_ROW_MOBILE,
  DataTablePage,
  DataTableToolbar,
  useDebouncedColumnFilter,
  useDataTable,
} from '@/components/data-table'
import { StatusBadge } from '@/components/status-badge'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { CustomRoutingDialog } from '@/features/mowan/smart-routing/custom-routing-dialog'
import { DynamicExclusionsDialog } from '@/features/mowan/smart-routing/dynamic-exclusions-dialog'
import { normalizeRouting } from '@/features/mowan/smart-routing/policy'
import { useRoutingStrategies } from '@/features/mowan/smart-routing/routing-strategies'
import type {
  CustomRouting,
  DynamicRouting,
  DynamicStrategy,
  RoutingPolicy,
} from '@/features/mowan/smart-routing/types'
import { useTableUrlState } from '@/hooks/use-table-url-state'
import { toIntlLocale } from '@/i18n/languages'
import { getUserGroups } from '@/lib/api'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import {
  createServerError,
  requireServerSuccess,
} from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import { getApiKeys, searchApiKeys, updateApiKeyRouting } from '../api'
import {
  API_KEY_STATUS,
  API_KEY_STATUS_OPTIONS,
  API_KEY_STATUSES,
  ERROR_MESSAGES,
  SUCCESS_MESSAGES,
} from '../constants'
import { useResolvedApiAddresses } from '../lib/use-resolved-api-addresses'
import type { ApiKey } from '../types'
import { ApiKeyQuotaCell } from './api-key-quota-cell'
import { ApiKeyActivityCell } from './api-key-timestamp-cell'
import {
  ApiKeyCell,
  ModelLimitsCell,
  IpRestrictionsCell,
} from './api-keys-cells'
import { useApiKeysColumns } from './api-keys-columns'
import { useApiKeys } from './api-keys-provider'
import { DataTableBulkActions } from './data-table-bulk-actions'
import { DataTableRowActions } from './data-table-row-actions'

const route = getRouteApi('/_authenticated/keys/')
const API_KEYS_COLUMN_VISIBILITY_STORAGE_KEY = 'api-keys:column-visibility'
const API_KEYS_MOBILE_SKELETON_IDS = Array.from(
  { length: 5 },
  (_, index) => `api-key-mobile-skeleton-${index + 1}`
)

function isDisabledApiKeyRow(apiKey: ApiKey) {
  return apiKey.status !== API_KEY_STATUS.ENABLED
}

function ApiKeysMobileSkeleton() {
  return (
    <div className='min-w-0 space-y-3'>
      {API_KEYS_MOBILE_SKELETON_IDS.map((id) => (
        <div
          key={id}
          className='border-border/60 bg-card space-y-2 rounded-xl border p-3.5'
        >
          <div className='flex items-center justify-between'>
            <Skeleton className='h-4 w-32' />
            <Skeleton className='h-5 w-16 rounded-md' />
          </div>
          <div className='flex items-center justify-between gap-3'>
            <Skeleton className='h-7 w-44' />
            <Skeleton className='h-8 w-16' />
          </div>
          <Skeleton className='h-3 w-28' />
        </div>
      ))}
    </div>
  )
}

function ApiKeysMobileList({
  table,
  isLoading,
  now,
}: {
  table: TanstackTable<ApiKey>
  isLoading: boolean
  now: number
}) {
  const { t } = useTranslation()
  const rows = table.getRowModel().rows

  if (isLoading) return <ApiKeysMobileSkeleton />

  if (!rows.length) {
    return (
      <div className='rounded-lg border p-8'>
        <Empty className='border-none p-0'>
          <EmptyHeader>
            <EmptyMedia variant='icon'>
              <Database className='size-6' />
            </EmptyMedia>
            <EmptyTitle>{t('No API Keys Found')}</EmptyTitle>
            <EmptyDescription>
              {t(
                'No API keys available. Create your first API key to get started.'
              )}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    )
  }

  return (
    <div className='min-w-0 space-y-3'>
      {rows.map((row) => {
        const apiKey = row.original
        const statusConfig = API_KEY_STATUSES[apiKey.status]
        const groupCell = row
          .getAllCells()
          .find((cell) => cell.column.id === 'group')
        const expiryCell = row
          .getAllCells()
          .find((cell) => cell.column.id === 'expired_time')

        return (
          <div
            key={row.id}
            className={cn(
              'border-border/60 bg-card min-w-0 space-y-2 rounded-xl border p-3.5 text-xs leading-4',
              isDisabledApiKeyRow(apiKey) && DISABLED_ROW_MOBILE
            )}
          >
            <div className='flex items-start justify-between gap-3'>
              <div className='min-w-0'>
                <div className='text-sm leading-5 font-semibold break-words'>
                  {apiKey.name}
                </div>
              </div>
              {statusConfig && (
                <StatusBadge
                  label={t(statusConfig.label)}
                  variant={statusConfig.variant}
                  copyable={false}
                  className='shrink-0 px-0 text-xs font-normal'
                />
              )}
            </div>

            <div className='flex min-w-0 items-center justify-between gap-2'>
              <div className='min-w-0 flex-1 [&_button:first-child]:max-w-full [&_button:first-child]:truncate [&_button:first-child]:px-0'>
                <ApiKeyCell apiKey={apiKey} />
              </div>
              <DataTableRowActions row={row} />
            </div>

            <div className='min-w-0 space-y-3 py-1'>
              <div className='min-w-0'>
                {groupCell &&
                  flexRender(
                    groupCell.column.columnDef.cell,
                    groupCell.getContext()
                  )}
              </div>
              <ApiKeyQuotaCell apiKey={apiKey} now={now} variant='card' />
            </div>

            <div className='flex flex-wrap items-center gap-x-5 gap-y-1'>
              <ModelLimitsCell apiKey={apiKey} detailsTrigger='click' />
              <IpRestrictionsCell apiKey={apiKey} detailsTrigger='click' />
            </div>

            <div className='grid grid-cols-3 items-start gap-3 border-t pt-2'>
              <div className='col-span-2 min-w-0'>
                <ApiKeyActivityCell
                  apiKey={apiKey}
                  now={now}
                  layout='columns'
                />
              </div>
              <div className='min-w-0 space-y-1 [&_[data-slot=status-badge]]:text-xs [&_[data-slot=status-badge]]:font-normal'>
                <div className='text-muted-foreground'>{t('Expires')}</div>
                {expiryCell &&
                  flexRender(
                    expiryCell.column.columnDef.cell,
                    expiryCell.getContext()
                  )}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

type StrategyFilter =
  | 'all'
  | 'custom'
  | 'balanced'
  | 'price'
  | 'speed'
  | 'success'
  | 'fixed'

function classifyKeyStrategy(apiKey: ApiKey): Exclude<StrategyFilter, 'all'> {
  if (apiKey.routing?.mode === 'smart') return apiKey.routing.strategy
  return 'fixed'
}

export function ApiKeysTable() {
  const { t, i18n } = useTranslation()
  const { refreshTrigger, triggerRefresh } = useApiKeys()
  const [now, setNow] = useState(() => Date.now())
  const [strategyFilter, setStrategyFilter] = useState<StrategyFilter>('all')
  const [customTarget, setCustomTarget] = useState<ApiKey | null>(null)
  const [exclusionTarget, setExclusionTarget] = useState<ApiKey | null>(null)
  const [updatingRoutingId, setUpdatingRoutingId] = useState<number | null>(
    null
  )
  const strategies = useRoutingStrategies()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const { addresses } = useResolvedApiAddresses()

  const { data: userGroups } = useQuery({
    queryKey: ['user-groups'],
    queryFn: async () => requireServerSuccess(await getUserGroups()),
    staleTime: 0,
    select: (res) =>
      res.success && res.data
        ? Object.keys(res.data).filter(
            (name) => name !== 'auto' && name !== 'all'
          )
        : [],
  })

  const routingMutation = useMutation({
    mutationFn: async (input: { apiKey: ApiKey; routing: RoutingPolicy }) => {
      setUpdatingRoutingId(input.apiKey.id)
      const result = await updateApiKeyRouting(
        input.apiKey.id,
        normalizeRouting(input.routing),
        input.apiKey.routing_version ?? 0
      )
      return requireServerSuccess(result)
    },
    onSuccess: () => {
      toast.success(t(SUCCESS_MESSAGES.API_KEY_UPDATED))
      triggerRefresh()
    },
    onError: (error) => {
      handleServerError(error)
      triggerRefresh()
    },
    onSettled: () => {
      setUpdatingRoutingId(null)
    },
    meta: { errorToast: false },
  })

  const handleQuickSelectStrategy = useCallback(
    (apiKey: ApiKey, nextStrategy: DynamicStrategy | 'custom') => {
      if (nextStrategy === 'custom') {
        setCustomTarget(apiKey)
        return
      }
      if (
        apiKey.routing?.mode === 'smart' &&
        apiKey.routing.strategy === nextStrategy
      ) {
        return
      }
      const nextPolicy: DynamicRouting =
        apiKey.routing?.mode === 'smart' && apiKey.routing.strategy !== 'custom'
          ? { ...apiKey.routing, strategy: nextStrategy }
          : { schema_version: 1, mode: 'smart', strategy: nextStrategy }
      routingMutation.mutate({ apiKey, routing: nextPolicy })
    },
    [routingMutation]
  )

  const handleQuickOpenExclusions = useCallback((apiKey: ApiKey) => {
    setExclusionTarget(apiKey)
  }, [])

  const columns = useApiKeysColumns(now, {
    updatingRoutingId,
    onQuickSelectStrategy: handleQuickSelectStrategy,
    onQuickOpenExclusions: handleQuickOpenExclusions,
  })

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNow(Date.now())
    }, 30_000)

    return () => window.clearInterval(intervalId)
  }, [])

  const {
    globalFilter,
    onGlobalFilterChange,
    columnFilters,
    onColumnFiltersChange,
    pagination,
    onPaginationChange,
    ensurePageInRange,
  } = useTableUrlState({
    search: route.useSearch(),
    navigate: route.useNavigate(),
    pagination: { defaultPage: 1, defaultPageSize: 20 },
    globalFilter: { enabled: true, key: 'filter' },
    columnFilters: [
      { columnId: 'status', searchKey: 'status', type: 'array' },
      { columnId: '_tokenSearch', searchKey: 'token', type: 'string' },
    ],
  })

  const {
    value: tokenFilter,
    inputValue: tokenFilterInput,
    setInputValue: setTokenFilterInput,
  } = useDebouncedColumnFilter({
    columnFilters,
    columnId: '_tokenSearch',
    onColumnFiltersChange,
  })
  const shouldSearch = Boolean(globalFilter?.trim() || tokenFilter.trim())

  // Fetch data with React Query
  // eslint-disable-next-line @tanstack/query/exhaustive-deps
  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      'keys',
      pagination.pageIndex + 1,
      pagination.pageSize,
      globalFilter,
      tokenFilter,
      refreshTrigger,
    ],
    queryFn: async () => {
      const result = shouldSearch
        ? await searchApiKeys({
            keyword: globalFilter,
            token: tokenFilter,
            p: pagination.pageIndex + 1,
            size: pagination.pageSize,
          })
        : await getApiKeys({
            p: pagination.pageIndex + 1,
            size: pagination.pageSize,
          })

      if (!result.success) {
        throw createServerError(
          result,
          t(
            shouldSearch
              ? ERROR_MESSAGES.SEARCH_FAILED
              : ERROR_MESSAGES.LOAD_FAILED
          )
        )
      }

      return {
        items: result.data?.items || [],
        total: result.data?.total || 0,
      }
    },
    placeholderData: (previousData) => previousData,
  })

  const apiKeys = useMemo(() => data?.items || [], [data?.items])

  const strategyCounts = useMemo(() => {
    const counts: Record<StrategyFilter, number> = {
      all: apiKeys.length,
      custom: 0,
      balanced: 0,
      price: 0,
      speed: 0,
      success: 0,
      fixed: 0,
    }
    for (const item of apiKeys) {
      counts[classifyKeyStrategy(item)] += 1
    }
    return counts
  }, [apiKeys])

  const filteredApiKeys = useMemo(
    () =>
      strategyFilter === 'all'
        ? apiKeys
        : apiKeys.filter(
            (item) => classifyKeyStrategy(item) === strategyFilter
          ),
    [apiKeys, strategyFilter]
  )

  const { table } = useDataTable({
    data: filteredApiKeys,
    columns,
    enableRowSelection: true,
    columnFilters,
    columnVisibilityStorageKey: API_KEYS_COLUMN_VISIBILITY_STORAGE_KEY,
    globalFilter,
    pagination,
    globalFilterFn: () => true,
    onPaginationChange,
    onGlobalFilterChange,
    onColumnFiltersChange,
    manualPagination: true,
    totalCount: data?.total || 0,
    ensurePageInRange,
  })

  const columnVisibility = table.getState().columnVisibility
  useEffect(() => {
    // Restore the dates hidden by the previous default when adopting the combined time column.
    if (
      columnVisibility.activity_time === undefined &&
      columnVisibility.created_time === false &&
      columnVisibility.accessed_time === false &&
      columnVisibility.expired_time === false
    ) {
      table.setColumnVisibility((previous) => ({
        ...previous,
        activity_time: true,
        expired_time: true,
      }))
    }
  }, [columnVisibility, table])

  const strategyTabs: Array<{
    value: StrategyFilter
    label: string
    icon?: (typeof strategies)[number]['icon']
  }> = [
    { value: 'all', label: t('All strategies') },
    ...strategies.map((item) => ({
      value: item.value as StrategyFilter,
      label: item.label,
      icon: item.icon,
    })),
    ...(strategyCounts.fixed > 0 || strategyFilter === 'fixed'
      ? [{ value: 'fixed' as const, label: t('Fixed group') }]
      : []),
  ]

  const statusFilterValue =
    (table.getColumn('status')?.getFilterValue() as string[] | undefined) ?? []
  const activeStatusValue =
    statusFilterValue.length === 1 ? statusFilterValue[0] : 'all'
  const expiredCount = apiKeys.filter(
    (item) => item.status === API_KEY_STATUS.EXPIRED
  ).length
  const statusTabs = [
    { value: 'all', label: t('All'), count: apiKeys.length },
    ...API_KEY_STATUS_OPTIONS.filter(
      (opt) =>
        opt.value !== String(API_KEY_STATUS.EXPIRED) ||
        expiredCount > 0 ||
        activeStatusValue === opt.value
    ).map((opt) => ({
      value: opt.value,
      label: t(opt.label),
      count: apiKeys.filter((item) => String(item.status) === opt.value).length,
    })),
  ]

  const customInitialValue: CustomRouting =
    customTarget?.routing?.mode === 'smart' &&
    customTarget.routing.strategy === 'custom'
      ? customTarget.routing
      : {
          schema_version: 1,
          mode: 'smart',
          strategy: 'custom',
          models: {},
        }

  const exclusionInitialValue: DynamicRouting | null =
    exclusionTarget?.routing?.mode === 'smart' &&
    exclusionTarget.routing.strategy !== 'custom'
      ? exclusionTarget.routing
      : null

  return (
    <>
      <DataTablePage
        table={table}
        columns={columns}
        isLoading={isLoading}
        isFetching={isFetching}
        emptyTitle={t('No API Keys Found')}
        emptyDescription={t(
          'No API keys available. Create your first API key to get started.'
        )}
        skeletonKeyPrefix='api-keys-skeleton'
        applyHeaderSize
        toolbar={
          <div className='space-y-2.5'>
            <div className='bg-muted/20 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs'>
              <div className='flex min-w-0 flex-wrap items-center gap-2'>
                <span className='inline-flex items-center gap-1.5 font-medium'>
                  <Globe className='size-3.5 text-sky-500' aria-hidden='true' />
                  {t('API Addresses')}
                </span>
                {addresses.slice(0, 2).map((address) => (
                  <span
                    key={address.url}
                    className='bg-background inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-0.5'
                  >
                    {address.route && (
                      <span className='bg-muted text-muted-foreground shrink-0 rounded px-1 py-0.5 text-[10px] leading-none font-medium'>
                        {address.route}
                      </span>
                    )}
                    <code className='max-w-[260px] truncate text-xs select-all'>
                      {address.url}
                    </code>
                    <CopyButton
                      value={address.url}
                      size='icon'
                      tooltip={t('Copy API URL')}
                      aria-label={`${t('Copy API URL')}: ${address.url}`}
                      className='size-5'
                    />
                  </span>
                ))}
              </div>
              <span className='text-muted-foreground hidden text-[11px] xl:inline'>
                {t(
                  'Use any listed address; switch to a backup URL if the primary one is unreachable.'
                )}
              </span>
            </div>
            <DataTableToolbar
              table={table}
              searchPlaceholder={t('Filter by name...')}
              searchDebounceMs={500}
              additionalSearch={
                <div className='flex flex-wrap items-center gap-2'>
                  <Input
                    placeholder={t('Filter by API key...')}
                    aria-label={t('Filter by API key...')}
                    value={tokenFilterInput}
                    onChange={(e) => setTokenFilterInput(e.target.value)}
                    className='w-full sm:w-36 lg:w-44'
                  />
                  <div
                    role='group'
                    aria-label={t('Status')}
                    className='bg-muted/35 inline-flex flex-wrap items-center gap-0.5 rounded-full border p-0.5'
                  >
                    {statusTabs.map((tab) => {
                      const isActive = activeStatusValue === tab.value
                      return (
                        <button
                          key={tab.value}
                          type='button'
                          aria-pressed={isActive}
                          onClick={() =>
                            table
                              .getColumn('status')
                              ?.setFilterValue(
                                tab.value === 'all' ? undefined : [tab.value]
                              )
                          }
                          className={cn(
                            'inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition-colors',
                            isActive
                              ? 'bg-background text-foreground shadow-2xs'
                              : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          <span>{tab.label}</span>
                          <span
                            className={cn(
                              'rounded-full px-1 text-[11px] tabular-nums',
                              isActive
                                ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                                : 'text-muted-foreground/80'
                            )}
                          >
                            {formatNumber(tab.count, locale)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              }
            />
            <div
              role='tablist'
              aria-label={t('Filter by routing strategy')}
              className='bg-muted/35 inline-flex max-w-full flex-wrap items-center gap-1 rounded-full border p-1'
            >
              {strategyTabs.map((tab) => {
                const isActive = strategyFilter === tab.value
                return (
                  <button
                    key={tab.value}
                    type='button'
                    role='tab'
                    aria-selected={isActive}
                    onClick={() => setStrategyFilter(tab.value)}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
                      isActive
                        ? 'bg-background text-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {tab.icon && (
                      <HugeiconsIcon
                        icon={tab.icon}
                        size={13}
                        aria-hidden='true'
                      />
                    )}
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.25 text-[11px] tabular-nums',
                        isActive
                          ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                          : 'text-muted-foreground/80'
                      )}
                    >
                      {formatNumber(strategyCounts[tab.value], locale)}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        }
        mobile={
          <ApiKeysMobileList table={table} isLoading={isLoading} now={now} />
        }
        getRowClassName={(row) =>
          isDisabledApiKeyRow(row.original) ? DISABLED_ROW_DESKTOP : undefined
        }
        bulkActions={<DataTableBulkActions table={table} />}
      />
      {customTarget && (
        <CustomRoutingDialog
          tokenId={customTarget.id}
          value={customInitialValue}
          onClose={() => setCustomTarget(null)}
          onSave={(policy) => {
            const target = customTarget
            setCustomTarget(null)
            routingMutation.mutate({ apiKey: target, routing: policy })
          }}
        />
      )}
      {exclusionTarget && exclusionInitialValue && (
        <DynamicExclusionsDialog
          tokenId={exclusionTarget.id}
          groups={userGroups}
          value={exclusionInitialValue}
          onClose={() => setExclusionTarget(null)}
          onSave={(policy) => {
            const target = exclusionTarget
            setExclusionTarget(null)
            routingMutation.mutate({ apiKey: target, routing: policy })
          }}
        />
      )}
    </>
  )
}
