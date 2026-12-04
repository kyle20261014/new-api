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
import {
  checkYundingChannelAmountLimit,
  dispatchSelectedPayment,
  formatYundingChannelRange,
  formatYundingCnyLimit,
  getDefaultPaymentType,
  getLowestYundingChannelSelection,
  getMinTopupAmount,
  getYundingMethodMinTopupAmount,
  getYundingPriceRatio,
  isSafeHttpPaymentUrl,
  isStripePayment,
  isWaffoPayment,
  isWaffoPancakePayment,
  isYundingPayment,
  multiplyMoneyFixed2,
  navigatePaymentPopup,
} from './payment'

describe('payment type classification', () => {
  test('keeps Waffo, Waffo Pancake, and YundingPay on their dedicated flows', () => {
    expect(isWaffoPayment(PAYMENT_TYPES.WAFFO)).toBe(true)
    expect(isWaffoPayment(PAYMENT_TYPES.WAFFO_PANCAKE)).toBe(false)
    expect(isWaffoPancakePayment(PAYMENT_TYPES.WAFFO_PANCAKE)).toBe(true)
    expect(isWaffoPancakePayment(PAYMENT_TYPES.WAFFO)).toBe(false)
    expect(isYundingPayment(PAYMENT_TYPES.YUNDING)).toBe(true)
    expect(isYundingPayment(PAYMENT_TYPES.ALIPAY)).toBe(false)
    expect(isStripePayment(PAYMENT_TYPES.STRIPE)).toBe(true)
  })

  test('validates safe https or loopback http payment redirect URLs', () => {
    expect(isSafeHttpPaymentUrl('https://cashier.example.com/pay?a=1')).toBe(
      true
    )
    expect(isSafeHttpPaymentUrl('http://127.0.0.1:8080/pay')).toBe(true)
    expect(isSafeHttpPaymentUrl('http://localhost:3000/pay')).toBe(true)
    expect(isSafeHttpPaymentUrl('http://[::1]:8080/pay')).toBe(true)
    expect(isSafeHttpPaymentUrl('http://cashier.example.com/pay')).toBe(false)
    expect(
      isSafeHttpPaymentUrl('https://user:pass@cashier.example.com/pay')
    ).toBe(false)
    expect(isSafeHttpPaymentUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeHttpPaymentUrl('/relative/path')).toBe(false)
    expect(isSafeHttpPaymentUrl('')).toBe(false)
  })
})

describe('payment dispatch', () => {
  test('keeps the selected Waffo method index through confirmation', async () => {
    const calls: string[] = []
    const success = await dispatchSelectedPayment(
      { name: 'Waffo Card', type: PAYMENT_TYPES.WAFFO },
      120,
      3,
      {
        regular: async () => {
          calls.push('regular')
          return false
        },
        waffo: async (amount, index) => {
          calls.push(`waffo:${amount}:${index}`)
          return true
        },
        waffoPancake: async () => {
          calls.push('pancake')
          return false
        },
      }
    )

    expect(success).toBe(true)
    expect(calls).toEqual(['waffo:120:3'])
  })

  test('does not create a Waffo order without a selected method index', async () => {
    let called = false
    const success = await dispatchSelectedPayment(
      { name: 'Waffo Card', type: PAYMENT_TYPES.WAFFO },
      120,
      null,
      {
        regular: async () => false,
        waffo: async () => {
          called = true
          return true
        },
        waffoPancake: async () => false,
      }
    )

    expect(success).toBe(false)
    expect(called).toBe(false)
  })

  test('routes YundingPay through its dedicated processor with channel index and code', async () => {
    const calls: string[] = []
    const success = await dispatchSelectedPayment(
      { name: 'Alipay', type: PAYMENT_TYPES.YUNDING },
      100,
      null,
      {
        regular: async () => false,
        waffo: async () => false,
        waffoPancake: async () => false,
        yunding: async (amount, index, code) => {
          calls.push(`yunding:${amount}:${index}:${code ?? ''}`)
          return true
        },
      },
      0,
      '8019'
    )

    expect(success).toBe(true)
    expect(calls).toEqual(['yunding:100:0:8019'])
  })

  test('navigates pre-opened popup safely and rejects unsafe URLs', () => {
    let navigatedTo = ''
    let closed = false
    const mockPopup = {
      closed: false,
      location: {
        replace: (url: string) => {
          navigatedTo = url
        },
      },
      close: () => {
        closed = true
      },
    } as unknown as Window

    expect(
      navigatePaymentPopup(mockPopup, 'https://pay.example.com/checkout')
    ).toBe(true)
    expect(navigatedTo).toBe('https://pay.example.com/checkout')
    expect(closed).toBe(false)

    expect(navigatePaymentPopup(mockPopup, 'javascript:alert(1)')).toBe(false)
    expect(closed).toBe(true)
  })
})

describe('exact decimal money multiplication', () => {
  test('rounds half-away-from-zero to match backend shopspring/decimal', () => {
    expect(multiplyMoneyFixed2(0.35, 7.3)).toBe('2.56')
    expect(multiplyMoneyFixed2(100, 7.3)).toBe('730.00')
    expect(multiplyMoneyFixed2(1.005, 1)).toBe('1.01')
    expect(multiplyMoneyFixed2(0, 7.3)).toBe('0.00')
  })
})

describe('YundingPay minimums and default payment selection', () => {
  test('preserves upstream priority for Epay/Stripe/Waffo/Waffo Pancake and appends YundingPay', () => {
    const waffoAndPancake = {
      enable_online_topup: false,
      enable_stripe_topup: false,
      enable_waffo_topup: true,
      enable_waffo_pancake_topup: true,
      enable_yunding_topup: true,
      pay_methods: [],
      min_topup: 1,
      stripe_min_topup: 5,
      waffo_min_topup: 10,
      waffo_pancake_min_topup: 20,
      yunding_min_topup: 15,
      amount_options: [],
      discount: {},
    }

    expect(getDefaultPaymentType(waffoAndPancake)).toBe(PAYMENT_TYPES.WAFFO)
    expect(getMinTopupAmount(waffoAndPancake, 'TOKENS', 500000)).toBe(10)

    const stripeAndYunding = {
      enable_online_topup: false,
      enable_stripe_topup: true,
      enable_yunding_topup: true,
      pay_methods: [
        { name: 'Stripe', type: PAYMENT_TYPES.STRIPE, min_topup: 100 },
      ],
      min_topup: 1,
      stripe_min_topup: 100,
      yunding_min_topup: 1,
      yunding_pay_methods: [{ name: 'Alipay', code: '8019', min_topup: 1 }],
      amount_options: [],
      discount: {},
    }
    expect(getDefaultPaymentType(stripeAndYunding)).toBe(PAYMENT_TYPES.STRIPE)
    expect(getMinTopupAmount(stripeAndYunding, 'USD', 500000)).toBe(100)
  })

  test('selects lowest YundingPay channel and scales YundingPay minimums in TOKENS mode', () => {
    const yundingOnly = {
      enable_online_topup: false,
      enable_stripe_topup: false,
      enable_yunding_topup: true,
      pay_methods: [],
      min_topup: 1,
      stripe_min_topup: 1,
      yunding_min_topup: 10,
      yunding_pay_methods: [
        { name: 'Alipay', code: '8019', min_topup: 50 },
        { name: 'WeChat', code: '8020', min_topup: 20 },
      ],
      amount_options: [],
      discount: {},
    }

    expect(getDefaultPaymentType(yundingOnly)).toBe(PAYMENT_TYPES.YUNDING)
    expect(getMinTopupAmount(yundingOnly, 'USD', 500000)).toBe(20)
    expect(getMinTopupAmount(yundingOnly, 'TOKENS', 500000)).toBe(10000000)
    expect(
      getLowestYundingChannelSelection(yundingOnly, 'USD', 500000)
    ).toEqual({
      minTopup: 20,
      index: 1,
      code: '8020',
    })
    expect(
      getYundingMethodMinTopupAmount({ min_topup: 30 }, 20, 'USD', 500000)
    ).toBe(30)
    expect(
      getYundingMethodMinTopupAmount({ min_topup: 30 }, 1, 'USD', 500000, 6.7)
    ).toBe(5)
    expect(
      getYundingMethodMinTopupAmount({ min_topup: 30 }, 20, 'TOKENS', 500000)
    ).toBe(15000000)
  })

  test('checks YundingPay channel min/max CNY limits and formats limit ranges', () => {
    const channel = { min_topup: 30, max_topup: 500 }

    expect(checkYundingChannelAmountLimit(29.99, channel)).toEqual({
      disabled: true,
      reason: 'below_min',
      minAmount: 30,
      maxAmount: 500,
    })
    expect(checkYundingChannelAmountLimit(30, channel).disabled).toBe(false)
    expect(checkYundingChannelAmountLimit(500, channel).disabled).toBe(false)
    expect(checkYundingChannelAmountLimit(500.01, channel)).toEqual({
      disabled: true,
      reason: 'above_max',
      minAmount: 30,
      maxAmount: 500,
    })
    expect(
      checkYundingChannelAmountLimit(100, { min_topup: 0, max_topup: 0 })
        .disabled
    ).toBe(false)

    expect(formatYundingCnyLimit(30)).toBe('30')
    expect(formatYundingCnyLimit(29.5)).toBe('29.50')
    expect(formatYundingChannelRange(30, 500)).toBe('¥30 - ¥500')
    expect(formatYundingChannelRange(30, 0)).toBe('≥ ¥30')
    expect(formatYundingChannelRange(0, 500)).toBe('≤ ¥500')
    expect(formatYundingChannelRange(0, 0)).toBe('')

    expect(
      getYundingPriceRatio(
        { yunding_unit_price: 6.7 },
        { quotaDisplayType: 'CNY', usdExchangeRate: 6.7 },
        7.3
      )
    ).toBeCloseTo(1, 6)
    expect(
      getYundingPriceRatio(
        { yunding_unit_price: 6.7 },
        { quotaDisplayType: 'USD', usdExchangeRate: 6.7 },
        7.3
      )
    ).toBeCloseTo(6.7, 6)
  })
})
