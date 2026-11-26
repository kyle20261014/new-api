import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import type { ModelCategory, RoutingModel } from './types'

export function CandidateFilters(props: {
  search: string
  category: ModelCategory
  model: string
  models: RoutingModel[]
  excludedCounts?: Record<string, number>
  excludedModels?: string[]
  onSearch: (value: string) => void
  onCategory: (value: ModelCategory) => void
  onModel: (value: string) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const categories = [
    { value: 'all' as const, label: t('All') },
    { value: 'text' as const, label: t('Text') },
    { value: 'image' as const, label: t('Image') },
    { value: 'video' as const, label: t('Video') },
    { value: 'audio' as const, label: t('Audio') },
  ]
  return (
    <div className='shrink-0 space-y-2 border-b px-5 py-2.5'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div
          role='group'
          aria-label={t('Model category')}
          className='flex flex-wrap items-center gap-1'
        >
          {categories.map((item) => (
            <Button
              key={item.value}
              type='button'
              size='sm'
              variant='ghost'
              aria-pressed={props.category === item.value}
              className={cn(
                'h-7 rounded-full px-2.5 text-xs font-medium',
                props.category === item.value
                  ? 'bg-sky-500/12 text-sky-700 hover:bg-sky-500/18 dark:text-sky-300'
                  : 'text-muted-foreground hover:text-foreground'
              )}
              onClick={() => props.onCategory(item.value)}
            >
              {item.label}
            </Button>
          ))}
        </div>
        <div className='relative w-full sm:w-56'>
          <Search
            className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2'
            aria-hidden='true'
          />
          <Input
            aria-label={t('Search model name')}
            placeholder={t('Search model name')}
            value={props.search}
            maxLength={128}
            className='h-8 w-full rounded-full pl-8 text-xs'
            onChange={(event) => props.onSearch(event.target.value)}
          />
        </div>
      </div>
      <div
        className='flex max-h-22 flex-wrap gap-1.5 overflow-y-auto py-0.5'
        role='group'
        aria-label={t('Models')}
      >
        <Button
          type='button'
          size='sm'
          variant='outline'
          className={cn(
            'h-7 rounded-full px-2.5 text-xs font-medium',
            !props.model &&
              'border-sky-500/70 bg-sky-500/10 text-sky-700 ring-1 ring-sky-500/20 hover:bg-sky-500/15 dark:text-sky-300'
          )}
          aria-pressed={!props.model}
          onClick={() => props.onModel('')}
        >
          {t('All models')}
        </Button>
        {props.models.map((item) => {
          const isSelected = props.model === item.model
          const isModelExcluded = props.excludedModels?.includes(item.model)
          const excludedCount = props.excludedCounts?.[item.model] ?? 0
          let excludedBadgeLabel: string | null = null
          if (isModelExcluded) {
            excludedBadgeLabel = t('Excluded')
          } else if (excludedCount > 0) {
            excludedBadgeLabel = t('Excluded {{count}}', {
              count: formatNumber(excludedCount, locale),
            })
          }
          return (
            <Button
              key={item.model}
              type='button'
              size='sm'
              variant='outline'
              className={cn(
                'h-7 max-w-full gap-1.5 rounded-full px-2.5 text-xs font-normal',
                isSelected &&
                  'border-sky-500/70 bg-sky-500/10 font-medium text-sky-700 ring-1 ring-sky-500/20 hover:bg-sky-500/15 dark:text-sky-300'
              )}
              aria-pressed={isSelected}
              onClick={() => props.onModel(item.model)}
            >
              <span aria-hidden='true' className='shrink-0'>
                {getLobeIcon(item.icon ?? '', 14)}
              </span>
              <span className='min-w-0 truncate' title={item.model}>
                {item.display_name || item.model}
              </span>
              {excludedBadgeLabel && (
                <span className='bg-destructive/12 text-destructive shrink-0 rounded-full px-1.5 py-0.5 text-[10px] leading-none font-medium'>
                  {excludedBadgeLabel}
                </span>
              )}
            </Button>
          )
        })}
      </div>
    </div>
  )
}

export function CandidatePagination(props: {
  page: number
  hasNext: boolean
  fetching: boolean
  onPage: (page: number) => void
}) {
  const { t } = useTranslation()
  if (props.page === 1 && !props.hasNext) return null
  return (
    <div className='flex items-center justify-between gap-3 border-t pt-3'>
      <Button
        type='button'
        size='sm'
        variant='outline'
        className='rounded-full'
        disabled={props.page === 1 || props.fetching}
        onClick={() => props.onPage(props.page - 1)}
      >
        {t('Previous')}
      </Button>
      <Button
        type='button'
        size='sm'
        variant='outline'
        className='rounded-full'
        disabled={!props.hasNext || props.fetching}
        onClick={() => props.onPage(props.page + 1)}
      >
        {t('Next page')}
      </Button>
    </div>
  )
}
