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
  ArrowLeft,
  Calendar,
  Check,
  CheckSquare,
  Download,
  ExternalLink,
  FileText,
  Layers,
  Pencil,
  ReceiptText,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { LoadingState } from '@/components/loading-state'
import { RichContent } from '@/components/rich-content'
import { Switch } from '@/components/ui/switch'
import { getPrivacyPolicy, getUserAgreement } from '@/features/legal/api'
import { normalizeInterfaceLanguage, toIntlLocale } from '@/i18n/languages'
import { isHttpUrl, isLikelyHtml } from '@/lib/content-format'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import {
  batchDeleteWorkspaceWorks,
  getSelfUsageLogs,
  getWorkspaceWorks,
  updateSelfDisplayName,
} from '../api'
import {
  WORKSPACE_CATEGORY_BADGE_KEYS,
  WORKSPACE_LOCALE_ITEMS,
} from '../constants'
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

type ProfileWorkKindFilter = WorkKindFilter | 'inspiration'

const WORK_KIND_TABS: ReadonlyArray<{
  id: ProfileWorkKindFilter
  labelKey: string
}> = [
  { id: 'all', labelKey: 'workspace.catalog.tabAll' },
  { id: 'video', labelKey: 'workspace.catalog.tabVideo' },
  { id: 'image', labelKey: 'workspace.catalog.tabImage' },
  { id: 'audio', labelKey: 'workspace.catalog.tabAudio' },
  { id: 'inspiration', labelKey: 'workspace.profile.tabInspiration' },
]

const WORK_RANGE_TABS: ReadonlyArray<{
  id: WorkRangeFilter
  labelKey: string
}> = [
  { id: 'all', labelKey: 'workspace.profile.rangeAll' },
  { id: '7d', labelKey: 'workspace.profile.range7d' },
  { id: '30d', labelKey: 'workspace.profile.range30d' },
]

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

function resolveWorkKindBadgeKey(kind: string): string {
  if (kind === 'image') return WORKSPACE_CATEGORY_BADGE_KEYS.image
  if (kind === 'video') return WORKSPACE_CATEGORY_BADGE_KEYS.video
  if (kind === 'audio') return WORKSPACE_CATEGORY_BADGE_KEYS.audio
  if (kind === 'inspiration') return 'workspace.profile.tabInspiration'
  return 'workspace.catalog.tabAll'
}

function ProfileWorkThumb(props: {
  work: WorkspaceWorkItem
  audioLabel: string
}) {
  const work = props.work
  if (work.kind === 'video' && work.url) {
    return <video src={work.url} muted preload='metadata' />
  }
  if (work.kind === 'audio') {
    return (
      <div className='wode-work-audio-thumb'>
        <Sparkles size={22} aria-hidden='true' />
        <span>{props.audioLabel}</span>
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
 * Strictly preserves NO recharge button, real API works/logs/nickname/locale/low-balance settings,
 * and in-workspace legal document dialogs.
 */
export function ProfileCenterView(props: ProfileCenterViewProps) {
  const { t, i18n } = useTranslation()
  const rawLang = i18n.resolvedLanguage || i18n.language
  const locale = toIntlLocale(rawLang)
  const currentUiLang = normalizeInterfaceLanguage(rawLang)
  const queryClient = useQueryClient()

  const [kindFilter, setKindFilter] = useState<ProfileWorkKindFilter>('all')
  const [rangeFilter, setRangeFilter] = useState<WorkRangeFilter>('all')
  const [dateMenuOpen, setDateMenuOpen] = useState(false)
  const [batchMode, setBatchMode] = useState(false)
  const [selectedKeys, setSelectedKeys] = useState<string[]>([])
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  const [editingNick, setEditingNick] = useState(false)
  const [nickDraft, setNickDraft] = useState(props.displayName)
  const [logsOpen, setLogsOpen] = useState(false)
  const [legalDialog, setLegalDialog] = useState<'terms' | 'privacy' | null>(
    null
  )

  const dateWrapRef = useRef<HTMLDivElement>(null)
  const dateBtnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!dateMenuOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (!dateWrapRef.current?.contains(event.target as Node)) {
        setDateMenuOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDateMenuOpen(false)
        dateBtnRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [dateMenuOpen])

  const apiKindFilter: WorkKindFilter =
    kindFilter === 'inspiration' ? 'all' : kindFilter

  const worksQuery = useQuery({
    queryKey: ['workspace', 'works', apiKindFilter, rangeFilter],
    queryFn: ({ signal }) =>
      getWorkspaceWorks({ kind: apiKindFilter, range: rangeFilter }, signal),
  })

  const logsQuery = useQuery({
    queryKey: ['workspace', 'self-logs'],
    queryFn: ({ signal }) => getSelfUsageLogs(1, 30, signal),
    enabled: logsOpen,
  })

  const legalQuery = useQuery({
    queryKey: [
      'workspace',
      'legal-doc',
      legalDialog === 'privacy' ? 'privacy-policy' : 'user-agreement',
    ],
    queryFn: () =>
      legalDialog === 'privacy' ? getPrivacyPolicy() : getUserAgreement(),
    enabled: legalDialog !== null,
    staleTime: 10 * 60 * 1000,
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

  const works = useMemo(() => {
    const raw = worksQuery.data ?? []
    if (kindFilter !== 'inspiration') return raw
    return raw.filter(
      (item) =>
        item.source === 'inspiration' || (item.kind as string) === 'inspiration'
    )
  }, [kindFilter, worksQuery.data])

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

  const legalRawContent = legalQuery.data?.data?.trim() ?? ''
  const legalHasContent = Boolean(legalQuery.data?.success && legalRawContent)
  const legalIsUrl = legalHasContent && isHttpUrl(legalRawContent)
  const legalIsHtml = legalHasContent && isLikelyHtml(legalRawContent)

  const renderLegalBody = () => {
    if (legalQuery.isLoading) {
      return (
        <div className='flex justify-center py-8'>
          <LoadingState />
        </div>
      )
    }
    if (!legalHasContent) {
      return (
        <div className='site-msg-empty'>
          {legalQuery.data?.message || t('workspace.profile.legalDocEmpty')}
        </div>
      )
    }
    if (legalIsUrl) {
      return (
        <div className='space-y-3 py-2 text-xs'>
          <p className='text-muted-foreground'>
            {t('workspace.profile.legalExternalHint')}
          </p>
          <a
            href={legalRawContent}
            target='_blank'
            rel='noopener noreferrer'
            className='primary-button inline-flex items-center gap-1.5'
          >
            <span>{t('workspace.profile.legalOpenExternalBtn')}</span>
            <ExternalLink size={12} aria-hidden='true' />
          </a>
        </div>
      )
    }
    if (legalIsHtml) {
      return (
        <RichContent
          mode='html'
          htmlVariant='isolated'
          content={legalRawContent}
        />
      )
    }
    return (
      <RichContent
        mode='markdown'
        content={legalRawContent}
        className='prose-neutral dark:prose-invert max-w-none text-xs leading-relaxed'
      />
    )
  }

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
              <div className='wode-filter-tabs' role='tablist'>
                {WORK_KIND_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type='button'
                    role='tab'
                    aria-selected={kindFilter === tab.id}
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
              <div ref={dateWrapRef} className='wode-date-wrap'>
                <button
                  ref={dateBtnRef}
                  type='button'
                  className='wode-date-btn'
                  aria-haspopup='menu'
                  aria-expanded={dateMenuOpen}
                  onClick={() => setDateMenuOpen((v) => !v)}
                >
                  <Calendar size={13} aria-hidden='true' />
                  <span>{t(activeRangeTab.labelKey)}</span>
                </button>
                {dateMenuOpen ? (
                  <div className='wode-date-menu' role='menu'>
                    {WORK_RANGE_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type='button'
                        role='menuitemradio'
                        aria-checked={rangeFilter === tab.id}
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
              aria-pressed={batchMode}
              onClick={() => {
                setBatchMode((v) => !v)
                setSelectedKeys([])
              }}
            >
              <CheckSquare size={14} aria-hidden='true' />
              <span>
                {batchMode
                  ? t('workspace.profile.exitBatchBtn')
                  : t('workspace.profile.batchManageBtn')}
              </span>
            </button>
          </div>

          {batchMode && selectedKeys.length > 0 ? (
            <div className='wode-batch-bar'>
              <span>
                {t('workspace.profile.selectedCount', {
                  count: formatNumber(selectedKeys.length, locale),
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
                        <ProfileWorkThumb
                          work={work}
                          audioLabel={t(WORKSPACE_CATEGORY_BADGE_KEYS.audio)}
                        />
                        <span className='wode-work-badge'>
                          {t(resolveWorkKindBadgeKey(work.kind))}
                        </span>
                        {batchMode ? (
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
                            {selected ? (
                              <Check size={11} aria-hidden='true' />
                            ) : null}
                          </label>
                        ) : null}
                      </div>
                      <div className='wode-work-meta'>
                        <div className='min-w-0 flex-1'>
                          <span className='wode-work-name' title={work.title}>
                            {work.title}
                          </span>
                          <div className='mowan-workspace-muted text-[10px]'>
                            {formatLocalizedDateTime(work.created_at, locale)}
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
            <h3 className='profile-card-title'>
              {t('workspace.profile.otherFeaturesTitle')}
            </h3>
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

              <button
                type='button'
                className='profile-other-item'
                onClick={() => setLegalDialog('terms')}
              >
                <span className='profile-other-icon is-indigo'>
                  <FileText size={15} aria-hidden='true' />
                </span>
                <span>
                  <strong>{t('workspace.profile.termsLink')}</strong>
                </span>
              </button>

              <button
                type='button'
                className='profile-other-item'
                onClick={() => setLegalDialog('privacy')}
              >
                <span className='profile-other-icon is-pink'>
                  <Shield size={15} aria-hidden='true' />
                </span>
                <span>
                  <strong>{t('workspace.profile.privacyPolicyLink')}</strong>
                </span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title={t('workspace.common.delete')}
        desc={t('workspace.profile.deleteWorksConfirm', {
          count: formatNumber(selectedKeys.length, locale),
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
        contentClassName='topmenu-modal sm:max-w-2xl'
        closeClassName='topmenu-modal-close'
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
                      {formatLocalizedDateTime(log.created_at, locale)} ·{' '}
                      {formatNumber(log.prompt_tokens, locale)} /{' '}
                      {formatNumber(log.completion_tokens, locale)} tokens
                    </div>
                  </div>
                  <span className='site-msg-tag'>
                    {props.prefs.privacy_mode
                      ? '🔒••••'
                      : formatQuotaWithCurrency(log.quota, {
                          locale,
                          digitsLarge: 4,
                          digitsSmall: 6,
                          abbreviate: false,
                        })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </PrototypeDialog>

      <PrototypeDialog
        open={legalDialog !== null}
        onOpenChange={(open) => {
          if (!open) setLegalDialog(null)
        }}
        title={
          legalDialog === 'privacy'
            ? t('workspace.profile.privacyPolicyLink')
            : t('workspace.profile.termsLink')
        }
        contentClassName='topmenu-modal sm:max-w-2xl'
        closeClassName='topmenu-modal-close'
        footer={
          <button
            type='button'
            className='primary-button'
            onClick={() => setLegalDialog(null)}
          >
            {t('workspace.common.gotIt')}
          </button>
        }
      >
        <div className='max-h-[60vh] overflow-y-auto'>{renderLegalBody()}</div>
      </PrototypeDialog>
    </div>
  )
}
