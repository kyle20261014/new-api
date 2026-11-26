import {
  parseTiersFromExpr,
  splitBillingExprAndRequestRules,
} from '@/features/pricing/lib/billing-expr'
import { formatBillingCondition } from '@/features/pricing/lib/billing-expression/condition-display'
import { compileBillingExpression } from '@/features/pricing/lib/billing-expression/parser'
import type { ExpressionNode } from '@/features/pricing/lib/billing-expression/types'
import {
  getDynamicPriceEntries,
  getDynamicPriceUnitLabelKey,
} from '@/features/pricing/lib/dynamic-price'
import { getTaskPricingDisplayTiers } from '@/features/pricing/lib/task-matrix-display'
import {
  taskPriceLabel,
  taskTierConditions,
  taskUsageUnitLabel,
} from '@/features/pricing/lib/task-price-display'

import type { RoutingCandidate } from './types'

function multiplicationFactors(node: ExpressionNode): ExpressionNode[] {
  if (node.kind === 'binary' && node.operator === '*') {
    return [
      ...multiplicationFactors(node.left),
      ...multiplicationFactors(node.right),
    ]
  }
  return [node]
}

export type CandidatePriceRow = {
  label: string
  value: string
}

export type CandidatePriceSection = {
  heading: string
  rows: CandidatePriceRow[]
}

function formatTierHeading(
  tier:
    | ReturnType<typeof parseTiersFromExpr>[number]
    | ReturnType<typeof getTaskPricingDisplayTiers>[number],
  tiersCount: number,
  usageSchema: NonNullable<
    RoutingCandidate['quote']['expression']
  >['usage_schema'],
  language: string,
  t: (key: string) => string
): string {
  if ('unitPrices' in tier && typeof tier.unitPrices === 'object') {
    const condition = taskTierConditions(
      tier as ReturnType<typeof getTaskPricingDisplayTiers>[number],
      usageSchema,
      language,
      t
    )
    if (condition) return condition
    return tiersCount > 1 ? tier.label : ''
  }
  if (tier.conditionText) {
    return (
      formatBillingCondition(tier.conditionText, t, language) ??
      tier.conditionText
    )
  }
  const condition = tier.conditions
    .map((c) => ('var' in c ? `${c.var} ${c.op} ${c.value}` : ''))
    .filter(Boolean)
    .join(' · ')
  if (condition) return condition
  return tiersCount > 1 ? tier.label : ''
}

function buildQuotePricingParts(
  quote: RoutingCandidate['quote'],
  t: (key: string) => string,
  language: string,
  locale: string
): { sections: CandidatePriceSection[]; flat: CandidatePriceRow[] } | null {
  if (quote.reason === 'provider_usage_incompatible') {
    return { sections: [], flat: [] }
  }
  const expression = quote.expression
  if (!expression) return null

  const compiled = compileBillingExpression(expression.rule)
  if (compiled.status !== 'ready') return { sections: [], flat: [] }
  const split = splitBillingExprAndRequestRules(expression.rule)
  // Only multiplication factors at the fee root are additional charges.
  // Traces inside a tier or inside a factor's condition are not price structure.
  const factors = new Set(multiplicationFactors(compiled.ast))
  const requestRules = compiled.requestRules.filter((rule) =>
    factors.has(rule.node)
  )
  // Nested traced rules need the complete expression, not a partial unit price.
  if (
    requestRules.length !== compiled.requestRules.length ||
    (requestRules.length && !split.requestRuleExpr)
  ) {
    return { sections: [], flat: [] }
  }
  if (split.requestRuleExpr) {
    const removed = compileBillingExpression(split.requestRuleExpr)
    // Every stripped factor needs one displayed root rule, including untraced syntax.
    if (
      removed.status !== 'ready' ||
      !multiplicationFactors(removed.ast).every((node) =>
        removed.requestRules.some((rule) => rule.node === node)
      ) ||
      removed.requestRules.length !== requestRules.length
    ) {
      return { sections: [], flat: [] }
    }
  }
  const tiers = expression.task
    ? getTaskPricingDisplayTiers(split.billingExpr, expression.usage_schema)
    : parseTiersFromExpr(split.billingExpr)

  const sections: CandidatePriceSection[] = []
  const flat: CandidatePriceRow[] = []

  for (const tier of tiers) {
    const heading = formatTierHeading(
      tier,
      tiers.length,
      expression.usage_schema,
      language,
      t
    )
    const entries = getDynamicPriceEntries(tier, {
      tokenUnit: 'M',
      groupRatioMultiplier: expression.group_ratio,
      usageSchema: expression.usage_schema,
    })
    if (!entries.length) continue

    const useSectionHeader =
      tiers.length > 1 || (Boolean(heading) && entries.length > 1)
    const tierRows: CandidatePriceRow[] = []

    for (const entry of entries) {
      const label =
        entry.labelKind === 'schema'
          ? taskPriceLabel(entry.description, entry.label, language)
          : t(entry.label)
      const conciseLabel =
        entry.labelKind === 'schema'
          ? label
          : t(entry.shortLabel || entry.label)
      const unit = taskUsageUnitLabel(
        entry,
        language,
        t(getDynamicPriceUnitLabelKey(entry) ?? '1M token')
      )
      const value = `${entry.formatted} / ${unit}`

      flat.push({
        label: [requestRules.length ? t('Base price') : '', heading, label]
          .filter(Boolean)
          .join(' · '),
        value,
      })

      tierRows.push({
        label: useSectionHeader
          ? conciseLabel
          : [requestRules.length ? t('Base price') : '', heading, label]
              .filter(Boolean)
              .join(' · '),
        value,
      })
    }

    const sectionHeading = useSectionHeader
      ? [requestRules.length ? t('Base price') : '', heading]
          .filter(Boolean)
          .join(' · ')
      : ''

    const previousSection = sections.at(-1)
    if (!sectionHeading && previousSection && !previousSection.heading) {
      previousSection.rows.push(...tierRows)
    } else {
      sections.push({ heading: sectionHeading, rows: tierRows })
    }
  }

  if (!flat.length) return { sections: [], flat: [] }

  const ruleRows = requestRules.map((rule) => {
    const condition = compiled.source.slice(
      rule.condition.start,
      rule.condition.end
    )
    const description = formatBillingCondition(condition, t, language)
    const displayCondition =
      description && !description.includes('{{') ? description : condition
    return {
      label: `${t('Request pricing rule')} · ${displayCondition}`,
      value: `×${new Intl.NumberFormat(locale, { maximumSignificantDigits: 21, useGrouping: false }).format(rule.multiplier)} · ${t('Otherwise ×1')}`,
    }
  })

  if (ruleRows.length) {
    flat.push(...ruleRows)
    const tailSection = sections.at(-1)
    if (tailSection && !tailSection.heading) {
      tailSection.rows.push(...ruleRows)
    } else {
      sections.push({ heading: '', rows: ruleRows })
    }
  }

  return { sections, flat }
}

export function candidatePriceSections(
  quote: RoutingCandidate['quote'],
  t: (key: string) => string,
  language: string,
  locale: string
): CandidatePriceSection[] {
  const built = buildQuotePricingParts(quote, t, language, locale)
  if (built) return built.sections
  const rows = candidatePriceRows(quote, t, language, locale)
  return rows.length ? [{ heading: '', rows }] : []
}

export function candidatePriceRows(
  quote: RoutingCandidate['quote'],
  t: (key: string) => string,
  language: string,
  locale: string
): CandidatePriceRow[] {
  const built = buildQuotePricingParts(quote, t, language, locale)
  if (built) return built.flat
  const labels: Record<string, string> = {
    input: 'Input tokens',
    output: 'Output tokens',
    cache_read: 'Cache read price',
    cache_write: 'Cache write',
    cache_write_1h: 'Cache Write (1h)',
    cache_write_12h: 'Cache Write (12h)',
    image_input: 'Image input',
    audio_input: 'Audio input',
    audio_output: 'Audio output',
    request: 'Request',
    request_rule: 'Request pricing rule',
  }
  const units: Record<string, string> = {
    'USD/1M tokens': '1M token',
    'USD/request': 'Request',
    'USD/image': 'Image',
    multiplier: 'Multiplier',
  }
  const format = (value: number, unit: string) =>
    new Intl.NumberFormat(
      locale,
      unit === 'multiplier'
        ? { maximumFractionDigits: 8 }
        : {
            style: 'currency',
            currency: quote.currency,
            maximumFractionDigits: 8,
          }
    ).format(value)
  return quote.prices.flatMap((price) => {
    let value: string | null = null
    if (typeof price.amount === 'number' && Number.isFinite(price.amount)) {
      value = format(price.amount, price.unit)
    } else if (
      typeof price.min === 'number' &&
      typeof price.max === 'number' &&
      Number.isFinite(price.min) &&
      Number.isFinite(price.max)
    ) {
      value = `${format(price.min, price.unit)} – ${format(price.max, price.unit)}`
    }
    return value === null && price.rule
      ? []
      : [
          {
            label: t(labels[price.label] ?? price.label),
            value: `${value ?? t('Unknown')} / ${t(units[price.unit] ?? price.unit)}${price.rule ? ` · ${price.rule}` : ''}`,
          },
        ]
  })
}
