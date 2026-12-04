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
import { Plus } from 'lucide-react'
import { type SetStateAction, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { CopyButton } from '@/components/copy-button'
import { StaticDataTable } from '@/components/data-table/static/static-data-table'
import { StaticRowActions } from '@/components/data-table/static/static-row-actions'
import { Dialog } from '@/components/dialog'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { getPaymentIcon } from '@/features/wallet/lib/ui'

import { SettingsSwitchField } from '../components/settings-form-layout'

export interface YundingSettingsValues {
  YundingEnabled: boolean
  YundingGatewayUrl: string
  YundingMerchantCode: string
  YundingApiKey: string
  YundingNotifyUrl: string
  YundingCallbackIPs: string
  YundingUnitPrice: number
  YundingMinTopUp: number
  YundingPayMethods: string
}

export interface YundingChannelItem {
  name: string
  icon: string
  code: string
  min_topup?: number
  max_topup?: number
}

export type YundingFieldValues = Omit<
  YundingSettingsValues,
  'YundingPayMethods'
>

interface YundingSettingsSectionProps {
  values: YundingSettingsValues
  keyConfigured: boolean
  defaultNotifyUrl?: string
  onValueChange: <K extends keyof YundingFieldValues>(
    key: K,
    value: YundingFieldValues[K]
  ) => void
  payMethods: YundingChannelItem[]
  onPayMethodsChange: (value: SetStateAction<YundingChannelItem[]>) => void
}

interface YundingChannelFormState {
  name: string
  icon: string
  code: string
  min_topup: string
  max_topup: string
}

const EMPTY_CHANNEL_FORM: YundingChannelFormState = {
  name: '',
  icon: 'SiAlipay',
  code: '',
  min_topup: '',
  max_topup: '',
}

function formatCnyLimitValue(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2)
}

function formatChannelAmountLimit(
  minTopUp?: number,
  maxTopUp?: number
): string {
  const min = typeof minTopUp === 'number' && minTopUp > 0 ? minTopUp : 0
  const max = typeof maxTopUp === 'number' && maxTopUp > 0 ? maxTopUp : 0
  if (min > 0 && max > 0) {
    return `¥${formatCnyLimitValue(min)} - ¥${formatCnyLimitValue(max)}`
  }
  if (min > 0) {
    return `≥ ¥${formatCnyLimitValue(min)}`
  }
  if (max > 0) {
    return `≤ ¥${formatCnyLimitValue(max)}`
  }
  return '-'
}

export function YundingSettingsSection(props: YundingSettingsSectionProps) {
  const { t } = useTranslation()
  const [channelDialogOpen, setChannelDialogOpen] = useState(false)
  const [editingIdx, setEditingIdx] = useState(-1)
  const [channelForm, setChannelForm] =
    useState<YundingChannelFormState>(EMPTY_CHANNEL_FORM)

  const defaultNotifyUrl = props.defaultNotifyUrl?.trim() || ''

  const openAdd = () => {
    setEditingIdx(-1)
    setChannelForm({ ...EMPTY_CHANNEL_FORM })
    setChannelDialogOpen(true)
  }

  const openEdit = (idx: number) => {
    const target = props.payMethods[idx]
    if (!target) return
    setEditingIdx(idx)
    setChannelForm({
      name: target.name,
      icon: target.icon || '',
      code: target.code,
      min_topup:
        target.min_topup && target.min_topup > 0
          ? formatCnyLimitValue(target.min_topup)
          : '',
      max_topup:
        target.max_topup && target.max_topup > 0
          ? formatCnyLimitValue(target.max_topup)
          : '',
    })
    setChannelDialogOpen(true)
  }

  const saveChannel = () => {
    const trimmedName = channelForm.name.trim()
    const trimmedCode = channelForm.code.trim()
    if (!trimmedName) {
      toast.error(t('Payment method name is required'))
      return
    }
    if (!trimmedCode) {
      toast.error(t('Channel code is required'))
      return
    }
    const rawMin = channelForm.min_topup.trim()
    const minTopUp = rawMin === '' ? 0 : Number(rawMin)
    if (!Number.isFinite(minTopUp) || minTopUp < 0) {
      toast.error(t('Minimum amount must be non-negative'))
      return
    }
    const rawMax = channelForm.max_topup.trim()
    const maxTopUp = rawMax === '' ? 0 : Number(rawMax)
    if (!Number.isFinite(maxTopUp) || maxTopUp < 0) {
      toast.error(t('Maximum amount must be non-negative'))
      return
    }
    const roundedMin = Math.round(minTopUp * 100) / 100
    const roundedMax = Math.round(maxTopUp * 100) / 100
    if (
      (minTopUp > 0 && roundedMin < 0.01) ||
      (maxTopUp > 0 && roundedMax < 0.01)
    ) {
      toast.error(t('Amount limit must be 0 or at least ¥0.01'))
      return
    }
    if (roundedMax > 0 && roundedMin > roundedMax) {
      toast.error(t('Maximum amount cannot be less than minimum amount'))
      return
    }

    const nextItem: YundingChannelItem = {
      name: trimmedName,
      icon: channelForm.icon.trim(),
      code: trimmedCode,
      ...(roundedMin > 0 ? { min_topup: roundedMin } : {}),
      ...(roundedMax > 0 ? { max_topup: roundedMax } : {}),
    }

    if (editingIdx === -1) {
      props.onPayMethodsChange((prev) => [...prev, nextItem])
    } else {
      props.onPayMethodsChange((prev) =>
        prev.map((item, idx) => (idx === editingIdx ? nextItem : item))
      )
    }
    setChannelDialogOpen(false)
  }

  const handleNumberInput = (
    key: 'YundingUnitPrice' | 'YundingMinTopUp',
    raw: string,
    fallback: number
  ) => {
    if (raw === '') {
      props.onValueChange(key, fallback)
      return
    }
    const parsed = Number(raw)
    props.onValueChange(key, Number.isFinite(parsed) ? parsed : fallback)
  }

  return (
    <>
      <div className='space-y-4 pt-4'>
        <div>
          <h3 className='text-lg font-medium'>{t('YundingPay')}</h3>
          <p className='text-muted-foreground text-sm'>
            {t(
              'Configure YundingPay merchant credentials, callback verification, and payment channels.'
            )}
          </p>
        </div>

        <Alert>
          <AlertDescription className='flex flex-col gap-2 text-xs sm:flex-row sm:items-center sm:justify-between'>
            <div className='min-w-0 space-y-0.5'>
              <div className='font-medium'>
                {t('Default callback notification URL')}
              </div>
              {defaultNotifyUrl ? (
                <code className='block font-mono text-xs break-all'>
                  {defaultNotifyUrl}
                </code>
              ) : (
                <span className='text-muted-foreground block text-xs'>
                  {t(
                    'Not configured (set ServerAddress or CustomCallbackAddress)'
                  )}
                </span>
              )}
            </div>
            {defaultNotifyUrl ? (
              <CopyButton
                value={defaultNotifyUrl}
                variant='outline'
                size='sm'
                tooltip={t('Copy callback URL')}
              />
            ) : null}
          </AlertDescription>
        </Alert>

        <SettingsSwitchField
          controlId='yunding-enabled'
          checked={props.values.YundingEnabled}
          onCheckedChange={(checked) =>
            props.onValueChange('YundingEnabled', checked)
          }
          label={t('Enable YundingPay')}
          className='py-0'
        />

        <div className='grid gap-4 sm:grid-cols-2'>
          <div className='grid gap-1.5'>
            <Label htmlFor='yunding-gateway-url'>{t('Gateway URL')}</Label>
            <Input
              id='yunding-gateway-url'
              placeholder='https://gateway.example.com'
              value={props.values.YundingGatewayUrl}
              onChange={(event) =>
                props.onValueChange('YundingGatewayUrl', event.target.value)
              }
            />
          </div>

          <div className='grid gap-1.5'>
            <Label htmlFor='yunding-merchant-code'>{t('Merchant Code')}</Label>
            <Input
              id='yunding-merchant-code'
              placeholder='SH10001'
              value={props.values.YundingMerchantCode}
              onChange={(event) =>
                props.onValueChange('YundingMerchantCode', event.target.value)
              }
            />
          </div>
        </div>

        <div className='grid gap-1.5'>
          <div className='flex items-center gap-2'>
            <Label htmlFor='yunding-api-key'>{t('API Key')}</Label>
            {props.keyConfigured ? (
              <Badge variant='secondary'>{t('Configured')}</Badge>
            ) : null}
          </div>
          <Input
            id='yunding-api-key'
            type='password'
            placeholder={
              props.keyConfigured
                ? t('Leave blank to keep the existing API key')
                : t('Enter merchant API key')
            }
            value={props.values.YundingApiKey}
            onChange={(event) =>
              props.onValueChange('YundingApiKey', event.target.value)
            }
          />
        </div>

        <div className='grid gap-4 sm:grid-cols-2'>
          <div className='grid gap-1.5'>
            <Label htmlFor='yunding-unit-price'>
              {t('Unit price (local currency / USD)')}
            </Label>
            <Input
              id='yunding-unit-price'
              type='number'
              step='0.01'
              min={0}
              value={props.values.YundingUnitPrice}
              onChange={(event) =>
                handleNumberInput('YundingUnitPrice', event.target.value, 0)
              }
            />
          </div>

          <div className='grid gap-1.5'>
            <Label htmlFor='yunding-min-topup'>
              {t('Minimum top-up quantity')}
            </Label>
            <Input
              id='yunding-min-topup'
              type='number'
              min={1}
              value={props.values.YundingMinTopUp}
              onChange={(event) =>
                handleNumberInput('YundingMinTopUp', event.target.value, 1)
              }
            />
          </div>
        </div>

        <div className='grid gap-4 sm:grid-cols-2'>
          <div className='grid gap-1.5'>
            <Label htmlFor='yunding-notify-url'>
              {t('Custom callback notification URL')}
            </Label>
            <Input
              id='yunding-notify-url'
              placeholder={
                defaultNotifyUrl || 'https://your-domain.com/api/yunding/notify'
              }
              value={props.values.YundingNotifyUrl}
              onChange={(event) =>
                props.onValueChange('YundingNotifyUrl', event.target.value)
              }
            />
            <p className='text-muted-foreground text-xs'>
              {t(
                'Optional. Leave blank to automatically derive from ServerAddress or CustomCallbackAddress.'
              )}
            </p>
          </div>

          <div className='grid gap-1.5'>
            <Label htmlFor='yunding-callback-ips'>
              {t('Allowed callback IPs')}
            </Label>
            <Input
              id='yunding-callback-ips'
              placeholder='1.2.3.4'
              value={props.values.YundingCallbackIPs}
              onChange={(event) =>
                props.onValueChange('YundingCallbackIPs', event.target.value)
              }
            />
            <p className='text-muted-foreground text-xs'>
              {t(
                'Optional comma-separated IP addresses or CIDRs allowed to send payment callbacks. Leave blank to allow all.'
              )}
            </p>
          </div>
        </div>

        <Separator />

        <div className='flex items-center justify-between'>
          <h4 className='font-medium'>{t('Payment Channels')}</h4>
          <Button type='button' variant='outline' size='sm' onClick={openAdd}>
            <Plus className='mr-1 h-3 w-3' />
            {t('Add payment method')}
          </Button>
        </div>

        <StaticDataTable
          data={props.payMethods}
          emptyClassName='text-muted-foreground py-8'
          emptyContent={t('No payment methods configured')}
          columns={[
            {
              id: 'name',
              header: t('Display name'),
              cell: (item) => item.name,
            },
            {
              id: 'icon',
              header: t('Icon'),
              cell: (item) => (
                <div className='flex items-center gap-2'>
                  {getPaymentIcon('yunding', 'h-4 w-4', item.icon, item.name)}
                  <span className='text-muted-foreground text-xs'>
                    {item.icon || '-'}
                  </span>
                </div>
              ),
            },
            {
              id: 'code',
              header: t('Channel code'),
              cell: (item) => (
                <code className='font-mono text-xs'>{item.code}</code>
              ),
            },
            {
              id: 'amount_limit',
              header: t('Amount limit (CNY)'),
              cell: (item) => (
                <span className='font-mono text-xs'>
                  {formatChannelAmountLimit(item.min_topup, item.max_topup)}
                </span>
              ),
            },
            {
              id: 'actions',
              header: t('Actions'),
              className: 'text-right',
              cellClassName: 'text-right',
              cell: (_item, idx) => (
                <StaticRowActions
                  editLabel={t('Edit')}
                  deleteLabel={t('Delete')}
                  menuLabel={t('Open menu')}
                  onEdit={() => openEdit(idx)}
                  onDelete={() =>
                    props.onPayMethodsChange((prev) =>
                      prev.filter((_, i) => i !== idx)
                    )
                  }
                />
              ),
            },
          ]}
        />
      </div>

      <Dialog
        open={channelDialogOpen}
        onOpenChange={setChannelDialogOpen}
        title={
          editingIdx === -1 ? t('Add payment method') : t('Edit payment method')
        }
        contentHeight='auto'
        bodyClassName='space-y-4'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setChannelDialogOpen(false)}
            >
              {t('Cancel')}
            </Button>
            <Button type='button' onClick={saveChannel}>
              {t('Confirm')}
            </Button>
          </>
        }
      >
        <div className='space-y-3'>
          <div className='grid gap-1.5'>
            <Label required>{t('Display name')}</Label>
            <Input
              placeholder={t('e.g. Alipay')}
              value={channelForm.name}
              onChange={(event) =>
                setChannelForm((prev) => ({
                  ...prev,
                  name: event.target.value,
                }))
              }
            />
          </div>

          <div className='grid gap-1.5'>
            <Label required>{t('Channel code')}</Label>
            <Input
              placeholder='8019'
              value={channelForm.code}
              onChange={(event) =>
                setChannelForm((prev) => ({
                  ...prev,
                  code: event.target.value,
                }))
              }
            />
          </div>

          <div className='grid gap-1.5'>
            <Label>{t('Icon')}</Label>
            <div className='flex items-center gap-2'>
              <div className='bg-muted flex h-9 w-9 shrink-0 items-center justify-center rounded-md border'>
                {getPaymentIcon(
                  'yunding',
                  'h-4 w-4',
                  channelForm.icon,
                  channelForm.name
                )}
              </div>
              <Input
                placeholder='SiAlipay'
                value={channelForm.icon}
                onChange={(event) =>
                  setChannelForm((prev) => ({
                    ...prev,
                    icon: event.target.value,
                  }))
                }
              />
            </div>
            <p className='text-muted-foreground text-xs'>
              {t(
                'Use a react-icons name (e.g. SiAlipay, SiWechat, LuCreditCard) or an https:// image URL.'
              )}
            </p>
          </div>

          <div className='space-y-1.5'>
            <div className='grid gap-3 sm:grid-cols-2'>
              <div className='grid gap-1.5'>
                <Label htmlFor='yunding-channel-min-topup'>
                  {t('Minimum amount (CNY)')}
                </Label>
                <Input
                  id='yunding-channel-min-topup'
                  type='number'
                  step='0.01'
                  min={0}
                  placeholder='0'
                  value={channelForm.min_topup}
                  onChange={(event) =>
                    setChannelForm((prev) => ({
                      ...prev,
                      min_topup: event.target.value,
                    }))
                  }
                />
              </div>

              <div className='grid gap-1.5'>
                <Label htmlFor='yunding-channel-max-topup'>
                  {t('Maximum amount (CNY)')}
                </Label>
                <Input
                  id='yunding-channel-max-topup'
                  type='number'
                  step='0.01'
                  min={0}
                  placeholder='0'
                  value={channelForm.max_topup}
                  onChange={(event) =>
                    setChannelForm((prev) => ({
                      ...prev,
                      max_topup: event.target.value,
                    }))
                  }
                />
              </div>
            </div>
            <p className='text-muted-foreground text-xs'>
              {t(
                'Checked against the actual CNY payable amount (applies to both wallet top-up and subscriptions). Leave 0 for no limit.'
              )}
            </p>
          </div>
        </div>
      </Dialog>
    </>
  )
}
