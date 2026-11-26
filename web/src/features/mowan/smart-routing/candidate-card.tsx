import { Info } from 'lucide-react'
import { Fragment, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Checkbox } from '@/components/ui/checkbox'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import { candidatePriceRows, candidatePriceSections } from './candidate-prices'
import { routingReasonLabel } from './labels'
import type { RoutingCandidate, RoutingHealth, RoutingMetrics } from './types'

const HEALTH_STYLES: Record<
  RoutingHealth,
  { accent: string; pill: string; dot: string }
> = {
  normal: {
    accent: 'bg-emerald-500',
    pill: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  congested: {
    accent: 'bg-amber-400',
    pill: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  soft_offline: {
    accent: 'bg-rose-400',
    pill: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
    dot: 'bg-rose-500',
  },
  degraded: {
    accent: 'bg-orange-400',
    pill: 'bg-orange-500/12 text-orange-700 dark:text-orange-300',
    dot: 'bg-orange-500',
  },
  unknown: {
    accent: 'bg-muted-foreground/30',
    pill: 'bg-muted text-muted-foreground',
    dot: 'bg-muted-foreground/60',
  },
}

function successRateTone(value: number | null) {
  if (value === null) {
    return {
      pill: 'bg-muted/70 text-muted-foreground',
      dot: 'bg-muted-foreground/50',
    }
  }
  if (value >= 0.9) {
    return {
      pill: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
      dot: 'bg-emerald-500',
    }
  }
  if (value >= 0.6) {
    return {
      pill: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
      dot: 'bg-amber-500',
    }
  }
  return {
    pill: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
    dot: 'bg-rose-500',
  }
}

function formatDurationBadge(
  ms: number | null,
  locale: string,
  unknownLabel: string,
  formatSeconds: (seconds: string) => string,
  formatMinutesSeconds: (minutes: string, seconds: string) => string
) {
  if (ms === null) return unknownLabel
  if (ms < 1000) return `${formatNumber(ms, locale)} ms`
  const totalSeconds = ms / 1000
  if (totalSeconds < 60) {
    const formatted = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 1,
    }).format(totalSeconds)
    return formatSeconds(formatted)
  }
  const minutes = Math.floor(totalSeconds / 60)
  const remainder = Math.round(totalSeconds % 60)
  return formatMinutesSeconds(
    formatNumber(minutes, locale),
    formatNumber(remainder, locale)
  )
}

export function CandidateCard(props: {
  candidate: RoutingCandidate
  selected?: boolean
  onSelect?: (checked: boolean) => void
  selectionDisabled?: boolean
  selectionHint?: string
  allowUnavailableSelection?: boolean
  showModel?: boolean
}) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage || i18n.language || 'en'
  const locale = toIntlLocale(language) ?? 'en'
  const candidate = props.candidate
  const quote = candidate.quote
  const priceLines = candidatePriceRows(quote, t, language, locale)
  const priceSections = candidatePriceSections(quote, t, language, locale)
  const number = (value: number) => formatNumber(value, locale)
  const percent = (value: number | null) =>
    value === null
      ? t('Unknown')
      : new Intl.NumberFormat(locale, {
          style: 'percent',
          maximumFractionDigits: 2,
        }).format(value)
  const responseLabels = {
    ttft: t('Time to start replying · Last hour'),
    response: t('Time to return a result · Last hour'),
    task_terminal: t('Task completion time · Last hour'),
  }
  const healthLabels = {
    normal: t('Healthy'),
    congested: t('Congested'),
    soft_offline: t('Temporarily offline'),
    unknown: t('Unknown'),
    degraded: t('Degraded'),
  }
  const healthStyle = HEALTH_STYLES[candidate.health]
  const successTone = successRateTone(candidate.metrics.success_24h)
  const isCheckboxDisabled =
    props.selectionDisabled ||
    (!props.allowUnavailableSelection &&
      !candidate.available &&
      !props.selected)
  const canToggleCard = Boolean(props.onSelect && !isCheckboxDisabled)

  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    if (!canToggleCard) return
    const target = event.target as HTMLElement | null
    if (
      target?.closest(
        'button, a, input, label, summary, details, [role="checkbox"], [data-slot="checkbox"]'
      )
    ) {
      return
    }
    props.onSelect?.(!props.selected)
  }

  const metricDetails = (metrics: RoutingMetrics) => (
    <dl className='space-y-1 text-xs'>
      <div>
        <dt className='inline'>{responseLabels[metrics.response_kind]}: </dt>
        <dd className='inline'>
          {metrics.response_ms_1h === null
            ? t('Unknown')
            : `${number(metrics.response_ms_1h)} ms`}{' '}
          ·{' '}
          {t('Calls counted: {{count}}', {
            count: number(metrics.response_samples_1h),
          })}
        </dd>
      </div>
      <div>
        <dt className='inline'>{t('Call success rate · Last 24 hours')}: </dt>
        <dd className='inline'>
          {percent(metrics.success_24h)} ·{' '}
          {t('Calls counted: {{count}}', {
            count: number(metrics.samples_24h),
          })}
        </dd>
      </div>
      <div>
        <dt className='inline'>{t('Updated')}: </dt>
        <dd className='inline'>
          {metrics.updated_at === null
            ? t('Unknown')
            : new Date(metrics.updated_at * 1000).toLocaleString(locale)}
          {metrics.stale && ` · ${t('Older data, for reference only')}`}
        </dd>
      </div>
      {metrics.submission_ms_1h != null && (
        <div>
          {t('Submission time · Last hour')}: {number(metrics.submission_ms_1h)}{' '}
          ms
        </div>
      )}
    </dl>
  )
  const rules = [
    ...new Set(
      [
        quote.expression?.rule,
        ...quote.prices.map((price) => price.rule),
      ].filter((rule): rule is string => !!rule)
    ),
  ]
  const hasPriceDetails =
    rules.length > 0 ||
    Boolean(quote.reason) ||
    Boolean(candidate.variants?.some((variant) => variant.quote?.expression))

  const formattedResponseTime = formatDurationBadge(
    candidate.metrics.response_ms_1h,
    locale,
    t('Unknown'),
    (seconds) => t('{{seconds}} s', { seconds }),
    (minutes, seconds) => t('{{minutes}}m {{seconds}}s', { minutes, seconds })
  )

  return (
    <article
      onClick={handleCardClick}
      className={cn(
        'bg-card relative grid min-w-0 overflow-hidden rounded-xl border text-sm transition-colors @container',
        props.selected
          ? 'border-sky-500/60 shadow-2xs'
          : 'border-border/80 hover:border-border',
        canToggleCard && 'cursor-pointer'
      )}
    >
      <span
        aria-hidden='true'
        className={cn(
          'pointer-events-none absolute inset-y-0 left-0 w-[3px]',
          healthStyle.accent
        )}
      />
      <div className='grid min-w-0 @min-[480px]:grid-cols-[minmax(188px,0.76fr)_minmax(0,1.24fr)]'>
        <div
          className={cn(
            'min-w-0 space-y-1.5 py-2.5 pr-3 pl-3.5',
            props.selected
              ? 'bg-sky-500/[0.06] dark:bg-sky-400/[0.09]'
              : 'bg-muted/20'
          )}
        >
          <div className='flex min-w-0 items-start gap-2'>
            {props.onSelect && (
              <Checkbox
                className='mt-0.5 shrink-0'
                checked={!!props.selected}
                disabled={isCheckboxDisabled}
                onCheckedChange={(checked) =>
                  props.onSelect?.(checked === true)
                }
                aria-label={t('Select {{model}} / {{group}}', {
                  model: candidate.model,
                  group: candidate.group,
                })}
              />
            )}
            {props.showModel && candidate.icon && (
              <span className='mt-0.5 shrink-0' aria-hidden='true'>
                {getLobeIcon(candidate.icon, 16)}
              </span>
            )}
            <div className='min-w-0 flex-1'>
              <h4 className='text-[13px] leading-snug font-semibold break-all'>
                {candidate.group}
              </h4>
              {props.showModel && (
                <p className='text-muted-foreground text-[11px] break-all'>
                  {candidate.display_name || candidate.model}
                </p>
              )}
            </div>
            <span
              className={cn(
                'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
                healthStyle.pill
              )}
            >
              <span
                className={cn('size-1.5 rounded-full', healthStyle.dot)}
                aria-hidden='true'
              />
              {healthLabels[candidate.health]}
            </span>
          </div>
          <div className='flex flex-col items-start gap-1 text-[11px] tabular-nums'>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-medium',
                successTone.pill
              )}
              title={t('Call success rate · Last 24 hours')}
            >
              <span
                className={cn('size-1.5 rounded-full', successTone.dot)}
                aria-hidden='true'
              />
              <span>
                {t('Success rate')}{' '}
                <strong className='font-semibold'>
                  {percent(candidate.metrics.success_24h)}
                </strong>
              </span>
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-medium',
                candidate.metrics.response_ms_1h === null
                  ? 'bg-muted/70 text-muted-foreground'
                  : 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
              )}
              title={responseLabels[candidate.metrics.response_kind]}
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  candidate.metrics.response_ms_1h === null
                    ? 'bg-muted-foreground/50'
                    : 'bg-sky-500'
                )}
                aria-hidden='true'
              />
              <span>
                {candidate.metrics.response_kind === 'ttft'
                  ? t('Time to first token')
                  : t('Response time')}{' '}
                <strong className='font-semibold'>
                  {formattedResponseTime}
                </strong>
              </span>
            </span>
          </div>
          {!candidate.available && (
            <p className='text-destructive text-[11px] font-medium'>
              {t('Unavailable')}
            </p>
          )}
          {props.selectionHint && (
            <p className='bg-muted/60 text-muted-foreground inline-block rounded-md px-2 py-0.5 text-[11px] leading-snug'>
              {props.selectionHint}
            </p>
          )}
        </div>
        <div className='relative min-w-0 border-t px-3 py-2.5 @min-[480px]:border-t-0 @min-[480px]:border-l'>
          <div className='absolute top-2.5 right-2.5 z-10 flex items-center gap-0.5'>
            <CopyButton
              value={
                priceLines.length
                  ? priceLines
                      .map((price) => `${price.label}: ${price.value}`)
                      .join('\n')
                  : [
                      rules.length
                        ? t('Special pricing')
                        : t('Price unavailable'),
                      quote.reason ? routingReasonLabel(quote.reason, t) : '',
                      ...rules,
                    ]
                      .filter(Boolean)
                      .join('\n')
              }
              aria-label={t('Copy effective prices')}
              size='icon'
              className='text-muted-foreground hover:text-foreground size-6 shrink-0'
            />
          </div>
          {priceSections.length > 0 ? (
            <div className='border-border/65 bg-muted/20 mr-14 overflow-hidden rounded-lg border'>
              <table className='w-full table-fixed text-start text-xs'>
                <caption className='sr-only'>{t('Current prices')}</caption>
                <thead className='bg-muted/45 text-muted-foreground border-border/50 border-b text-[11px]'>
                  <tr>
                    <th
                      scope='col'
                      className='w-[46%] px-2.5 py-1 text-start font-medium'
                    >
                      {t('Specification')}
                    </th>
                    <th
                      scope='col'
                      className='px-2.5 py-1 text-start font-medium'
                    >
                      {t('Price')}
                    </th>
                  </tr>
                </thead>
                <tbody className='divide-border/50 divide-y'>
                  {priceSections.map((section) => (
                    <Fragment
                      key={
                        section.heading ||
                        section.rows
                          .map((row) => `${row.label}:${row.value}`)
                          .join('|')
                      }
                    >
                      {section.heading && (
                        <tr className='bg-muted/35'>
                          <th
                            colSpan={2}
                            scope='colgroup'
                            className='text-muted-foreground px-2.5 py-1 text-start text-[11px] font-medium break-words'
                          >
                            {section.heading}
                          </th>
                        </tr>
                      )}
                      {section.rows.map((price) => (
                        <tr
                          key={`${section.heading}:${price.label}:${price.value}`}
                        >
                          <th
                            scope='row'
                            className='text-muted-foreground px-2.5 py-1.5 text-start font-normal break-words'
                          >
                            {price.label}
                          </th>
                          <td className='px-2.5 py-1.5 font-medium break-words tabular-nums'>
                            {price.value}
                          </td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className='text-muted-foreground mr-14 space-y-1 py-1.5 text-xs'>
              <p className='text-foreground/80 font-medium'>
                {rules.length ? t('Special pricing') : t('Price unavailable')}
              </p>
              {quote.reason && <p>{routingReasonLabel(quote.reason, t)}</p>}
            </div>
          )}
          <details className='text-muted-foreground text-xs'>
            <summary
              aria-label={t('Pricing details')}
              className='text-muted-foreground hover:text-foreground absolute top-2.5 right-9 flex size-6 cursor-pointer list-none items-center justify-center rounded-md focus-visible:outline-2 [&::-webkit-details-marker]:hidden'
            >
              <Info className='size-3.5' aria-hidden='true' />
            </summary>
            <div className='mt-2 space-y-2 border-t pt-2'>
              {hasPriceDetails && (
                <div className='space-y-1.5'>
                  {priceLines.length > 0 && quote.reason && (
                    <p>{routingReasonLabel(quote.reason, t)}</p>
                  )}
                  {quote.expression && (
                    <p>
                      {t('Group ratio')}: {number(quote.expression.group_ratio)}
                    </p>
                  )}
                  {rules.map((rule) => (
                    <pre
                      key={rule}
                      className='bg-muted my-1.5 max-h-40 overflow-auto rounded p-2 font-mono text-[11px] break-all whitespace-pre-wrap'
                    >
                      {rule}
                    </pre>
                  ))}
                  {candidate.variants
                    ?.filter(
                      (variant) =>
                        variant.quote?.expression &&
                        quote.expression?.rule !== variant.quote.expression.rule
                    )
                    .map((variant) => (
                      <section
                        key={`${variant.provider_key}:${variant.operation_key}:${variant.protocol_class}`}
                        className='mt-2 space-y-1'
                      >
                        <p className='font-medium'>
                          {variant.provider_key} · {variant.operation_key} ·{' '}
                          {variant.protocol_class}
                        </p>
                        {variant.quote &&
                          candidatePriceRows(
                            variant.quote,
                            t,
                            language,
                            locale
                          ).map((row) => (
                            <p key={`${row.label}:${row.value}`}>
                              {row.label}: {row.value}
                            </p>
                          ))}
                        <pre className='max-h-40 overflow-auto break-all whitespace-pre-wrap'>
                          {variant.quote?.expression?.rule}
                        </pre>
                      </section>
                    ))}
                </div>
              )}
              <section
                aria-label={t('Protocol observations')}
                className={cn(
                  'space-y-1.5',
                  hasPriceDetails && 'border-t pt-2'
                )}
              >
                <h5 className='text-foreground/80 text-[11px] font-medium'>
                  {t('Protocol observations')}
                </h5>
                {candidate.reason && (
                  <p>{routingReasonLabel(candidate.reason, t)}</p>
                )}
                {!candidate.variants?.length &&
                  metricDetails(candidate.metrics)}
                {!!candidate.variants?.length && (
                  <ul className='space-y-2'>
                    {candidate.variants.map((variant) => (
                      <li
                        key={`${variant.provider_key}:${variant.operation_key}:${variant.protocol_class}`}
                        className='space-y-1 break-words'
                      >
                        <p className='text-foreground font-medium'>
                          {variant.provider_key} · {variant.operation_key} ·{' '}
                          {variant.protocol_class} ·{' '}
                          {healthLabels[variant.health]}
                        </p>
                        {metricDetails(variant)}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </details>
        </div>
      </div>
    </article>
  )
}
