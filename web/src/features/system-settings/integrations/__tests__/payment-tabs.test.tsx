import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { PaymentSettingsSection } from '../payment-settings-section'

afterEach(() => {
  vi.restoreAllMocks()
  useSystemConfigStore
    .getState()
    .setConfig({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
})

it('keeps General first and selected by default, with iDataRiver last and reachable by click and keyboard', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: [] } })
  const put = vi.spyOn(api, 'put')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const view = render(
    <QueryClientProvider client={client}>
      <PaymentSettingsSection
        defaultValues={{
          PayAddress: '',
          EpayId: '',
          EpayKey: '',
          Price: 1,
          MinTopUp: 1,
          CustomCallbackAddress: '',
          PayMethods: '[]',
          AmountOptions: '[]',
          AmountDiscount: '{}',
          StripeApiSecret: '',
          StripeWebhookSecret: '',
          StripePriceId: '',
          StripeUnitPrice: 1,
          StripeMinTopUp: 1,
          StripePromotionCodesEnabled: false,
          CreemApiKey: '',
          CreemWebhookSecret: '',
          CreemTestMode: false,
          CreemProducts: '[]',
        }}
        waffoDefaultValues={{
          WaffoEnabled: false,
          WaffoApiKey: '',
          WaffoPrivateKey: '',
          WaffoPublicCert: '',
          WaffoSandboxPublicCert: '',
          WaffoSandboxApiKey: '',
          WaffoSandboxPrivateKey: '',
          WaffoSandbox: false,
          WaffoMerchantId: '',
          WaffoCurrency: 'USD',
          WaffoUnitPrice: 1,
          WaffoMinTopUp: 1,
          WaffoNotifyUrl: '',
          WaffoReturnUrl: '',
          WaffoPayMethods: '[]',
        }}
        waffoPancakeDefaultValues={{
          WaffoPancakeMerchantID: '',
          WaffoPancakePrivateKey: '',
          WaffoPancakeReturnURL: '',
        }}
        complianceDefaults={{
          confirmed: true,
          termsVersion: 'v1',
          confirmedAt: 1,
          confirmedBy: 1,
        }}
      />
    </QueryClientProvider>
  )
  try {
    const tabs = within(screen.getByRole('tablist'))
    expect(tabs.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'General',
      'Epay',
      'Stripe',
      'Creem',
      'Waffo Pancake',
      'Waffo',
      'YundingPay',
      'iDataRiver',
    ])
    const general = tabs.getByRole('tab', { name: 'General' })
    const yunding = tabs.getByRole('tab', { name: 'YundingPay' })
    const idr = tabs.getByRole('tab', { name: 'iDataRiver' })
    expect(general).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText('Shared configuration for all payment gateways')
    ).toBeVisible()
    const user = userEvent.setup()
    await user.click(idr)
    expect(idr).toHaveAttribute('aria-selected', 'true')
    expect(
      await screen.findByRole('switch', { name: 'Enable iDataRiver' })
    ).toBeVisible()
    await user.keyboard('{ArrowLeft}')
    expect(yunding).toHaveFocus()
    await user.keyboard('{ArrowLeft}')
    expect(tabs.getByRole('tab', { name: /^Waffo$/ })).toHaveFocus()
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(idr).toHaveFocus()
    await user.keyboard('{Home}')
    expect(general).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(general).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{End}{Enter}')
    expect(idr).toHaveFocus()
    expect(idr).toHaveAttribute('aria-selected', 'true')
    expect(put).not.toHaveBeenCalled()
  } finally {
    view.unmount()
    client.clear()
  }
})

it('displays server default notify URL and saves YundingPay atomically while clearing API key input', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: [] } })
  const put = vi.spyOn(api, 'put')
  const post = vi.spyOn(api, 'post').mockResolvedValue({
    data: {
      success: true,
      data: { enabled: true, key_configured: true },
    },
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const view = render(
    <QueryClientProvider client={client}>
      <PaymentSettingsSection
        defaultValues={{
          PayAddress: '',
          EpayId: '',
          EpayKey: '',
          Price: 1,
          MinTopUp: 1,
          CustomCallbackAddress: '',
          PayMethods: '[]',
          AmountOptions: '[]',
          AmountDiscount: '{}',
          StripeApiSecret: '',
          StripeWebhookSecret: '',
          StripePriceId: '',
          StripeUnitPrice: 1,
          StripeMinTopUp: 1,
          StripePromotionCodesEnabled: false,
          CreemApiKey: '',
          CreemWebhookSecret: '',
          CreemTestMode: false,
          CreemProducts: '[]',
        }}
        waffoDefaultValues={{
          WaffoEnabled: false,
          WaffoApiKey: '',
          WaffoPrivateKey: '',
          WaffoPublicCert: '',
          WaffoSandboxPublicCert: '',
          WaffoSandboxApiKey: '',
          WaffoSandboxPrivateKey: '',
          WaffoSandbox: false,
          WaffoMerchantId: '',
          WaffoCurrency: 'USD',
          WaffoUnitPrice: 1,
          WaffoMinTopUp: 1,
          WaffoNotifyUrl: '',
          WaffoReturnUrl: '',
          WaffoPayMethods: '[]',
        }}
        waffoPancakeDefaultValues={{
          WaffoPancakeMerchantID: '',
          WaffoPancakePrivateKey: '',
          WaffoPancakeReturnURL: '',
        }}
        yundingDefaultValues={{
          YundingEnabled: false,
          YundingGatewayUrl: 'https://gw.example.com',
          YundingMerchantCode: 'MCH001',
          YundingApiKey: '',
          YundingNotifyUrl: '',
          YundingCallbackIPs: '8.217.165.200',
          YundingUnitPrice: 7.3,
          YundingMinTopUp: 1,
          YundingPayMethods: JSON.stringify([
            { name: 'Alipay', icon: 'SiAlipay', code: '8019' },
          ]),
        }}
        yundingDefaultNotifyUrl='https://cb.example.com/api/yunding/notify'
        complianceDefaults={{
          confirmed: true,
          termsVersion: 'v1',
          confirmedAt: 1,
          confirmedBy: 1,
        }}
      />
    </QueryClientProvider>
  )
  try {
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'YundingPay' }))
    expect(
      screen.getByText('https://cb.example.com/api/yunding/notify')
    ).toBeVisible()

    const keyInput = screen.getByLabelText('API Key') as HTMLInputElement
    await user.type(keyInput, 'new_secret_key_123')
    await user.click(screen.getByRole('switch', { name: 'Enable YundingPay' }))
    const form = keyInput.form
    expect(form).not.toBeNull()
    if (form) {
      fireEvent.submit(form)
    }

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith('/api/option/yunding/save', {
        enabled: true,
        api_key: 'new_secret_key_123',
      })
    })
    expect(put).not.toHaveBeenCalled()
    expect(keyInput.value).toBe('')

    // Immediate second submit without further edits must not re-send YundingPay save
    if (form) {
      fireEvent.submit(form)
    }
    await waitFor(() => {
      expect(post).toHaveBeenCalledTimes(1)
    })

    // Editing channels updates the saved baseline so a repeat submit does not re-send,
    // and decimal limits with ".0" (e.g. 29.05) are preserved intact while typing.
    const addBtn = screen.getByRole('button', { name: 'Add payment method' })
    await user.click(addBtn)
    await user.type(screen.getByPlaceholderText('e.g. Alipay'), 'WeChat')
    await user.type(screen.getByPlaceholderText('8019'), '8020')
    const minInput = screen.getByLabelText('Minimum amount (CNY)')
    const maxInput = screen.getByLabelText('Maximum amount (CNY)')
    await user.type(minInput, '29.05')
    await user.type(maxInput, '1000.50')
    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    if (form) {
      fireEvent.submit(form)
    }
    await waitFor(() => {
      expect(post).toHaveBeenCalledTimes(2)
      expect(post).toHaveBeenLastCalledWith('/api/option/yunding/save', {
        pay_methods: JSON.stringify([
          { name: 'Alipay', icon: 'SiAlipay', code: '8019' },
          {
            name: 'WeChat',
            icon: 'SiAlipay',
            code: '8020',
            min_topup: 29.05,
            max_topup: 1000.5,
          },
        ]),
      })
    })
    expect(screen.getByText('¥29.05 - ¥1000.50')).toBeVisible()
    if (form) {
      fireEvent.submit(form)
    }
    await waitFor(() => {
      expect(post).toHaveBeenCalledTimes(2)
    })
  } finally {
    view.unmount()
    client.clear()
  }
})

it('shows unconfigured hint instead of window origin when YundingPay default notify URL is empty', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: [] } })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const view = render(
    <QueryClientProvider client={client}>
      <PaymentSettingsSection
        defaultValues={{
          PayAddress: '',
          EpayId: '',
          EpayKey: '',
          Price: 1,
          MinTopUp: 1,
          CustomCallbackAddress: '',
          PayMethods: '[]',
          AmountOptions: '[]',
          AmountDiscount: '{}',
          StripeApiSecret: '',
          StripeWebhookSecret: '',
          StripePriceId: '',
          StripeUnitPrice: 1,
          StripeMinTopUp: 1,
          StripePromotionCodesEnabled: false,
          CreemApiKey: '',
          CreemWebhookSecret: '',
          CreemTestMode: false,
          CreemProducts: '[]',
        }}
        waffoDefaultValues={{
          WaffoEnabled: false,
          WaffoApiKey: '',
          WaffoPrivateKey: '',
          WaffoPublicCert: '',
          WaffoSandboxPublicCert: '',
          WaffoSandboxApiKey: '',
          WaffoSandboxPrivateKey: '',
          WaffoSandbox: false,
          WaffoMerchantId: '',
          WaffoCurrency: 'USD',
          WaffoUnitPrice: 1,
          WaffoMinTopUp: 1,
          WaffoNotifyUrl: '',
          WaffoReturnUrl: '',
          WaffoPayMethods: '[]',
        }}
        waffoPancakeDefaultValues={{
          WaffoPancakeMerchantID: '',
          WaffoPancakePrivateKey: '',
          WaffoPancakeReturnURL: '',
        }}
        yundingDefaultNotifyUrl=''
        complianceDefaults={{
          confirmed: true,
          termsVersion: 'v1',
          confirmedAt: 1,
          confirmedBy: 1,
        }}
      />
    </QueryClientProvider>
  )
  try {
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'YundingPay' }))
    expect(
      screen.getByText(
        'Not configured (set ServerAddress or CustomCallbackAddress)'
      )
    ).toBeVisible()
    expect(screen.queryByText(/\/api\/yunding\/notify/)).not.toBeInTheDocument()
  } finally {
    view.unmount()
    client.clear()
  }
})

it('renders preset amount options and discounts in CNY when system display currency is CNY', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { success: true, data: [] } })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const view = render(
    <QueryClientProvider client={client}>
      <PaymentSettingsSection
        defaultValues={{
          PayAddress: '',
          EpayId: '',
          EpayKey: '',
          Price: 6.7,
          MinTopUp: 1,
          CustomCallbackAddress: '',
          PayMethods: '[]',
          AmountOptions: '[10, 100]',
          AmountDiscount: '{"100": 0.9}',
          StripeApiSecret: '',
          StripeWebhookSecret: '',
          StripePriceId: '',
          StripeUnitPrice: 1,
          StripeMinTopUp: 1,
          StripePromotionCodesEnabled: false,
          CreemApiKey: '',
          CreemWebhookSecret: '',
          CreemTestMode: false,
          CreemProducts: '[]',
        }}
        waffoDefaultValues={{
          WaffoEnabled: false,
          WaffoApiKey: '',
          WaffoPrivateKey: '',
          WaffoPublicCert: '',
          WaffoSandboxPublicCert: '',
          WaffoSandboxApiKey: '',
          WaffoSandboxPrivateKey: '',
          WaffoSandbox: false,
          WaffoMerchantId: '',
          WaffoCurrency: 'USD',
          WaffoUnitPrice: 1,
          WaffoMinTopUp: 1,
          WaffoNotifyUrl: '',
          WaffoReturnUrl: '',
          WaffoPayMethods: '[]',
        }}
        waffoPancakeDefaultValues={{
          WaffoPancakeMerchantID: '',
          WaffoPancakePrivateKey: '',
          WaffoPancakeReturnURL: '',
        }}
        complianceDefaults={{
          confirmed: true,
          termsVersion: 'v1',
          confirmedAt: 1,
          confirmedBy: 1,
        }}
      />
    </QueryClientProvider>
  )
  try {
    expect(screen.getByRole('button', { name: 'Remove $10' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Remove $100' })).toBeVisible()

    act(() => {
      useSystemConfigStore.getState().setConfig({
        currency: {
          ...DEFAULT_CURRENCY_CONFIG,
          quotaDisplayType: 'CNY',
          usdExchangeRate: 6.7,
        },
      })
    })

    expect(screen.getByRole('button', { name: 'Remove ¥10' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Remove ¥100' })).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Remove $10' })
    ).not.toBeInTheDocument()
    expect(screen.getAllByText('¥100').length).toBeGreaterThanOrEqual(2)
  } finally {
    view.unmount()
    client.clear()
  }
})
