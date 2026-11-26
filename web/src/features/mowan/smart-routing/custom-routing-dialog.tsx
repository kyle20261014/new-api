import { CheckListIcon, Key01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useQuery } from '@tanstack/react-query'
import { Info, Search, SlidersHorizontalIcon, X, Zap } from 'lucide-react'
import { Reorder } from 'motion/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AutoGroupOrderItem } from '@/components/auto-group-order-item'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import {
  getRoutingCandidates,
  getRoutingModels,
  getSelectedRoutingCandidates,
} from './api'
import { CandidateCard } from './candidate-card'
import { CandidatePagination } from './candidate-filters'
import { moveGroup, routingIsValid, setModelGroups } from './policy'
import { RoutingSelect } from './routing-select'
import { useRoutingStrategies } from './routing-strategies'
import type {
  CustomRouting,
  ModelCategory,
  ModelRouting,
  RoutingHealth,
} from './types'

const CATEGORY_DOT: Record<Exclude<ModelCategory, 'all'>, string> = {
  text: 'bg-sky-500',
  image: 'bg-violet-500',
  video: 'bg-cyan-500',
  audio: 'bg-amber-500',
}

const HEALTH_PILL_STYLE: Record<RoutingHealth, { pill: string; dot: string }> =
  {
    normal: {
      pill: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
      dot: 'bg-emerald-500',
    },
    congested: {
      pill: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
      dot: 'bg-amber-500',
    },
    soft_offline: {
      pill: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
      dot: 'bg-rose-500',
    },
    degraded: {
      pill: 'bg-orange-500/12 text-orange-700 dark:text-orange-300',
      dot: 'bg-orange-500',
    },
    unknown: {
      pill: 'bg-muted text-muted-foreground',
      dot: 'bg-muted-foreground/60',
    },
  }

export function CustomRoutingDialog(props: {
  value: CustomRouting
  onSave: (value: CustomRouting) => void
  onClose: () => void
  tokenId?: number
  keyConfiguration?: boolean
  keyName?: string
}) {
  const { t, i18n } = useTranslation()
  const [draft, setDraft] = useState(props.value)
  const [step, setStep] = useState(1)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<ModelCategory>('all')
  const [model, setModel] = useState(Object.keys(props.value.models)[0] ?? '')
  const [health, setHealth] = useState<RoutingHealth | 'all'>('all')
  const [page, setPage] = useState(1)
  const strategy = Object.values(draft.models)[0]?.strategy ?? 'balanced'
  const selectedModels = Object.keys(draft.models).sort()
  const modelQuery = useQuery({
    queryKey: ['routing-models', props.tokenId],
    queryFn: ({ signal }) => getRoutingModels(props.tokenId, signal),
    staleTime: 30_000,
  })
  const models = (modelQuery.data ?? []).filter(
    (item) =>
      (category === 'all' || item.category === category) &&
      (!search ||
        `${item.model} ${item.display_name}`
          .toLowerCase()
          .includes(search.trim().toLowerCase()))
  )
  const active = models.find((item) => item.model === model) ?? models[0]
  const activeModel = active?.model ?? ''
  const selectedQuery = useQuery({
    queryKey: ['routing-selected-candidates', props.tokenId, selectedModels],
    queryFn: ({ signal }) =>
      getSelectedRoutingCandidates(selectedModels, signal, props.tokenId),
    enabled: selectedModels.length > 0,
    staleTime: 30_000,
  })
  const query = useQuery({
    queryKey: ['routing-candidates', props.tokenId, activeModel, page],
    queryFn: ({ signal }) =>
      getRoutingCandidates(
        {
          model: activeModel,
          p: page,
          page_size: 100,
          token_id: props.tokenId,
        },
        signal
      ),
    enabled: step === 1 && !!activeModel,
  })
  const items = (query.data?.items ?? []).filter(
    (item) =>
      item.model === activeModel && (health === 'all' || item.health === health)
  )
  const selected = draft.models[activeModel]?.groups ?? []
  const invalidSelected =
    !!selectedQuery.data && !routingIsValid(draft, selectedQuery.data)
  const valid =
    routingIsValid(draft) &&
    !invalidSelected &&
    !selectedQuery.isPending &&
    !selectedQuery.isError
  const strategies = [
    ...useRoutingStrategies().filter((item) => item.value !== 'custom'),
    {
      value: 'manual',
      label: t('Manual order'),
      shortTag: t('Fallback in order'),
      icon: CheckListIcon,
      color: 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
      description: t(
        'Tries groups from top to bottom, skipping unavailable ones. Drag or use the up and down buttons to reorder.'
      ),
    },
  ]
  const schedulingOrder = ['balanced', 'success', 'speed', 'price', 'manual']
  strategies.sort(
    (left, right) =>
      schedulingOrder.indexOf(left.value) - schedulingOrder.indexOf(right.value)
  )
  const number = (value: number) =>
    formatNumber(value, toIntlLocale(i18n.resolvedLanguage || i18n.language))
  const selectedCount = Object.values(draft.models).reduce(
    (sum, config) => sum + config.groups.length,
    0
  )
  const categories: Array<{ value: ModelCategory; label: string }> = [
    { value: 'all', label: t('All') },
    { value: 'text', label: t('Text') },
    { value: 'image', label: t('Image') },
    { value: 'video', label: t('Video') },
    { value: 'audio', label: t('Audio') },
  ]
  const updateModel = (name: string, config: ModelRouting) =>
    setDraft((value) => ({
      ...value,
      models: { ...value.models, [name]: config },
    }))
  const changeGroups = (name: string, groups: string[]) =>
    setDraft((value) => setModelGroups(value, name, groups))
  const changeStrategy = (nextStrategy: ModelRouting['strategy']) =>
    setDraft((value) => ({
      ...value,
      models: Object.fromEntries(
        Object.entries(value.models).map(([name, config]) => [
          name,
          { ...config, strategy: nextStrategy },
        ])
      ),
    }))
  const preference = (
    name: string,
    group: string,
    config: ModelRouting,
    compact = false
  ) => (
    <Switch
      checked={config.try_soft_offline_groups.includes(group)}
      aria-label={t('Try {{model}} / {{group}} while temporarily offline', {
        model: name,
        group,
      })}
      className={compact ? 'scale-75' : 'scale-90'}
      onCheckedChange={(checked) =>
        updateModel(name, {
          ...config,
          try_soft_offline_groups: checked
            ? [...config.try_soft_offline_groups, group]
            : config.try_soft_offline_groups.filter((value) => value !== group),
        })
      }
    />
  )
  const unavailable = (name: string, group: string) =>
    selectedQuery.isSuccess &&
    !selectedQuery.data.some(
      (item) => item.model === name && item.group === group && item.available
    )
  const healthState = (name: string, group: string): RoutingHealth =>
    selectedQuery.data?.find(
      (item) => item.model === name && item.group === group
    )?.health ?? 'unknown'
  const healthLabel = (name: string, group: string) => {
    const state = healthState(name, group)
    if (state === 'normal') return t('Healthy')
    if (state === 'soft_offline') return t('Temporarily offline')
    if (state === 'congested') return t('Congested')
    if (state === 'degraded') return t('Degraded')
    return t('Unknown')
  }
  const renderHealthBadge = (name: string, group: string) => {
    const state = healthState(name, group)
    const style = HEALTH_PILL_STYLE[state]
    return (
      <span
        className={cn(
          'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
          style.pill
        )}
      >
        <span
          className={cn('size-1.5 rounded-full', style.dot)}
          aria-hidden='true'
        />
        {healthLabel(name, group)}
      </span>
    )
  }
  const clearFilters = () => {
    setSearch('')
    setCategory('all')
    setHealth('all')
    setPage(1)
  }
  const icon = (name: string) =>
    getLobeIcon(
      modelQuery.data?.find((item) => item.model === name)?.icon ?? '',
      20
    )
  const displayName = (name: string) =>
    modelQuery.data?.find((item) => item.model === name)?.display_name || name
  const stepOneTitle = props.keyName
    ? t('Custom model groups · {{name}}', { name: props.keyName })
    : t('Custom model groups')

  return (
    <TooltipProvider>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) props.onClose()
        }}
        title={
          <span className='relative block pl-11'>
            <span
              className='absolute top-0 left-0 flex size-9 items-center justify-center rounded-full bg-sky-500/12 text-sky-600 dark:text-sky-400'
              aria-hidden='true'
            >
              {step === 1 ? (
                <HugeiconsIcon icon={Key01Icon} size={17} />
              ) : (
                <SlidersHorizontalIcon className='size-4' />
              )}
            </span>
            {step === 1 ? stepOneTitle : t('Scheduling configuration')}
          </span>
        }
        description={
          <span className='block pl-11'>
            {step === 1
              ? t('Step 1: Choose models and groups')
              : t(
                  'Selected {{groups}} groups ({{models}} models). Choose how calls select among them.',
                  {
                    models: number(selectedModels.length),
                    groups: number(selectedCount),
                  }
                )}
          </span>
        }
        contentClassName={cn(
          'gap-0 overflow-hidden rounded-2xl p-0 sm:p-0 [&>div:nth-child(2)]:mx-0 [&>div:nth-child(2)]:flex-1 [&>div:nth-child(2)]:overflow-hidden',
          step === 1
            ? 'h-[min(780px,calc(100dvh-2rem))] sm:max-w-[min(1280px,calc(100vw-2rem))]'
            : 'h-[min(620px,calc(100dvh-2rem))] sm:max-w-[660px]'
        )}
        headerClassName='border-b px-5 py-3 pr-14'
        contentHeight='100%'
        bodyClassName='h-full px-0 py-0'
        footerClassName='mx-0 mb-0 flex-row flex-wrap items-center gap-2 border-t px-5 py-2.5 sm:mx-0 sm:mb-0 sm:px-5 sm:py-2.5'
        footer={
          <>
            {step === 1 && (
              <>
                <p
                  role='status'
                  className='text-muted-foreground mr-auto text-xs'
                >
                  {selectedCount === 0
                    ? t('Choose at least one model and its groups.')
                    : t('{{models}} models · {{groups}} selected groups', {
                        models: number(selectedModels.length),
                        groups: number(selectedCount),
                      })}
                </p>
                <Button
                  type='button'
                  variant='outline'
                  className='h-8 rounded-full px-4 text-xs'
                  onClick={props.onClose}
                >
                  {t('Cancel')}
                </Button>
              </>
            )}
            {step === 2 && (
              <Button
                type='button'
                variant='outline'
                className='h-8 rounded-full px-4 text-xs'
                onClick={() => setStep(1)}
              >
                {t('Previous step')}
              </Button>
            )}
            <Button
              type='button'
              className='h-8 rounded-full bg-sky-500 px-5 text-xs text-white hover:bg-sky-600 dark:bg-sky-500 dark:hover:bg-sky-400'
              disabled={!valid}
              onClick={() => {
                if (!valid) return
                if (step === 1) setStep(2)
                else props.onSave(draft)
              }}
            >
              {step === 1
                ? t('Next: Scheduling configuration')
                : t('Use this configuration')}
            </Button>
          </>
        }
      >
        <div className='flex h-full min-h-0 flex-col'>
          {(step === 1 || props.keyConfiguration || invalidSelected) && (
            <div className='shrink-0 space-y-1 border-b border-amber-500/20 bg-amber-500/[0.06] px-5 py-2 text-xs leading-relaxed text-amber-950/85 dark:text-amber-200/90'>
              {step === 1 && (
                <p>{t('Only models and groups selected here will be used.')}</p>
              )}
              {props.keyConfiguration && (
                <p>
                  {t(
                    'After applying, save the Key for these settings to take effect.'
                  )}
                </p>
              )}
              {invalidSelected && (
                <p role='alert' className='text-destructive font-medium'>
                  {t(
                    'Some selected groups are no longer available. Remove them to continue.'
                  )}
                </p>
              )}
              {selectedModels.length > 0 && selectedQuery.isPending && (
                <LoadingState inline size='sm' />
              )}
              {selectedQuery.isError && (
                <ErrorState
                  description={t('Loading failed. Please retry.')}
                  onRetry={() => void selectedQuery.refetch()}
                />
              )}
            </div>
          )}
          {step === 1 ? (
            <div className='flex min-h-0 flex-1 flex-col overflow-y-auto md:grid md:grid-cols-[216px_minmax(0,1fr)_224px] md:overflow-hidden lg:grid-cols-[260px_minmax(0,1fr)_268px] max-md:[&>*]:shrink-0'>
              <nav
                aria-label={t('Models')}
                className='flex min-h-0 min-w-0 flex-col border-b md:border-r md:border-b-0'
              >
                <div className='space-y-2 border-b p-3'>
                  <div className='relative'>
                    <Search
                      className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2'
                      aria-hidden='true'
                    />
                    <Input
                      aria-label={t('Search model name')}
                      placeholder={t('Search model name')}
                      maxLength={128}
                      value={search}
                      className='h-9 rounded-full pl-8 text-xs'
                      onChange={(event) => {
                        setSearch(event.target.value)
                        setPage(1)
                      }}
                    />
                  </div>
                  <div
                    role='group'
                    aria-label={t('Model category')}
                    className='flex flex-wrap gap-1'
                  >
                    {categories.map((item) => (
                      <Button
                        key={item.value}
                        type='button'
                        size='sm'
                        variant='ghost'
                        aria-pressed={category === item.value}
                        onClick={() => {
                          setCategory(item.value)
                          setPage(1)
                        }}
                        className={cn(
                          'h-7 rounded-full px-2.5 text-xs',
                          category === item.value
                            ? 'bg-sky-500/12 font-medium text-sky-700 hover:bg-sky-500/18 dark:text-sky-300'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {item.label}
                      </Button>
                    ))}
                  </div>
                </div>
                <div className='max-h-56 space-y-1 overflow-y-auto p-2 md:max-h-none md:flex-1'>
                  {modelQuery.isPending && <LoadingState />}
                  {modelQuery.isError && (
                    <ErrorState
                      description={t('Loading failed. Please retry.')}
                      onRetry={() => void modelQuery.refetch()}
                    />
                  )}
                  {modelQuery.isSuccess && !models.length && (
                    <EmptyState
                      title={
                        search || category !== 'all'
                          ? t('No models match the selected filters')
                          : t('No routing candidates')
                      }
                      description={t(
                        'No groups are available for this account or Key. Check access, then refresh.'
                      )}
                      action={
                        <Button
                          size='sm'
                          variant='outline'
                          onClick={
                            search || category !== 'all'
                              ? clearFilters
                              : () => void modelQuery.refetch()
                          }
                        >
                          {search || category !== 'all'
                            ? t('Clear filters')
                            : t('Reload candidates')}
                        </Button>
                      }
                    />
                  )}
                  {models.map((item) => {
                    const isActive = activeModel === item.model
                    const chosenCount =
                      draft.models[item.model]?.groups.length ?? 0
                    const catLabel = categories.find(
                      (entry) => entry.value === item.category
                    )?.label
                    return (
                      <Button
                        key={item.model}
                        type='button'
                        variant='ghost'
                        aria-label={item.model}
                        aria-pressed={isActive}
                        className={cn(
                          'h-auto w-full justify-start gap-2 rounded-xl border border-transparent px-2.5 py-1.5 text-start whitespace-normal',
                          isActive
                            ? 'border-sky-500/70 bg-sky-500/[0.08] ring-1 ring-sky-500/20 hover:bg-sky-500/[0.12]'
                            : 'hover:bg-muted/60'
                        )}
                        onClick={() => {
                          setModel(item.model)
                          setPage(1)
                        }}
                      >
                        <span aria-hidden='true' className='shrink-0'>
                          {getLobeIcon(item.icon ?? '', 22)}
                        </span>
                        <span className='min-w-0 flex-1 space-y-0.5'>
                          <span
                            className='block truncate text-xs font-semibold'
                            title={item.model}
                          >
                            {item.display_name || item.model}
                          </span>
                          <span className='text-muted-foreground flex flex-wrap items-center gap-1.5 text-[11px] font-normal'>
                            <span className='inline-flex items-center gap-1'>
                              <span
                                className={cn(
                                  'size-1.5 rounded-full',
                                  CATEGORY_DOT[item.category]
                                )}
                                aria-hidden='true'
                              />
                              {catLabel}
                            </span>
                            {chosenCount > 0 && (
                              <span className='rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] leading-none font-medium text-white'>
                                {t('Selected {{count}}', {
                                  count: number(chosenCount),
                                })}
                              </span>
                            )}
                          </span>
                        </span>
                      </Button>
                    )
                  })}
                </div>
              </nav>
              <section
                aria-label={t('Routing candidates')}
                className='flex min-h-0 min-w-0 flex-col'
              >
                <div className='flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2.5'>
                  <div className='min-w-0 flex-1'>
                    <h3 className='truncate text-sm font-semibold'>
                      {active?.display_name ||
                        activeModel ||
                        t('Choose a model')}
                    </h3>
                    {activeModel && (
                      <p className='text-muted-foreground truncate text-xs'>
                        {activeModel} · {t('Groups')}:{' '}
                        {number(active?.group_count ?? items.length)}
                      </p>
                    )}
                  </div>
                  <div className='flex flex-wrap items-center gap-1.5'>
                    <div className='w-24'>
                      <RoutingSelect
                        label={t('Health filter')}
                        hideLabel
                        compact
                        value={health}
                        options={[
                          { value: 'all', label: t('All') },
                          { value: 'normal', label: t('Healthy') },
                          { value: 'congested', label: t('Congested') },
                          {
                            value: 'soft_offline',
                            label: t('Temporarily offline'),
                          },
                          { value: 'unknown', label: t('Unknown') },
                          { value: 'degraded', label: t('Degraded') },
                        ]}
                        onChange={(value) =>
                          setHealth(value as RoutingHealth | 'all')
                        }
                      />
                    </div>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      className='h-7 rounded-full px-2.5 text-xs'
                      disabled={!selected.length}
                      onClick={() => changeGroups(activeModel, [])}
                    >
                      {t('Clear current model')}
                    </Button>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      className='h-7 rounded-full px-2.5 text-xs'
                      disabled={
                        query.isFetching ||
                        !items.some(
                          (item) => item.available && item.health === 'normal'
                        )
                      }
                      onClick={() =>
                        changeGroups(activeModel, [
                          ...new Set([
                            ...selected,
                            ...items
                              .filter(
                                (item) =>
                                  item.available && item.health === 'normal'
                              )
                              .map((item) => item.group),
                          ]),
                        ])
                      }
                    >
                      {t('Select healthy groups on this page')}
                    </Button>
                  </div>
                </div>
                <div className='min-h-0 space-y-2.5 p-4 md:flex-1 md:overflow-y-auto'>
                  {!!activeModel && query.isPending && <LoadingState />}
                  {!!activeModel && query.isError && (
                    <ErrorState
                      description={t('Loading failed. Please retry.')}
                      onRetry={() => void query.refetch()}
                    />
                  )}
                  {!!activeModel && query.isSuccess && !items.length && (
                    <EmptyState
                      title={
                        search || category !== 'all' || health !== 'all'
                          ? t('No matching candidates')
                          : t('No routing candidates')
                      }
                      description={t(
                        'No matches found. Try another keyword or clear the filters.'
                      )}
                      action={
                        <Button variant='outline' onClick={clearFilters}>
                          {t('Clear filters')}
                        </Button>
                      }
                    />
                  )}
                  {items.map((candidate) => (
                    <CandidateCard
                      key={`${candidate.model}:${candidate.group}`}
                      candidate={candidate}
                      selected={selected.includes(candidate.group)}
                      onSelect={(checked) =>
                        changeGroups(
                          candidate.model,
                          checked
                            ? [...new Set([...selected, candidate.group])]
                            : selected.filter(
                                (group) => group !== candidate.group
                              )
                        )
                      }
                    />
                  ))}
                  {!!activeModel && query.isSuccess && (
                    <CandidatePagination
                      page={page}
                      hasNext={page * query.data.page_size < query.data.total}
                      fetching={query.isFetching}
                      onPage={setPage}
                    />
                  )}
                </div>
              </section>
              <aside
                aria-label={t('Selected models and groups')}
                className='flex min-h-0 min-w-0 flex-col border-t md:border-t-0 md:border-l'
              >
                <div className='flex shrink-0 items-center justify-between gap-2 border-b px-4 py-2.5'>
                  <h3 className='text-sm font-semibold'>
                    {t('Selected models and groups')}
                  </h3>
                  <div className='flex items-center gap-1.5'>
                    {selectedCount > 0 && (
                      <span className='text-muted-foreground text-[11px]'>
                        {t('{{models}} models · {{groups}} selected groups', {
                          models: number(selectedModels.length),
                          groups: number(selectedCount),
                        })}
                      </span>
                    )}
                    {selectedModels.length > 0 && (
                      <Button
                        type='button'
                        size='sm'
                        variant='ghost'
                        className='h-6 rounded-full px-2 text-xs'
                        onClick={() => setDraft({ ...draft, models: {} })}
                      >
                        {t('Clear all')}
                      </Button>
                    )}
                  </div>
                </div>
                <div className='min-h-0 space-y-3 p-3.5 md:flex-1 md:overflow-y-auto'>
                  {!selectedModels.length && (
                    <p className='text-muted-foreground py-8 text-center text-xs'>
                      {t('Choose at least one model and its groups.')}
                    </p>
                  )}
                  {Object.entries(draft.models).map(([name, config]) => (
                    <section key={name} className='space-y-2'>
                      <div className='flex items-center gap-2'>
                        <span aria-hidden='true' className='shrink-0'>
                          {icon(name)}
                        </span>
                        <h4
                          className='min-w-0 flex-1 truncate text-xs font-semibold'
                          title={name}
                        >
                          {displayName(name)}
                        </h4>
                        <Button
                          type='button'
                          size='icon-sm'
                          variant='ghost'
                          className='text-muted-foreground hover:text-foreground size-6 shrink-0 rounded-full'
                          aria-label={t('Remove model {{model}}', {
                            model: name,
                          })}
                          onClick={() => changeGroups(name, [])}
                        >
                          <X className='size-3.5' aria-hidden='true' />
                        </Button>
                      </div>
                      {config.groups.length === 1 && (
                        <p className='rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-800 dark:text-amber-300'>
                          {t(
                            'Only one group is selected. If it fails, there is no other selected group to try.'
                          )}
                        </p>
                      )}
                      <div className='space-y-2'>
                        {config.groups.map((group) => (
                          <div
                            key={group}
                            className='bg-background space-y-1.5 rounded-xl border p-2.5 shadow-2xs'
                          >
                            <div className='flex items-start justify-between gap-2'>
                              <span
                                className={cn(
                                  'min-w-0 text-xs font-medium break-all',
                                  unavailable(name, group) &&
                                    'text-muted-foreground line-through'
                                )}
                              >
                                {group}
                              </span>
                              <Button
                                type='button'
                                size={
                                  unavailable(name, group) ? 'sm' : 'icon-sm'
                                }
                                variant='ghost'
                                className={cn(
                                  'shrink-0',
                                  unavailable(name, group)
                                    ? 'text-destructive h-6 rounded-full px-2 text-[11px]'
                                    : 'text-muted-foreground hover:text-foreground size-6 rounded-full'
                                )}
                                aria-label={t('Remove {{model}} / {{group}}', {
                                  model: name,
                                  group,
                                })}
                                onClick={() =>
                                  changeGroups(
                                    name,
                                    config.groups.filter(
                                      (value) => value !== group
                                    )
                                  )
                                }
                              >
                                {unavailable(name, group) ? (
                                  t('Unavailable')
                                ) : (
                                  <X className='size-3.5' aria-hidden='true' />
                                )}
                              </Button>
                            </div>
                            <div>{renderHealthBadge(name, group)}</div>
                            <div className='text-muted-foreground flex items-center gap-1.5 pt-0.5 text-[11px]'>
                              {preference(name, group, config, true)}
                              <Zap
                                className='size-3 shrink-0 text-amber-500'
                                aria-hidden='true'
                              />
                              <span className='min-w-0 truncate'>
                                {t('Try while temporarily offline')}
                              </span>
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <span
                                      className='inline-flex cursor-help items-center'
                                      tabIndex={0}
                                    />
                                  }
                                >
                                  <Info
                                    className='text-muted-foreground/80 size-3 shrink-0'
                                    aria-hidden='true'
                                  />
                                </TooltipTrigger>
                                <TooltipContent>
                                  {t(
                                    'Also tries selected groups that are temporarily offline. Disabled channels and channels you cannot access are still excluded.'
                                  )}
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              </aside>
            </div>
          ) : (
            <section
              aria-label={t('Step 2: Choose how to use them')}
              className='min-h-0 flex-1 space-y-3.5 overflow-y-auto p-5'
            >
              <h3 className='text-xs font-semibold'>
                {t('Scheduling method')}
              </h3>
              <div
                role='group'
                aria-label={t('Apply scheduling to all models')}
                className='bg-background flex flex-wrap gap-1 rounded-2xl border p-1 shadow-2xs sm:rounded-full'
              >
                {strategies.map((option) => (
                  <Button
                    key={option.value}
                    type='button'
                    size='sm'
                    className={cn(
                      'h-8 min-w-0 flex-auto gap-1.5 rounded-full px-3 text-xs whitespace-normal',
                      strategy === option.value
                        ? 'bg-sky-500 text-white shadow-xs hover:bg-sky-600 dark:bg-sky-500 dark:hover:bg-sky-400'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                    variant={strategy === option.value ? 'default' : 'ghost'}
                    aria-label={option.label}
                    aria-description={
                      option.value === 'balanced' ? t('Recommended') : undefined
                    }
                    aria-pressed={strategy === option.value}
                    onClick={() =>
                      changeStrategy(option.value as ModelRouting['strategy'])
                    }
                  >
                    <HugeiconsIcon
                      icon={option.icon}
                      size={14}
                      aria-hidden='true'
                    />
                    {option.label}
                    {option.value === 'balanced' && (
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 text-[10px] leading-none font-medium',
                          strategy === 'balanced'
                            ? 'bg-white/22 text-white'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        )}
                      >
                        {t('Recommended')}
                      </span>
                    )}
                  </Button>
                ))}
              </div>
              <p
                role='status'
                className={cn(
                  'rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed',
                  strategy === 'manual'
                    ? 'border-amber-500/30 bg-amber-500/[0.06] text-foreground'
                    : 'border-sky-500/25 bg-sky-500/[0.06] text-foreground'
                )}
              >
                {
                  strategies.find((option) => option.value === strategy)
                    ?.description
                }
              </p>
              {Object.entries(draft.models).map(([name, config]) => (
                <section
                  key={name}
                  className='bg-background space-y-2.5 rounded-xl border p-3.5 shadow-2xs'
                >
                  <h3 className='flex min-w-0 flex-wrap items-center gap-2 text-sm font-semibold'>
                    <span aria-hidden='true'>{icon(name)}</span>
                    <span className='min-w-0 flex-1 break-all'>
                      {displayName(name)}
                    </span>
                    <span className='text-muted-foreground text-xs font-normal'>
                      {t('{{count}} groups · {{strategy}}', {
                        count: number(config.groups.length),
                        strategy: strategies.find(
                          (option) => option.value === strategy
                        )?.label,
                      })}
                    </span>
                  </h3>
                  {strategy === 'manual' ? (
                    <Reorder.Group
                      axis='y'
                      values={config.groups}
                      onReorder={(groups) => changeGroups(name, groups)}
                      className='space-y-1.5'
                    >
                      {config.groups.map((group, index) => (
                        <AutoGroupOrderItem
                          key={group}
                          group={group}
                          index={index}
                          count={config.groups.length}
                          leading={
                            <span className='flex size-5 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-[11px] font-semibold text-sky-700 tabular-nums dark:text-sky-300'>
                              {number(index + 1)}
                            </span>
                          }
                          onMove={(idx, direction) =>
                            updateModel(name, moveGroup(config, idx, direction))
                          }
                        >
                          {renderHealthBadge(name, group)}
                          {config.try_soft_offline_groups.includes(group) && (
                            <span
                              role='img'
                              aria-label={t('Try while temporarily offline')}
                              className='inline-flex items-center gap-0.5 text-[11px] text-amber-600 dark:text-amber-400'
                              title={t('Try while temporarily offline')}
                            >
                              <Zap className='size-3' aria-hidden='true' />
                            </span>
                          )}
                        </AutoGroupOrderItem>
                      ))}
                    </Reorder.Group>
                  ) : (
                    <div className='flex flex-wrap gap-2'>
                      {config.groups.map((group) => (
                        <span
                          key={group}
                          className={cn(
                            'bg-muted/25 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs',
                            unavailable(name, group) && 'line-through'
                          )}
                        >
                          <span
                            className='max-w-56 truncate font-medium'
                            title={`${group} · ${healthLabel(name, group)}`}
                          >
                            {group}
                          </span>
                          {config.try_soft_offline_groups.includes(group) && (
                            <Zap
                              className='size-3 text-amber-500'
                              aria-label={t('Try while temporarily offline')}
                            />
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </section>
          )}
        </div>
      </Dialog>
    </TooltipProvider>
  )
}
