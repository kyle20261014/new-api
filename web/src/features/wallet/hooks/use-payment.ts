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
import i18next from 'i18next'
import { useState, useCallback, useRef } from 'react'
import { toast } from 'sonner'

import { handleServerError } from '@/lib/handle-server-error'

import {
  calculateAmount,
  calculateStripeAmount,
  calculateWaffoAmount,
  calculateWaffoPancakeAmount,
  calculateYundingAmount,
  requestPayment,
  requestStripePayment,
  isApiSuccess,
} from '../api'
import {
  getPaymentErrorTranslation,
  isStripePayment,
  isWaffoPayment,
  isWaffoPancakePayment,
  isYundingPayment,
  submitPaymentForm,
} from '../lib'
import type { AmountRequest, AmountResponse } from '../types'

// ============================================================================
// Payment Hook
// ============================================================================

type AmountCalculator = (request: AmountRequest) => Promise<AmountResponse>

export interface PaymentAmountCalculators {
  regular: AmountCalculator
  stripe: AmountCalculator
  waffo: AmountCalculator
  waffoPancake: AmountCalculator
  yunding?: AmountCalculator
}

export interface PaymentQuoteResult {
  ok: boolean
  amount: number
  response?: AmountResponse
}

const defaultPaymentAmountCalculators: PaymentAmountCalculators = {
  regular: calculateAmount,
  stripe: calculateStripeAmount,
  waffo: calculateWaffoAmount,
  waffoPancake: calculateWaffoPancakeAmount,
  yunding: calculateYundingAmount,
}

export async function requestPaymentQuote(
  topupAmount: number,
  paymentType: string,
  calculators: PaymentAmountCalculators = defaultPaymentAmountCalculators,
  payMethodIndex?: number,
  payMethodCode?: string
): Promise<PaymentQuoteResult> {
  let calculator = calculators.regular
  if (isStripePayment(paymentType)) {
    calculator = calculators.stripe
  } else if (isWaffoPayment(paymentType)) {
    calculator = calculators.waffo
  } else if (isWaffoPancakePayment(paymentType)) {
    calculator = calculators.waffoPancake
  } else if (isYundingPayment(paymentType)) {
    calculator = calculators.yunding ?? calculateYundingAmount
  }

  const request: AmountRequest = {
    amount: topupAmount,
    ...(payMethodIndex !== undefined
      ? { pay_method_index: payMethodIndex }
      : {}),
    ...(payMethodCode ? { pay_method_code: payMethodCode } : {}),
  }
  const response = await calculator(request)
  if (!isApiSuccess(response) || !response.data) {
    return { ok: false, amount: 0, response }
  }

  const parsed = Number.parseFloat(response.data)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { ok: false, amount: 0, response }
  }
  return { ok: true, amount: parsed, response }
}

export async function requestPaymentAmount(
  topupAmount: number,
  paymentType: string,
  calculators: PaymentAmountCalculators = defaultPaymentAmountCalculators,
  payMethodIndex?: number,
  payMethodCode?: string
): Promise<number> {
  const quote = await requestPaymentQuote(
    topupAmount,
    paymentType,
    calculators,
    payMethodIndex,
    payMethodCode
  )
  return quote.amount
}

export function usePayment() {
  const [amount, setAmount] = useState<number>(0)
  const [calculating, setCalculating] = useState(false)
  const [processing, setProcessing] = useState(false)
  const latestQuoteIdRef = useRef(0)

  // Calculate payment amount while discarding stale out-of-order responses
  const calculatePaymentAmount = useCallback(
    async (
      topupAmount: number,
      paymentType: string,
      payMethodIndex?: number,
      options?: {
        notifyOnError?: boolean
        payMethodCode?: string
        preserveAmountOnError?: boolean
      }
    ) => {
      const requestId = ++latestQuoteIdRef.current
      try {
        setCalculating(true)
        const quote = await requestPaymentQuote(
          topupAmount,
          paymentType,
          defaultPaymentAmountCalculators,
          payMethodIndex,
          options?.payMethodCode
        )
        if (requestId !== latestQuoteIdRef.current) {
          return 0
        }
        if (!quote.ok) {
          if (!options?.preserveAmountOnError) {
            setAmount(0)
          }
          if (options?.notifyOnError && quote.response) {
            const fallback =
              typeof quote.response.data === 'string' &&
              quote.response.data.trim()
                ? quote.response.data
                : i18next.t('Payment request failed')
            handleServerError(quote.response, undefined, {
              title: getPaymentErrorTranslation(quote.response) ?? fallback,
            })
          }
          return 0
        }
        setAmount(quote.amount)
        return quote.amount
      } catch (error) {
        if (requestId !== latestQuoteIdRef.current) {
          return 0
        }
        if (!options?.preserveAmountOnError) {
          setAmount(0)
        }
        if (options?.notifyOnError) {
          handleServerError(error, i18next.t('Payment request failed'))
        }
        return 0
      } finally {
        if (requestId === latestQuoteIdRef.current) {
          setCalculating(false)
        }
      }
    },
    []
  )

  // Process payment
  const processPayment = useCallback(
    async (topupAmount: number, paymentType: string) => {
      try {
        setProcessing(true)

        const isStripe = isStripePayment(paymentType)
        const amount = Math.floor(topupAmount)

        const response = isStripe
          ? await requestStripePayment({
              amount,
              payment_method: 'stripe',
            })
          : await requestPayment({
              amount,
              payment_method: paymentType,
            })

        if (!isApiSuccess(response)) {
          handleServerError(response, i18next.t('Payment request failed'))
          return false
        }

        // Handle Stripe payment
        if (isStripe && response.data?.pay_link) {
          window.open(response.data.pay_link as string, '_blank')
          toast.success(i18next.t('Redirecting to payment page...'))
          return true
        }

        // Handle non-Stripe payment
        if (!isStripe && response.data) {
          const url = (response as unknown as { url?: string }).url
          if (url) {
            submitPaymentForm(url, response.data)
            toast.success(i18next.t('Redirecting to payment page...'))
            return true
          }
        }

        return false
      } catch (error) {
        handleServerError(error, i18next.t('Payment request failed'))
        return false
      } finally {
        setProcessing(false)
      }
    },
    []
  )

  return {
    amount,
    calculating,
    processing,
    calculatePaymentAmount,
    processPayment,
    setAmount,
  }
}
