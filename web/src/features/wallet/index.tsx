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
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import type { Product } from '@/features/mowan/idatariver/api'
import {
  FixedPackages,
  FixedPaymentDialog,
} from '@/features/mowan/idatariver/payment'
import { useIdataRiver } from '@/features/mowan/idatariver/use-payment'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import { getSelf } from '@/lib/api'

import { AffiliateRewardsCard } from './components/affiliate-rewards-card'
import { BillingHistoryDialog } from './components/dialogs/billing-history-dialog'
import { CreemConfirmDialog } from './components/dialogs/creem-confirm-dialog'
import { PaymentConfirmDialog } from './components/dialogs/payment-confirm-dialog'
import { TransferDialog } from './components/dialogs/transfer-dialog'
import { RechargeFormCard } from './components/recharge-form-card'
import { SubscriptionPlansCard } from './components/subscription-plans-card'
import { WalletStatsCard } from './components/wallet-stats-card'
import { DEFAULT_DISCOUNT_RATE, PAYMENT_TYPES } from './constants'
import {
  useTopupInfo,
  usePayment,
  useAffiliate,
  useRedemption,
  useCreemPayment,
  useWaffoPayment,
  useWaffoPancakePayment,
  useYundingPayment,
} from './hooks'
import {
  getDefaultPaymentType,
  getMinTopupAmount,
  getLowestYundingChannelSelection,
  dispatchSelectedPayment,
  isYundingPayment,
  multiplyMoneyFixed2,
} from './lib'
import type {
  UserWalletData,
  PaymentMethod,
  PresetAmount,
  CreemProduct,
  WaffoPayMethod,
  YundingPayMethod,
} from './types'

interface WalletProps {
  initialShowHistory?: boolean
  initialTradeNo?: string
}

export function Wallet(props: WalletProps) {
  const { t } = useTranslation()
  const [user, setUser] = useState<UserWalletData | null>(null)
  const [userLoading, setUserLoading] = useState(true)
  const [selectedFixedProduct, setSelectedFixedProduct] =
    useState<Product | null>(null)
  const [topupAmount, setTopupAmount] = useState(0)
  const [selectedPreset, setSelectedPreset] = useState<number | null>(null)
  const [selectedPaymentMethod, setSelectedPaymentMethod] =
    useState<PaymentMethod>()
  const [selectedWaffoMethodIndex, setSelectedWaffoMethodIndex] = useState<
    number | null
  >(null)
  const [selectedYundingMethodIndex, setSelectedYundingMethodIndex] = useState<
    number | null
  >(null)
  const [selectedYundingMethodCode, setSelectedYundingMethodCode] = useState<
    string | null
  >(null)
  const [paymentLoading, setPaymentLoading] = useState<string | null>(null)
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false)
  const [transferDialogOpen, setTransferDialogOpen] = useState(false)
  const [billingDialogOpen, setBillingDialogOpen] = useState(false)
  const [redemptionCode, setRedemptionCode] = useState('')
  const [creemDialogOpen, setCreemDialogOpen] = useState(false)
  const [selectedCreemProduct, setSelectedCreemProduct] =
    useState<CreemProduct | null>(null)
  const [showSubscriptionPanel, setShowSubscriptionPanel] = useState(true)

  const { status } = useStatus()
  const { currency } = useSystemConfig()
  const { topupInfo, presetAmounts, loading: topupLoading } = useTopupInfo()

  const activePaymentType =
    selectedPaymentMethod?.type || getDefaultPaymentType(topupInfo)
  const hasLegacyUsdGateway = Boolean(
    topupInfo?.enable_online_topup ||
    topupInfo?.enable_stripe_topup ||
    topupInfo?.enable_waffo_topup ||
    topupInfo?.enable_waffo_pancake_topup
  )
  const isCnyDirectAmount =
    currency?.quotaDisplayType === 'CNY' &&
    (isYundingPayment(activePaymentType) || !hasLegacyUsdGateway)

  // Calculate effective display exchange rate matching quotaDisplayType.
  // When recharge input/presets are already denominated in CNY, avoid multiplying
  // by usdExchangeRate a second time in preset cards and the confirmation dialog.
  const effectiveUsdExchangeRate = useMemo(() => {
    if (
      isCnyDirectAmount ||
      currency?.quotaDisplayType === 'USD' ||
      currency?.quotaDisplayType === 'TOKENS'
    ) {
      return 1
    }
    if (currency?.quotaDisplayType === 'CUSTOM') {
      return currency?.customCurrencyExchangeRate || 1
    }
    return currency?.usdExchangeRate || 1
  }, [
    isCnyDirectAmount,
    currency?.quotaDisplayType,
    currency?.usdExchangeRate,
    currency?.customCurrencyExchangeRate,
  ])
  const {
    amount: paymentAmount,
    calculating,
    processing,
    calculatePaymentAmount,
    processPayment,
  } = usePayment()
  const {
    affiliateLink,
    loading: affiliateLoading,
    transferQuota,
    transferring,
  } = useAffiliate()
  const { redeeming, redeemCode } = useRedemption()
  const { processing: creemProcessing, processCreemPayment } = useCreemPayment()
  const { processing: waffoProcessing, processWaffoPayment } = useWaffoPayment()
  const { processing: pancakeProcessing, processWaffoPancakePayment } =
    useWaffoPancakePayment()
  const { processing: yundingProcessing, processYundingPayment } =
    useYundingPayment()

  const yundingPriceRatio = useMemo(() => {
    const baseUnitPrice =
      topupInfo?.yunding_unit_price && topupInfo.yunding_unit_price > 0
        ? topupInfo.yunding_unit_price
        : (status?.price as number) || 1
    if (currency?.quotaDisplayType === 'CNY') {
      const rate =
        currency?.usdExchangeRate && currency.usdExchangeRate > 0
          ? currency.usdExchangeRate
          : 1
      return baseUnitPrice / rate
    }
    return baseUnitPrice
  }, [
    currency?.quotaDisplayType,
    currency?.usdExchangeRate,
    status?.price,
    topupInfo?.yunding_unit_price,
  ])

  const effectivePriceRatio = useMemo(() => {
    const baseUnitPrice =
      isYundingPayment(activePaymentType) &&
      topupInfo?.enable_yunding_topup &&
      topupInfo.yunding_unit_price &&
      topupInfo.yunding_unit_price > 0
        ? topupInfo.yunding_unit_price
        : (status?.price as number) || 1
    if (isCnyDirectAmount) {
      const rate =
        currency?.usdExchangeRate && currency.usdExchangeRate > 0
          ? currency.usdExchangeRate
          : 1
      return baseUnitPrice / rate
    }
    return baseUnitPrice
  }, [
    activePaymentType,
    currency?.usdExchangeRate,
    isCnyDirectAmount,
    status?.price,
    topupInfo,
  ])

  const yundingPayableCny = useMemo(() => {
    if (
      isYundingPayment(activePaymentType) &&
      !calculating &&
      paymentAmount > 0
    ) {
      return paymentAmount
    }
    if (topupAmount <= 0) {
      return 0
    }
    const discount = topupInfo?.discount?.[topupAmount] || DEFAULT_DISCOUNT_RATE
    const unit =
      currency?.quotaPerUnit && currency.quotaPerUnit > 0
        ? currency.quotaPerUnit
        : 500000
    const units =
      currency?.quotaDisplayType === 'TOKENS' ? topupAmount / unit : topupAmount
    return Number.parseFloat(
      multiplyMoneyFixed2(units, yundingPriceRatio * discount)
    )
  }, [
    activePaymentType,
    calculating,
    currency?.quotaDisplayType,
    currency?.quotaPerUnit,
    paymentAmount,
    topupAmount,
    topupInfo?.discount,
    yundingPriceRatio,
  ])

  // Fetch and refresh user data
  const fetchUser = useCallback(async () => {
    try {
      setUserLoading(true)
      const response = await getSelf()
      if (response.success && response.data) {
        setUser(response.data as UserWalletData)
      }
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Failed to fetch user data:', error)
    } finally {
      setUserLoading(false)
    }
  }, [])

  const pendingExternalRefreshUntilRef = useRef(0)
  const lastFocusRefreshAtRef = useRef(0)
  useEffect(() => {
    const refreshOnReturn = () => {
      const now = Date.now()
      if (
        pendingExternalRefreshUntilRef.current <= now ||
        document.visibilityState !== 'visible' ||
        now - lastFocusRefreshAtRef.current < 3000
      ) {
        return
      }
      lastFocusRefreshAtRef.current = now
      void fetchUser()
    }
    window.addEventListener('focus', refreshOnReturn)
    document.addEventListener('visibilitychange', refreshOnReturn)
    return () => {
      window.removeEventListener('focus', refreshOnReturn)
      document.removeEventListener('visibilitychange', refreshOnReturn)
    }
  }, [fetchUser])

  const idr = useIdataRiver(user?.id, props.initialTradeNo, fetchUser)

  useEffect(() => {
    fetchUser()
  }, [fetchUser])

  useEffect(() => {
    if (props.initialShowHistory) {
      setBillingDialogOpen(true)
      window.history.replaceState({}, '', window.location.pathname)
    }
  }, [props.initialShowHistory])

  // Initialize topup amount when topup info is loaded
  const topupAmountInitializedRef = useRef(false)
  useEffect(() => {
    if (topupInfo && !topupAmountInitializedRef.current) {
      topupAmountInitializedRef.current = true
      const minTopup = getMinTopupAmount(
        topupInfo,
        currency?.quotaDisplayType,
        currency?.quotaPerUnit,
        yundingPriceRatio
      )
      setTopupAmount(minTopup)

      // Calculate initial payment amount with default payment type
      const defaultPaymentType = getDefaultPaymentType(topupInfo)
      if (isYundingPayment(defaultPaymentType)) {
        const channel = getLowestYundingChannelSelection(
          topupInfo,
          currency?.quotaDisplayType,
          currency?.quotaPerUnit,
          yundingPriceRatio
        )
        setSelectedYundingMethodIndex(channel.index)
        setSelectedYundingMethodCode(channel.code ?? null)
        calculatePaymentAmount(minTopup, defaultPaymentType)
      } else {
        calculatePaymentAmount(minTopup, defaultPaymentType)
      }
    }
  }, [
    topupInfo,
    currency?.quotaDisplayType,
    currency?.quotaPerUnit,
    yundingPriceRatio,
    calculatePaymentAmount,
  ])

  // Get current payment type (selected or default)
  const getCurrentPaymentType = useCallback(() => {
    return selectedPaymentMethod?.type || getDefaultPaymentType(topupInfo)
  }, [selectedPaymentMethod, topupInfo])

  // Handle preset selection
  const handleSelectPreset = (preset: PresetAmount) => {
    setTopupAmount(preset.value)
    setSelectedPreset(preset.value)
    const paymentType = getCurrentPaymentType()
    calculatePaymentAmount(preset.value, paymentType)
  }

  // Handle topup amount change
  const handleTopupAmountChange = (amount: number) => {
    setTopupAmount(amount)
    setSelectedPreset(null)
    const paymentType = getCurrentPaymentType()
    calculatePaymentAmount(amount, paymentType)
  }

  // Handle payment method selection
  const handlePaymentMethodSelect = async (method: PaymentMethod) => {
    setSelectedPaymentMethod(method)
    setSelectedWaffoMethodIndex(null)
    setSelectedYundingMethodIndex(null)
    setSelectedYundingMethodCode(null)
    setPaymentLoading(method.type)

    try {
      // Validate minimum topup
      const minTopup = getMinTopupAmount(topupInfo)
      if (topupAmount < minTopup) {
        return
      }

      // Calculate payment amount and show confirmation dialog
      await calculatePaymentAmount(topupAmount, method.type)
      setConfirmDialogOpen(true)
    } finally {
      setPaymentLoading(null)
    }
  }

  // Handle payment confirmation
  const handlePaymentConfirm = async () => {
    if (!selectedPaymentMethod) return

    const success = await dispatchSelectedPayment(
      selectedPaymentMethod,
      topupAmount,
      selectedWaffoMethodIndex,
      {
        regular: processPayment,
        waffo: processWaffoPayment,
        waffoPancake: processWaffoPancakePayment,
        yunding: processYundingPayment,
      },
      selectedYundingMethodIndex,
      selectedYundingMethodCode
    )

    if (success) {
      setConfirmDialogOpen(false)
      if (isYundingPayment(selectedPaymentMethod.type)) {
        pendingExternalRefreshUntilRef.current = Date.now() + 3 * 60 * 1000
      } else {
        await fetchUser()
      }
    }
  }

  // Handle redemption
  const handleRedeem = async () => {
    if (!redemptionCode) return

    const success = await redeemCode(redemptionCode)
    if (success) {
      setRedemptionCode('')
      await fetchUser()
    }
  }

  // Handle transfer
  const handleTransfer = async (amount: number) => {
    const success = await transferQuota(amount)
    if (success) {
      await fetchUser()
    }
    return success
  }

  // Handle Creem product selection
  const handleCreemProductSelect = (product: CreemProduct) => {
    setSelectedCreemProduct(product)
    setCreemDialogOpen(true)
  }

  // Handle Creem payment confirmation
  const handleCreemConfirm = async () => {
    if (!selectedCreemProduct) return

    const success = await processCreemPayment(selectedCreemProduct.productId)
    if (success) {
      setCreemDialogOpen(false)
      setSelectedCreemProduct(null)
      await fetchUser()
    }
  }

  const handleWaffoMethodSelect = async (
    method: WaffoPayMethod,
    index: number
  ) => {
    const loadingKey = `waffo-${index}`
    setSelectedPaymentMethod({
      name: method.name,
      type: PAYMENT_TYPES.WAFFO,
      icon: method.icon,
    })
    setSelectedWaffoMethodIndex(index)
    setSelectedYundingMethodIndex(null)
    setSelectedYundingMethodCode(null)
    setPaymentLoading(loadingKey)

    try {
      await calculatePaymentAmount(topupAmount, PAYMENT_TYPES.WAFFO)
      setConfirmDialogOpen(true)
    } finally {
      setPaymentLoading(null)
    }
  }

  const handleYundingMethodSelect = async (
    method: YundingPayMethod,
    index: number
  ) => {
    const loadingKey = `yunding-${index}`
    setSelectedPaymentMethod({
      name: method.name,
      type: PAYMENT_TYPES.YUNDING,
      icon: method.icon,
      min_topup: method.min_topup,
    })
    setSelectedWaffoMethodIndex(null)
    setSelectedYundingMethodIndex(index)
    setSelectedYundingMethodCode(method.code)
    setPaymentLoading(loadingKey)

    try {
      const quotedAmount = await calculatePaymentAmount(
        topupAmount,
        PAYMENT_TYPES.YUNDING,
        index,
        { notifyOnError: true, payMethodCode: method.code }
      )
      if (quotedAmount > 0) {
        setConfirmDialogOpen(true)
      }
    } finally {
      setPaymentLoading(null)
    }
  }

  // Get discount rate for current topup amount
  const getDiscountRate = useCallback(() => {
    return topupInfo?.discount?.[topupAmount] || DEFAULT_DISCOUNT_RATE
  }, [topupInfo, topupAmount])

  const handleSubscriptionAvailabilityChange = useCallback(
    (available: boolean) => {
      setShowSubscriptionPanel(available)
    },
    []
  )

  return (
    <>
      <SectionPageLayout>
        <SectionPageLayout.Title>{t('Wallet')}</SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <div className='mx-auto flex w-full max-w-7xl flex-col gap-4 sm:gap-5'>
            <WalletStatsCard user={user} loading={userLoading} />

            <div
              className={
                showSubscriptionPanel
                  ? 'grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)] xl:items-start'
                  : 'grid gap-4'
              }
            >
              <div id='wallet-add-funds' className='scroll-mt-4'>
                <RechargeFormCard
                  enableFixedPackages={idr.catalog?.enabled}
                  fixedPackages={
                    <FixedPackages
                      flow={idr}
                      onSelect={(product) => {
                        setSelectedFixedProduct(product)
                        idr.choose()
                      }}
                    />
                  }
                  topupInfo={topupInfo}
                  presetAmounts={presetAmounts}
                  selectedPreset={selectedPreset}
                  onSelectPreset={handleSelectPreset}
                  topupAmount={topupAmount}
                  onTopupAmountChange={handleTopupAmountChange}
                  paymentAmount={paymentAmount}
                  calculating={calculating}
                  onPaymentMethodSelect={handlePaymentMethodSelect}
                  paymentLoading={paymentLoading}
                  redemptionCode={redemptionCode}
                  onRedemptionCodeChange={setRedemptionCode}
                  onRedeem={handleRedeem}
                  redeeming={redeeming}
                  topupLink={topupInfo?.topup_link}
                  loading={topupLoading}
                  priceRatio={effectivePriceRatio}
                  usdExchangeRate={effectiveUsdExchangeRate}
                  quotaDisplayType={currency?.quotaDisplayType}
                  quotaPerUnit={currency?.quotaPerUnit}
                  onOpenBilling={() => setBillingDialogOpen(true)}
                  creemProducts={topupInfo?.creem_products}
                  enableCreemTopup={topupInfo?.enable_creem_topup}
                  onCreemProductSelect={handleCreemProductSelect}
                  enableWaffoTopup={topupInfo?.enable_waffo_topup}
                  waffoPayMethods={topupInfo?.waffo_pay_methods}
                  waffoMinTopup={topupInfo?.waffo_min_topup}
                  onWaffoMethodSelect={handleWaffoMethodSelect}
                  enableWaffoPancakeTopup={
                    topupInfo?.enable_waffo_pancake_topup
                  }
                  enableYundingTopup={topupInfo?.enable_yunding_topup}
                  yundingPayMethods={topupInfo?.yunding_pay_methods}
                  yundingMinTopup={topupInfo?.yunding_min_topup}
                  yundingPayableCny={yundingPayableCny}
                  yundingPriceRatio={yundingPriceRatio}
                  onYundingMethodSelect={handleYundingMethodSelect}
                />
              </div>

              <SubscriptionPlansCard
                topupInfo={topupInfo}
                onAvailabilityChange={handleSubscriptionAvailabilityChange}
                userQuota={user?.quota}
                onPurchaseSuccess={fetchUser}
              />
            </div>

            <AffiliateRewardsCard
              user={user}
              affiliateLink={affiliateLink}
              onTransfer={() => setTransferDialogOpen(true)}
              complianceConfirmed={
                topupInfo?.payment_compliance_confirmed !== false
              }
              loading={affiliateLoading}
            />
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <PaymentConfirmDialog
        open={confirmDialogOpen}
        onOpenChange={setConfirmDialogOpen}
        onConfirm={handlePaymentConfirm}
        topupAmount={topupAmount}
        paymentAmount={paymentAmount}
        paymentMethod={selectedPaymentMethod}
        calculating={calculating}
        processing={
          processing ||
          waffoProcessing ||
          pancakeProcessing ||
          yundingProcessing
        }
        discountRate={getDiscountRate()}
        usdExchangeRate={effectiveUsdExchangeRate}
      />

      <TransferDialog
        open={transferDialogOpen}
        onOpenChange={setTransferDialogOpen}
        onConfirm={handleTransfer}
        availableQuota={user?.aff_quota ?? 0}
        transferring={transferring}
      />

      <BillingHistoryDialog
        open={billingDialogOpen}
        onOpenChange={setBillingDialogOpen}
        refreshKey={`${idr.order?.trade_no}:${idr.order?.status}:${idr.order?.refund_status}`}
        onResumeIdataRiver={(trade_no) => {
          setBillingDialogOpen(false)
          setSelectedFixedProduct(null)
          void idr.resume({ trade_no })
        }}
      />

      <FixedPaymentDialog
        flow={idr}
        selected={selectedFixedProduct}
        onClear={() => setSelectedFixedProduct(null)}
      />

      <CreemConfirmDialog
        open={creemDialogOpen}
        onOpenChange={setCreemDialogOpen}
        onConfirm={handleCreemConfirm}
        product={selectedCreemProduct}
        processing={creemProcessing}
      />
    </>
  )
}
