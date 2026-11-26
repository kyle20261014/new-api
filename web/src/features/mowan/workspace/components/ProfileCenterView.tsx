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
import { Link } from '@tanstack/react-router'
import {
  ArrowLeft,
  Check,
  Download,
  Pencil,
  ReceiptText,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { normalizeInterfaceLanguage, toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatLogQuota, formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import {
  batchDeleteWorkspaceWorks,
  getSelfUsageLogs,
  getWorkspaceWorks,
  updateSelfDisplayName,
} from '../api'
import { WORKSPACE_LOCALE_ITEMS } from '../constants'
import type {
  UserPrefs,
  WorkKindFilter,
  WorkRangeFilter,
  WorkspaceStoredLocale,
} from '../types'

export interface ProfileCenterViewProps {
  prefs: UserPrefs
  username: string
  displayName: string
  userQuota: number
  onBack: () => void
  onUpdatePrefs: (patch: Partial<UserPrefs>) => void
  onChangeLocale: (stored: WorkspaceStoredLocale, uiCode: string) => void
  onDisplayNameUpdated: (newName: string) => void
}

const WORK_KIND_TABS: ReadonlyArray<{ id: WorkKindFilter; labelKey: string }> =
  [
    { id: 'all', labelKey: 'workspace.catalog.tabAll' },
    { id: 'video', labelKey: 'workspace.catalog.tabVideo' },
    { id: 'image', labelKey: 'workspace.catalog.tabImage' },
    { id: 'audio', labelKey: 'workspace.catalog.tabAudio' },
  ]

const WORK_RANGE_TABS: ReadonlyArray<{
  id: WorkRangeFilter
  labelKey: string
}> = [
  { id: 'all', labelKey: 'workspace.profile.rangeAll' },
  { id: '7d', labelKey: 'workspace.profile.range7d' },
  { id: '30d', labelKey: 'workspace.profile.range30d' },
]

export function ProfileCenterView(props: ProfileCenterViewProps) {
  const { t, i18n } = useTranslation()
  const rawLang = i18n.resolvedLanguage || i18n.language
  const locale = toIntlLocale(rawLang)
  const currentUiLang = normalizeInterfaceLanguage(rawLang)
  const queryClient = useQueryClient()

  const [kindFilter, setKindFilter] = useState<WorkKindFilter>('all')
  const [rangeFilter, setRangeFilter] = useState<WorkRangeFilter>('all')
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  const [editingNick, setEditingNick] = useState(false)
  const [nickDraft, setNickDraft] = useState(props.displayName)
  const [logsOpen, setLogsOpen] = useState(false)

  const worksQuery = useQuery({
    queryKey: ['workspace', 'works', kindFilter, rangeFilter],
    queryFn: ({ signal }) =>
      getWorkspaceWorks({ kind: kindFilter, range: rangeFilter }, signal),
  })

  const logsQuery = useQuery({
    queryKey: ['workspace', 'self-logs'],
    queryFn: ({ signal }) => getSelfUsageLogs(1, 30, signal),
    enabled: logsOpen,
  })

  const deleteWorksMutation = useMutation({
    mutationFn: () => batchDeleteWorkspaceWorks(selectedKeys),
    onSuccess: () => {
      setConfirmDeleteOpen(false)
      setSelectedKeys([])
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'works'] })
      toast.success(t('workspace.profile.worksDeletedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const nickMutation = useMutation({
    mutationFn: (nextName: string) =>
      updateSelfDisplayName(props.username, nextName),
    onSuccess: (_data, nextName) => {
      const trimmed = nextName.trim().slice(0, 24)
      props.onDisplayNameUpdated(trimmed)
      setEditingNick(false)
      toast.success(t('workspace.profile.nicknameSavedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const works = worksQuery.data ?? []

  const toggleSelectWork = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    )
  }

  const handleBatchDownload = () => {
    for (const item of works) {
      if (selectedKeys.includes(item.key) && item.url) {
        const anchor = document.createElement('a')
        anchor.href = item.url
        anchor.download = item.title || item.key
        anchor.rel = 'noopener'
        anchor.click()
      }
    }
  }

  return (
    <div className='mx-auto flex h-full w-full max-w-6xl flex-col gap-6 overflow-y-auto p-4 sm:p-6 lg:flex-row'>
      {/* Left: My Works Feed */}
      <section className='mowan-workspace-card flex min-w-0 flex-1 flex-col rounded-2xl border p-4 sm:p-5'>
        <div className='border-border/60 flex flex-wrap items-center justify-between gap-3 border-b pb-3.5'>
          <div className='flex flex-wrap items-center gap-2'>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={props.onBack}
              className='h-8 gap-1 px-2.5 text-xs'
            >
              <ArrowLeft className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.profile.backToWorkspace')}</span>
            </Button>
            <h2 className='text-sm font-bold'>
              {t('workspace.profile.myWorksTitle')}
            </h2>
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            <div className='border-border/70 bg-muted/30 flex rounded-lg border p-0.5'>
              {WORK_KIND_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type='button'
                  onClick={() => {
                    setKindFilter(tab.id)
                    setSelectedKeys([])
                  }}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium',
                    kindFilter === tab.id
                      ? 'bg-sky-500 text-white'
                      : 'mowan-workspace-muted hover:text-foreground'
                  )}
                >
                  {t(tab.labelKey)}
                </button>
              ))}
            </div>

            <div className='border-border/70 bg-muted/30 flex rounded-lg border p-0.5'>
              {WORK_RANGE_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type='button'
                  onClick={() => {
                    setRangeFilter(tab.id)
                    setSelectedKeys([])
                  }}
                  className={cn(
                    'rounded-md px-2 py-1 text-xs font-medium',
                    rangeFilter === tab.id
                      ? 'bg-sky-500 text-white'
                      : 'mowan-workspace-muted hover:text-foreground'
                  )}
                >
                  {t(tab.labelKey)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {selectedKeys.length > 0 ? (
          <div className='mt-3 flex items-center justify-between rounded-xl border border-sky-500/30 bg-sky-500/8 px-3 py-2 text-xs'>
            <span>
              {t('workspace.profile.selectedCount', {
                count: selectedKeys.length,
              })}
            </span>
            <div className='flex items-center gap-2'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={handleBatchDownload}
                className='h-7 gap-1 text-xs'
              >
                <Download className='size-3' />
                <span>{t('workspace.common.download')}</span>
              </Button>
              <Button
                type='button'
                size='sm'
                variant='destructive'
                onClick={() => setConfirmDeleteOpen(true)}
                className='h-7 gap-1 text-xs'
              >
                <Trash2 className='size-3' />
                <span>{t('workspace.common.delete')}</span>
              </Button>
            </div>
          </div>
        ) : null}

        <div className='mt-4 flex-1'>
          {works.length === 0 ? (
            <div className='mowan-workspace-muted flex flex-col items-center justify-center py-16 text-center text-xs'>
              <Sparkles className='mb-2 size-8 opacity-60' aria-hidden='true' />
              <span>{t('workspace.profile.emptyWorks')}</span>
            </div>
          ) : (
            <div className='grid gap-3 sm:grid-cols-2 md:grid-cols-3'>
              {works.map((work) => {
                const selected = selectedKeys.includes(work.key)
                return (
                  <div
                    key={work.key}
                    className={cn(
                      'flex flex-col justify-between rounded-xl border p-3 text-xs transition-colors',
                      selected
                        ? 'border-sky-500 bg-sky-500/10'
                        : 'border-border/70 bg-background/40'
                    )}
                  >
                    <div className='flex items-start justify-between gap-2'>
                      <label className='flex min-w-0 cursor-pointer items-center gap-2'>
                        <input
                          type='checkbox'
                          checked={selected}
                          onChange={() => toggleSelectWork(work.key)}
                          aria-label={work.title}
                          className='size-3.5 rounded accent-sky-500'
                        />
                        <span className='truncate font-semibold'>
                          {work.title}
                        </span>
                      </label>
                      <span className='bg-muted shrink-0 rounded px-1.5 py-0.5 text-[10px] uppercase'>
                        {work.kind}
                      </span>
                    </div>
                    <div className='mowan-workspace-muted mt-3 flex items-center justify-between text-[11px]'>
                      <span>{formatTimestampToDate(work.created_at)}</span>
                      {work.url ? (
                        <a
                          href={work.url}
                          download={work.title}
                          aria-label={t('workspace.common.download')}
                          className='text-sky-500 hover:underline'
                        >
                          <Download className='size-3.5' />
                        </a>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* Right: Account Card (Strictly NO recharge button!) */}
      <aside className='mowan-workspace-card flex w-full shrink-0 flex-col gap-4 rounded-2xl border p-5 lg:w-80'>
        <h3 className='text-sm font-bold'>
          {t('workspace.profile.accountCardTitle')}
        </h3>

        <div className='flex items-center gap-3'>
          <div className='flex size-11 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-sm font-bold text-sky-500'>
            {props.prefs.privacy_mode
              ? '🔒'
              : (props.displayName.trim()[0] ?? 'M').toUpperCase()}
          </div>
          <div className='min-w-0 flex-1'>
            {editingNick ? (
              <div className='flex items-center gap-1.5'>
                <Input
                  value={nickDraft}
                  maxLength={24}
                  onChange={(e) => setNickDraft(e.target.value.slice(0, 24))}
                  aria-label={t('workspace.profile.nicknameInputAria')}
                  className='h-8 text-xs'
                />
                <Button
                  type='button'
                  size='sm'
                  disabled={nickMutation.isPending}
                  onClick={() => nickMutation.mutate(nickDraft)}
                  aria-label={t('workspace.common.save')}
                  className='h-8 px-2.5'
                >
                  <Check className='size-3.5' />
                </Button>
              </div>
            ) : (
              <div className='flex items-center gap-1.5'>
                <span className='truncate text-sm font-semibold'>
                  {props.prefs.privacy_mode ? '🔒••••' : props.displayName}
                </span>
                {!props.prefs.privacy_mode ? (
                  <button
                    type='button'
                    aria-label={t('workspace.profile.editNicknameAria')}
                    onClick={() => {
                      setNickDraft(props.displayName)
                      setEditingNick(true)
                    }}
                    className='text-muted-foreground hover:text-foreground'
                  >
                    <Pencil className='size-3.5' />
                  </button>
                ) : null}
              </div>
            )}
            <div className='mowan-workspace-muted text-xs'>
              @{props.prefs.privacy_mode ? '••••' : props.username}
            </div>
          </div>
        </div>

        {/* Balance Row — strictly NO recharge button */}
        <div className='border-border/70 bg-background/40 flex items-center justify-between rounded-xl border p-3 text-xs'>
          <span className='mowan-workspace-muted'>
            {t('workspace.profile.balanceLabel')}
          </span>
          <strong className='text-sm font-bold'>
            ⚡{' '}
            {props.prefs.privacy_mode
              ? '🔒••••'
              : formatQuotaWithCurrency(props.userQuota, { locale })}
          </strong>
        </div>

        {/* 7-Language Switcher in Profile Center (A2/A4) */}
        <label className='border-border/70 bg-background/40 flex items-center justify-between gap-2 rounded-xl border p-3 text-xs'>
          <span className='font-medium'>{t('workspace.locale.label')}</span>
          <select
            aria-label={t('workspace.locale.label')}
            value={currentUiLang}
            onChange={(e) => {
              const hit = WORKSPACE_LOCALE_ITEMS.find(
                (item) => item.uiCode === e.target.value
              )
              if (hit) props.onChangeLocale(hit.stored, hit.uiCode)
            }}
            className='border-border bg-background rounded-md border px-2 py-1 text-xs'
          >
            {WORKSPACE_LOCALE_ITEMS.map((item) => (
              <option key={item.stored} value={item.uiCode}>
                {item.label}
              </option>
            ))}
          </select>
        </label>

        {/* Low-Balance Alert Switch */}
        <div className='border-border/70 bg-background/40 flex items-center justify-between gap-3 rounded-xl border p-3 text-xs'>
          <div>
            <div className='font-medium'>
              {t('workspace.profile.lowBalanceAlert')}
            </div>
            <div className='mowan-workspace-muted text-[11px]'>
              {t('workspace.profile.lowBalanceAlertDesc')}
            </div>
          </div>
          <Switch
            checked={props.prefs.low_balance_alert}
            onCheckedChange={(checked) =>
              props.onUpdatePrefs({ low_balance_alert: Boolean(checked) })
            }
            aria-label={t('workspace.profile.lowBalanceAlert')}
          />
        </div>

        <Button
          type='button'
          variant='outline'
          onClick={() => setLogsOpen(true)}
          className='justify-start gap-2 text-xs'
        >
          <ReceiptText className='size-4 text-sky-500' aria-hidden='true' />
          <span>{t('workspace.profile.consumptionDetailsBtn')}</span>
        </Button>

        <div className='border-border/60 mowan-workspace-muted mt-auto flex items-center justify-between border-t pt-3 text-xs'>
          <Link to='/user-agreement' className='hover:underline'>
            {t('workspace.profile.termsLink')}
          </Link>
          <Link to='/privacy-policy' className='hover:underline'>
            {t('workspace.profile.privacyPolicyLink')}
          </Link>
        </div>
      </aside>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title={t('workspace.common.delete')}
        desc={t('workspace.profile.deleteWorksConfirm', {
          count: selectedKeys.length,
        })}
        destructive
        isLoading={deleteWorksMutation.isPending}
        handleConfirm={() => deleteWorksMutation.mutate()}
      />

      <Dialog
        open={logsOpen}
        onOpenChange={setLogsOpen}
        title={t('workspace.profile.consumptionDetailsBtn')}
        description={t('workspace.profile.consumptionDetailsDesc')}
        contentClassName='sm:max-w-2xl'
      >
        <div className='max-h-80 space-y-2 overflow-y-auto text-xs'>
          {(logsQuery.data?.items ?? []).length === 0 ? (
            <div className='text-muted-foreground py-8 text-center'>
              {t('workspace.profile.emptyLogs')}
            </div>
          ) : (
            (logsQuery.data?.items ?? []).map((log) => (
              <div
                key={log.id}
                className='border-border bg-card flex items-center justify-between gap-2 rounded-xl border p-3'
              >
                <div className='min-w-0'>
                  <div className='text-foreground truncate font-semibold'>
                    {log.model_name || '-'}
                  </div>
                  <div className='text-muted-foreground text-[11px]'>
                    {formatTimestampToDate(log.created_at)} ·{' '}
                    {log.prompt_tokens} / {log.completion_tokens} tokens
                  </div>
                </div>
                <span className='text-foreground shrink-0 font-mono font-semibold'>
                  {props.prefs.privacy_mode
                    ? '🔒••••'
                    : formatLogQuota(log.quota)}
                </span>
              </div>
            ))
          )}
        </div>
      </Dialog>
    </div>
  )
}
