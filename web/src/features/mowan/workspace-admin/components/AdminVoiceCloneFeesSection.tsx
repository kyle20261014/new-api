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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Clock,
  Coins,
  Mic,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ErrorState } from '@/components/error-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { IconBadge } from '@/components/ui/icon-badge'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import {
  adminGetVoiceCloneFees,
  adminUpdateVoiceCloneFees,
} from '@/features/mowan/workspace/api'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { AdminFormSkeleton, AdminPresetPills } from './AdminShared'
import {
  VOICE_ACTIVATION_PRESETS,
  VOICE_CREATION_PRESETS,
  VOICE_EXPIRY_PRESETS,
} from './constants'

export function AdminVoiceCloneFeesSection() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const formIdPrefix = useId()

  const feesQuery = useQuery({
    queryKey: ['workspace-admin', 'voice-clone-fees'],
    queryFn: ({ signal }) => adminGetVoiceCloneFees(signal),
  })

  const [creationUsd, setCreationUsd] = useState(0)
  const [activationUsd, setActivationUsd] = useState(0.5)
  const [expiryDays, setExpiryDays] = useState(7)

  const creationPresetOptions = useMemo(
    () =>
      VOICE_CREATION_PRESETS.map((val) => ({
        value: val,
        label: `$${formatNumber(val, locale)}`,
      })),
    [locale]
  )

  const activationPresetOptions = useMemo(
    () =>
      VOICE_ACTIVATION_PRESETS.map((val) => ({
        value: val,
        label: `$${formatNumber(val, locale)}`,
      })),
    [locale]
  )

  const expiryPresetOptions = useMemo(
    () =>
      VOICE_EXPIRY_PRESETS.map((days) => ({
        value: days,
        label: `${formatNumber(days, locale)} ${t('workspace.admin.unitDays')}`,
      })),
    [locale, t]
  )

  useEffect(() => {
    if (feesQuery.data) {
      setCreationUsd(feesQuery.data.creation_usd)
      setActivationUsd(feesQuery.data.activation_usd)
      setExpiryDays(feesQuery.data.expiry_days)
    }
  }, [feesQuery.data])

  const isDirty = Boolean(
    feesQuery.data &&
    (creationUsd !== feesQuery.data.creation_usd ||
      activationUsd !== feesQuery.data.activation_usd ||
      expiryDays !== feesQuery.data.expiry_days)
  )

  const resetDraft = () => {
    if (!feesQuery.data) return
    setCreationUsd(feesQuery.data.creation_usd)
    setActivationUsd(feesQuery.data.activation_usd)
    setExpiryDays(feesQuery.data.expiry_days)
  }

  const saveMutation = useMutation({
    mutationFn: () =>
      adminUpdateVoiceCloneFees({
        creation_usd: creationUsd,
        activation_usd: activationUsd,
        expiry_days: expiryDays,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'voice-clone-fees'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  if (feesQuery.isError && !feesQuery.data) {
    return (
      <ErrorState
        title={t('workspace.admin.loadFailed')}
        onRetry={() => void feesQuery.refetch()}
      />
    )
  }

  if (feesQuery.isLoading && !feesQuery.data) {
    return <AdminFormSkeleton />
  }

  const totalUsd = Number((creationUsd + activationUsd).toFixed(2))

  return (
    <div
      data-testid='admin-voice-fees-section'
      className='grid max-w-5xl gap-4 lg:grid-cols-12'
    >
      <Card className='lg:col-span-7'>
        <CardHeader className='border-b'>
          <div className='flex items-center gap-2.5'>
            <IconBadge tone='chart-4' size='md'>
              <Mic className='size-4' aria-hidden='true' />
            </IconBadge>
            <div>
              <CardTitle>{t('workspace.admin.voiceFeesTitle')}</CardTitle>
              <CardDescription className='text-xs'>
                {t('workspace.admin.voiceFeesSubtitle')}
              </CardDescription>
            </div>
          </div>
          {isDirty ? (
            <CardAction>
              <Badge variant='warning' className='text-[11px]'>
                {t('workspace.admin.unsavedBadge')}
              </Badge>
            </CardAction>
          ) : null}
        </CardHeader>

        <CardContent className='space-y-5'>
          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-creation`}>
                {t('workspace.admin.voiceCreationUsd')}
              </Label>
              <InputGroup>
                <InputGroupAddon align='inline-start'>
                  <InputGroupText>$</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  id={`${formIdPrefix}-creation`}
                  type='number'
                  min={0}
                  max={1000}
                  step='0.01'
                  data-testid='admin-voice-creation-usd'
                  value={creationUsd}
                  onChange={(e) => setCreationUsd(Number(e.target.value) || 0)}
                />
                <InputGroupAddon align='inline-end'>
                  <InputGroupText className='text-xs'>USD</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
              <AdminPresetPills
                value={creationUsd}
                onSelect={setCreationUsd}
                options={creationPresetOptions}
                ariaLabel={t('workspace.admin.voiceCreationUsd')}
              />
              <p className='text-muted-foreground text-xs'>
                {t('workspace.admin.voiceCreationHint')}
              </p>
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-activation`}>
                {t('workspace.admin.voiceActivationUsd')}
              </Label>
              <InputGroup>
                <InputGroupAddon align='inline-start'>
                  <InputGroupText>$</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  id={`${formIdPrefix}-activation`}
                  type='number'
                  min={0}
                  max={1000}
                  step='0.01'
                  data-testid='admin-voice-activation-usd'
                  value={activationUsd}
                  onChange={(e) =>
                    setActivationUsd(Number(e.target.value) || 0)
                  }
                />
                <InputGroupAddon align='inline-end'>
                  <InputGroupText className='text-xs'>USD</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
              <AdminPresetPills
                value={activationUsd}
                onSelect={setActivationUsd}
                options={activationPresetOptions}
                ariaLabel={t('workspace.admin.voiceActivationUsd')}
              />
              <p className='text-muted-foreground text-xs'>
                {t('workspace.admin.voiceActivationHint')}
              </p>
            </div>
          </div>

          <div className='space-y-1.5'>
            <Label htmlFor={`${formIdPrefix}-expiry`}>
              {t('workspace.admin.voiceExpiryDays')}
            </Label>
            <InputGroup className='max-w-xs'>
              <InputGroupAddon align='inline-start'>
                <Clock className='size-3.5' aria-hidden='true' />
              </InputGroupAddon>
              <InputGroupInput
                id={`${formIdPrefix}-expiry`}
                type='number'
                min={1}
                max={90}
                data-testid='admin-voice-expiry-days'
                value={expiryDays}
                onChange={(e) => setExpiryDays(Number(e.target.value) || 7)}
              />
              <InputGroupAddon align='inline-end'>
                <InputGroupText className='text-xs'>
                  {t('workspace.admin.unitDays')}
                </InputGroupText>
              </InputGroupAddon>
            </InputGroup>
            <AdminPresetPills
              value={expiryDays}
              onSelect={setExpiryDays}
              options={expiryPresetOptions}
              ariaLabel={t('workspace.admin.voiceExpiryDays')}
            />
            <p className='text-muted-foreground text-xs'>
              {t('workspace.admin.voiceExpiryHint')}
            </p>
          </div>

          {feesQuery.data ? (
            <div className='border-border/70 bg-muted/35 flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs'>
              <Coins
                className='text-primary size-4 shrink-0'
                aria-hidden='true'
              />
              <span className='text-muted-foreground tabular-nums'>
                {t('workspace.admin.voiceQuotaPreview', {
                  creationQuota: formatNumber(
                    feesQuery.data.creation_quota,
                    locale
                  ),
                  activationQuota: formatNumber(
                    feesQuery.data.activation_quota,
                    locale
                  ),
                })}
              </span>
            </div>
          ) : null}
        </CardContent>

        <CardFooter className='justify-between gap-2'>
          <div>
            {isDirty ? (
              <Button
                type='button'
                size='sm'
                variant='ghost'
                onClick={resetDraft}
                className='gap-1.5 text-xs'
              >
                <RotateCcw className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.common.reset')}</span>
              </Button>
            ) : null}
          </div>
          <Button
            type='button'
            size='sm'
            data-testid='admin-voice-fees-save'
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
          >
            {t('workspace.common.save')}
          </Button>
        </CardFooter>
      </Card>

      {/* Two-Stage Billing Lifecycle Preview */}
      <Card className='lg:col-span-5'>
        <CardHeader className='border-b'>
          <CardTitle className='text-sm'>
            {t('workspace.admin.voiceFlowPreviewTitle')}
          </CardTitle>
          <CardDescription className='text-xs'>
            {t('workspace.admin.voiceFlowPreviewDesc')}
          </CardDescription>
        </CardHeader>
        <CardContent className='space-y-4'>
          <ol className='space-y-3'>
            <li className='border-border/70 bg-muted/25 flex items-start gap-3 rounded-xl border p-3'>
              <IconBadge tone='info' size='sm' className='mt-0.5'>
                <Sparkles className='size-3.5' aria-hidden='true' />
              </IconBadge>
              <div className='min-w-0 flex-1'>
                <div className='flex items-center justify-between gap-2'>
                  <span className='text-foreground text-xs font-semibold'>
                    {t('workspace.admin.voiceStepCreateTitle')}
                  </span>
                  <Badge variant='secondary' className='font-mono tabular-nums'>
                    ${formatNumber(creationUsd, locale)}
                  </Badge>
                </div>
                <p className='text-muted-foreground mt-0.5 text-xs'>
                  {t('workspace.admin.voiceStepCreateDesc', {
                    days: formatNumber(expiryDays, locale),
                  })}
                </p>
              </div>
            </li>

            <li className='border-border/70 bg-muted/25 flex items-start gap-3 rounded-xl border p-3'>
              <IconBadge tone='success' size='sm' className='mt-0.5'>
                <ShieldCheck className='size-3.5' aria-hidden='true' />
              </IconBadge>
              <div className='min-w-0 flex-1'>
                <div className='flex items-center justify-between gap-2'>
                  <span className='text-foreground text-xs font-semibold'>
                    {t('workspace.admin.voiceStepActivateTitle')}
                  </span>
                  <Badge variant='secondary' className='font-mono tabular-nums'>
                    ${formatNumber(activationUsd, locale)}
                  </Badge>
                </div>
                <p className='text-muted-foreground mt-0.5 text-xs'>
                  {t('workspace.admin.voiceStepActivateDesc')}
                </p>
              </div>
            </li>
          </ol>

          <Separator />

          <div className='flex items-center justify-between text-xs'>
            <span className='text-muted-foreground font-medium'>
              {t('workspace.admin.voiceTotalCostLabel')}
            </span>
            <span className='text-foreground font-mono text-base font-semibold tabular-nums'>
              ${formatNumber(totalUsd, locale)} USD
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
