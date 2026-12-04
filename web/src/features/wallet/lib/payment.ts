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
import { getServerMessage } from '@/lib/server-error-message'

import {
  PAYMENT_TYPES,
  DEFAULT_PRESET_MULTIPLIERS,
  DEFAULT_PAYMENT_TYPE,
  DEFAULT_MIN_TOPUP,
} from '../constants'
import type { PaymentMethod, PresetAmount, TopupInfo } from '../types'

// ============================================================================
// Payment Processing Functions
// ============================================================================

/**
 * Payment endpoints answer errors as {"message": "error", "data": text}. When
 * the response also carries a message_key, this is its translation; callers
 * fall back to the text they already read.
 */
export function getPaymentErrorTranslation(
  response: unknown
): string | undefined {
  if (!response || typeof response !== 'object') return undefined
  const body = response as Record<string, unknown>
  if (typeof body.message_key !== 'string' || !body.message_key) {
    return undefined
  }
  return getServerMessage(body)
}

/**
 * Check if browser is Safari
 */
function isSafariBrowser(): boolean {
  return (
    navigator.userAgent.includes('Safari') &&
    !navigator.userAgent.includes('Chrome')
  )
}

/**
 * Submit payment form (for non-Stripe payments)
 */
export function submitPaymentForm(
  url: string,
  params: Record<string, unknown>
): void {
  const form = document.createElement('form')
  form.action = url
  form.method = 'POST'

  // Don't open in new tab for Safari
  if (!isSafariBrowser()) {
    form.target = '_blank'
  }

  // Add form parameters
  Object.entries(params).forEach(([key, value]) => {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = key
    input.value = String(value)
    form.appendChild(input)
  })

  document.body.appendChild(form)
  form.submit()
  document.body.removeChild(form)
}

/**
 * Check if payment method is Stripe
 */
export function isStripePayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.STRIPE
}

/**
 * Check if payment method is Waffo
 */
export function isWaffoPayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.WAFFO
}

/**
 * Check if payment method is Waffo Pancake
 *
 * Pancake is a metered-style payment that goes through a dedicated checkout
 * URL flow rather than the generic epay form submission, so it must be
 * special-cased in payment dispatch logic.
 */
export function isWaffoPancakePayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.WAFFO_PANCAKE
}

/**
 * Check if payment method is YundingPay
 */
export function isYundingPayment(paymentType: string): boolean {
  return paymentType === PAYMENT_TYPES.YUNDING
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase()
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '[::1]' ||
    normalized === '::1'
  )
}

/**
 * Allow https redirect targets (or loopback http in local dev/tests) without userinfo.
 */
export function isSafeHttpPaymentUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) {
    return false
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.username || parsed.password) {
      return false
    }
    if (parsed.protocol === 'https:') {
      return Boolean(parsed.hostname)
    }
    return parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname)
  } catch {
    return false
  }
}

/**
 * Pre-open a blank tab synchronously inside the user click handler so browsers
 * do not block the checkout redirect after the async order creation finishes.
 */
export function openPaymentPopup(): Window | null {
  if (typeof window === 'undefined') {
    return null
  }
  const popup = window.open('', '_blank')
  if (popup) {
    try {
      popup.opener = null
    } catch {
      // Ignore cross-origin or readonly opener environments.
    }
  }
  return popup
}

export function closePaymentPopup(popup: Window | null): void {
  if (!popup || popup.closed) {
    return
  }
  try {
    popup.close()
  } catch {
    // Ignore close errors.
  }
}

/**
 * Navigate a pre-opened popup to a validated checkout URL, falling back to
 * same-tab navigation if popups were blocked.
 */
export function navigatePaymentPopup(
  popup: Window | null,
  url: string
): boolean {
  if (!isSafeHttpPaymentUrl(url)) {
    closePaymentPopup(popup)
    return false
  }
  if (popup && !popup.closed) {
    popup.location.replace(url)
    return true
  }
  window.location.href = url
  return true
}

export interface PaymentProcessors {
  regular: (topupAmount: number, paymentType: string) => Promise<boolean>
  waffo: (topupAmount: number, payMethodIndex: number) => Promise<boolean>
  waffoPancake: (topupAmount: number) => Promise<boolean>
  yunding?: (
    topupAmount: number,
    payMethodIndex: number,
    payMethodCode?: string
  ) => Promise<boolean>
}

export async function dispatchSelectedPayment(
  paymentMethod: PaymentMethod,
  topupAmount: number,
  waffoMethodIndex: number | null,
  processors: PaymentProcessors,
  yundingMethodIndex: number | null = null,
  yundingMethodCode: string | null = null
): Promise<boolean> {
  if (isWaffoPayment(paymentMethod.type)) {
    if (waffoMethodIndex === null) {
      return false
    }
    return processors.waffo(topupAmount, waffoMethodIndex)
  }

  if (isWaffoPancakePayment(paymentMethod.type)) {
    return processors.waffoPancake(topupAmount)
  }

  if (isYundingPayment(paymentMethod.type)) {
    if (
      (yundingMethodIndex === null && !yundingMethodCode) ||
      !processors.yunding
    ) {
      return false
    }
    return processors.yunding(
      topupAmount,
      yundingMethodIndex ?? 0,
      yundingMethodCode ?? undefined
    )
  }

  return processors.regular(topupAmount, paymentMethod.type)
}

function parseDecimalToScaledBigInt(value: number): {
  digits: bigint
  scale: number
} {
  if (!Number.isFinite(value)) {
    return { digits: 0n, scale: 0 }
  }
  const raw = String(value).trim()
  const normalized =
    raw.includes('e') || raw.includes('E') ? value.toFixed(12) : raw
  const dotIdx = normalized.indexOf('.')
  if (dotIdx === -1) {
    return { digits: BigInt(normalized || '0'), scale: 0 }
  }
  const intPart = normalized.slice(0, dotIdx)
  const fracPart = normalized.slice(dotIdx + 1).replace(/0+$/, '')
  return {
    digits: BigInt(`${intPart}${fracPart}` || '0'),
    scale: fracPart.length,
  }
}

/**
 * Exact decimal multiplication rounded half-away-from-zero to 2 decimal places,
 * matching backend shopspring/decimal.Round(2) (e.g. 0.35 * 7.3 -> "2.56").
 */
export function multiplyMoneyFixed2(amount: number, rate: number): string {
  const a = parseDecimalToScaledBigInt(amount)
  const b = parseDecimalToScaledBigInt(rate)
  const product = a.digits * b.digits
  const totalScale = a.scale + b.scale
  let cents: bigint
  if (totalScale <= 2) {
    cents = product * 10n ** BigInt(2 - totalScale)
  } else {
    const divisor = 10n ** BigInt(totalScale - 2)
    const quotient = product / divisor
    const remainder = product % divisor
    const absRem = remainder < 0n ? -remainder : remainder
    if (absRem * 2n >= divisor) {
      cents = product >= 0n ? quotient + 1n : quotient - 1n
    } else {
      cents = quotient
    }
  }
  const negative = cents < 0n
  const absCents = negative ? -cents : cents
  const whole = absCents / 100n
  const frac = (absCents % 100n).toString().padStart(2, '0')
  return `${negative ? '-' : ''}${whole.toString()}.${frac}`
}

/**
 * Scale a unit-based minimum topup amount to raw tokens when quota display type is TOKENS.
 */
export function scaleMinTopupForDisplay(
  minAmount: number,
  quotaDisplayType?: string,
  quotaPerUnit: number = 500000
): number {
  if (!Number.isFinite(minAmount) || minAmount <= 0) {
    return 0
  }
  if (quotaDisplayType === 'TOKENS') {
    const unit = quotaPerUnit > 0 ? quotaPerUnit : 500000
    return Math.round(minAmount * unit)
  }
  return minAmount
}

export interface YundingChannelLimitState {
  disabled: boolean
  reason?: 'below_min' | 'above_max'
  minAmount: number
  maxAmount: number
}

/**
 * Format a CNY channel limit value cleanly (e.g. 30 -> "30", 29.5 -> "29.50").
 */
export function formatYundingCnyLimit(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
}

/**
 * Format a YundingPay channel's payable CNY range label (e.g. "¥30 - ¥1000", "≥ ¥30", "≤ ¥1000").
 */
export function formatYundingChannelRange(
  minAmount?: number,
  maxAmount?: number
): string {
  const min =
    typeof minAmount === 'number' && Number.isFinite(minAmount) && minAmount > 0
      ? Math.round(minAmount * 100) / 100
      : 0
  const max =
    typeof maxAmount === 'number' && Number.isFinite(maxAmount) && maxAmount > 0
      ? Math.round(maxAmount * 100) / 100
      : 0
  if (min > 0 && max > 0) {
    return `¥${formatYundingCnyLimit(min)} - ¥${formatYundingCnyLimit(max)}`
  }
  if (min > 0) {
    return `≥ ¥${formatYundingCnyLimit(min)}`
  }
  if (max > 0) {
    return `≤ ¥${formatYundingCnyLimit(max)}`
  }
  return ''
}

/**
 * Check whether a payable CNY amount satisfies a YundingPay channel's [min_topup, max_topup] range.
 */
export function checkYundingChannelAmountLimit(
  payableCny: number,
  method: { min_topup?: number; max_topup?: number }
): YundingChannelLimitState {
  const minAmount =
    typeof method.min_topup === 'number' &&
    Number.isFinite(method.min_topup) &&
    method.min_topup > 0
      ? Math.round(method.min_topup * 100) / 100
      : 0
  const maxAmount =
    typeof method.max_topup === 'number' &&
    Number.isFinite(method.max_topup) &&
    method.max_topup > 0
      ? Math.round(method.max_topup * 100) / 100
      : 0

  const payableCents =
    Number.isFinite(payableCny) && payableCny > 0
      ? Math.round(payableCny * 100)
      : 0
  const minCents = Math.round(minAmount * 100)
  const maxCents = Math.round(maxAmount * 100)

  if (minCents > 0 && payableCents < minCents) {
    return {
      disabled: true,
      reason: 'below_min',
      minAmount,
      maxAmount,
    }
  }
  if (maxCents > 0 && payableCents > maxCents) {
    return {
      disabled: true,
      reason: 'above_max',
      minAmount,
      maxAmount,
    }
  }
  return {
    disabled: false,
    minAmount,
    maxAmount,
  }
}

/**
 * Compute YundingPay CNY payable price ratio per display unit.
 * In CNY display mode, divides unit price by usdExchangeRate (e.g. 6.7 / 6.7 = 1).
 */
export function getYundingPriceRatio(
  topupInfo: Pick<TopupInfo, 'yunding_unit_price'> | null | undefined,
  currency?: {
    quotaDisplayType?: string
    usdExchangeRate?: number
  } | null,
  fallbackPrice?: number
): number {
  let baseUnitPrice = 1
  if (topupInfo?.yunding_unit_price && topupInfo.yunding_unit_price > 0) {
    baseUnitPrice = topupInfo.yunding_unit_price
  } else if (fallbackPrice && fallbackPrice > 0) {
    baseUnitPrice = fallbackPrice
  }
  if (currency?.quotaDisplayType === 'CNY') {
    const rate =
      currency?.usdExchangeRate && currency.usdExchangeRate > 0
        ? currency.usdExchangeRate
        : 1
    return baseUnitPrice / rate
  }
  return baseUnitPrice
}

/**
 * Get the effective minimum topup input amount for a YundingPay channel,
 * converting its payable CNY minimum into display input units when priceRatio is provided.
 */
export function getYundingMethodMinTopupAmount(
  method: { min_topup?: number },
  yundingMinTopup?: number,
  quotaDisplayType?: string,
  quotaPerUnit?: number,
  priceRatio?: number
): number {
  const gatewayMin = scaleMinTopupForDisplay(
    yundingMinTopup || DEFAULT_MIN_TOPUP,
    quotaDisplayType,
    quotaPerUnit
  )
  const channelMinCny =
    typeof method.min_topup === 'number' &&
    Number.isFinite(method.min_topup) &&
    method.min_topup > 0
      ? method.min_topup
      : 0
  if (channelMinCny <= 0) {
    return gatewayMin
  }
  const effectiveRatio =
    typeof priceRatio === 'number' &&
    Number.isFinite(priceRatio) &&
    priceRatio > 0
      ? priceRatio
      : 1
  const requiredUnits = Math.ceil(channelMinCny / effectiveRatio - 1e-9)
  const channelMinInput = scaleMinTopupForDisplay(
    Math.max(1, requiredUnits),
    quotaDisplayType,
    quotaPerUnit
  )
  return Math.max(gatewayMin, channelMinInput)
}

export function getLowestYundingChannelSelection(
  topupInfo: TopupInfo,
  quotaDisplayType?: string,
  quotaPerUnit?: number,
  priceRatio?: number
): { minTopup: number; index: number; code?: string } {
  const methods = topupInfo.yunding_pay_methods || []
  if (methods.length === 0) {
    return {
      minTopup: scaleMinTopupForDisplay(
        topupInfo.yunding_min_topup || DEFAULT_MIN_TOPUP,
        quotaDisplayType,
        quotaPerUnit
      ),
      index: 0,
    }
  }
  let bestIndex = 0
  let bestMin = getYundingMethodMinTopupAmount(
    methods[0],
    topupInfo.yunding_min_topup,
    quotaDisplayType,
    quotaPerUnit,
    priceRatio
  )
  for (let i = 1; i < methods.length; i++) {
    const candidateMin = getYundingMethodMinTopupAmount(
      methods[i],
      topupInfo.yunding_min_topup,
      quotaDisplayType,
      quotaPerUnit,
      priceRatio
    )
    if (candidateMin < bestMin) {
      bestMin = candidateMin
      bestIndex = i
    }
  }
  return {
    minTopup: bestMin,
    index: bestIndex,
    code: methods[bestIndex].code,
  }
}

/**
 * Get default payment type from topup info
 */
export function getDefaultPaymentType(topupInfo: TopupInfo | null): string {
  if (!topupInfo) {
    return DEFAULT_PAYMENT_TYPE
  }

  // Return first available payment method or default
  if (topupInfo.pay_methods?.length > 0) {
    return topupInfo.pay_methods[0].type
  }

  if (topupInfo.enable_stripe_topup) {
    return PAYMENT_TYPES.STRIPE
  }

  if (topupInfo.enable_waffo_topup) {
    return PAYMENT_TYPES.WAFFO
  }

  if (topupInfo.enable_waffo_pancake_topup) {
    return PAYMENT_TYPES.WAFFO_PANCAKE
  }

  if (topupInfo.enable_yunding_topup) {
    return PAYMENT_TYPES.YUNDING
  }

  return DEFAULT_PAYMENT_TYPE
}

/**
 * Get minimum topup amount from topup info
 */
export function getMinTopupAmount(
  topupInfo: TopupInfo | null,
  quotaDisplayType?: string,
  quotaPerUnit?: number,
  yundingPriceRatio?: number
): number {
  if (!topupInfo) {
    return DEFAULT_MIN_TOPUP
  }

  if (topupInfo.enable_online_topup) {
    return topupInfo.min_topup
  }

  if (topupInfo.enable_stripe_topup) {
    return topupInfo.stripe_min_topup
  }

  if (topupInfo.enable_waffo_topup) {
    return topupInfo.waffo_min_topup || DEFAULT_MIN_TOPUP
  }

  if (topupInfo.enable_waffo_pancake_topup) {
    return topupInfo.waffo_pancake_min_topup || DEFAULT_MIN_TOPUP
  }

  if (topupInfo.enable_yunding_topup) {
    return getLowestYundingChannelSelection(
      topupInfo,
      quotaDisplayType,
      quotaPerUnit,
      yundingPriceRatio
    ).minTopup
  }

  return DEFAULT_MIN_TOPUP
}

/**
 * Generate preset amounts based on minimum topup
 */
export function generatePresetAmounts(minAmount: number): PresetAmount[] {
  return DEFAULT_PRESET_MULTIPLIERS.map((multiplier) => ({
    value: minAmount * multiplier,
  }))
}

/**
 * Merge custom preset amounts with discounts
 */
export function mergePresetAmounts(
  amountOptions: number[],
  discounts: Record<number, number>
): PresetAmount[] {
  if (!amountOptions || amountOptions.length === 0) {
    return []
  }

  return amountOptions.map((amount) => ({
    value: amount,
    discount: discounts[amount] || 1.0,
  }))
}
