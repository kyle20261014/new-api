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
  ArrowUpRight,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  CreditCard,
  ExternalLink,
  Headphones,
  History,
  Info,
  LayoutGrid,
  MapPin,
  MessageSquare,
  Monitor,
  MonitorSmartphone,
  Pencil,
  Pipette,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Response } from '@/components/ai-elements/response'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  getLoginSessions,
  revokeLoginSession,
  revokeOtherLoginSessions,
} from '@/features/profile/api'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import {
  createWorkspaceComplaint,
  createWorkspaceFeedback,
  deleteWorkspaceMessages,
  getWorkspaceComplaints,
  getWorkspaceFeedbacks,
  getWorkspaceHelpArticles,
  getWorkspaceMessages,
  markAllWorkspaceMessagesRead,
  markWorkspaceMessageRead,
  uploadWorkspaceEvidence,
} from '../api'
import {
  COMPLAINT_CATEGORY_KEYS,
  FEEDBACK_CATEGORY_KEYS,
  WORKSPACE_BG_PRESETS,
  WORKSPACE_LIGHT_SWATCHES,
  WORKSPACE_THEME_PRESETS,
} from '../constants'
import type {
  HelpArticleCategory,
  SiteMessageCategory,
  SupportConfig,
  TicketStatus,
  UserPrefs,
  WorkspaceThemePreset,
} from '../types'
import { PrototypeDialog as Dialog } from './shared'

export type ActiveTopDialog =
  | null
  | 'devices'
  | 'theme'
  | 'bgImage'
  | 'support'
  | 'manual'
  | 'messages'
  | 'complaint'
  | 'feedback'

export interface TopMenuDialogsProps {
  activeDialog: ActiveTopDialog
  onClose: () => void
  onSwitchDialog?: (next: ActiveTopDialog) => void
  prefs: UserPrefs
  support: SupportConfig
  userDisplayName?: string
  privacyMode?: boolean
  onUpdatePrefs: (patch: Partial<UserPrefs>) => void
}

function formatLocalizedDateTime(
  timestampSec: number,
  locale: string | undefined
): string {
  if (!timestampSec || timestampSec <= 0) return '-'
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestampSec * 1000))
}

function parseUserAgentInfo(ua: string): {
  browser: string
  os: string
  isMobile: boolean
} {
  const raw = ua.trim()
  if (!raw) {
    return { browser: '', os: '', isMobile: false }
  }
  const isMobile = /iPhone|iPad|iPod|Android|Mobile/i.test(raw)

  let browser = ''
  if (/Edg\//i.test(raw)) browser = 'Microsoft Edge'
  else if (/MicroMessenger/i.test(raw)) browser = 'WeChat'
  else if (/OPR\/|Opera/i.test(raw)) browser = 'Opera'
  else if (/Firefox\/|FxiOS/i.test(raw)) browser = 'Firefox'
  else if (/Chrome\/|CriOS/i.test(raw)) browser = 'Chrome'
  else if (/Safari\//i.test(raw)) browser = 'Safari'

  let os = ''
  if (/iPhone/i.test(raw)) os = 'iOS (iPhone)'
  else if (/iPad/i.test(raw)) os = 'iPadOS'
  else if (/Android/i.test(raw)) os = 'Android'
  else if (/Windows NT 10\.0/i.test(raw)) os = 'Windows 10/11'
  else if (/Windows/i.test(raw)) os = 'Windows'
  else if (/Mac OS X|Macintosh/i.test(raw)) os = 'macOS'
  else if (/CrOS/i.test(raw)) os = 'ChromeOS'
  else if (/Linux/i.test(raw)) os = 'Linux'

  return { browser, os, isMobile }
}

function resolveIpRegionLabel(
  ip: string,
  explicitLocation: string | undefined,
  t: (key: string) => string
): string {
  if (explicitLocation?.trim()) return explicitLocation.trim()
  const clean = ip.trim().toLowerCase()
  if (!clean) return t('workspace.devices.locationUnknown')
  if (clean === '127.0.0.1' || clean === '::1' || clean === 'localhost') {
    return t('workspace.devices.locationLocal')
  }
  if (
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(clean)
  ) {
    return t('workspace.devices.locationLan')
  }
  return t('workspace.devices.locationPublic')
}

function resolveMessageCategoryLabelKey(category: SiteMessageCategory): string {
  switch (category) {
    case 'fund':
      return 'workspace.messages.tabFund'
    case 'package':
      return 'workspace.messages.tabPackage'
    case 'account':
      return 'workspace.messages.tabAccount'
    case 'feedback':
      return 'workspace.messages.tabFeedback'
    case 'task':
      return 'workspace.messages.tabTask'
  }
}

function resolveTicketStatusLabelKey(status: TicketStatus): string {
  switch (status) {
    case 'pending':
      return 'workspace.tickets.statusPending'
    case 'processing':
      return 'workspace.tickets.statusProcessing'
    case 'resolved':
      return 'workspace.tickets.statusResolved'
    case 'closed':
      return 'workspace.tickets.statusClosed'
  }
}

export function TopMenuDialogs(props: TopMenuDialogsProps) {
  const switchDialog = (next: ActiveTopDialog) => {
    if (props.onSwitchDialog) {
      props.onSwitchDialog(next)
    } else if (next === null) {
      props.onClose()
    }
  }

  return (
    <>
      <DevicesDialog
        open={props.activeDialog === 'devices'}
        onOpenChange={(open) => {
          if (!open) props.onClose()
        }}
      />
      <ThemeSettingsDialog
        open={props.activeDialog === 'theme'}
        onOpenChange={(open) => {
          if (!open) props.onClose()
        }}
        prefs={props.prefs}
        onUpdatePrefs={props.onUpdatePrefs}
        onOpenBgImage={() => switchDialog('bgImage')}
      />
      <BackgroundImageDialog
        open={props.activeDialog === 'bgImage'}
        onOpenChange={(open) => {
          if (!open) props.onClose()
        }}
        prefs={props.prefs}
        onUpdatePrefs={props.onUpdatePrefs}
      />
      <SupportDialog
        open={props.activeDialog === 'support'}
        onOpenChange={(open) => {
          if (!open) props.onClose()
        }}
        support={props.support}
      />
      <HelpManualDrawer
        open={props.activeDialog === 'manual'}
        onClose={props.onClose}
        onOpenSupport={() => switchDialog('support')}
        userDisplayName={props.userDisplayName}
        privacyMode={props.privacyMode}
      />
      <SiteMessagesDialog
        open={props.activeDialog === 'messages'}
        onOpenChange={(open) => {
          if (!open) props.onClose()
        }}
      />
      <TicketSubmissionDialog
        kind='complaint'
        open={props.activeDialog === 'complaint'}
        onOpenChange={(open) => {
          if (!open) props.onClose()
        }}
        onOpenSupport={() => switchDialog('support')}
      />
      <TicketSubmissionDialog
        kind='feedback'
        open={props.activeDialog === 'feedback'}
        onOpenChange={(open) => {
          if (!open) props.onClose()
        }}
        onOpenSupport={() => switchDialog('support')}
      />
    </>
  )
}

function DevicesDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const [confirmOthers, setConfirmOthers] = useState(false)

  const sessionsQuery = useQuery({
    queryKey: ['workspace', 'login-sessions'],
    queryFn: async () => {
      const res = await getLoginSessions()
      const body = requireServerSuccess(res)
      return body.data ?? []
    },
    enabled: props.open,
  })

  const revokeOneMutation = useMutation({
    mutationFn: async (sid: string) => {
      const res = await revokeLoginSession(sid)
      requireServerSuccess(res)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'login-sessions'],
      })
      toast.success(t('workspace.devices.revokedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const revokeOthersMutation = useMutation({
    mutationFn: async () => {
      const res = await revokeOtherLoginSessions()
      requireServerSuccess(res)
    },
    onSuccess: () => {
      setConfirmOthers(false)
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'login-sessions'],
      })
      toast.success(t('workspace.devices.revokedOthersToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const sessions = sessionsQuery.data ?? []
  const otherCount = sessions.filter((s) => !s.current).length

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title={t('workspace.menu.devices')}
        description={t('workspace.devices.subtitle', {
          count: formatNumber(sessions.length, locale),
        })}
        headerIcon={
          <span className='device-icon-wrapper'>
            <MonitorSmartphone size={20} aria-hidden='true' />
          </span>
        }
        contentClassName='topmenu-modal device-container sm:max-w-xl'
        headerClassName='device-header'
        closeClassName='topmenu-modal-close'
        footer={
          otherCount > 0 ? (
            <Button
              type='button'
              variant='destructive'
              onClick={() => setConfirmOthers(true)}
            >
              {t('workspace.devices.revokeOthersBtn')}
            </Button>
          ) : undefined
        }
      >
        <div className='device-list'>
          {sessions.length === 0 ? (
            <div className='site-msg-empty'>{t('workspace.devices.empty')}</div>
          ) : (
            sessions.map((session) => {
              const parsed = parseUserAgentInfo(session.user_agent || '')
              const friendlyParts = [parsed.browser, parsed.os].filter(Boolean)
              const deviceLabel =
                friendlyParts.length > 0
                  ? friendlyParts.join(' · ')
                  : session.user_agent || t('workspace.devices.unknownDevice')
              const locationField = (
                session as typeof session & { location?: string }
              ).location
              const regionText = resolveIpRegionLabel(
                session.ip || '',
                locationField,
                t
              )
              return (
                <div
                  key={session.sid}
                  className={`device-card${session.current ? ' is-current' : ''}`}
                >
                  <div className='device-card-left'>
                    <span className='device-card-icon' aria-hidden='true'>
                      {parsed.isMobile ? (
                        <Smartphone size={17} />
                      ) : (
                        <Monitor size={17} />
                      )}
                    </span>
                    <div className='device-card-info'>
                      <div
                        className='device-card-name'
                        title={session.user_agent || session.sid}
                      >
                        {deviceLabel}
                      </div>
                      <div className='device-card-meta'>
                        <MapPin size={12} aria-hidden='true' />
                        <span>
                          {session.ip || '-'} · {regionText}
                          {session.login_method
                            ? ` (${session.login_method})`
                            : ''}
                        </span>
                      </div>
                      <div className='device-card-meta'>
                        <Clock size={12} aria-hidden='true' />
                        <span>
                          {formatLocalizedDateTime(
                            session.last_active_at,
                            locale
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className='device-card-right'>
                    {session.current ? (
                      <span className='device-current-badge'>
                        <ShieldCheck size={12} aria-hidden='true' />
                        {t('workspace.devices.currentBadge')}
                      </span>
                    ) : (
                      <button
                        type='button'
                        className='device-kick-btn'
                        disabled={revokeOneMutation.isPending}
                        onClick={() => revokeOneMutation.mutate(session.sid)}
                      >
                        {t('workspace.devices.revokeBtn')}
                      </button>
                    )}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmOthers}
        onOpenChange={setConfirmOthers}
        title={t('workspace.devices.revokeOthersBtn')}
        desc={t('workspace.devices.revokeOthersConfirm')}
        destructive
        isLoading={revokeOthersMutation.isPending}
        handleConfirm={() => revokeOthersMutation.mutate()}
      />
    </>
  )
}

function ThemeSettingsDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  prefs: UserPrefs
  onUpdatePrefs: (patch: Partial<UserPrefs>) => void
  onOpenBgImage: () => void
}) {
  const { t } = useTranslation()
  const [hexDraft, setHexDraft] = useState(props.prefs.custom_bg_color || '')

  useEffect(() => {
    setHexDraft(props.prefs.custom_bg_color || '')
  }, [props.prefs.custom_bg_color])

  const applyPreset = (preset: WorkspaceThemePreset) => {
    setHexDraft('')
    props.onUpdatePrefs({ theme_preset: preset, custom_bg_color: '' })
  }

  const applyCustomHex = (hex: string) => {
    setHexDraft(hex)
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex.trim())) {
      props.onUpdatePrefs({ custom_bg_color: hex.trim().toLowerCase() })
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.menu.theme')}
      description={t('workspace.theme.dialogSubtitle')}
      contentClassName='topmenu-modal sm:max-w-lg'
      closeClassName='topmenu-modal-close'
    >
      <div className='space-y-5 text-xs'>
        <section className='space-y-2'>
          <div className='text-foreground font-semibold'>
            {t('workspace.theme.presetsLabel')}
          </div>
          <div className='grid grid-cols-5 gap-2'>
            {WORKSPACE_THEME_PRESETS.map((preset) => {
              const active =
                !props.prefs.custom_bg_color &&
                props.prefs.theme_preset === preset.id
              return (
                <button
                  key={preset.id}
                  type='button'
                  aria-pressed={active}
                  onClick={() => applyPreset(preset.id)}
                  className={cn(
                    'flex flex-col items-center gap-1.5 rounded-xl border p-2.5 transition-colors',
                    active
                      ? 'border-sky-500 bg-sky-500/10 font-semibold'
                      : 'border-border bg-card hover:bg-accent/50'
                  )}
                >
                  <span
                    className='border-border size-6 rounded-full border'
                    style={{ background: preset.swatch }}
                    aria-hidden='true'
                  />
                  <span className='truncate'>{t(preset.labelKey)}</span>
                </button>
              )
            })}
          </div>
        </section>

        <section className='space-y-2'>
          <div className='flex items-center justify-between'>
            <span className='text-foreground font-semibold'>
              {t('workspace.theme.customColorLabel')}
            </span>
            {props.prefs.custom_bg_color ? (
              <button
                type='button'
                onClick={() => {
                  setHexDraft('')
                  props.onUpdatePrefs({ custom_bg_color: '' })
                }}
                className='text-sky-500 hover:underline'
              >
                {t('workspace.common.reset')}
              </button>
            ) : null}
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            {WORKSPACE_LIGHT_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type='button'
                aria-label={swatch}
                onClick={() => applyCustomHex(swatch)}
                style={{ backgroundColor: swatch }}
                className={cn(
                  'size-7 rounded-full border transition-transform hover:scale-105',
                  props.prefs.custom_bg_color === swatch
                    ? 'ring-2 ring-sky-500'
                    : 'border-border'
                )}
              />
            ))}
            <label className='border-border bg-card inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1'>
              <Pipette className='size-3.5 text-sky-500' aria-hidden='true' />
              <input
                type='color'
                aria-label={t('workspace.theme.hexPickerAria')}
                value={
                  /^#[0-9a-fA-F]{6}$/.test(props.prefs.custom_bg_color)
                    ? props.prefs.custom_bg_color
                    : '#f7f1e1'
                }
                onChange={(e) => applyCustomHex(e.target.value)}
                className='size-5 cursor-pointer border-0 bg-transparent p-0'
              />
            </label>
            <Input
              value={hexDraft}
              onChange={(e) => applyCustomHex(e.target.value)}
              placeholder='#1e293b'
              aria-label={t('workspace.theme.hexInputAria')}
              className='h-8 w-28 font-mono text-xs'
            />
          </div>
        </section>

        <section className='border-border flex items-center justify-between gap-3 rounded-xl border p-3'>
          <div>
            <div className='text-foreground font-semibold'>
              {t('workspace.theme.bgImageSection')}
            </div>
            <div className='text-muted-foreground mt-0.5'>
              {t('workspace.theme.bgSectionLabel')}
            </div>
          </div>
          <button
            type='button'
            className='secondary-button shrink-0'
            onClick={props.onOpenBgImage}
          >
            {t('workspace.theme.openBgImageBtn')}
          </button>
        </section>
      </div>
    </Dialog>
  )
}

function BackgroundImageDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  prefs: UserPrefs
  onUpdatePrefs: (patch: Partial<UserPrefs>) => void
}) {
  const { t } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadWorkspaceEvidence(file, 'background'),
    onSuccess: (res) => {
      props.onUpdatePrefs({ custom_bg_url: res.url })
      toast.success(t('workspace.theme.bgUploadedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.theme.bgImageSection')}
      description={t('workspace.theme.bgSectionLabel')}
      contentClassName='topmenu-modal bg-image-modal'
      closeClassName='topmenu-modal-close'
    >
      <div className='bg-preset-grid'>
        {WORKSPACE_BG_PRESETS.map((bg) => {
          const active = props.prefs.custom_bg_url === bg.value
          return (
            <button
              key={bg.id}
              type='button'
              aria-pressed={active}
              className={`bg-preset-card${active ? ' active' : ''}`}
              onClick={() => props.onUpdatePrefs({ custom_bg_url: bg.value })}
            >
              <span
                className='bg-preset-swatch'
                style={{ background: bg.preview }}
                aria-hidden='true'
              />
              <span className='bg-preset-label'>{t(bg.labelKey)}</span>
            </button>
          )
        })}
      </div>

      <div className='bg-upload-row'>
        <button
          type='button'
          className='secondary-button inline-flex items-center gap-1.5'
          disabled={uploadMutation.isPending}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={13} aria-hidden='true' />
          <span>{t('workspace.theme.uploadBgBtn')}</span>
        </button>
        {props.prefs.custom_bg_url ? (
          <button
            type='button'
            className='secondary-button'
            onClick={() => props.onUpdatePrefs({ custom_bg_url: '' })}
          >
            {t('workspace.theme.resetBgBtn')}
          </button>
        ) : null}
        <input
          ref={fileInputRef}
          type='file'
          accept='image/png,image/jpeg,image/webp,image/gif'
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) {
              uploadMutation.mutate(file)
            }
            e.target.value = ''
          }}
        />
      </div>
    </Dialog>
  )
}

function SupportDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  support: SupportConfig
}) {
  const { t } = useTranslation()
  const noticeText = props.support.notice?.trim() ?? ''
  const qrUrl = props.support.qr_url?.trim() ?? ''

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.menu.support')}
      description={props.support.hours || undefined}
      contentClassName='topmenu-modal tishikuang-container sm:max-w-md'
      headerClassName='tishikuang-header'
      titleClassName='tishikuang-title'
      closeClassName='topmenu-modal-close'
    >
      <div className='tishikuang-body space-y-3 text-left text-xs leading-relaxed'>
        {props.support.hours ? (
          <div className='text-center'>
            <p className='tishikuang-line'>
              {t('workspace.support.hoursLabel')}
            </p>
            <p className='tishikuang-hours'>{props.support.hours}</p>
          </div>
        ) : null}

        {noticeText ? (
          <div className='border-border bg-muted/30 text-muted-foreground rounded-xl border p-3'>
            {noticeText}
          </div>
        ) : null}

        {qrUrl ? (
          <div className='border-border bg-card flex flex-col items-center gap-2 rounded-xl border p-3.5'>
            <img
              src={qrUrl}
              alt={t('workspace.support.qrAlt')}
              className='size-36 rounded-lg object-contain'
            />
            <span className='text-muted-foreground text-[11px]'>
              {t('workspace.support.qrHint')}
            </span>
          </div>
        ) : null}

        {props.support.channels.map((ch) => (
          <div
            key={`${ch.name}-${ch.value}`}
            className='border-border bg-card flex items-center justify-between gap-2 rounded-xl border p-3'
          >
            <span className='text-foreground font-medium'>{ch.name}</span>
            {ch.url?.trim() ? (
              <a
                href={ch.url.trim()}
                target='_blank'
                rel='noopener noreferrer'
                className='text-primary inline-flex items-center gap-1 hover:underline'
              >
                <span>{ch.value || ch.url}</span>
                <ExternalLink size={12} aria-hidden='true' />
              </a>
            ) : (
              <div className='flex items-center gap-1.5'>
                <span className='text-muted-foreground'>{ch.value}</span>
                {ch.value ? (
                  <CopyButton value={ch.value} variant='ghost' size='sm' />
                ) : null}
              </div>
            )}
          </div>
        ))}

        {props.support.contact_email ? (
          <div className='border-border bg-card flex items-center justify-between gap-2 rounded-xl border p-3'>
            <span className='text-foreground font-medium'>
              {t('workspace.support.emailLabel')}
            </span>
            <div className='flex items-center gap-1.5'>
              <span className='text-muted-foreground'>
                {props.support.contact_email}
              </span>
              <CopyButton
                value={props.support.contact_email}
                variant='ghost'
                size='sm'
              />
            </div>
          </div>
        ) : null}

        {props.support.contact_wechat ? (
          <div className='border-border bg-card flex items-center justify-between gap-2 rounded-xl border p-3'>
            <span className='text-foreground font-medium'>
              {t('workspace.support.wechatLabel')}
            </span>
            <div className='flex items-center gap-1.5'>
              <span className='text-muted-foreground'>
                {props.support.contact_wechat}
              </span>
              <CopyButton
                value={props.support.contact_wechat}
                variant='ghost'
                size='sm'
              />
            </div>
          </div>
        ) : null}
      </div>

      <div className='tishikuang-footer'>
        <button
          type='button'
          className='tishikuang-button primary'
          onClick={() => props.onOpenChange(false)}
        >
          {t('workspace.common.gotIt')}
        </button>
      </div>
    </Dialog>
  )
}

const HELP_TABS: ReadonlyArray<{
  id: 'all' | HelpArticleCategory
  labelKey: string
  icon: typeof LayoutGrid
}> = [
  { id: 'all', labelKey: 'workspace.catalog.tabAll', icon: LayoutGrid },
  { id: 'llm', labelKey: 'workspace.tiles.llm', icon: Sparkles },
  { id: 'agent', labelKey: 'workspace.tiles.agents', icon: UserRound },
  { id: 'openapi', labelKey: 'workspace.tiles.openApi', icon: Code2 },
  { id: 'account', labelKey: 'workspace.manual.tabAccount', icon: CreditCard },
]

function HelpManualDrawer(props: {
  open: boolean
  onClose: () => void
  onOpenSupport: () => void
  userDisplayName?: string
  privacyMode?: boolean
}) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'all' | HelpArticleCategory>('all')
  const [query, setQuery] = useState('')
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const onCloseRef = useRef(props.onClose)
  onCloseRef.current = props.onClose

  useEffect(() => {
    if (!props.open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [props.open])

  const helpQuery = useQuery({
    queryKey: ['workspace', 'help', tab, query],
    queryFn: ({ signal }) =>
      getWorkspaceHelpArticles({ category: tab, q: query.trim() }, signal),
    enabled: props.open,
  })

  if (!props.open || typeof document === 'undefined') return null

  const articles = helpQuery.data ?? []
  const displayName = props.privacyMode
    ? '••••'
    : props.userDisplayName?.trim() || t('workspace.brand.name')

  return createPortal(
    <div className='yhsc-overlay' onClick={props.onClose}>
      <aside
        className='yhsc-panel'
        role='dialog'
        aria-modal='true'
        aria-label={t('workspace.menu.manual')}
        onClick={(event) => event.stopPropagation()}
      >
        <span className='yhsc-top-shimmer' aria-hidden='true' />
        <div className='yhsc-header'>
          <div>
            <h3 className='yhsc-greeting'>
              <span className='yhsc-hi'>Hi, </span>
              <span>{displayName}</span>
            </h3>
            <p className='yhsc-subtitle'>{t('workspace.manual.subtitle')}</p>
          </div>
          <button
            type='button'
            className='yhsc-close-btn'
            aria-label={t('workspace.common.close')}
            onClick={props.onClose}
          >
            <X size={15} aria-hidden='true' />
          </button>
        </div>

        <label className='yhsc-search'>
          <Search size={14} aria-hidden='true' />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('workspace.manual.searchPlaceholder')}
            aria-label={t('workspace.manual.searchPlaceholder')}
          />
          {query ? (
            <button
              type='button'
              className='yhsc-search-clear'
              aria-label={t('workspace.catalog.clearSearch')}
              onClick={() => setQuery('')}
            >
              <X size={12} aria-hidden='true' />
            </button>
          ) : null}
        </label>

        <div className='yhsc-tabs' role='tablist'>
          {HELP_TABS.map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type='button'
                role='tab'
                aria-selected={active}
                className={`yhsc-tab${active ? ' active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                <span className='yhsc-tab-icon' aria-hidden='true'>
                  <Icon size={16} />
                </span>
                <span className='yhsc-tab-label'>{t(item.labelKey)}</span>
              </button>
            )
          })}
        </div>

        <div className='yhsc-list'>
          {articles.length === 0 ? (
            <div className='yhsc-empty'>{t('workspace.manual.empty')}</div>
          ) : (
            articles.map((article, index) => {
              const isOpen = expandedId === article.id
              return (
                <div
                  key={article.id}
                  className={`yhsc-faq-item${isOpen ? ' is-open' : ''}`}
                >
                  <button
                    type='button'
                    className='yhsc-faq-btn'
                    aria-expanded={isOpen}
                    onClick={() =>
                      setExpandedId((current) =>
                        current === article.id ? null : article.id
                      )
                    }
                  >
                    <span className='yhsc-faq-num'>{index + 1}</span>
                    <span className='yhsc-faq-q'>{article.title}</span>
                    <ArrowUpRight
                      size={13}
                      className='yhsc-faq-arrow'
                      aria-hidden='true'
                    />
                  </button>
                  {isOpen ? (
                    <div className='yhsc-faq-a'>
                      <Response className='text-xs leading-relaxed'>
                        {article.content_markdown}
                      </Response>
                    </div>
                  ) : null}
                </div>
              )
            })
          )}
        </div>

        <div className='yhsc-footer'>
          <button
            type='button'
            className='yhsc-support-btn'
            onClick={props.onOpenSupport}
          >
            <Headphones size={15} aria-hidden='true' />
            <span>{t('workspace.manual.contactSupportBtn')}</span>
          </button>
        </div>
      </aside>
    </div>,
    document.body
  )
}

const MESSAGE_CATEGORY_TABS: ReadonlyArray<{
  id: 'all' | SiteMessageCategory
  labelKey: string
}> = [
  { id: 'all', labelKey: 'workspace.catalog.tabAll' },
  { id: 'fund', labelKey: 'workspace.messages.tabFund' },
  { id: 'package', labelKey: 'workspace.messages.tabPackage' },
  { id: 'account', labelKey: 'workspace.messages.tabAccount' },
  { id: 'feedback', labelKey: 'workspace.messages.tabFeedback' },
  { id: 'task', labelKey: 'workspace.messages.tabTask' },
]

function SiteMessagesDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'all' | SiteMessageCategory>('all')
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [batchMode, setBatchMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<number[]>([])

  useEffect(() => {
    if (!props.open) {
      setBatchMode(false)
      setSelectedIds([])
      setExpandedId(null)
    }
  }, [props.open])

  const messagesQuery = useQuery({
    queryKey: ['workspace', 'messages', tab],
    queryFn: ({ signal }) => getWorkspaceMessages(tab, signal),
    enabled: props.open,
  })

  const refreshMessages = () => {
    void queryClient.invalidateQueries({ queryKey: ['workspace', 'messages'] })
    void queryClient.invalidateQueries({ queryKey: ['workspace', 'bootstrap'] })
  }

  const readOneMutation = useMutation({
    mutationFn: (id: number) => markWorkspaceMessageRead(id),
    onSuccess: refreshMessages,
    onError: (err) => handleServerError(err),
  })

  const batchReadMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      await Promise.all(ids.map((id) => markWorkspaceMessageRead(id)))
    },
    onSuccess: () => {
      setSelectedIds([])
      refreshMessages()
    },
    onError: (err) => handleServerError(err),
  })

  const readAllMutation = useMutation({
    mutationFn: () => markAllWorkspaceMessagesRead(),
    onSuccess: refreshMessages,
    onError: (err) => handleServerError(err),
  })

  const deleteMutation = useMutation({
    mutationFn: (ids: number[]) => deleteWorkspaceMessages(ids),
    onSuccess: () => {
      setSelectedIds([])
      refreshMessages()
    },
    onError: (err) => handleServerError(err),
  })

  const items = messagesQuery.data?.items ?? []
  const unread = messagesQuery.data?.unread_count ?? 0

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  const handleCardToggle = (msgId: number, isRead: boolean) => {
    if (batchMode) {
      toggleSelect(msgId)
      return
    }
    if (!isRead) {
      readOneMutation.mutate(msgId)
    }
    setExpandedId((current) => (current === msgId ? null : msgId))
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.menu.messages')}
      description={t('workspace.messages.subtitle')}
      headerIcon={
        <span className='site-msg-icon-wrap'>
          <MessageSquare size={18} aria-hidden='true' />
        </span>
      }
      contentClassName='topmenu-modal site-msg-modal sm:max-w-2xl'
      headerClassName='site-msg-header'
      closeClassName='topmenu-modal-close'
    >
      <div className='space-y-3'>
        <div className='site-msg-toolbar'>
          <div className='site-msg-tabs' role='tablist'>
            {MESSAGE_CATEGORY_TABS.map((item) => (
              <button
                key={item.id}
                type='button'
                role='tab'
                aria-selected={tab === item.id}
                className={`site-msg-tab${tab === item.id ? ' active' : ''}`}
                onClick={() => {
                  setTab(item.id)
                  setSelectedIds([])
                }}
              >
                {t(item.labelKey)}
              </button>
            ))}
          </div>

          <div className='site-msg-actions'>
            <button
              type='button'
              className='site-msg-btn'
              disabled={unread === 0 || readAllMutation.isPending}
              onClick={() => readAllMutation.mutate()}
            >
              {t('workspace.messages.markAllRead')}
            </button>
            <button
              type='button'
              className={`site-msg-btn is-primary${batchMode ? ' active' : ''}`}
              aria-pressed={batchMode}
              onClick={() => {
                setBatchMode((value) => !value)
                setSelectedIds([])
              }}
            >
              {t('workspace.messages.batchManageBtn')}
            </button>
          </div>
        </div>

        {batchMode ? (
          <div className='site-msg-batch-bar'>
            <span>
              {t('workspace.messages.selectedCount', {
                count: formatNumber(selectedIds.length, locale),
              })}
            </span>
            <div className='site-msg-batch-btns'>
              <button
                type='button'
                className='site-msg-btn'
                disabled={
                  selectedIds.length === 0 || batchReadMutation.isPending
                }
                onClick={() => {
                  const unreadSelected = items
                    .filter((m) => selectedIds.includes(m.id) && !m.read)
                    .map((m) => m.id)
                  if (unreadSelected.length === 0) {
                    setSelectedIds([])
                    return
                  }
                  batchReadMutation.mutate(unreadSelected)
                }}
              >
                <Check size={12} aria-hidden='true' />
                <span>{t('workspace.messages.batchMarkReadBtn')}</span>
              </button>
              <button
                type='button'
                className='site-msg-btn is-danger'
                disabled={selectedIds.length === 0 || deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(selectedIds)}
              >
                <Trash2 size={12} aria-hidden='true' />
                <span>{t('workspace.messages.batchDeleteBtn')}</span>
              </button>
            </div>
          </div>
        ) : null}

        <div className='site-msg-list max-h-80 overflow-y-auto pr-1'>
          {items.length === 0 ? (
            <div className='site-msg-empty'>
              <Bell size={22} aria-hidden='true' />
              <span>{t('workspace.messages.empty')}</span>
            </div>
          ) : (
            items.map((msg) => {
              const expanded = expandedId === msg.id
              const checked = selectedIds.includes(msg.id)
              return (
                <div
                  key={msg.id}
                  className={`site-msg-card${msg.read ? '' : ' is-unread'}`}
                >
                  <div
                    className='site-msg-card-head'
                    role='button'
                    tabIndex={0}
                    aria-expanded={batchMode ? undefined : expanded}
                    onClick={() => handleCardToggle(msg.id, msg.read)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        handleCardToggle(msg.id, msg.read)
                      }
                    }}
                  >
                    {batchMode ? (
                      <input
                        type='checkbox'
                        checked={checked}
                        aria-label={msg.title}
                        onChange={() => toggleSelect(msg.id)}
                        onClick={(event) => event.stopPropagation()}
                      />
                    ) : null}
                    <div className='site-msg-card-title-col'>
                      <div className='site-msg-card-title'>
                        {!msg.read ? (
                          <span
                            className='site-msg-unread-dot'
                            aria-hidden='true'
                          />
                        ) : null}
                        <span>{msg.title}</span>
                      </div>
                      <div className='site-msg-card-time'>
                        {formatLocalizedDateTime(msg.created_at, locale)}
                      </div>
                    </div>
                    <div className='site-msg-card-right'>
                      <span className='site-msg-tag'>
                        {t(resolveMessageCategoryLabelKey(msg.category))}
                      </span>
                      {!batchMode ? (
                        <button
                          type='button'
                          aria-label={t('workspace.common.delete')}
                          onClick={(event) => {
                            event.stopPropagation()
                            deleteMutation.mutate([msg.id])
                          }}
                          className='text-muted-foreground hover:bg-destructive/10 hover:text-destructive inline-flex size-6 items-center justify-center rounded-md'
                        >
                          <Trash2 size={13} aria-hidden='true' />
                        </button>
                      ) : null}
                      {expanded ? (
                        <ChevronUp size={15} aria-hidden='true' />
                      ) : (
                        <ChevronDown size={15} aria-hidden='true' />
                      )}
                    </div>
                  </div>
                  {expanded ? (
                    <div className='site-msg-card-body whitespace-pre-wrap'>
                      {msg.content}
                    </div>
                  ) : null}
                </div>
              )
            })
          )}
        </div>
      </div>
    </Dialog>
  )
}

function TicketSubmissionDialog(props: {
  kind: 'complaint' | 'feedback'
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenSupport: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const isComplaint = props.kind === 'complaint'
  const categoryOptions = isComplaint
    ? COMPLAINT_CATEGORY_KEYS
    : FEEDBACK_CATEGORY_KEYS
  const maxContentChars = isComplaint ? 1000 : 800

  const [activeTab, setActiveTab] = useState<'submit' | 'history'>('submit')
  const [category, setCategory] = useState(categoryOptions[0].value)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [contact, setContact] = useState('')
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([])

  useEffect(() => {
    if (!props.open) {
      setActiveTab('submit')
    }
  }, [props.open])

  const historyQuery = useQuery({
    queryKey: ['workspace', props.kind],
    queryFn: ({ signal }) =>
      isComplaint
        ? getWorkspaceComplaints(signal)
        : getWorkspaceFeedbacks(signal),
    enabled: props.open,
  })

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadWorkspaceEvidence(file, 'evidence'),
    onSuccess: (res) => {
      setEvidenceUrls((prev) =>
        prev.length >= 6 ? prev : [...prev, res.url].slice(0, 6)
      )
    },
    onError: (err) => handleServerError(err),
  })

  const uploadFiles = (files: File[]) => {
    const remaining = 6 - evidenceUrls.length
    if (remaining <= 0) return
    const imageFiles = files
      .filter((file) => file.type.startsWith('image/'))
      .slice(0, remaining)
    for (const file of imageFiles) {
      uploadMutation.mutate(file)
    }
  }

  const submitMutation = useMutation({
    mutationFn: () => {
      if (isComplaint) {
        return createWorkspaceComplaint({
          category,
          title: title.trim() || undefined,
          content: content.trim(),
          contact: contact.trim(),
          evidence_urls: evidenceUrls,
        })
      }
      return createWorkspaceFeedback({
        category,
        title: title.trim(),
        content: content.trim(),
        contact: contact.trim(),
        evidence_urls: evidenceUrls,
      })
    },
    onSuccess: () => {
      setTitle('')
      setContent('')
      setContact('')
      setEvidenceUrls([])
      void queryClient.invalidateQueries({
        queryKey: ['workspace', props.kind],
      })
      toast.success(t('workspace.tickets.submittedToast'))
      setActiveTab('history')
    },
    onError: (err) => handleServerError(err),
  })

  const records = historyQuery.data ?? []

  const categoryLabelMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const opt of categoryOptions) {
      map.set(opt.value, t(opt.labelKey))
    }
    return map
  }, [categoryOptions, t])

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      closeOnOutsideClick={false}
      title={
        isComplaint
          ? t('workspace.menu.complaint')
          : t('workspace.menu.feedback')
      }
      description={t('workspace.tickets.subtitle')}
      headerIcon={
        isComplaint ? (
          <span className='complaint-mark'>
            <ShieldAlert size={18} aria-hidden='true' />
          </span>
        ) : (
          <span className='feedback-icon-wrapper'>
            <Pencil size={18} aria-hidden='true' />
          </span>
        )
      }
      contentClassName={
        isComplaint
          ? 'topmenu-modal complaint-panel sm:max-w-xl'
          : 'topmenu-modal feedback-container sm:max-w-xl'
      }
      headerClassName={
        isComplaint ? 'complaint-header' : 'feedback-dialog-header'
      }
      closeClassName='topmenu-modal-close'
    >
      <div
        className={isComplaint ? 'complaint-body' : 'feedback-form'}
        onPaste={(event) => {
          const directFiles = [...event.clipboardData.files]
          if (directFiles.length > 0) {
            uploadFiles(directFiles)
            return
          }
          const itemFiles: File[] = []
          for (const item of event.clipboardData.items) {
            if (item.kind === 'file' && item.type.startsWith('image/')) {
              const f = item.getAsFile()
              if (f) itemFiles.push(f)
            }
          }
          if (itemFiles.length > 0) {
            uploadFiles(itemFiles)
          }
        }}
      >
        <div className='feedback-tabs' role='tablist'>
          <button
            type='button'
            role='tab'
            aria-selected={activeTab === 'submit'}
            className={`feedback-tab${activeTab === 'submit' ? ' active' : ''}`}
            onClick={() => setActiveTab('submit')}
          >
            <Pencil size={13} aria-hidden='true' />
            <span>{t('workspace.tickets.tabSubmit')}</span>
          </button>
          <button
            type='button'
            role='tab'
            aria-selected={activeTab === 'history'}
            className={`feedback-tab${activeTab === 'history' ? ' active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            <History size={13} aria-hidden='true' />
            <span>
              {t('workspace.tickets.historyTitle')} (
              {formatNumber(records.length, locale)})
            </span>
          </button>
        </div>

        {activeTab === 'submit' ? (
          <div className='space-y-3.5 text-xs'>
            {!isComplaint ? (
              <div className='feedback-notice'>
                <Info
                  size={14}
                  className='feedback-notice-icon'
                  aria-hidden='true'
                />
                <div className='feedback-notice-text'>
                  {t('workspace.feedback.noticeText')}{' '}
                  <button
                    type='button'
                    className='notice-kefu-btn'
                    onClick={props.onOpenSupport}
                  >
                    <Headphones size={11} aria-hidden='true' />
                    <span>{t('workspace.menu.support')}</span>
                  </button>
                </div>
              </div>
            ) : null}

            <div className='grid gap-3 sm:grid-cols-2'>
              <label
                className={isComplaint ? 'complaint-field' : 'feedback-field'}
              >
                <span
                  className={isComplaint ? 'complaint-label' : 'feedback-label'}
                >
                  {t('workspace.tickets.categoryLabel')}
                </span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={
                    isComplaint
                      ? 'complaint-input ws-native-select'
                      : 'feedback-input ws-native-select'
                  }
                >
                  {categoryOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {t(opt.labelKey)}
                    </option>
                  ))}
                </select>
              </label>

              <label
                className={isComplaint ? 'complaint-field' : 'feedback-field'}
              >
                <span
                  className={isComplaint ? 'complaint-label' : 'feedback-label'}
                >
                  {t('workspace.tickets.titleLabel')}
                  {!isComplaint ? (
                    <span className='feedback-req'> *</span>
                  ) : null}
                </span>
                <input
                  type='text'
                  maxLength={50}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t('workspace.tickets.titlePlaceholder')}
                  className={isComplaint ? 'complaint-input' : 'feedback-input'}
                />
                {!isComplaint ? (
                  <div className='feedback-counter'>
                    {formatNumber(title.length, locale)}/50
                  </div>
                ) : null}
              </label>
            </div>

            <label
              className={isComplaint ? 'complaint-field' : 'feedback-field'}
            >
              <span
                className={isComplaint ? 'complaint-label' : 'feedback-label'}
              >
                {t('workspace.tickets.contentLabel')}
                <span className='feedback-req'> *</span>
              </span>
              <textarea
                maxLength={maxContentChars}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={t('workspace.tickets.contentPlaceholder')}
                className={
                  isComplaint ? 'complaint-textarea' : 'feedback-textarea'
                }
              />
              <div
                className={
                  isComplaint ? 'complaint-counter' : 'feedback-counter'
                }
              >
                {formatNumber(content.length, locale)} /{' '}
                {formatNumber(maxContentChars, locale)}
              </div>
            </label>

            <label
              className={isComplaint ? 'complaint-field' : 'feedback-field'}
            >
              <span
                className={isComplaint ? 'complaint-label' : 'feedback-label'}
              >
                {t('workspace.tickets.contactLabel')}
              </span>
              <input
                type='text'
                maxLength={190}
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder={t('workspace.tickets.contactPlaceholder')}
                aria-label={t('workspace.tickets.contactLabel')}
                className={isComplaint ? 'complaint-input' : 'feedback-input'}
              />
            </label>

            <div className={isComplaint ? 'complaint-field' : 'feedback-field'}>
              <span
                className={isComplaint ? 'complaint-label' : 'feedback-label'}
              >
                {t('workspace.tickets.uploadEvidence')} (
                {formatNumber(evidenceUrls.length, locale)}/6)
              </span>
              <button
                type='button'
                className='complaint-upload-trigger'
                disabled={evidenceUrls.length >= 6 || uploadMutation.isPending}
                onClick={() => fileRef.current?.click()}
              >
                <Plus size={15} aria-hidden='true' />
                <strong>{t('workspace.tickets.addScreenshotBtn')}</strong>
                <span>{t('workspace.tickets.pasteHint')}</span>
              </button>
              <input
                ref={fileRef}
                type='file'
                accept='image/png,image/jpeg,image/webp,image/gif'
                multiple
                hidden
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])]
                  if (files.length > 0) uploadFiles(files)
                  e.target.value = ''
                }}
              />
              {evidenceUrls.length > 0 ? (
                <div className='topmenu-img-thumbs'>
                  {evidenceUrls.map((url) => (
                    <div key={url} className='topmenu-img-thumb'>
                      <img src={url} alt='' />
                      <button
                        type='button'
                        aria-label={t('workspace.tickets.removeEvidenceAria')}
                        onClick={() =>
                          setEvidenceUrls((prev) =>
                            prev.filter((u) => u !== url)
                          )
                        }
                      >
                        <X size={10} aria-hidden='true' />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <div
              className={isComplaint ? 'complaint-footer' : 'feedback-footer'}
            >
              <button
                type='button'
                className={
                  isComplaint ? 'complaint-cancel-btn' : 'feedback-cancel-btn'
                }
                onClick={() => props.onOpenChange(false)}
              >
                {t('workspace.common.cancel')}
              </button>
              <button
                type='button'
                className={
                  isComplaint ? 'complaint-submit-btn' : 'feedback-submit-btn'
                }
                disabled={
                  !content.trim() ||
                  (!isComplaint && !title.trim()) ||
                  submitMutation.isPending
                }
                onClick={() => submitMutation.mutate()}
              >
                {t('workspace.tickets.submitBtn')}
              </button>
            </div>
          </div>
        ) : (
          <div className='feedback-history-list max-h-80 overflow-y-auto pr-1 text-xs'>
            {records.length === 0 ? (
              <div className='site-msg-empty'>
                {t('workspace.tickets.emptyHistory')}
              </div>
            ) : (
              records.map((rec) => (
                <div key={rec.id} className='feedback-history-card'>
                  <div className='feedback-history-head'>
                    <strong>
                      {rec.title ||
                        categoryLabelMap.get(rec.category) ||
                        rec.category}
                    </strong>
                    <span className='feedback-history-status'>
                      {t(resolveTicketStatusLabelKey(rec.status))}
                    </span>
                  </div>
                  <p className='feedback-history-desc'>{rec.content}</p>
                  {rec.evidence_urls && rec.evidence_urls.length > 0 ? (
                    <div className='topmenu-img-thumbs mt-1.5'>
                      {rec.evidence_urls.map((url) => (
                        <a
                          key={url}
                          href={url}
                          target='_blank'
                          rel='noopener noreferrer'
                          className='topmenu-img-thumb'
                        >
                          <img src={url} alt='' />
                        </a>
                      ))}
                    </div>
                  ) : null}
                  {rec.admin_reply ? (
                    <div className='text-foreground mt-2 rounded-lg border border-emerald-500/30 bg-emerald-500/8 p-2.5'>
                      <strong>{t('workspace.tickets.adminReplyLabel')}:</strong>{' '}
                      {rec.admin_reply}
                    </div>
                  ) : null}
                  <div className='feedback-history-time'>
                    {formatLocalizedDateTime(rec.created_at, locale)}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </Dialog>
  )
}
