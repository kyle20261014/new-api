import { ArrowRight01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useMutation } from '@tanstack/react-query'
import { ChevronDown, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Button } from '@/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { previewRouting } from './api'
import { CandidateCard } from './candidate-card'
import { CustomRoutingDialog } from './custom-routing-dialog'
import { DynamicExclusionsDialog } from './dynamic-exclusions-dialog'
import { routingReasonLabel } from './labels'
import { defaultRouting, normalizeRouting } from './policy'
import { RoutingHelp } from './routing-help'
import { RoutingSelect } from './routing-select'
import { useRoutingStrategies } from './routing-strategies'
import { StrategyBadge } from './strategy-badge'
import type {
  CustomRouting,
  DynamicRouting,
  DynamicStrategy,
  RoutingPolicy,
} from './types'

export function RoutingControl(props: {
  value: RoutingPolicy | null
  onChange: (policy: RoutingPolicy) => void
  groups?: string[]
  legacyGroup?: string | null
  model?: string
  disabled?: boolean
  previewRequest?: Record<string, unknown>
  tokenId?: number
  keyConfiguration?: boolean
  keyName?: string
}) {
  const { t, i18n } = useTranslation()
  const [customOpen, setCustomOpen] = useState(false)
  const [exclusionsOpen, setExclusionsOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [customDraft, setCustomDraft] = useState<CustomRouting>({
    schema_version: 1,
    mode: 'smart',
    strategy: 'custom',
    models: {},
  })
  const [smartDraft, setSmartDraft] = useState<RoutingPolicy>(defaultRouting)
  const [dynamicDraft, setDynamicDraft] = useState<DynamicRouting>({
    schema_version: 1,
    mode: 'smart',
    strategy: 'balanced',
  })
  const [fixedDraft, setFixedDraft] = useState<RoutingPolicy>({
    schema_version: 1,
    mode: 'fixed',
    fixed_group:
      props.legacyGroup && props.legacyGroup !== 'auto'
        ? props.legacyGroup
        : '',
  })
  const [previewModel, setPreviewModel] = useState(props.model ?? '')
  const dynamic =
    props.value?.mode === 'smart' && props.value.strategy !== 'custom'
      ? props.value
      : null
  const preview = useMutation({
    mutationFn: (snapshot: {
      routing: RoutingPolicy
      model: string
      request?: Record<string, unknown>
      tokenId?: number
    }) =>
      previewRouting(
        normalizeRouting(snapshot.routing),
        snapshot.model,
        snapshot.request,
        snapshot.tokenId
      ),
    meta: { errorToast: false },
  })
  const previewIsCurrent =
    preview.variables?.tokenId === props.tokenId &&
    JSON.stringify(preview.variables?.routing) ===
      JSON.stringify(props.value) &&
    preview.variables?.model === (props.model || previewModel) &&
    JSON.stringify(preview.variables?.request) ===
      JSON.stringify(props.previewRequest)
  const runPreview = () => {
    if (props.value) {
      preview.mutate({
        routing: props.value,
        model: props.model || previewModel,
        request: props.previewRequest,
        tokenId: props.tokenId,
      })
    }
  }
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const formatCount = (value: number) => formatNumber(value, locale)
  const groupNames = [...new Set(props.groups ?? [])].filter(
    (group) => group !== 'auto' && group !== 'all'
  )
  const strategies = useRoutingStrategies()
  const strategyOptions = strategies.map((item) => ({
    ...item,
    badge: <StrategyBadge strategy={item.value} />,
  }))
  const modeOptions = [
    { value: 'smart', label: t('Smart routing') },
    { value: 'fixed', label: t('Fixed group') },
  ]
  if (!props.value) {
    modeOptions.unshift({
      value: 'legacy',
      label:
        props.legacyGroup === 'auto'
          ? t('Legacy Auto · original behavior')
          : t('Legacy routing · original behavior'),
    })
  }
  const excludedModelGroups = dynamic?.excluded_model_groups ?? {}
  const excludedPairModels = Object.keys(excludedModelGroups).length
  const excludedPairs = Object.values(excludedModelGroups).reduce(
    (sum, groups) => sum + groups.length,
    0
  )
  const excludedGlobalModels = dynamic?.excluded_models?.length ?? 0
  const excludedGlobalGroups = dynamic?.excluded_groups?.length ?? 0
  const exclusionCount =
    excludedGlobalModels + excludedGlobalGroups + excludedPairs
  const exclusionSummary = (() => {
    if (!exclusionCount) {
      return t(
        'All available groups are used by default. Exclude any you do not want here.'
      )
    }
    if (
      excludedGlobalModels === 0 &&
      excludedGlobalGroups === 0 &&
      excludedPairs > 0
    ) {
      return t(
        'Excluded {{groups}} groups from {{models}} models; remaining groups route normally.',
        {
          models: formatCount(excludedPairModels),
          groups: formatCount(excludedPairs),
        }
      )
    }
    return t('{{count}} exclusions set', {
      count: formatCount(exclusionCount),
    })
  })()

  const customModels =
    props.value?.mode === 'smart' && props.value.strategy === 'custom'
      ? Object.entries(props.value.models)
      : []
  const customGroupCount = customModels.reduce(
    (sum, [, config]) => sum + config.groups.length,
    0
  )

  const previewSection = (
    <div className='space-y-3'>
      {!props.model && (
        <div className='flex flex-col gap-2 sm:flex-row'>
          <Input
            aria-label={t('Model for preview')}
            placeholder={t('Model for preview')}
            value={previewModel}
            onChange={(event) => {
              setPreviewModel(event.target.value)
              preview.reset()
            }}
            className='min-h-10 flex-1 rounded-xl'
          />
          <Button
            type='button'
            variant='outline'
            className='min-h-10 shrink-0 rounded-xl'
            disabled={preview.isPending || !(props.model || previewModel)}
            onClick={runPreview}
          >
            {preview.isPending
              ? t('Loading...')
              : t('Preview routing and prices')}
          </Button>
        </div>
      )}
      {props.model && (
        <Button
          type='button'
          variant='outline'
          className='min-h-10 rounded-xl'
          disabled={preview.isPending}
          onClick={runPreview}
        >
          {preview.isPending
            ? t('Loading...')
            : t('Preview routing and prices')}
        </Button>
      )}
      {preview.isError && previewIsCurrent && (
        <ErrorState
          description={t(
            'Preview failed. Check the model name and group settings, then retry.'
          )}
          onRetry={runPreview}
        />
      )}
      {preview.data && previewIsCurrent && (
        <div className='space-y-3' role='status'>
          <div className='bg-muted/30 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs'>
            <span className='text-muted-foreground break-words'>
              {routingReasonLabel(preview.data.reason, t)}
            </span>
            <span className='font-medium break-all'>
              {t('Group')}: {preview.data.selected_group || t('Unknown')}
            </span>
          </div>
          {preview.data.items.length === 0 && (
            <EmptyState
              title={t('No routing candidates')}
              description={t(
                'No matches found. Try another keyword or clear the filters.'
              )}
            />
          )}
          {preview.data.items.map((candidate) => (
            <CandidateCard
              key={`${candidate.model}:${candidate.group}`}
              candidate={candidate}
              showModel
            />
          ))}
        </div>
      )}
    </div>
  )

  return (
    <fieldset
      disabled={props.disabled}
      className={cn(
        'min-w-0 space-y-3',
        !props.keyConfiguration && 'bg-muted/30 rounded-2xl border p-4'
      )}
    >
      <RoutingHelp />
      <div className='bg-background space-y-3.5 rounded-xl border p-3.5 shadow-2xs'>
        <RoutingSelect
          label={t('Routing mode')}
          value={props.value?.mode ?? 'legacy'}
          options={modeOptions}
          onChange={(mode) => {
            if (props.value?.mode === 'smart') setSmartDraft(props.value)
            if (props.value?.mode === 'fixed') setFixedDraft(props.value)
            props.onChange(mode === 'fixed' ? fixedDraft : smartDraft)
          }}
        />
        {!props.value && (
          <p className='text-muted-foreground text-xs leading-relaxed break-words'>
            {t(
              'The original settings stay in use until you change the routing.'
            )}{' '}
            · {props.legacyGroup || t('Inherited group')}
          </p>
        )}
        {props.value?.mode === 'fixed' && (
          <>
            <RoutingSelect
              label={t('Fixed group')}
              value={props.value.fixed_group}
              options={[
                ...new Set([props.value.fixed_group, ...groupNames]),
              ].map((group) => ({
                value: group,
                label: group || t('Inherited group'),
              }))}
              onChange={(group) =>
                props.onChange({
                  schema_version: 1,
                  mode: 'fixed',
                  fixed_group: group,
                })
              }
            />
            <p className='text-muted-foreground text-xs leading-relaxed'>
              {t(
                'Uses only your chosen group and does not switch groups if it fails.'
              )}
            </p>
          </>
        )}
        {props.value?.mode === 'smart' && (
          <>
            <RoutingSelect
              label={t('Routing strategy')}
              value={props.value.strategy}
              options={strategyOptions}
              onChange={(strategy) => {
                if (strategy === 'custom') {
                  if (dynamic) setDynamicDraft(dynamic)
                  setCustomOpen(true)
                  return
                }
                if (
                  props.value?.mode === 'smart' &&
                  props.value.strategy === 'custom'
                ) {
                  setCustomDraft(props.value)
                }
                const previous =
                  props.value?.mode === 'smart' &&
                  props.value.strategy !== 'custom'
                    ? props.value
                    : dynamicDraft
                props.onChange({
                  ...previous,
                  strategy: strategy as DynamicStrategy,
                })
              }}
            />
            <p className='text-muted-foreground text-xs leading-relaxed'>
              {
                strategies.find(
                  (item) =>
                    item.value ===
                    (props.value?.mode === 'smart' ? props.value.strategy : '')
                )?.description
              }
            </p>
            {props.value.strategy === 'custom' && (
              <div className='space-y-2 border-t pt-2.5'>
                <p className='text-xs font-medium'>
                  {t('Add models you want')}
                </p>
                <p className='text-muted-foreground text-xs break-words'>
                  {t('{{models}} models · {{groups}} selected groups', {
                    models: formatCount(customModels.length),
                    groups: formatCount(customGroupCount),
                  })}
                  {customModels.length > 0 &&
                    ` · ${customModels.map(([name]) => name).join(' · ')}`}
                </p>
                <Button
                  type='button'
                  variant='outline'
                  className='h-auto min-h-9 w-full justify-between gap-2 rounded-xl px-3 py-2 text-start text-xs font-normal whitespace-normal'
                  onClick={() => setCustomOpen(true)}
                >
                  <span className='flex min-w-0 items-center gap-2'>
                    <SlidersHorizontal
                      className='text-muted-foreground size-3.5 shrink-0'
                      aria-hidden='true'
                    />
                    <span className='min-w-0'>
                      {t('Configure models and groups')}
                    </span>
                  </span>
                  <HugeiconsIcon
                    icon={ArrowRight01Icon}
                    size={15}
                    className='text-muted-foreground shrink-0'
                    aria-hidden='true'
                  />
                </Button>
              </div>
            )}
          </>
        )}
        {dynamic && (
          <div className='space-y-2 border-t pt-2.5'>
            <p className='text-xs font-medium'>
              {t('Exclude unwanted models')}
            </p>
            <Button
              type='button'
              variant='outline'
              aria-label={t('Exclusion settings')}
              className='h-auto min-h-9 w-full justify-between gap-2 rounded-xl px-3 py-2 text-start text-xs font-normal whitespace-normal'
              onClick={() => setExclusionsOpen(true)}
            >
              <span className='flex min-w-0 items-center gap-2'>
                <SlidersHorizontal
                  className='text-muted-foreground size-3.5 shrink-0'
                  aria-hidden='true'
                />
                <span className='min-w-0'>{exclusionSummary}</span>
              </span>
              <HugeiconsIcon
                icon={ArrowRight01Icon}
                size={15}
                className='text-muted-foreground shrink-0'
                aria-hidden='true'
              />
            </Button>
          </div>
        )}
      </div>
      {props.value &&
        (props.keyConfiguration && !props.model ? (
          <Collapsible open={previewOpen} onOpenChange={setPreviewOpen}>
            <CollapsibleTrigger
              render={
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  className='text-muted-foreground hover:text-foreground h-7 w-full justify-between rounded-lg px-2 text-xs font-normal'
                />
              }
            >
              <span>{t('Preview routing and prices')}</span>
              <ChevronDown
                className={cn(
                  'size-3.5 transition-transform',
                  previewOpen && 'rotate-180'
                )}
                aria-hidden='true'
              />
            </CollapsibleTrigger>
            <CollapsibleContent className='pt-2'>
              {previewSection}
            </CollapsibleContent>
          </Collapsible>
        ) : (
          <div className='border-t pt-3'>{previewSection}</div>
        ))}
      {customOpen && (
        <CustomRoutingDialog
          keyConfiguration={props.keyConfiguration}
          tokenId={props.tokenId}
          keyName={props.keyName}
          value={
            props.value?.mode === 'smart' && props.value.strategy === 'custom'
              ? props.value
              : customDraft
          }
          onClose={() => setCustomOpen(false)}
          onSave={(policy) => {
            setCustomDraft(policy)
            props.onChange(policy)
            setCustomOpen(false)
          }}
        />
      )}
      {exclusionsOpen && dynamic && (
        <DynamicExclusionsDialog
          value={dynamic}
          groups={props.groups}
          tokenId={props.tokenId}
          keyName={props.keyName}
          onClose={() => setExclusionsOpen(false)}
          onSave={(policy) => {
            setDynamicDraft(policy)
            props.onChange(policy)
            setExclusionsOpen(false)
          }}
        />
      )}
    </fieldset>
  )
}
