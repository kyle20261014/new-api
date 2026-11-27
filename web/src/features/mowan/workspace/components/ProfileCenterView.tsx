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
  Calendar,
  Check,
  CheckSquare,
  Download,
  FileText,
  Layers,
  Pencil,
  ReceiptText,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Switch } from '@/components/ui/switch'
import { normalizeInterfaceLanguage, toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatLogQuota, formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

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
  WorkspaceWorkItem,
} from '../types'
import { PrototypeDialog } from './shared'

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

function ProfileWorkThumb({ work }: { work: WorkspaceWorkItem }) {
  if (work.kind === 'video' && work.url) {
    return <video src={work.url} muted preload='metadata' />
  }
  if (work.kind === 'audio') {
    return (
      <div className='wode-work-audio-thumb'>
        <Sparkles size={22} aria-hidden='true' />
        <span>AUDIO</span>
      </div>
    )
  }
  if (work.url) {
    return <img src={work.url} alt={work.title} loading='lazy' />
  }
  return (
    <div className='wode-work-audio-thumb'>
      <Layers size={20} aria-hidden='true' />
    </div>
  )
}

/**
 * 1:1 prototype `.wode-container` / `.wode-layout` Profile Center view.
 * Strictly preserves NO recharge button, real API works/logs/nickname/locale/low-balance settings.
 */
export function ProfileCenterView(props: ProfileCenterViewProps) {
  const { t, i18n } = useTranslation()
  const rawLang = i18n.resolvedLanguage || i18n.language
  const locale = toIntlLocale(rawLang)
  const currentUiLang = normalizeInterfaceLanguage(rawLang)
  const queryClient = useQueryClient()

  const [kindFilter, setKindFilter] = useState<WorkKindFilter>('all')
  const [rangeFilter, setRangeFilter] = useState<WorkRangeFilter>('all')
  const [dateMenuOpen, setDateMenuOpen] = useState(false)
  const [batchMode, setBatchMode] = useState(false)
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
      setBatchMode(false)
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

  const activeRangeTab =
    WORK_RANGE_TABS.find((tab) => tab.id === rangeFilter) ?? WORK_RANGE_TABS[0]

  const avatarChar = props.prefs.privacy_mode
    ? '🔒'
    : (props.displayName.trim()[0] ?? 'M').toUpperCase()

  return (
    <div className='wode-container'>
      <div className='wode-layout'>
        {/* Left: My Works Feed */}
        <section className='works-section-wrapper'>
          <div className='wode-works-header'>
            <div className='wode-works-left'>
              <button
                type='button'
                className='wode-back-btn'
                aria-label={t('workspace.profile.backToWorkspace')}
                title={t('workspace.profile.backToWorkspace')}
                onClick={props.onBack}
              >
                <ArrowLeft size={16} aria-hidden='true' />
              </button>
              <h2 className='wode-works-title'>
                {t('workspace.profile.myWorksTitle')}
              </h2>
              <div className='wode-filter-tabs'>
                {WORK_KIND_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type='button'
                    className={`wode-filter-tab${kindFilter === tab.id ? ' active' : ''}`}
                    onClick={() => {
                      setKindFilter(tab.id)
                      setSelectedKeys([])
                    }}
                  >
                    {t(tab.labelKey)}
                  </button>
                ))}
              </div>
              <div className='wode-date-wrap'>
                <button
                  type='button'
                  className='wode-date-btn'
                  onClick={() => setDateMenuOpen((v) => !v)}
                >
                  <Calendar size={13} aria-hidden='true' />
                  <span>{t(activeRangeTab.labelKey)}</span>
                </button>
                {dateMenuOpen ? (
                  <div className='wode-date-menu'>
                    {WORK_RANGE_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type='button'
                        className={rangeFilter === tab.id ? 'active' : undefined}
                        onClick={() => {
                          setRangeFilter(tab.id)
                          setSelectedKeys([])
                          setDateMenuOpen(false)
                        }}
                      >
                        {t(tab.labelKey)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            <button
              type='button'
              className={`wode-batch-btn${batchMode ? ' active' : ''}`}
              onClick={() => {
                setBatchMode((v) => !v)
                setSelectedKeys([])
              }}
            >
              <CheckSquare size={14} aria-hidden='true' />
              <span>{t('workspace.common.delete')}</span>
            </button>
          </div>

          {selectedKeys.length > 0 ? (
            <div className='wode-batch-bar'>
              <span>
                {t('workspace.profile.selectedCount', {
                  count: selectedKeys.length,
                })}
              </span>
              <div className='flex items-center gap-2'>
                <button
                  type='button'
                  className='site-msg-btn'
                  onClick={handleBatchDownload}
                >
                  <Download size={12} aria-hidden='true' />
                  <span>{t('workspace.common.download')}</span>
                </button>
                <button
                  type='button'
                  className='site-msg-btn is-danger'
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  <Trash2 size={12} aria-hidden='true' />
                  <span>{t('workspace.common.delete')}</span>
                </button>
              </div>
            </div>
          ) : null}

          <div className='wode-works-body'>
            {works.length === 0 ? (
              <div className='wode-works-empty'>
                <Sparkles size={24} aria-hidden='true' />
                <span>{t('workspace.profile.emptyWorks')}</span>
              </div>
            ) : (
              <div className='wode-works-grid'>
                {works.map((work) => {
                  const selected = selectedKeys.includes(work.key)
                  return (
                    <div
                      key={work.key}
                      className={`wode-work-card${selected ? ' selected' : ''}`}
                      onClick={() => {
                        if (batchMode) toggleSelectWork(work.key)
                      }}
                    >
                      <div className='wode-work-thumb'>
                        <ProfileWorkThumb work={work} />
                        <span className='wode-work-badge'>{work.kind}</span>
                        <label
                          className={`zcxzq-checkmark${selected ? ' checked' : ''}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type='checkbox'
                            className='sr-only'
                            checked={selected}
                            onChange={() => toggleSelectWork(work.key)}
                            aria-label={work.title}
                          />
                          {selected ? <Check size={11} aria-hidden='true' /> : null}
                        </label>
                      </div>
                      <div className='wode-work-meta'>
                        <div className='min-w-0 flex-1'>
                          <span className='wode-work-name' title={work.title}>
                            {work.title}
                          </span>
                          <div className='mowan-workspace-muted text-[10px]'>
                            {formatTimestampToDate(work.created_at)}
                          </div>
                        </div>
                        {work.url ? (
                          <a
                            className='wode-work-dl'
                            href={work.url}
                            download={work.title}
                            aria-label={t('workspace.common.download')}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Download size={13} aria-hidden='true' />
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
        <aside className='profile-container'>
          <div className='profile-card'>
            <h3 className='profile-card-title'>
              {t('workspace.profile.accountCardTitle')}
            </h3>

            <div className='profile-user-row'>
              <div className='profile-avatar'>{avatarChar}</div>
              <div className='profile-nick-wrap'>
                {editingNick ? (
                  <div className='profile-nick-edit'>
                    <input
                      value={nickDraft}
                      maxLength={24}
                      onChange={(e) => setNickDraft(e.target.value.slice(0, 24))}
                      aria-label={t('workspace.profile.nicknameInputAria')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') nickMutation.mutate(nickDraft)
                      }}
                    />
                    <button
                      type='button'
                      disabled={nickMutation.isPending}
                      onClick={() => nickMutation.mutate(nickDraft)}
                      aria-label={t('workspace.common.save')}
                    >
                      <Check size={13} aria-hidden='true' />
                    </button>
                  </div>
                ) : (
                  <div className='profile-nick-display'>
                    <span>
                      {props.prefs.privacy_mode ? '🔒••••' : props.displayName}
                    </span>
                    {!props.prefs.privacy_mode ? (
                      <button
                        type='button'
                        className='profile-nick-btn'
                        aria-label={t('workspace.profile.editNicknameAria')}
                        onClick={() => {
                          setNickDraft(props.displayName)
                          setEditingNick(true)
                        }}
                      >
                        <Pencil size={12} aria-hidden='true' />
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
            <div className='profile-balance-row'>
              <span>{t('workspace.profile.balanceLabel')}</span>
              <strong className='profile-balance-val'>
                ⚡{' '}
                {props.prefs.privacy_mode
                  ? '🔒••••'
                  : formatQuotaWithCurrency(props.userQuota, { locale })}
              </strong>
            </div>

            {/* 7-Language Switcher in Profile Center */}
            <label className='profile-balance-row cursor-pointer'>
              <span>{t('workspace.locale.label')}</span>
              <select
                aria-label={t('workspace.locale.label')}
                value={currentUiLang}
                onChange={(e) => {
                  const hit = WORKSPACE_LOCALE_ITEMS.find(
                    (item) => item.uiCode === e.target.value
                  )
                  if (hit) props.onChangeLocale(hit.stored, hit.uiCode)
                }}
                className='ws-param-select'
              >
                {WORKSPACE_LOCALE_ITEMS.map((item) => (
                  <option key={item.stored} value={item.uiCode}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            {/* Low-Balance Alert Switch */}
            <div className='profile-alert-row'>
              <Switch
                checked={props.prefs.low_balance_alert}
                onCheckedChange={(checked) =>
                  props.onUpdatePrefs({ low_balance_alert: Boolean(checked) })
                }
                aria-label={t('workspace.profile.lowBalanceAlert')}
              />
              <div>
                <div className='profile-alert-title'>
                  {t('workspace.profile.lowBalanceAlert')}
                </div>
                <div className='profile-alert-desc'>
                  {t('workspace.profile.lowBalanceAlertDesc')}
                </div>
              </div>
            </div>
          </div>

          <div className='profile-card'>
            <div className='profile-other-grid'>
              <button
                type='button'
                className='profile-other-item'
                onClick={() => setLogsOpen(true)}
              >
                <span className='profile-other-icon is-blue'>
                  <ReceiptText size={15} aria-hidden='true' />
                </span>
                <span>
                  <strong>{t('workspace.profile.consumptionDetailsBtn')}</strong>
                  <small>{t('workspace.profile.consumptionDetailsDesc')}</small>
                </span>
              </button>

              <Link to='/user-agreement' className='profile-other-item'>
                <span className='profile-other-icon is-indigo'>
                  <FileText size={15} aria-hidden='true' />
                </span>
                <span>
                  <strong>{t('workspace.profile.termsLink')}</strong>
                </span>
              </Link>

              <Link to='/privacy-policy' className='profile-other-item'>
                <span className='profile-other-icon is-pink'>
                  <Shield size={15} aria-hidden='true' />
                </span>
                <span>
                  <strong>{t('workspace.profile.privacyPolicyLink')}</strong>
                </span>
              </Link>
            </div>
          </div>
        </aside>
      </div>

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

      <PrototypeDialog
        open={logsOpen}
        onOpenChange={setLogsOpen}
        title={t('workspace.profile.consumptionDetailsBtn')}
        description={t('workspace.profile.consumptionDetailsDesc')}
        contentClassName='sm:max-w-2xl'
      >
        {(logsQuery.data?.items ?? []).length === 0 ? (
          <div className='site-msg-empty'>
            {t('workspace.profile.emptyLogs')}
          </div>
        ) : (
          <div className='site-msg-list max-h-80 overflow-y-auto'>
            {(logsQuery.data?.items ?? []).map((log) => (
              <div key={log.id} className='site-msg-card'>
                <div className='site-msg-card-head'>
                  <div className='site-msg-card-title-col'>
                    <div className='site-msg-card-title'>
                      {log.model_name || '-'}
                    </div>
                    <div className='site-msg-card-time'>
                      {formatTimestampToDate(log.created_at)} ·{' '}
                      {log.prompt_tokens} / {log.completion_tokens} tokens
                    </div>
                  </div>
                  <span className='site-msg-tag'>
                    {props.prefs.privacy_mode
                      ? '🔒••••'
                      : formatLogQuota(log.quota)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </PrototypeDialog>
    </div>
  )
}
