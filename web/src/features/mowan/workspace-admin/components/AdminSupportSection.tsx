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
  ExternalLink,
  Headphones,
  Link2,
  Mail,
  MessageCircle,
  Plus,
  QrCode,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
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
import { ComboboxInput } from '@/components/ui/combobox-input'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import {
  adminGetSupportConfig,
  adminUpdateSupportConfig,
} from '@/features/mowan/workspace/api'
import type {
  SupportChannel,
  SupportConfig,
} from '@/features/mowan/workspace/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import {
  AdminFormSkeleton,
  AdminPresetPills,
  AdminStatusPill,
  AdminSwitchCard,
} from './AdminShared'
import {
  SUPPORT_CHANNEL_NAME_PRESETS,
  SUPPORT_HOURS_PRESETS,
} from './constants'

interface EditableSupportChannel extends SupportChannel {
  _rowId: string
}

interface EditableSupportConfig extends Omit<SupportConfig, 'channels'> {
  channels: EditableSupportChannel[]
}

const EMPTY_SUPPORT: EditableSupportConfig = {
  online_enabled: true,
  hours: '',
  channels: [],
  contact_wechat: '',
  contact_email: '',
  qr_url: '',
  notice: '',
}

function toPlainSupportConfig(draft: EditableSupportConfig): SupportConfig {
  return {
    online_enabled: draft.online_enabled,
    hours: draft.hours,
    contact_wechat: draft.contact_wechat,
    contact_email: draft.contact_email,
    qr_url: draft.qr_url,
    notice: draft.notice,
    channels: draft.channels.map((ch) => ({
      name: ch.name,
      value: ch.value,
      url: ch.url,
    })),
  }
}

function normalizeSupportConfig(cfg?: SupportConfig): SupportConfig {
  if (!cfg) return toPlainSupportConfig(EMPTY_SUPPORT)
  return {
    online_enabled: Boolean(cfg.online_enabled),
    hours: cfg.hours ?? '',
    channels: Array.isArray(cfg.channels)
      ? cfg.channels.map((ch) => ({
          name: ch.name ?? '',
          value: ch.value ?? '',
          url: ch.url ?? '',
        }))
      : [],
    contact_wechat: cfg.contact_wechat ?? '',
    contact_email: cfg.contact_email ?? '',
    qr_url: cfg.qr_url ?? '',
    notice: cfg.notice ?? '',
  }
}

function toEditableSupportConfig(
  cfg: SupportConfig | undefined,
  nextId: () => string
): EditableSupportConfig {
  const plain = normalizeSupportConfig(cfg)
  return {
    ...plain,
    channels: plain.channels.map((ch) => ({
      ...ch,
      _rowId: nextId(),
    })),
  }
}

export function AdminSupportSection() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const formIdPrefix = useId()

  const supportQuery = useQuery({
    queryKey: ['workspace-admin', 'support'],
    queryFn: ({ signal }) => adminGetSupportConfig(signal),
  })

  const rowSeqRef = useRef(0)
  const nextRowId = () => {
    rowSeqRef.current += 1
    return `ch-${rowSeqRef.current}`
  }

  const [draft, setDraft] = useState<EditableSupportConfig>(EMPTY_SUPPORT)
  const [failedQrUrl, setFailedQrUrl] = useState<string | null>(null)

  const hoursPresetOptions = useMemo(
    () => SUPPORT_HOURS_PRESETS.map((h) => ({ value: h, label: h })),
    []
  )

  const channelNameOptions = useMemo(
    () =>
      SUPPORT_CHANNEL_NAME_PRESETS.map((name) => ({
        value: name,
        label: name,
      })),
    []
  )

  useEffect(() => {
    if (supportQuery.data) {
      setDraft(toEditableSupportConfig(supportQuery.data, nextRowId))
    }
  }, [supportQuery.data])

  const isDirty = Boolean(
    supportQuery.data &&
    JSON.stringify(toPlainSupportConfig(draft)) !==
      JSON.stringify(normalizeSupportConfig(supportQuery.data))
  )

  const saveMutation = useMutation({
    mutationFn: () => {
      const cleanedChannels = draft.channels
        .map((ch) => ({
          name: ch.name.trim(),
          value: ch.value.trim(),
          url: ch.url?.trim() || undefined,
        }))
        .filter((ch) => ch.name || ch.value)

      return adminUpdateSupportConfig({
        ...draft,
        hours: draft.hours.trim(),
        contact_email: draft.contact_email.trim(),
        contact_wechat: draft.contact_wechat.trim(),
        qr_url: draft.qr_url.trim(),
        notice: draft.notice.trim(),
        channels: cleanedChannels,
      })
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'support'],
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'bootstrap'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const addChannel = () => {
    if (draft.channels.length >= 20) return
    setDraft((prev) => ({
      ...prev,
      channels: [
        ...prev.channels,
        { _rowId: nextRowId(), name: '', value: '', url: '' },
      ],
    }))
  }

  const updateChannel = (rowId: string, patch: Partial<SupportChannel>) => {
    setDraft((prev) => ({
      ...prev,
      channels: prev.channels.map((ch) =>
        ch._rowId === rowId ? { ...ch, ...patch } : ch
      ),
    }))
  }

  const removeChannel = (rowId: string) => {
    setDraft((prev) => ({
      ...prev,
      channels: prev.channels.filter((ch) => ch._rowId !== rowId),
    }))
  }

  if (supportQuery.isError && !supportQuery.data) {
    return (
      <ErrorState
        title={t('workspace.admin.loadFailed')}
        onRetry={() => void supportQuery.refetch()}
      />
    )
  }

  if (supportQuery.isLoading && !supportQuery.data) {
    return <AdminFormSkeleton />
  }

  const trimmedQr = draft.qr_url.trim()
  const showQrPreview = Boolean(trimmedQr) && failedQrUrl !== trimmedQr

  return (
    <div
      data-testid='admin-support-section'
      className='grid max-w-5xl gap-4 lg:grid-cols-12'
    >
      {/* Left: Configuration form */}
      <Card className='lg:col-span-7'>
        <CardHeader className='border-b'>
          <div className='flex items-center gap-2.5'>
            <IconBadge tone='primary' size='md'>
              <Headphones className='size-4' aria-hidden='true' />
            </IconBadge>
            <div>
              <CardTitle>{t('workspace.admin.tabSupport')}</CardTitle>
              <CardDescription className='text-xs'>
                {t('workspace.admin.supportConfigDesc')}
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
          <AdminSwitchCard
            id={`${formIdPrefix}-online`}
            checked={draft.online_enabled}
            onCheckedChange={(checked) =>
              setDraft((prev) => ({ ...prev, online_enabled: checked }))
            }
            label={t('workspace.admin.supportOnlineEnabledLabel')}
            description={t('workspace.admin.supportOnlineEnabledHint')}
          />

          <div className='space-y-1.5'>
            <Label htmlFor={`${formIdPrefix}-hours`}>
              {t('workspace.admin.supportHours')}
            </Label>
            <Input
              id={`${formIdPrefix}-hours`}
              value={draft.hours}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, hours: e.target.value }))
              }
              placeholder='09:30 - 22:00 (GMT+8)'
            />
            <AdminPresetPills
              value={draft.hours.trim()}
              onSelect={(val) => setDraft((prev) => ({ ...prev, hours: val }))}
              options={hoursPresetOptions}
              ariaLabel={t('workspace.admin.supportHours')}
            />
          </div>

          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-email`}>
                {t('workspace.support.emailLabel')}
              </Label>
              <Input
                id={`${formIdPrefix}-email`}
                type='email'
                autoCorrect='off'
                autoCapitalize='none'
                spellCheck={false}
                value={draft.contact_email}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    contact_email: e.target.value,
                  }))
                }
                placeholder='support@example.com'
              />
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-wechat`}>
                {t('workspace.support.wechatLabel')}
              </Label>
              <Input
                id={`${formIdPrefix}-wechat`}
                value={draft.contact_wechat}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    contact_wechat: e.target.value,
                  }))
                }
              />
            </div>
          </div>

          <div className='space-y-1.5'>
            <Label htmlFor={`${formIdPrefix}-qr`}>
              {t('workspace.admin.supportQrUrlLabel')}
            </Label>
            <Input
              id={`${formIdPrefix}-qr`}
              type='url'
              autoCorrect='off'
              autoCapitalize='none'
              spellCheck={false}
              value={draft.qr_url}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, qr_url: e.target.value }))
              }
              placeholder='https://...'
            />
          </div>

          <Separator />

          {/* Custom channels */}
          <div className='space-y-3'>
            <div className='flex items-center justify-between gap-2'>
              <div>
                <Label>{t('workspace.admin.supportChannelsLabel')}</Label>
                <p className='text-muted-foreground mt-0.5 text-xs'>
                  {t('workspace.admin.supportChannelsHint')}
                </p>
              </div>
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={draft.channels.length >= 20}
                onClick={addChannel}
                className='h-7 gap-1 text-xs'
              >
                <Plus className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.admin.supportAddChannelBtn')}</span>
              </Button>
            </div>

            {draft.channels.length > 0 ? (
              <div className='space-y-2'>
                {draft.channels.map((ch) => (
                  <div
                    key={ch._rowId}
                    className='border-border/70 bg-muted/25 grid gap-2 rounded-xl border p-2.5 sm:grid-cols-[1fr_1fr_1.2fr_auto]'
                  >
                    <ComboboxInput
                      options={channelNameOptions}
                      value={ch.name}
                      onValueChange={(nextName) =>
                        updateChannel(ch._rowId, { name: nextName })
                      }
                      allowCustomValue
                      placeholder={t(
                        'workspace.admin.supportChannelNamePlaceholder'
                      )}
                      aria-label={t(
                        'workspace.admin.supportChannelNamePlaceholder'
                      )}
                      className='h-8 text-xs'
                    />
                    <Input
                      value={ch.value}
                      onChange={(e) =>
                        updateChannel(ch._rowId, { value: e.target.value })
                      }
                      placeholder={t(
                        'workspace.admin.supportChannelValuePlaceholder'
                      )}
                      aria-label={t(
                        'workspace.admin.supportChannelValuePlaceholder'
                      )}
                      className='h-8 text-xs'
                    />
                    <Input
                      type='url'
                      value={ch.url ?? ''}
                      onChange={(e) =>
                        updateChannel(ch._rowId, { url: e.target.value })
                      }
                      placeholder={t(
                        'workspace.admin.supportChannelUrlPlaceholder'
                      )}
                      aria-label={t(
                        'workspace.admin.supportChannelUrlPlaceholder'
                      )}
                      className='h-8 text-xs'
                    />
                    <Button
                      type='button'
                      size='sm'
                      variant='ghost'
                      onClick={() => removeChannel(ch._rowId)}
                      aria-label={t('workspace.common.delete')}
                      className='text-muted-foreground hover:text-destructive h-8 px-2'
                    >
                      <Trash2 className='size-3.5' aria-hidden='true' />
                    </Button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <Separator />

          <div className='space-y-1.5'>
            <div className='flex items-center justify-between gap-2'>
              <Label htmlFor={`${formIdPrefix}-notice`}>
                {t('workspace.admin.supportNotice')}
              </Label>
              <span className='text-muted-foreground text-xs tabular-nums'>
                {formatNumber(draft.notice.length, locale)} / 2000
              </span>
            </div>
            <Textarea
              id={`${formIdPrefix}-notice`}
              value={draft.notice}
              maxLength={2000}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, notice: e.target.value }))
              }
              className='min-h-[92px]'
            />
          </div>
        </CardContent>

        <CardFooter className='justify-between gap-2'>
          <div>
            {isDirty ? (
              <Button
                type='button'
                size='sm'
                variant='ghost'
                onClick={() =>
                  setDraft(
                    toEditableSupportConfig(supportQuery.data, nextRowId)
                  )
                }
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
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
          >
            {t('workspace.common.save')}
          </Button>
        </CardFooter>
      </Card>

      {/* Right: Live User-Side Preview */}
      <Card className='h-fit lg:sticky lg:top-0 lg:col-span-5'>
        <CardHeader className='border-b'>
          <div className='flex items-center justify-between gap-2'>
            <div>
              <CardTitle className='text-sm'>
                {t('workspace.admin.supportPreviewTitle')}
              </CardTitle>
              <CardDescription className='text-xs'>
                {t('workspace.admin.supportPreviewDesc')}
              </CardDescription>
            </div>
            <AdminStatusPill
              tone={draft.online_enabled ? 'success' : 'neutral'}
              label={
                draft.online_enabled
                  ? t('workspace.admin.supportStatusOnline')
                  : t('workspace.admin.supportStatusOffline')
              }
            />
          </div>
        </CardHeader>

        <CardContent className='space-y-3.5 text-xs'>
          {draft.hours.trim() ? (
            <div className='border-border/70 bg-muted/30 flex items-center gap-2.5 rounded-xl border p-3'>
              <IconBadge tone='info' size='sm'>
                <Clock className='size-3.5' aria-hidden='true' />
              </IconBadge>
              <div>
                <p className='text-muted-foreground text-[11px]'>
                  {t('workspace.support.hoursLabel')}
                </p>
                <p className='text-foreground font-medium'>{draft.hours}</p>
              </div>
            </div>
          ) : null}

          {draft.notice.trim() ? (
            <div className='border-primary/20 bg-primary/[0.05] text-foreground/90 rounded-xl border p-3 leading-relaxed whitespace-pre-wrap'>
              {draft.notice}
            </div>
          ) : null}

          {trimmedQr ? (
            <div className='border-border/70 bg-muted/20 flex flex-col items-center gap-2 rounded-xl border p-4'>
              {showQrPreview ? (
                <img
                  src={trimmedQr}
                  alt={t('workspace.support.qrAlt')}
                  onError={() => setFailedQrUrl(trimmedQr)}
                  className='size-32 rounded-lg border bg-white object-contain p-1'
                />
              ) : (
                <div className='text-muted-foreground flex size-32 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-center'>
                  <QrCode className='size-6' aria-hidden='true' />
                  <span className='text-[11px]'>
                    {t('workspace.admin.supportQrLoadError')}
                  </span>
                </div>
              )}
              <p className='text-muted-foreground text-[11px]'>
                {t('workspace.support.qrHint')}
              </p>
            </div>
          ) : null}

          <div className='space-y-2'>
            {draft.contact_email.trim() ? (
              <div className='border-border/70 bg-background flex items-center justify-between gap-2 rounded-lg border px-3 py-2'>
                <span className='text-muted-foreground inline-flex items-center gap-1.5'>
                  <Mail className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.support.emailLabel')}</span>
                </span>
                <span className='text-foreground truncate font-medium'>
                  {draft.contact_email}
                </span>
              </div>
            ) : null}

            {draft.contact_wechat.trim() ? (
              <div className='border-border/70 bg-background flex items-center justify-between gap-2 rounded-lg border px-3 py-2'>
                <span className='text-muted-foreground inline-flex items-center gap-1.5'>
                  <MessageCircle className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.support.wechatLabel')}</span>
                </span>
                <span className='text-foreground truncate font-medium'>
                  {draft.contact_wechat}
                </span>
              </div>
            ) : null}

            {draft.channels
              .filter((ch) => ch.name.trim() || ch.value.trim())
              .map((ch) => (
                <div
                  key={ch._rowId}
                  className='border-border/70 bg-background flex items-center justify-between gap-2 rounded-lg border px-3 py-2'
                >
                  <span className='text-muted-foreground inline-flex items-center gap-1.5'>
                    <Link2 className='size-3.5' aria-hidden='true' />
                    <span>{ch.name || '-'}</span>
                  </span>
                  <span className='text-foreground inline-flex items-center gap-1 truncate font-medium'>
                    <span className='truncate'>
                      {ch.value || ch.url || '-'}
                    </span>
                    {ch.url ? (
                      <ExternalLink
                        className='text-muted-foreground size-3 shrink-0'
                        aria-hidden='true'
                      />
                    ) : null}
                  </span>
                </div>
              ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
