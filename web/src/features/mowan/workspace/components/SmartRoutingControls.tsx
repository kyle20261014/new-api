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
import { Check, CircleHelp, Clock3, Lock, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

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
import { PrototypeDialog } from './shared'

const SCOPE_POPUP = { 'data-v-4bb8674a': '' } as const
const SCOPE_CARD = { 'data-v-2edf0b07': '' } as const

const STRATEGY_ICONS: Record<AutoRoutingStrategy, readonly [string, string]> = {
  balanced: [
    '#AB47BC',
    'M512 64l118 330 330 118-330 118-118 330-118-330L64 512l330-118z',
  ],
  price: [
    '#FFA726',
    'M808.99 79.466h-97.602l-199.993 354.22-197.59-354.22h-98.795l243.374 432.526h-207.238v68.674h218.078v90.374h-218.078v69.869h218.078v203.623h84.34v-203.623h220.482v-69.869h-220.482v-90.374h220.482v-68.674h-209.642z',
  ],
  speed: [
    '#64B5F6',
    'M753.152 479.4368H613.376c-12.5952 0-22.2208-11.3664-20.1728-23.7568l49.7664-304.8448c3.2768-19.968-21.4016-32.0512-35.2256-17.3056L255.8976 510.0544c-12.1856 13.1072-2.9696 34.5088 14.9504 34.5088H410.624c12.5952 0 22.2208 11.3664 20.1728 23.7568l-49.7664 304.8448c-3.2768 19.968 21.4016 32.0512 35.2256 17.3056l351.8464-376.5248c12.288-13.1072 2.9696-34.5088-14.9504-34.5088z',
  ],
  success: [
    '#4CAF50',
    'M247.852 988.18c-31.56 13.907-66.391-11.4-62.917-45.713l29.12-287.61L21.444 439.295c-22.98-25.718-9.675-66.665 24.032-73.964l282.531-61.181L473.501 54.352c17.358-29.803 60.412-29.803 77.77 0l145.494 249.797 282.531 61.18c33.707 7.3 47.012 48.247 24.032 73.965l-192.61 215.564 29.12 287.609c3.473 34.313-31.358 59.62-62.918 45.712L512.386 871.608 247.852 988.179z',
  ],
}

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

function getSuccessRateClassName(successRate: number | null): string {
  if (successRate === null) return 'rate-none'
  if (successRate >= 90) return 'rate-high'
  if (successRate >= 70) return 'rate-medium'
  return 'rate-low'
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
    <PrototypeDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.routing.guideTitle')}
      description={t('workspace.routing.guideSubtitle')}
      contentClassName='sm:max-w-2xl'
      footer={
        <button
          type='button'
          className='primary-button'
          onClick={() => props.onOpenChange(false)}
        >
          {t('workspace.common.gotIt')}
        </button>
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
    </PrototypeDialog>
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
    <PrototypeDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.routing.manageTitle')}
      description={t('workspace.routing.manageDesc', {
        count: formatNumber(selectedIds.length, locale),
      })}
      contentClassName='sm:max-w-xl'
      footer={
        <>
          <button
            type='button'
            className='secondary-button'
            onClick={() => props.onOpenChange(false)}
          >
            {t('workspace.common.cancel')}
          </button>
          <button
            type='button'
            className='primary-button'
            disabled={saveMutation.isPending}
            onClick={handleSave}
          >
            {t('workspace.common.save')}
          </button>
        </>
      }
    >
      <div className='space-y-3'>
        {validationError ? (
          <div role='alert' className='form-error'>
            {validationError}
          </div>
        ) : null}

        <div className='channel-list'>
          {props.channels.map((ch) => {
            const checked = selectedIds.includes(ch.id)
            const uiLang = i18n.resolvedLanguage || i18n.language
            const sections = resolveWorkspaceQuoteSections(ch.quote, t, uiLang)
            return (
              <label key={ch.id} className='channel-row cursor-pointer'>
                <input
                  type='checkbox'
                  checked={checked}
                  onChange={() => toggleChannel(ch.id)}
                  aria-label={ch.name}
                  className='mt-0.5 size-4 rounded accent-sky-500'
                />
                <div className='min-w-0 grow space-y-1'>
                  <div className='flex items-center justify-between gap-2'>
                    <span className='channel-name'>{ch.name}</span>
                    <span className='channel-meta'>
                      <span>
                        {ch.success_rate !== null
                          ? `${formatNumber(ch.success_rate, locale)}%`
                          : t('workspace.routing.noData')}
                      </span>
                      <span>
                        {formatChannelLatency(
                          ch.latency_ms,
                          locale,
                          t('workspace.routing.noData')
                        )}
                      </span>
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
    </PrototypeDialog>
  )
}

export interface SmartRoutingPickerProps {
  model: WorkspaceModelItem
}

/**
 * Prototype-exact Toolbar ChannelPicker (`channel-source.css`) integrated with
 * `/api/mowan/workspace/routing` (A3). Visible whenever at least 1 channel is
 * available (`selectable_channel_count > 0`) so users can inspect channel
 * health, latency, and pricing even on single-channel models; hides when 0.
 */
export function SmartRoutingPicker(props: SmartRoutingPickerProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const [popoverOpen, setPopoverOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const [hoveredStrategy, setHoveredStrategy] =
    useState<AutoRoutingStrategy | null>(null)
  const [side, setSide] = useState<'top' | 'bottom'>('top')

  const selectable = props.model.selectable_channel_count > 0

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

  const activeSpec =
    SMART_ROUTING_STRATEGIES.find(
      (s) =>
        s.id ===
        (hoveredStrategy ??
          (activeStrategy === 'manual' ? autoStrategy : activeStrategy))
    ) ?? SMART_ROUTING_STRATEGIES[0]

  const popupWidth =
    typeof window === 'undefined'
      ? 380
      : Math.min(380, Math.max(window.innerWidth - 32, 240))

  return (
    <>
      <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
        <PopoverTrigger
          render={
            <button type='button' className='tool-pill' data-tool='channel'>
              <span className='channel-spark' aria-hidden='true'>
                <svg width='12' height='12' viewBox='0 0 1024 1024'>
                  <path
                    d='M512 64l118 330 330 118-330 118-118 330-118-330L64 512l330-118z'
                    fill='currentColor'
                  />
                </svg>
              </span>
              <span className='channel-text'>{buttonLabel}</span>
              <svg
                className='channel-chevron'
                width='10'
                height='10'
                viewBox='0 0 12 12'
                fill='none'
                aria-hidden='true'
              >
                <path
                  d='M3 4.5L6 7.5L9 4.5'
                  stroke='currentColor'
                  strokeWidth='1.5'
                  strokeLinecap='round'
                  strokeLinejoin='round'
                />
              </svg>
            </button>
          }
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            const above = rect.top - 24
            const below = window.innerHeight - rect.bottom - 24
            setSide(above < 360 && below > above ? 'bottom' : 'top')
          }}
        />
        <PopoverContent
          {...SCOPE_POPUP}
          side={side}
          align='start'
          sideOffset={14}
          collisionPadding={16}
          className='channel-popup'
          style={{ width: popupWidth }}
        >
          <div {...SCOPE_POPUP} className='popup-header'>
            <PopoverTitle {...SCOPE_POPUP} className='popup-title'>
              {t('workspace.routing.selectChannelTitle')}
            </PopoverTitle>
            <button
              {...SCOPE_POPUP}
              type='button'
              className='explain-link'
              onClick={() => {
                setPopoverOpen(false)
                setGuideOpen(true)
              }}
            >
              <CircleHelp size={14} aria-hidden='true' />
              <span>{t('workspace.routing.whatIsSmartRouting')}</span>
            </button>
          </div>

          <div {...SCOPE_POPUP} className='smart-section'>
            <div {...SCOPE_POPUP} className='smart-header'>
              <span {...SCOPE_POPUP} className='smart-title'>
                <ShieldCheck size={16} aria-hidden='true' />
                {t('workspace.routing.smartSectionTitle')}
              </span>
              <span {...SCOPE_POPUP} className='smart-badge'>
                {t('workspace.routing.autoFailoverBadge')}
              </span>
            </div>

            <div {...SCOPE_POPUP} className='smart-grid'>
              {SMART_ROUTING_STRATEGIES.map((spec) => {
                const selected = activeStrategy === spec.id
                const [color, path] = STRATEGY_ICONS[spec.id]
                return (
                  <button
                    key={spec.id}
                    {...SCOPE_POPUP}
                    type='button'
                    aria-pressed={selected}
                    className={`smart-cell ${selected ? 'smart-cell-selected' : ''}`}
                    onMouseEnter={() => setHoveredStrategy(spec.id)}
                    onMouseLeave={() => setHoveredStrategy(null)}
                    onClick={() => {
                      switchMutation.mutate({
                        strategy: spec.id,
                        manual_channel_id: null,
                      })
                      setPopoverOpen(false)
                    }}
                  >
                    <span
                      {...SCOPE_POPUP}
                      className='cell-icon'
                      style={{ color }}
                    >
                      <svg
                        width='16'
                        height='16'
                        viewBox='0 0 1024 1024'
                        aria-hidden='true'
                      >
                        <path d={path} fill='currentColor' />
                      </svg>
                    </span>
                    <span {...SCOPE_POPUP} className='cell-name'>
                      {t(spec.labelKey)}
                    </span>
                    {selected ? (
                      <Check
                        {...SCOPE_POPUP}
                        className='cell-check'
                        size={14}
                        aria-hidden='true'
                      />
                    ) : null}
                  </button>
                )
              })}
            </div>

            <div {...SCOPE_POPUP} className='smart-active-desc'>
              {(() => {
                if (hoveredStrategy) return t(activeSpec.shortDescKey)
                if (activeStrategy === 'manual') {
                  return t('workspace.routing.manualLockNotice')
                }
                return t('workspace.routing.settlementShortNotice', {
                  firstChannel:
                    view?.effective_first_channel?.name ??
                    t('workspace.routing.strategyBalanced'),
                })
              })()}
            </div>
          </div>

          <div {...SCOPE_POPUP} className='section-divider'>
            <span {...SCOPE_POPUP} className='divider-text'>
              {t('workspace.routing.manualSectionLabel')}
            </span>
            <button
              {...SCOPE_POPUP}
              type='button'
              className='manage-btn'
              aria-label={t('workspace.routing.manageChannelsBtn')}
              onClick={() => {
                setPopoverOpen(false)
                setManageOpen(true)
              }}
            >
              <svg
                width='12'
                height='12'
                viewBox='0 0 24 24'
                fill='none'
                stroke='currentColor'
                strokeWidth='2'
                strokeLinecap='round'
                strokeLinejoin='round'
                aria-hidden='true'
              >
                <path d='M12 15a3 3 0 100-6 3 3 0 000 6z' />
                <path d='M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 0011 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H5a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 006.6 11a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H11a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V11a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z' />
              </svg>
              <span>{t('workspace.routing.manageChannelsBtn')}</span>
            </button>
          </div>

          <div {...SCOPE_POPUP} className='channel-list'>
            {participatingChannels.map((ch) => {
              const isManualSelected =
                activeStrategy === 'manual' && view?.manual_channel_id === ch.id
              const uiLang = i18n.resolvedLanguage || i18n.language
              const sections = resolveWorkspaceQuoteSections(
                ch.quote,
                t,
                uiLang
              )
              const inlineSummary = formatWorkspaceQuoteInlineSummary(
                ch.quote,
                t,
                uiLang,
                t('workspace.routing.noData')
              )
              return (
                <button
                  key={ch.id}
                  {...SCOPE_POPUP}
                  type='button'
                  aria-pressed={isManualSelected}
                  className={`channel-item w-full ${isManualSelected ? 'channel-item-selected' : ''}`}
                  onClick={() => {
                    switchMutation.mutate({
                      strategy: 'manual',
                      manual_channel_id: ch.id,
                    })
                    setPopoverOpen(false)
                  }}
                >
                  <span {...SCOPE_CARD} className='qudao-ka'>
                    <span {...SCOPE_CARD} className='channel-header'>
                      <span {...SCOPE_CARD} className='channel-name'>
                        {ch.name}
                      </span>
                      <span {...SCOPE_CARD} className='channel-stats'>
                        <span
                          {...SCOPE_CARD}
                          className={`stat-item success-rate ${getSuccessRateClassName(ch.success_rate)}`}
                        >
                          {ch.success_rate !== null
                            ? `★ ${formatNumber(ch.success_rate, locale)}%`
                            : t('workspace.routing.noData')}
                        </span>
                        <span
                          {...SCOPE_CARD}
                          className='stat-item response-time'
                        >
                          <Clock3 size={12} aria-hidden='true' />
                          {formatChannelLatency(
                            ch.latency_ms,
                            locale,
                            t('workspace.routing.noData')
                          )}
                        </span>
                      </span>
                    </span>
                    <span
                      {...SCOPE_CARD}
                      className='ws-channel-quote'
                      title={inlineSummary}
                    >
                      {sections.length > 0 ? (
                        sections.map((section) => {
                          const sectionKey = `${section.heading || 'base'}-${section.rows.map((r) => `${r.label}:${r.value}`).join('|')}`
                          return (
                            <span
                              key={sectionKey}
                              {...SCOPE_CARD}
                              className='io-line'
                            >
                              {section.heading ? (
                                <span {...SCOPE_CARD} className='tier-title'>
                                  {section.heading}
                                </span>
                              ) : null}
                              <span
                                {...SCOPE_CARD}
                                className='channel-price io-line'
                              >
                                ⚡{' '}
                                {section.rows
                                  .map((row) => `${row.label}: ${row.value}`)
                                  .join(' · ')}
                              </span>
                            </span>
                          )
                        })
                      ) : (
                        <span {...SCOPE_CARD} className='channel-price io-line'>
                          {t('workspace.routing.noData')}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              )
            })}
            {participatingChannels.length === 0 ? (
              <p {...SCOPE_POPUP} className='channel-empty-tip'>
                {t('workspace.routing.noData')}
              </p>
            ) : null}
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
