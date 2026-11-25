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
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'

import { BadgeCell, TruncatedCell } from '@/components/data-table'
import { GroupBadge } from '@/components/group-badge'
import { StatusBadge } from '@/components/status-badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useRoutingStrategies } from '@/features/mowan/smart-routing/routing-strategies'
import { StrategyBadge } from '@/features/mowan/smart-routing/strategy-badge'
import type {
  DynamicStrategy,
  RoutingPolicy,
} from '@/features/mowan/smart-routing/types'
import { useMediaQuery } from '@/hooks'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { GroupRatioBadge, type GroupRatio } from './auto-group-visuals'

type ApiKeyGroupCellProps = {
  crossGroupRetry: boolean
  group: string
  routing?: RoutingPolicy | null
  routingRequiresUpdate?: boolean
  ratio?: GroupRatio
  shouldReduceMotion: boolean
  updating?: boolean
  onQuickSelectStrategy?: (strategy: DynamicStrategy | 'custom') => void
  onQuickOpenExclusions?: () => void
}

function getExclusionCount(routing: RoutingPolicy): number {
  if (routing.mode !== 'smart' || routing.strategy === 'custom') return 0
  return (
    (routing.excluded_models?.length ?? 0) +
    (routing.excluded_groups?.length ?? 0) +
    Object.values(routing.excluded_model_groups ?? {}).reduce(
      (sum, groups) => sum + groups.length,
      0
    )
  )
}

export function ApiKeyGroupCell(props: ApiKeyGroupCellProps) {
  const { t, i18n } = useTranslation()
  const isMobile = useMediaQuery('(max-width: 640px)')
  const strategies = useRoutingStrategies()

  if (props.routingRequiresUpdate) {
    return (
      <StatusBadge
        label={t('Routing needs update')}
        variant='warning'
        copyable={false}
      />
    )
  }

  if (props.routing) {
    const routing = props.routing
    const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
    const mode =
      routing.mode === 'fixed' ? t('Fixed group') : t('Smart routing')

    if (routing.mode === 'fixed') {
      const summary = routing.fixed_group || t('Inherited group')
      return (
        <TruncatedCell
          className={isMobile ? 'w-full' : 'max-w-50'}
          tabIndex={0}
          tooltipContent={`${mode} · ${summary}`}
          tooltipClassName='break-all'
        >
          <span className='block font-medium'>{mode}</span>
          <span className='text-muted-foreground block truncate text-xs'>
            {summary}
          </span>
        </TruncatedCell>
      )
    }

    const customModelNames =
      routing.strategy === 'custom' ? Object.keys(routing.models) : []
    const summary =
      routing.strategy === 'custom'
        ? `${t('Custom per model')} · ${t('Models')}: ${formatNumber(customModelNames.length, locale)} · ${customModelNames.join(', ')}`
        : (strategies.find((item) => item.value === routing.strategy)?.label ??
          routing.strategy)
    const exclusionCount = getExclusionCount(routing)

    if (props.onQuickSelectStrategy) {
      return (
        <div className={cn('min-w-0', isMobile ? 'w-full' : 'max-w-52')}>
          <span className='sr-only'>{mode}</span>
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={props.updating}
              aria-label={t('Change routing strategy')}
              className={cn(
                'hover:bg-muted/60 focus-visible:ring-ring inline-flex max-w-full cursor-pointer items-center gap-1 rounded-full pr-1.5 transition-colors outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-60'
              )}
            >
              <StrategyBadge strategy={routing.strategy} size='sm' />
              <ChevronDown
                className='text-muted-foreground size-3.5 shrink-0'
                aria-hidden='true'
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align='start'
              className='w-80 max-w-[calc(100vw-2rem)] rounded-xl p-1.5'
            >
              <DropdownMenuRadioGroup
                value={routing.strategy}
                onValueChange={(next) => {
                  props.onQuickSelectStrategy?.(
                    next as DynamicStrategy | 'custom'
                  )
                }}
              >
                {strategies.map((item, index) => (
                  <Fragment key={item.value}>
                    {index > 0 && <DropdownMenuSeparator className='my-1' />}
                    <DropdownMenuRadioItem
                      value={item.value}
                      className='items-start rounded-lg py-2 pr-8 pl-2.5'
                    >
                      <span className='flex min-w-0 flex-col items-start gap-1'>
                        <StrategyBadge strategy={item.value} size='sm' />
                        <span className='text-muted-foreground text-xs leading-relaxed whitespace-normal'>
                          {item.description}
                        </span>
                      </span>
                    </DropdownMenuRadioItem>
                  </Fragment>
                ))}
              </DropdownMenuRadioGroup>
              {routing.strategy !== 'custom' && props.onQuickOpenExclusions && (
                <>
                  <DropdownMenuSeparator className='my-1' />
                  <DropdownMenuItem
                    className='gap-2 rounded-lg px-2.5 py-2 text-xs font-medium'
                    onSelect={() => props.onQuickOpenExclusions?.()}
                  >
                    <SlidersHorizontal
                      className='size-3.5'
                      aria-hidden='true'
                    />
                    <span className='flex-1 truncate'>
                      {t('Exclusion settings')}
                    </span>
                    {exclusionCount > 0 && (
                      <span className='bg-muted text-muted-foreground rounded-full px-1.5 py-0.5 text-[10px]'>
                        {formatNumber(exclusionCount, locale)}
                      </span>
                    )}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          {routing.strategy === 'custom' && customModelNames.length > 0 && (
            <p
              className='text-muted-foreground mt-0.5 truncate text-[11px]'
              title={summary}
            >
              {t('Models')}: {formatNumber(customModelNames.length, locale)} ·{' '}
              {customModelNames.join(', ')}
            </p>
          )}
          {routing.strategy !== 'custom' && exclusionCount > 0 && (
            <p className='text-muted-foreground mt-0.5 truncate text-[11px]'>
              {t('{{count}} exclusions set', {
                count: formatNumber(exclusionCount, locale),
              })}
            </p>
          )}
        </div>
      )
    }

    return (
      <TruncatedCell
        className={isMobile ? 'w-full' : 'max-w-50'}
        tabIndex={0}
        tooltipContent={`${mode} · ${summary}`}
        tooltipClassName='break-all'
      >
        <span className='sr-only'>{mode}</span>
        <div className='flex min-w-0 flex-col items-start gap-0.5'>
          <StrategyBadge strategy={routing.strategy} size='sm' />
          {routing.strategy === 'custom' && (
            <span className='text-muted-foreground block max-w-full truncate text-xs'>
              {summary}
            </span>
          )}
        </div>
      </TruncatedCell>
    )
  }

  const group = props.group?.trim() || ''
  if (group !== 'auto') {
    const ratio =
      group && typeof props.ratio === 'number' ? props.ratio : undefined
    return (
      <TruncatedCell
        className={isMobile ? 'w-full' : 'max-w-50'}
        tabIndex={0}
        tooltipContent={group || t('Follow user group')}
        tooltipClassName='break-all'
      >
        <GroupBadge
          group={group}
          ratio={ratio}
          ratioLabel={group ? undefined : t('Inherited')}
          type='text'
          className='px-0'
          containerClassName={cn('gap-3', isMobile && 'w-full justify-between')}
        />
      </TruncatedCell>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <BadgeCell
            data-api-key-group-cell='auto'
            tabIndex={0}
            className={cn(
              'ml-0 gap-3 overflow-visible text-xs',
              isMobile ? 'w-full justify-between' : 'max-w-50'
            )}
          />
        }
      >
        <StatusBadge
          label={t('Cross-group')}
          variant='info'
          copyable={false}
          className='px-0'
        />
        <GroupRatioBadge
          ratio={props.ratio}
          isAuto
          shouldReduceMotion={props.shouldReduceMotion}
        />
      </TooltipTrigger>
      <TooltipContent>
        <span className='text-xs'>
          {t(
            'Automatically selects the best available group with circuit breaker mechanism'
          )}
        </span>
      </TooltipContent>
    </Tooltip>
  )
}
