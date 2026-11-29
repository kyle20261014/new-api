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
import {
  candidatePriceRows,
  candidatePriceSections,
  type CandidatePriceRow,
  type CandidatePriceSection,
} from '@/features/mowan/smart-routing/candidate-prices'
import type { RoutingCandidate } from '@/features/mowan/smart-routing/types'
import { toIntlLocale } from '@/i18n/languages'

import type { WorkspaceCatalogQuote } from '../types'

function normalizeQuoteCurrency(
  raw: string | undefined
): RoutingCandidate['quote']['currency'] {
  const trimmed = raw?.trim().toUpperCase() ?? ''
  if (/^[A-Z]{3}$/.test(trimmed)) {
    return trimmed as RoutingCandidate['quote']['currency']
  }
  return 'USD'
}

function toRoutingCandidateQuote(
  quote: WorkspaceCatalogQuote
): RoutingCandidate['quote'] {
  return {
    comparison: quote.comparison,
    reason: quote.reason,
    estimated_total: quote.estimated_total,
    currency: normalizeQuoteCurrency(quote.currency),
    prices: quote.prices,
    expression: quote.expression,
  }
}

export function resolveWorkspaceQuoteSections(
  quote: WorkspaceCatalogQuote,
  t: (key: string) => string,
  language: string | undefined
): CandidatePriceSection[] {
  const uiLang = language || 'en'
  const locale = toIntlLocale(uiLang) ?? 'en-US'
  return candidatePriceSections(
    toRoutingCandidateQuote(quote),
    t,
    uiLang,
    locale
  )
}

export function resolveWorkspaceQuoteRows(
  quote: WorkspaceCatalogQuote,
  t: (key: string) => string,
  language: string | undefined
): CandidatePriceRow[] {
  const uiLang = language || 'en'
  const locale = toIntlLocale(uiLang) ?? 'en-US'
  return candidatePriceRows(toRoutingCandidateQuote(quote), t, uiLang, locale)
}

export function formatWorkspaceQuoteInlineSummary(
  quote: WorkspaceCatalogQuote,
  t: (key: string) => string,
  language: string | undefined,
  noDataText: string
): string {
  const rows = resolveWorkspaceQuoteRows(quote, t, language)
  if (rows.length === 0) {
    return noDataText
  }
  return rows.map((row) => `${row.label}: ${row.value}`).join(' · ')
}
