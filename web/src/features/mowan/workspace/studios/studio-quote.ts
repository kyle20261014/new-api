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
import { formatNumber } from '@/lib/format'

import type { WorkspaceCatalogQuote } from '../types'

export interface FormatCatalogQuoteOptions {
  multiplier?: number
  locale?: string
  /** Optional estimated token count for chat-based tools (e.g. AI lyrics). */
  estimatedInputTokens?: number
  estimatedOutputTokens?: number
  /** Optional billable character count for per-character / per-1M-char TTS pricing. */
  billableChars?: number
}

function formatQuoteAmount(
  amount: number,
  currency: string,
  locale?: string
): string {
  const safeAmount = Math.max(0, amount)
  let formatted: string
  if (safeAmount > 0 && safeAmount < 0.01) {
    formatted = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    }).format(safeAmount)
  } else {
    formatted = formatNumber(safeAmount, locale)
  }
  const code = (currency || 'USD').trim().toUpperCase()
  return `${formatted} ${code}`
}

/**
 * Computes a clean, currency-aware real-time cost string from `WorkspaceCatalogQuote`
 * without duplicating currency symbols (W-25 / W-37 / W-42).
 * Returns `null` when no numeric estimate can be derived.
 */
export function formatCatalogQuote(
  quote: WorkspaceCatalogQuote | undefined | null,
  options: FormatCatalogQuoteOptions = {}
): string | null {
  if (!quote) return null
  const currency = quote.currency || 'USD'
  const multiplier =
    typeof options.multiplier === 'number' &&
    Number.isFinite(options.multiplier) &&
    options.multiplier > 0
      ? options.multiplier
      : 1

  // 1. Direct estimated_total from gateway catalog quote
  if (
    typeof quote.estimated_total === 'number' &&
    Number.isFinite(quote.estimated_total) &&
    quote.estimated_total > 0
  ) {
    return formatQuoteAmount(
      quote.estimated_total * multiplier,
      currency,
      options.locale
    )
  }

  const prices = quote.prices ?? []
  if (prices.length === 0) return null

  // 2. Token-based estimation for chat writing models (e.g. LyricsGeneratorDialog)
  if (
    (options.estimatedInputTokens ?? 0) > 0 ||
    (options.estimatedOutputTokens ?? 0) > 0
  ) {
    const inPrice = prices.find(
      (p) =>
        p.label === 'input' &&
        typeof p.amount === 'number' &&
        Number.isFinite(p.amount)
    )
    const outPrice = prices.find(
      (p) =>
        p.label === 'output' &&
        typeof p.amount === 'number' &&
        Number.isFinite(p.amount)
    )
    if (inPrice || outPrice) {
      const inAmt =
        ((options.estimatedInputTokens ?? 0) / 1_000_000) *
        (inPrice?.amount ?? 0)
      const outAmt =
        ((options.estimatedOutputTokens ?? 0) / 1_000_000) *
        (outPrice?.amount ?? inPrice?.amount ?? 0)
      const total = (inAmt + outAmt) * multiplier
      if (total > 0) {
        return formatQuoteAmount(total, currency, options.locale)
      }
    }
  }

  // 3. Per-request / per-unit / single fixed price entry
  const directPrice = prices.find(
    (p) =>
      p.unit !== 'multiplier' &&
      typeof p.amount === 'number' &&
      Number.isFinite(p.amount) &&
      p.amount > 0
  )
  if (directPrice && typeof directPrice.amount === 'number') {
    const unitLower = (directPrice.unit || '').toLowerCase()
    if (unitLower.includes('1m') && (options.billableChars ?? 0) > 0) {
      const charTotal =
        ((options.billableChars ?? 0) / 1_000_000) *
        directPrice.amount *
        multiplier
      if (charTotal > 0) {
        return formatQuoteAmount(charTotal, currency, options.locale)
      }
    }
    if (!unitLower.includes('1m')) {
      return formatQuoteAmount(
        directPrice.amount * multiplier,
        currency,
        options.locale
      )
    }
  }

  // 4. Min–max price range fallback
  const rangePrice = prices.find(
    (p) =>
      p.unit !== 'multiplier' &&
      typeof p.min === 'number' &&
      typeof p.max === 'number' &&
      Number.isFinite(p.min) &&
      Number.isFinite(p.max) &&
      p.max > 0
  )
  if (
    rangePrice &&
    typeof rangePrice.min === 'number' &&
    typeof rangePrice.max === 'number'
  ) {
    const unitLower = (rangePrice.unit || '').toLowerCase()
    if (!unitLower.includes('1m')) {
      const minText = formatNumber(rangePrice.min * multiplier, options.locale)
      const maxText = formatNumber(rangePrice.max * multiplier, options.locale)
      const code = currency.trim().toUpperCase()
      return `${minText}–${maxText} ${code}`
    }
  }

  return null
}
