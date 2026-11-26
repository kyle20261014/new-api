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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  CircleHelp,
  Clock3,
  Lock,
  Settings2,
  ShieldCheck,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { getWorkspaceRouting, saveWorkspaceRouting } from '../api'
import { SMART_ROUTING_STRATEGIES } from '../constants'
import {
  formatWorkspaceQuoteInlineSummary,
  resolveWorkspaceQuoteSections,
} from '../lib/quote-pricing'
import type {
  AutoRoutingStrategy,
  WorkspaceChannelItem,
  WorkspaceModelItem,
} from '../types'

function formatChannelLatency(
  latencyMs: number | null,
  locale: string | undefined,
  noDataText: string
): string {
  if (latencyMs === null) return noDataText
  if (latencyMs < 1000) {
    return `${formatNumber(Math.round(latencyMs), locale)} ms`
  }
  return `${formatNumber(Number((latencyMs / 1000).toFixed(2)), locale)} s`
}

export interface SmartRoutingGuideDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * Full "什么是智能调度" 4-strategy workflow, manual lock & actual settlement guide dialog (A3).
 */
export function SmartRoutingGuideDialog(props: SmartRoutingGuideDialogProps) {
  const { t } = useTranslation()

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.routing.guideTitle')}
      description={t('workspace.routing.guideSubtitle')}
      contentClassName='sm:max-w-2xl'
      footer={
        <Button type='button' onClick={() => props.onOpenChange(false)}>
          {t('workspace.common.gotIt')}
        </Button>
      }
    >
      <div className='space-y-4 text-xs leading-relaxed'>
        <div className='text-foreground rounded-xl border border-amber-500/30 bg-amber-500/8 p-3.5'>
          <div className='font-semibold'>
            {t('workspace.routing.settlementRuleTitle')}
          </div>
          <p className='text-muted-foreground mt-1'>
            {t('workspace.routing.settlementRuleBody')}
          </p>
        </div>

        <div className='grid gap-3 sm:grid-cols-2'>
          {SMART_ROUTING_STRATEGIES.map((spec) => (
            <div
              key={spec.id}
              className='border-border bg-card space-y-2 rounded-xl border p-3.5'
            >
              <div className='text-foreground flex items-center gap-2 font-semibold'>
                <span
                  className='inline-block size-2.5 rounded-full'
                  style={{ backgroundColor: spec.accentColor }}
                  aria-hidden='true'
                />
                <span>{t(spec.labelKey)}</span>
              </div>
              <p className='text-muted-foreground'>{t(spec.shortDescKey)}</p>
              <ol className='text-foreground/90 list-decimal space-y-1 pl-4'>
                <li>{t(spec.step1Key)}</li>
                <li>{t(spec.step2Key)}</li>
                <li>{t(spec.step3Key)}</li>
              </ol>
              <div className='border-border/60 text-muted-foreground border-t pt-1.5 text-[11px]'>
                <div>
                  <strong className='text-foreground'>
                    {t('workspace.routing.advantageLabel')}:
                  </strong>{' '}
                  {t(spec.advantageKey)}
                </div>
                <div>
                  <strong className='text-foreground'>
                    {t('workspace.routing.scenarioLabel')}:
                  </strong>{' '}
                  {t(spec.scenarioKey)}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className='border-border bg-muted/30 rounded-xl border p-3.5'>
          <div className='text-foreground flex items-center gap-1.5 font-semibold'>
            <Lock className='size-3.5 text-sky-500' aria-hidden='true' />
            <span>{t('workspace.routing.manualLockTitle')}</span>
          </div>
          <p className='text-muted-foreground mt-1'>
            {t('workspace.routing.manualLockBody')}
          </p>
        </div>
      </div>
    </Dialog>
  )
}

export interface ChannelParticipationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  modelName: string
  channels: WorkspaceChannelItem[]
  currentStrategy: AutoRoutingStrategy
}

export function ChannelParticipationDialog(
  props: ChannelParticipationDialogProps
) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [validationError, setValidationError] = useState('')

  useEffect(() => {
    if (!props.open) return
    setSelectedIds(
      props.channels.filter((ch) => ch.participating).map((ch) => ch.id)
    )
    setValidationError('')
  }, [props.channels, props.open])

  const saveMutation = useMutation({
    mutationFn: () =>
      saveWorkspaceRouting({
        model: props.modelName,
        strategy: props.currentStrategy,
        participating_channel_ids: selectedIds,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'routing', props.modelName],
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'bootstrap'],
      })
      toast.success(t('workspace.routing.savedToast'))
      props.onOpenChange(false)
    },
    onError: (err) => {
      handleServerError(err)
    },
  })

  const toggleChannel = (id: number) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 1) {
          setValidationError(t('workspace.routing.atLeastOneError'))
          return prev
        }
        setValidationError('')
        return prev.filter((item) => item !== id)
      }
      setValidationError('')
      return [...prev, id]
    })
  }

  const handleSave = () => {
    if (selectedIds.length < 1) {
      setValidationError(t('workspace.routing.atLeastOneError'))
      return
    }
    saveMutation.mutate()
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.routing.manageTitle')}
      description={t('workspace.routing.manageDesc', {
        count: formatNumber(selectedIds.length, locale),
      })}
      contentClassName='sm:max-w-lg'
      footer={
        <>
          <Button
            type='button'
            variant='outline'
            onClick={() => props.onOpenChange(false)}
          >
            {t('workspace.common.cancel')}
          </Button>
          <Button
            type='button'
            disabled={saveMutation.isPending}
            onClick={handleSave}
          >
            {t('workspace.common.save')}
          </Button>
        </>
      }
    >
      <div className='space-y-3'>
        {validationError ? (
          <div
            role='alert'
            className='border-destructive/40 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-xs'
          >
            {validationError}
          </div>
        ) : null}

        <div className='space-y-2'>
          {props.channels.map((ch) => {
            const checked = selectedIds.includes(ch.id)
            const uiLang = i18n.resolvedLanguage || i18n.language
            const sections = resolveWorkspaceQuoteSections(ch.quote, t, uiLang)
            return (
              <label
                key={ch.id}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs transition-colors',
                  checked
                    ? 'border-sky-500/40 bg-sky-500/5'
                    : 'border-border bg-card opacity-75'
                )}
              >
                <input
                  type='checkbox'
                  checked={checked}
                  onChange={() => toggleChannel(ch.id)}
                  aria-label={ch.name}
                  className='border-border mt-0.5 size-4 rounded accent-sky-500'
                />
                <div className='min-w-0 flex-1 space-y-1'>
                  <div className='flex items-center justify-between gap-2'>
                    <span className='text-foreground font-medium'>
                      {ch.name}
                    </span>
                    <span className='text-muted-foreground'>
                      {ch.success_rate !== null
                        ? `${formatNumber(ch.success_rate, locale)}%`
                        : t('workspace.routing.noData')}
                      {' · '}
                      {formatChannelLatency(
                        ch.latency_ms,
                        locale,
                        t('workspace.routing.noData')
                      )}
                    </span>
                  </div>
                  <div className='text-muted-foreground space-y-1'>
                    {sections.length > 0 ? (
                      sections.map((section) => (
                        <div
                          key={`${section.heading || 'base'}-${section.rows.map((r) => r.label).join('|')}`}
                          className='space-y-0.5'
                        >
                          {section.heading ? (
                            <div className='text-foreground/85 text-[11px] font-medium'>
                              {section.heading}
                            </div>
                          ) : null}
                          <div className='flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]'>
                            {section.rows.map((row) => (
                              <span key={`${row.label}-${row.value}`}>
                                {row.label}:{' '}
                                <span className='text-foreground/90 font-medium'>
                                  {row.value}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      ))
                    ) : (
                      <span>{t('workspace.routing.noData')}</span>
                    )}
                  </div>
                </div>
              </label>
            )
          })}
        </div>
      </div>
    </Dialog>
  )
}

export interface SmartRoutingPickerProps {
  model: WorkspaceModelItem
}

/**
 * Toolbar ChannelPicker integrated with `/api/mowan/workspace/routing` (A3).
 * Automatically hides when `selectable_channel_count <= 1`.
 */
export function SmartRoutingPicker(props: SmartRoutingPickerProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const [popoverOpen, setPopoverOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)

  const selectable = props.model.selectable_channel_count > 1

  const routingQuery = useQuery({
    queryKey: ['workspace', 'routing', props.model.model_name],
    queryFn: ({ signal }) =>
      getWorkspaceRouting(props.model.model_name, signal),
    enabled: selectable,
  })

  const switchMutation = useMutation({
    mutationFn: (payload: {
      strategy: 'balanced' | 'price' | 'speed' | 'success' | 'manual'
      manual_channel_id?: number | null
    }) =>
      saveWorkspaceRouting({
        model: props.model.model_name,
        strategy: payload.strategy,
        manual_channel_id: payload.manual_channel_id,
        excluded_channel_ids: routingQuery.data?.excluded_channel_ids ?? [],
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'routing', props.model.model_name],
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'bootstrap'],
      })
    },
    onError: (err) => {
      handleServerError(err)
    },
  })

  if (!selectable) {
    return null
  }

  const view = routingQuery.data
  const activeStrategy = view?.strategy ?? 'balanced'
  const autoStrategy = view?.auto_strategy ?? 'balanced'
  const participatingChannels = (view?.channels ?? []).filter(
    (ch) => ch.participating
  )

  let buttonLabel = t('workspace.routing.strategyBalanced')
  if (activeStrategy === 'manual' && view?.manual_channel_id) {
    const manualCh = view.channels.find((c) => c.id === view.manual_channel_id)
    buttonLabel = manualCh ? manualCh.name : t('workspace.routing.manualLocked')
  } else {
    const hit = SMART_ROUTING_STRATEGIES.find((s) => s.id === activeStrategy)
    if (hit) buttonLabel = t(hit.labelKey)
  }

  return (
    <>
      <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
        <PopoverTrigger
          render={
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='h-7 gap-1.5 rounded-full px-3 text-xs'
            >
              <ShieldCheck
                className='size-3.5 text-purple-500'
                aria-hidden='true'
              />
              <span>{buttonLabel}</span>
            </Button>
          }
        />
        <PopoverContent
          side='top'
          align='start'
          sideOffset={8}
          className='w-[360px] max-w-[calc(100vw-24px)] space-y-3 p-3.5'
        >
          <div className='flex items-center justify-between gap-2'>
            <PopoverTitle className='text-xs font-semibold'>
              {t('workspace.routing.pickerTitle')}
            </PopoverTitle>
            <button
              type='button'
              onClick={() => {
                setPopoverOpen(false)
                setGuideOpen(true)
              }}
              className='inline-flex items-center gap-1 text-xs text-sky-600 hover:underline dark:text-sky-400'
            >
              <CircleHelp className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.routing.whatIsSmartRouting')}</span>
            </button>
          </div>

          <div className='grid grid-cols-2 gap-1.5'>
            {SMART_ROUTING_STRATEGIES.map((spec) => {
              const selected = activeStrategy === spec.id
              return (
                <button
                  key={spec.id}
                  type='button'
                  aria-pressed={selected}
                  onClick={() => {
                    switchMutation.mutate({
                      strategy: spec.id,
                      manual_channel_id: null,
                    })
                    setPopoverOpen(false)
                  }}
                  className={cn(
                    'flex items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs transition-colors',
                    selected
                      ? 'border-sky-500 bg-sky-500/10 font-medium text-foreground'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground'
                  )}
                >
                  <span>{t(spec.labelKey)}</span>
                  {selected ? (
                    <Check
                      className='size-3.5 text-sky-500'
                      aria-hidden='true'
                    />
                  ) : null}
                </button>
              )
            })}
          </div>

          <div className='text-muted-foreground rounded-lg border border-amber-500/25 bg-amber-500/8 px-2.5 py-2 text-[11px] leading-relaxed'>
            {activeStrategy === 'manual'
              ? t('workspace.routing.manualLockNotice')
              : t('workspace.routing.settlementShortNotice', {
                  firstChannel:
                    view?.effective_first_channel?.name ??
                    t('workspace.routing.strategyBalanced'),
                })}
          </div>

          <div className='border-border flex items-center justify-between border-t pt-2 text-xs'>
            <span className='text-muted-foreground font-medium'>
              {t('workspace.routing.manualSectionLabel')}
            </span>
            <button
              type='button'
              onClick={() => {
                setPopoverOpen(false)
                setManageOpen(true)
              }}
              className='text-foreground inline-flex items-center gap-1 text-xs hover:text-sky-500'
            >
              <Settings2 className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.routing.manageChannelsBtn')}</span>
            </button>
          </div>

          <div className='max-h-48 space-y-1.5 overflow-y-auto pr-0.5'>
            {participatingChannels.map((ch) => {
              const isManualSelected =
                activeStrategy === 'manual' && view?.manual_channel_id === ch.id
              return (
                <button
                  key={ch.id}
                  type='button'
                  aria-pressed={isManualSelected}
                  onClick={() => {
                    switchMutation.mutate({
                      strategy: 'manual',
                      manual_channel_id: ch.id,
                    })
                    setPopoverOpen(false)
                  }}
                  className={cn(
                    'w-full rounded-lg border p-2 text-left text-xs transition-colors',
                    isManualSelected
                      ? 'border-sky-500 bg-sky-500/10'
                      : 'border-border bg-card hover:bg-accent/50'
                  )}
                >
                  <div className='flex items-center justify-between gap-2'>
                    <span className='text-foreground truncate font-medium'>
                      {ch.name}
                    </span>
                    <span className='text-muted-foreground inline-flex shrink-0 items-center gap-2 text-[11px]'>
                      <span>
                        {ch.success_rate !== null
                          ? `★ ${formatNumber(ch.success_rate, locale)}%`
                          : t('workspace.routing.noData')}
                      </span>
                      <span className='inline-flex items-center gap-0.5'>
                        <Clock3 className='size-3' aria-hidden='true' />
                        {formatChannelLatency(
                          ch.latency_ms,
                          locale,
                          t('workspace.routing.noData')
                        )}
                      </span>
                    </span>
                  </div>
                  <div className='text-muted-foreground mt-0.5 line-clamp-2 text-[11px]'>
                    {formatWorkspaceQuoteInlineSummary(
                      ch.quote,
                      t,
                      i18n.resolvedLanguage || i18n.language,
                      t('workspace.routing.noData')
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </PopoverContent>
      </Popover>

      <SmartRoutingGuideDialog open={guideOpen} onOpenChange={setGuideOpen} />

      <ChannelParticipationDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        modelName={props.model.model_name}
        channels={view?.channels ?? []}
        currentStrategy={autoStrategy}
      />
    </>
  )
}
