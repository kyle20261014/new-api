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
  Check,
  MonitorSmartphone,
  Pipette,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  getLoginSessions,
  revokeLoginSession,
  revokeOtherLoginSessions,
} from '@/features/profile/api'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatTimestampToDate } from '@/lib/format'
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
  UserPrefs,
  WorkspaceThemePreset,
} from '../types'
import { PrototypeDialog as Dialog } from './shared'

export type ActiveTopDialog =
  | null
  | 'devices'
  | 'theme'
  | 'support'
  | 'manual'
  | 'messages'
  | 'complaint'
  | 'feedback'

export interface TopMenuDialogsProps {
  activeDialog: ActiveTopDialog
  onClose: () => void
  prefs: UserPrefs
  support: SupportConfig
  onUpdatePrefs: (patch: Partial<UserPrefs>) => void
}

export function TopMenuDialogs(props: TopMenuDialogsProps) {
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
      />
      <SupportDialog
        open={props.activeDialog === 'support'}
        onOpenChange={(open) => {
          if (!open) props.onClose()
        }}
        support={props.support}
      />
      <HelpManualDialog
        open={props.activeDialog === 'manual'}
        onOpenChange={(open) => {
          if (!open) props.onClose()
        }}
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
      />
      <TicketSubmissionDialog
        kind='feedback'
        open={props.activeDialog === 'feedback'}
        onOpenChange={(open) => {
          if (!open) props.onClose()
        }}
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
        contentClassName='sm:max-w-xl'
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
        <div className='space-y-2.5'>
          {sessions.length === 0 ? (
            <div className='text-muted-foreground py-8 text-center text-xs'>
              {t('workspace.devices.empty')}
            </div>
          ) : (
            sessions.map((session) => (
              <div
                key={session.sid}
                className={cn(
                  'flex items-center justify-between gap-3 rounded-xl border p-3 text-xs',
                  session.current
                    ? 'border-emerald-500/40 bg-emerald-500/5'
                    : 'border-border bg-card'
                )}
              >
                <div className='flex min-w-0 items-start gap-2.5'>
                  <MonitorSmartphone
                    className='mt-0.5 size-4 shrink-0 text-sky-500'
                    aria-hidden='true'
                  />
                  <div className='min-w-0 space-y-0.5'>
                    <div className='text-foreground truncate font-medium'>
                      {session.user_agent || session.sid}
                    </div>
                    <div className='text-muted-foreground'>
                      {session.ip || '-'} ·{' '}
                      {formatTimestampToDate(session.last_active_at)}
                    </div>
                  </div>
                </div>

                {session.current ? (
                  <span className='inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400'>
                    <ShieldCheck className='size-3' aria-hidden='true' />
                    {t('workspace.devices.currentBadge')}
                  </span>
                ) : (
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    disabled={revokeOneMutation.isPending}
                    onClick={() => revokeOneMutation.mutate(session.sid)}
                    className='h-7 px-2.5 text-xs'
                  >
                    {t('workspace.devices.revokeBtn')}
                  </Button>
                )}
              </div>
            ))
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
}) {
  const { t } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [hexDraft, setHexDraft] = useState(props.prefs.custom_bg_color || '')

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadWorkspaceEvidence(file, 'background'),
    onSuccess: (res) => {
      props.onUpdatePrefs({ custom_bg_url: res.url })
      toast.success(t('workspace.theme.bgUploadedToast'))
    },
    onError: (err) => handleServerError(err),
  })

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
      contentClassName='sm:max-w-lg'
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

        <section className='space-y-2'>
          <div className='flex items-center justify-between'>
            <span className='text-foreground font-semibold'>
              {t('workspace.theme.bgSectionLabel')}
            </span>
            {props.prefs.custom_bg_url ? (
              <button
                type='button'
                onClick={() => props.onUpdatePrefs({ custom_bg_url: '' })}
                className='text-sky-500 hover:underline'
              >
                {t('workspace.common.reset')}
              </button>
            ) : null}
          </div>
          <div className='grid grid-cols-2 gap-2'>
            {WORKSPACE_BG_PRESETS.map((bg) => {
              const active = props.prefs.custom_bg_url === bg.value
              return (
                <button
                  key={bg.id}
                  type='button'
                  onClick={() =>
                    props.onUpdatePrefs({ custom_bg_url: bg.value })
                  }
                  className={cn(
                    'flex items-center gap-2 rounded-xl border p-2 text-left',
                    active
                      ? 'border-sky-500 bg-sky-500/10'
                      : 'border-border bg-card'
                  )}
                >
                  <span
                    className='border-border/60 size-8 shrink-0 rounded-lg border'
                    style={{ background: bg.preview }}
                    aria-hidden='true'
                  />
                  <span className='min-w-0 flex-1 truncate font-medium'>
                    {t(bg.labelKey)}
                  </span>
                  {active ? <Check className='size-3.5 text-sky-500' /> : null}
                </button>
              )
            })}
          </div>

          <div className='pt-1'>
            <input
              ref={fileInputRef}
              type='file'
              accept='image/png,image/jpeg,image/webp,image/gif'
              className='hidden'
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) {
                  uploadMutation.mutate(file)
                }
                e.target.value = ''
              }}
            />
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={uploadMutation.isPending}
              onClick={() => fileInputRef.current?.click()}
              className='gap-1.5 text-xs'
            >
              <Upload className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.theme.uploadBgBtn')}</span>
            </Button>
          </div>
        </section>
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

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.menu.support')}
      description={props.support.hours}
      contentClassName='sm:max-w-md'
      footer={
        <Button type='button' onClick={() => props.onOpenChange(false)}>
          {t('workspace.common.gotIt')}
        </Button>
      }
    >
      <div className='space-y-3 text-xs leading-relaxed'>
        <div className='border-border bg-muted/30 text-muted-foreground rounded-xl border p-3.5'>
          {props.support.notice}
        </div>
        {props.support.channels.map((ch) => (
          <div
            key={`${ch.name}-${ch.value}`}
            className='border-border bg-card flex items-center justify-between rounded-xl border p-3'
          >
            <span className='text-foreground font-medium'>{ch.name}</span>
            <span className='text-muted-foreground'>{ch.value}</span>
          </div>
        ))}
        {props.support.contact_email ? (
          <div className='border-border bg-card flex items-center justify-between rounded-xl border p-3'>
            <span className='text-foreground font-medium'>Email</span>
            <span className='text-muted-foreground'>
              {props.support.contact_email}
            </span>
          </div>
        ) : null}
        {props.support.contact_wechat ? (
          <div className='border-border bg-card flex items-center justify-between rounded-xl border p-3'>
            <span className='text-foreground font-medium'>WeChat</span>
            <span className='text-muted-foreground'>
              {props.support.contact_wechat}
            </span>
          </div>
        ) : null}
      </div>
    </Dialog>
  )
}

const HELP_TABS: ReadonlyArray<{
  id: 'all' | HelpArticleCategory
  labelKey: string
}> = [
  { id: 'all', labelKey: 'workspace.catalog.tabAll' },
  { id: 'llm', labelKey: 'workspace.tiles.llm' },
  { id: 'agent', labelKey: 'workspace.tiles.agents' },
  { id: 'openapi', labelKey: 'workspace.tiles.openApi' },
  { id: 'account', labelKey: 'workspace.manual.tabAccount' },
]

function HelpManualDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<'all' | HelpArticleCategory>('all')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const helpQuery = useQuery({
    queryKey: ['workspace', 'help', tab, query],
    queryFn: ({ signal }) =>
      getWorkspaceHelpArticles({ category: tab, q: query.trim() }, signal),
    enabled: props.open,
  })

  const articles = helpQuery.data ?? []
  const selectedArticle =
    articles.find((a) => a.id === selectedId) ?? articles.at(0) ?? null

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.menu.manual')}
      description={t('workspace.manual.subtitle')}
      contentClassName='sm:max-w-3xl'
    >
      <div className='space-y-3'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='border-border bg-muted/40 flex flex-wrap gap-1 rounded-lg border p-1'>
            {HELP_TABS.map((item) => (
              <button
                key={item.id}
                type='button'
                onClick={() => setTab(item.id)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium',
                  tab === item.id
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t(item.labelKey)}
              </button>
            ))}
          </div>

          <div className='relative min-w-[200px] flex-1 sm:max-w-xs'>
            <Search
              className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
              aria-hidden='true'
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('workspace.manual.searchPlaceholder')}
              aria-label={t('workspace.manual.searchPlaceholder')}
              className='h-8 pl-8 text-xs'
            />
          </div>
        </div>

        {articles.length === 0 ? (
          <div className='text-muted-foreground py-10 text-center text-xs'>
            {t('workspace.manual.empty')}
          </div>
        ) : (
          <div className='grid gap-3 md:grid-cols-5'>
            <div className='max-h-72 space-y-1 overflow-y-auto md:col-span-2'>
              {articles.map((article) => (
                <button
                  key={article.id}
                  type='button'
                  onClick={() => setSelectedId(article.id)}
                  className={cn(
                    'w-full rounded-xl border p-2.5 text-left text-xs transition-colors',
                    selectedArticle?.id === article.id
                      ? 'border-sky-500/50 bg-sky-500/10 font-semibold text-foreground'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground'
                  )}
                >
                  {article.title}
                </button>
              ))}
            </div>
            <div className='border-border bg-card max-h-72 overflow-y-auto rounded-xl border p-4 text-xs leading-relaxed whitespace-pre-wrap md:col-span-3'>
              {selectedArticle ? (
                <>
                  <h4 className='text-foreground mb-2 text-sm font-bold'>
                    {selectedArticle.title}
                  </h4>
                  <div className='text-muted-foreground'>
                    {selectedArticle.content_markdown}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </Dialog>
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
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'all' | SiteMessageCategory>('all')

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

  const readAllMutation = useMutation({
    mutationFn: () => markAllWorkspaceMessagesRead(),
    onSuccess: refreshMessages,
    onError: (err) => handleServerError(err),
  })

  const deleteMutation = useMutation({
    mutationFn: (ids: number[]) => deleteWorkspaceMessages(ids),
    onSuccess: refreshMessages,
    onError: (err) => handleServerError(err),
  })

  const items = messagesQuery.data?.items ?? []
  const unread = messagesQuery.data?.unread_count ?? 0

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.menu.messages')}
      description={t('workspace.messages.subtitle')}
      contentClassName='sm:max-w-2xl'
    >
      <div className='space-y-3'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='border-border bg-muted/40 flex flex-wrap gap-1 rounded-lg border p-1'>
            {MESSAGE_CATEGORY_TABS.map((item) => (
              <button
                key={item.id}
                type='button'
                onClick={() => setTab(item.id)}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium',
                  tab === item.id
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t(item.labelKey)}
              </button>
            ))}
          </div>

          <Button
            type='button'
            size='sm'
            variant='outline'
            disabled={unread === 0 || readAllMutation.isPending}
            onClick={() => readAllMutation.mutate()}
            className='h-7 text-xs'
          >
            {t('workspace.messages.markAllRead')}
          </Button>
        </div>

        {items.length === 0 ? (
          <div className='text-muted-foreground py-10 text-center text-xs'>
            {t('workspace.messages.empty')}
          </div>
        ) : (
          <div className='max-h-80 space-y-2 overflow-y-auto pr-1'>
            {items.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  'rounded-xl border p-3.5 text-xs',
                  msg.read
                    ? 'border-border bg-card'
                    : 'border-sky-500/40 bg-sky-500/5'
                )}
              >
                <div className='flex items-start justify-between gap-2'>
                  <div className='space-y-0.5'>
                    <div className='text-foreground flex items-center gap-1.5 font-semibold'>
                      {!msg.read ? (
                        <span className='size-2 rounded-full bg-sky-500' />
                      ) : null}
                      <span>{msg.title}</span>
                    </div>
                    <div className='text-muted-foreground text-[11px]'>
                      {formatTimestampToDate(msg.created_at)}
                    </div>
                  </div>
                  <div className='flex shrink-0 items-center gap-1'>
                    {!msg.read ? (
                      <Button
                        type='button'
                        size='sm'
                        variant='ghost'
                        onClick={() => readOneMutation.mutate(msg.id)}
                        className='h-6 px-2 text-[11px]'
                      >
                        {t('workspace.messages.markRead')}
                      </Button>
                    ) : null}
                    <button
                      type='button'
                      aria-label={t('workspace.common.delete')}
                      onClick={() => deleteMutation.mutate([msg.id])}
                      className='text-muted-foreground hover:bg-destructive/10 hover:text-destructive inline-flex size-6 items-center justify-center rounded-md'
                    >
                      <Trash2 className='size-3.5' />
                    </button>
                  </div>
                </div>
                <p className='text-muted-foreground mt-2 leading-relaxed whitespace-pre-wrap'>
                  {msg.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  )
}

function TicketSubmissionDialog(props: {
  kind: 'complaint' | 'feedback'
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)
  const isComplaint = props.kind === 'complaint'
  const categoryOptions = isComplaint
    ? COMPLAINT_CATEGORY_KEYS
    : FEEDBACK_CATEGORY_KEYS

  const [category, setCategory] = useState(categoryOptions[0].value)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [contact, setContact] = useState('')
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([])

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
      setEvidenceUrls((prev) => [...prev, res.url].slice(0, 6))
    },
    onError: (err) => handleServerError(err),
  })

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
    },
    onError: (err) => handleServerError(err),
  })

  const records = historyQuery.data ?? []

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={
        isComplaint
          ? t('workspace.menu.complaint')
          : t('workspace.menu.feedback')
      }
      description={t('workspace.tickets.subtitle')}
      contentClassName='sm:max-w-2xl'
    >
      <div className='space-y-5 text-xs'>
        <div className='border-border bg-card space-y-3 rounded-xl border p-3.5'>
          <div className='grid gap-3 sm:grid-cols-2'>
            <label className='space-y-1'>
              <span className='text-foreground font-medium'>
                {t('workspace.tickets.categoryLabel')}
              </span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className='border-input bg-background flex h-9 w-full rounded-md border px-2.5 text-xs'
              >
                {categoryOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.labelKey)}
                  </option>
                ))}
              </select>
            </label>

            <label className='space-y-1'>
              <span className='text-foreground font-medium'>
                {t('workspace.tickets.titleLabel')}
              </span>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('workspace.tickets.titlePlaceholder')}
                className='h-9 text-xs'
              />
            </label>
          </div>

          <label className='block space-y-1'>
            <span className='text-foreground font-medium'>
              {t('workspace.tickets.contentLabel')}
            </span>
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t('workspace.tickets.contentPlaceholder')}
              className='min-h-[84px] text-xs'
            />
          </label>

          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='flex flex-wrap items-center gap-2'>
              <input
                ref={fileRef}
                type='file'
                accept='image/png,image/jpeg,image/webp,image/gif'
                className='hidden'
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) uploadMutation.mutate(file)
                  e.target.value = ''
                }}
              />
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={evidenceUrls.length >= 6 || uploadMutation.isPending}
                onClick={() => fileRef.current?.click()}
                className='h-8 gap-1.5 text-xs'
              >
                <Upload className='size-3.5' />
                <span>
                  {t('workspace.tickets.uploadEvidence')} ({evidenceUrls.length}
                  /6)
                </span>
              </Button>
              {evidenceUrls.map((url) => (
                <span
                  key={url}
                  className='border-border bg-muted/40 inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px]'
                >
                  <span className='max-w-[90px] truncate'>{url}</span>
                  <button
                    type='button'
                    onClick={() =>
                      setEvidenceUrls((prev) => prev.filter((u) => u !== url))
                    }
                  >
                    <X className='size-3' />
                  </button>
                </span>
              ))}
            </div>

            <Button
              type='button'
              size='sm'
              disabled={
                !content.trim() ||
                (!isComplaint && !title.trim()) ||
                submitMutation.isPending
              }
              onClick={() => submitMutation.mutate()}
              className='h-8 px-4 text-xs'
            >
              {t('workspace.tickets.submitBtn')}
            </Button>
          </div>
        </div>

        <div className='space-y-2'>
          <div className='text-foreground font-semibold'>
            {t('workspace.tickets.historyTitle')}
          </div>
          {records.length === 0 ? (
            <div className='text-muted-foreground py-4 text-center'>
              {t('workspace.tickets.emptyHistory')}
            </div>
          ) : (
            <div className='max-h-56 space-y-2 overflow-y-auto pr-1'>
              {records.map((rec) => (
                <div
                  key={rec.id}
                  className='border-border bg-card space-y-1.5 rounded-xl border p-3'
                >
                  <div className='flex items-center justify-between gap-2'>
                    <span className='text-foreground font-semibold'>
                      {rec.title}
                    </span>
                    <span className='bg-muted rounded-full px-2 py-0.5 text-[11px]'>
                      {rec.status}
                    </span>
                  </div>
                  <p className='text-muted-foreground'>{rec.content}</p>
                  {rec.admin_reply ? (
                    <div className='text-foreground rounded-lg border border-emerald-500/30 bg-emerald-500/8 p-2.5'>
                      <strong>{t('workspace.tickets.adminReplyLabel')}:</strong>{' '}
                      {rec.admin_reply}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  )
}
