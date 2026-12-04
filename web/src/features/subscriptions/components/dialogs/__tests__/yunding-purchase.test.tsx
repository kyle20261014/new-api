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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import type { PlanRecord } from '../../../types'
import { SubscriptionPurchaseDialog } from '../subscription-purchase-dialog'

const samplePlan: PlanRecord = {
  plan: {
    id: 7,
    title: 'Pro Monthly',
    price_amount: 100,
    currency: 'USD',
    duration_unit: 'month',
    duration_value: 1,
    quota_reset_period: 'never',
    enabled: true,
    sort_order: 1,
    allow_balance_pay: true,
    allow_wallet_overflow: true,
    max_purchase_per_user: 0,
    total_amount: 5000000,
  },
}

afterEach(() => {
  vi.restoreAllMocks()
  useSystemConfigStore
    .getState()
    .setConfig({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
})

describe('SubscriptionPurchaseDialog YundingPay flow', () => {
  it('opens checkout URL in pre-opened popup when single YundingPay channel is clicked', async () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        usdExchangeRate: 7.3,
        usdExchangeRateValid: true,
      },
    })
    const replaceSpy = vi.fn()
    const closeSpy = vi.fn()
    const fakePopup = {
      closed: false,
      opener: window,
      location: { replace: replaceSpy },
      close: closeSpy,
    } as unknown as Window
    const openSpy = vi.spyOn(window, 'open').mockReturnValue(fakePopup)
    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        message: 'success',
        data: {
          payment_url: 'https://cashier.example.com/sub-pay',
          order_id: 'SUBYD42NOabc',
        },
      },
    })
    const onOpenChange = vi.fn()
    const onExternalPaymentOpened = vi.fn()

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    const view = render(
      <QueryClientProvider client={client}>
        <SubscriptionPurchaseDialog
          open
          onOpenChange={onOpenChange}
          onExternalPaymentOpened={onExternalPaymentOpened}
          plan={samplePlan}
          enableYunding
          yundingMethods={[{ name: 'Alipay', code: '8019', icon: 'SiAlipay' }]}
          userQuota={0}
        />
      </QueryClientProvider>
    )

    try {
      expect(screen.getByText('¥730.00')).toBeInTheDocument()

      const user = userEvent.setup()
      await user.click(screen.getByRole('button', { name: 'Alipay' }))

      expect(openSpy).toHaveBeenCalledWith('', '_blank')
      expect(postSpy).toHaveBeenCalledWith('/api/subscription/yunding/pay', {
        plan_id: 7,
        pay_method_index: 0,
        pay_method_code: '8019',
      })
      expect(replaceSpy).toHaveBeenCalledWith(
        'https://cashier.example.com/sub-pay'
      )
      expect(closeSpy).not.toHaveBeenCalled()
      expect(onExternalPaymentOpened).toHaveBeenCalledTimes(1)
      expect(onOpenChange).toHaveBeenCalledWith(false)
    } finally {
      view.unmount()
      client.clear()
    }
  })

  it('rounds USD-to-CNY conversion accurately with decimal arithmetic (0.35 * 7.3 -> 2.56)', () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        usdExchangeRate: 7.3,
        usdExchangeRateValid: true,
      },
    })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const view = render(
      <QueryClientProvider client={client}>
        <SubscriptionPurchaseDialog
          open
          onOpenChange={vi.fn()}
          plan={{
            plan: {
              ...samplePlan.plan,
              price_amount: 0.35,
              currency: 'USD',
            },
          }}
          enableYunding
          yundingMethods={[{ name: 'Alipay', code: '8019', icon: 'SiAlipay' }]}
          userQuota={0}
        />
      </QueryClientProvider>
    )

    try {
      expect(screen.getAllByText('$0.35').length).toBeGreaterThan(0)
      expect(screen.getByText('¥2.56')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Alipay' })).toBeEnabled()
    } finally {
      view.unmount()
      client.clear()
    }
  })

  it('disables YundingPay on USD plans when exchange rate is invalid, but allows CNY plans', () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        usdExchangeRate: 7.3,
        usdExchangeRateValid: false,
      },
    })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const usdView = render(
      <QueryClientProvider client={client}>
        <SubscriptionPurchaseDialog
          open
          onOpenChange={vi.fn()}
          plan={samplePlan}
          enableYunding
          yundingMethods={[{ name: 'Alipay', code: '8019', icon: 'SiAlipay' }]}
          userQuota={0}
        />
      </QueryClientProvider>
    )

    try {
      expect(screen.queryByText('¥730.00')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Alipay' })).toBeDisabled()
    } finally {
      usdView.unmount()
    }

    const cnyView = render(
      <QueryClientProvider client={client}>
        <SubscriptionPurchaseDialog
          open
          onOpenChange={vi.fn()}
          plan={{
            plan: {
              ...samplePlan.plan,
              price_amount: 100,
              currency: 'CNY',
            },
          }}
          enableYunding
          yundingMethods={[{ name: 'Alipay', code: '8019', icon: 'SiAlipay' }]}
          userQuota={0}
        />
      </QueryClientProvider>
    )

    try {
      expect(screen.getByText('¥100.00')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Alipay' })).toBeEnabled()
    } finally {
      cnyView.unmount()
      client.clear()
    }
  })

  it('disables out-of-range YundingPay channels individually by payable CNY amount', async () => {
    useSystemConfigStore.getState().setConfig({
      currency: {
        ...DEFAULT_CURRENCY_CONFIG,
        usdExchangeRate: 6.7,
        usdExchangeRateValid: true,
      },
    })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const view = render(
      <QueryClientProvider client={client}>
        <SubscriptionPurchaseDialog
          open
          onOpenChange={vi.fn()}
          plan={{
            plan: {
              ...samplePlan.plan,
              price_amount: 10,
              currency: 'USD',
            },
          }}
          enableYunding
          yundingMethods={[
            {
              name: 'Small Alipay',
              code: '8018',
              icon: 'SiAlipay',
              min_topup: 10,
              max_topup: 50,
            },
            {
              name: 'Standard Alipay',
              code: '8019',
              icon: 'SiAlipay',
              min_topup: 30,
              max_topup: 500,
            },
            {
              name: 'Large Alipay',
              code: '8020',
              icon: 'SiAlipay',
              min_topup: 100,
              max_topup: 2000,
            },
          ]}
          userQuota={0}
        />
      </QueryClientProvider>
    )

    try {
      // $10 * 6.7 = ¥67.00 -> 8018 (>¥50 disabled), 8019 (¥30-¥500 enabled), 8020 (<¥100 disabled)
      expect(screen.getByText('¥67.00')).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /Small Alipay/ })
      ).toBeDisabled()
      expect(
        screen.getByRole('button', { name: /Standard Alipay/ })
      ).toBeEnabled()
      expect(
        screen.getByRole('button', { name: /Large Alipay/ })
      ).toBeDisabled()
      expect(screen.getByText('¥30 - ¥500')).toBeVisible()
    } finally {
      view.unmount()
      client.clear()
    }
  })
})
