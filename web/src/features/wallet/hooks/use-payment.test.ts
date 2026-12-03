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
import { describe, expect, test } from 'vitest'

import { PAYMENT_TYPES } from '../constants'
import { requestPaymentAmount, requestPaymentQuote } from './use-payment'

describe('payment amount routing', () => {
  test('uses the dedicated Waffo amount calculator', async () => {
    const calls: string[] = []
    const amount = await requestPaymentAmount(120, PAYMENT_TYPES.WAFFO, {
      regular: async () => {
        calls.push('regular')
        return { success: true, data: '1' }
      },
      stripe: async () => {
        calls.push('stripe')
        return { success: true, data: '2' }
      },
      waffo: async (request) => {
        calls.push(`waffo:${request.amount}`)
        return { success: true, data: '18.75' }
      },
      waffoPancake: async () => {
        calls.push('pancake')
        return { success: true, data: '4' }
      },
    })

    expect(amount).toBe(18.75)
    expect(calls).toEqual(['waffo:120'])
  })

  test('uses the dedicated YundingPay amount calculator with channel index', async () => {
    const calls: string[] = []
    const amount = await requestPaymentAmount(
      10,
      PAYMENT_TYPES.YUNDING,
      {
        regular: async () => ({ success: true, data: '1' }),
        stripe: async () => ({ success: true, data: '2' }),
        waffo: async () => ({ success: true, data: '3' }),
        waffoPancake: async () => ({ success: true, data: '4' }),
        yunding: async (request) => {
          calls.push(
            `yunding:${request.amount}:${request.pay_method_index ?? 'none'}`
          )
          return { success: true, data: '73.00' }
        },
      },
      0
    )

    expect(amount).toBe(73)
    expect(calls).toEqual(['yunding:10:0'])
  })

  test('returns ok=false when YundingPay quote fails so callers do not open confirm dialog with 0', async () => {
    const quote = await requestPaymentQuote(
      5,
      PAYMENT_TYPES.YUNDING,
      {
        regular: async () => ({ success: true, data: '1' }),
        stripe: async () => ({ success: true, data: '2' }),
        waffo: async () => ({ success: true, data: '3' }),
        waffoPancake: async () => ({ success: true, data: '4' }),
        yunding: async () => ({
          message: 'error',
          data: 'Top-up amount cannot be less than 20',
        }),
      },
      0
    )

    expect(quote.ok).toBe(false)
    expect(quote.amount).toBe(0)
    expect(quote.response?.message).toBe('error')
  })
})
