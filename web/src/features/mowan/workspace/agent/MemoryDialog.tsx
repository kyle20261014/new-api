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
import {
  AlertTriangle,
  ArrowLeft,
  Brain,
  ChevronRight,
  ImagePlus,
  MessageCircleQuestion,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { uploadWorkspaceAsset } from '../assets/api'
import { PrototypeDialog } from '../components/shared'
import {
  createUserMemory,
  deleteUserMemory,
  dispatchOpenAdvancedSettings,
  dispatchOpenConversation,
  listMemoryTidyLogs,
  listUserMemories,
  rollbackMemoryTidy,
  runMemoryTidy,
  startMemoryInterview,
  updateUserMemory,
} from './api'
import type { MemoryTidyLogItem, UserMemoryItem } from './types'

export interface MemoryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeModelName?: string
}

function formatTimestamp(ts: number, locale: string): string {
  if (!ts) return ''
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts * 1000))
  } catch {
    return ''
  }
}

function tidyStatusVariant(
  status: MemoryTidyLogItem['status']
): 'default' | 'destructive' | 'secondary' {
  if (status === 'succeeded') return 'default'
  if (status === 'failed') return 'destructive'
  return 'secondary'
}

/**
 * Prototype-exact Long-Term Memory Dialog (`.memory-dialog` / `.memory-panel` /
 * `.memory-tidy-entry` / `.memory-gradient-button`) wired to real memory APIs (A18).
 */
export function MemoryDialog(props: MemoryDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language) ?? 'en'

  const [activeTab, setActiveTab] = useState<'memories' | 'tidy'>('memories')
  const [memories, setMemories] = useState<UserMemoryItem[]>([])
  const [tidyLogs, setTidyLogs] = useState<MemoryTidyLogItem[]>([])
  const [memoryEnabled, setMemoryEnabled] = useState(true)
  const [loading, setLoading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')

  const [creating, setCreating] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [newContent, setNewContent] = useState('')
  const [newImageAssetId, setNewImageAssetId] = useState('')
  const [newImageUrl, setNewImageUrl] = useState('')
  const [uploadingImg, setUploadingImg] = useState(false)
  const createFileRef = useRef<HTMLInputElement>(null)

  const [editingId, setEditingId] = useState<string | null>(null)
  const [editCategory, setEditCategory] = useState('')
  const [editContent, setEditContent] = useState('')
  const [editImageAssetId, setEditImageAssetId] = useState('')
  const [editImageUrl, setEditImageUrl] = useState('')
  const [uploadingEditImg, setUploadingEditImg] = useState(false)
  const editFileRef = useRef<HTMLInputElement>(null)

  const [interviewConfirmOpen, setInterviewConfirmOpen] = useState(false)
  const [startingInterview, setStartingInterview] = useState(false)
  const [runningTidy, setRunningTidy] = useState(false)
  const [rollbackTarget, setRollbackTarget] =
    useState<MemoryTidyLogItem | null>(null)
  const [rollingBackId, setRollingBackId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<UserMemoryItem | null>(null)

  const loadMemories = useCallback(async () => {
    setLoading(true)
    try {
      const res = await listUserMemories()
      setMemories(res.items ?? [])
      setMemoryEnabled(res.long_term_memory_enabled)
    } catch (err) {
      handleServerError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  const loadTidyLogs = useCallback(async () => {
    try {
      const logs = await listMemoryTidyLogs()
      setTidyLogs(logs)
    } catch (err) {
      handleServerError(err)
    }
  }, [])

  useEffect(() => {
    if (!props.open) {
      setActiveTab('memories')
      setCreating(false)
      setNewCategory('')
      setNewContent('')
      setNewImageAssetId('')
      setNewImageUrl('')
      setEditingId(null)
      setEditCategory('')
      setEditContent('')
      setEditImageAssetId('')
      setEditImageUrl('')
      setSearchQuery('')
      setCategoryFilter('all')
      setInterviewConfirmOpen(false)
      setRollbackTarget(null)
      setDeleteTarget(null)
      return
    }
    void loadMemories()
    void loadTidyLogs()
  }, [props.open, loadMemories, loadTidyLogs])

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const m of memories) {
      if (m.category) set.add(m.category)
    }
    return [...set].sort()
  }, [memories])

  const filteredMemories = useMemo(() => {
    const kw = searchQuery.trim().toLowerCase()
    return memories.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) {
        return false
      }
      if (!kw) return true
      return (
        m.content.toLowerCase().includes(kw) ||
        m.category.toLowerCase().includes(kw)
      )
    })
  }, [memories, categoryFilter, searchQuery])

  const handleUploadImage = async (file: File) => {
    setUploadingImg(true)
    try {
      const asset = await uploadWorkspaceAsset(file)
      setNewImageAssetId(asset.id)
      setNewImageUrl(asset.url)
    } catch (err) {
      handleServerError(err)
    } finally {
      setUploadingImg(false)
    }
  }

  const handleCreate = async () => {
    const content = newContent.trim()
    if (!content) return
    try {
      const created = await createUserMemory({
        category: newCategory.trim() || 'general',
        content,
        image_asset_id: newImageAssetId || undefined,
        image_url: newImageUrl || undefined,
      })
      setMemories((prev) => [created, ...prev])
      setCreating(false)
      setNewCategory('')
      setNewContent('')
      setNewImageAssetId('')
      setNewImageUrl('')
      toast.success(t('workspace.memory.createdToast'))
    } catch (err) {
      handleServerError(err)
    }
  }

  const handleUploadEditImage = async (file: File) => {
    setUploadingEditImg(true)
    try {
      const asset = await uploadWorkspaceAsset(file)
      setEditImageAssetId(asset.id)
      setEditImageUrl(asset.url)
    } catch (err) {
      handleServerError(err)
    } finally {
      setUploadingEditImg(false)
    }
  }

  const handleSaveEdit = async (id: string) => {
    const content = editContent.trim()
    if (!content) return
    try {
      const updated = await updateUserMemory(id, {
        category: editCategory.trim() || 'general',
        content,
        image_asset_id: editImageAssetId,
        image_url: editImageUrl,
      })
      setMemories((prev) => prev.map((m) => (m.id === id ? updated : m)))
      setEditingId(null)
      setEditImageAssetId('')
      setEditImageUrl('')
      toast.success(t('workspace.memory.updatedToast'))
    } catch (err) {
      handleServerError(err)
    }
  }

  const handleDelete = async (target: UserMemoryItem) => {
    try {
      await deleteUserMemory(target.id)
      setMemories((prev) => prev.filter((m) => m.id !== target.id))
      setDeleteTarget(null)
      toast.success(t('workspace.memory.deletedToast'))
    } catch (err) {
      handleServerError(err)
    }
  }

  const handleConfirmInterview = async () => {
    setStartingInterview(true)
    try {
      const res = await startMemoryInterview(props.activeModelName)
      setInterviewConfirmOpen(false)
      props.onOpenChange(false)
      dispatchOpenConversation(res.conversation.id)
      toast.success(t('workspace.memory.interviewStartedToast'))
    } catch (err) {
      handleServerError(err)
    } finally {
      setStartingInterview(false)
    }
  }

  const handleRunTidy = async () => {
    if (runningTidy) return
    setRunningTidy(true)
    try {
      const entry = await runMemoryTidy()
      if (entry.status === 'failed') {
        toast.error(
          entry.error_message?.trim() || t('workspace.memory.tidyFailedToast')
        )
      } else if (entry.status === 'succeeded') {
        toast.success(
          t('workspace.memory.tidySucceededToast', {
            before: formatNumber(entry.before_count, locale),
            after: formatNumber(entry.after_count, locale),
          })
        )
      } else {
        toast.success(t('workspace.memory.tidyNoChangeToast'))
      }
      await Promise.all([loadMemories(), loadTidyLogs()])
    } catch (err) {
      handleServerError(err)
    } finally {
      setRunningTidy(false)
    }
  }

  const handleConfirmRollback = async () => {
    if (!rollbackTarget) return
    setRollingBackId(rollbackTarget.id)
    try {
      const res = await rollbackMemoryTidy(rollbackTarget.id)
      toast.success(
        t('workspace.memory.rollbackSuccessToast', {
          count: formatNumber(res.restored_count, locale),
        })
      )
      setRollbackTarget(null)
      await Promise.all([loadMemories(), loadTidyLogs()])
    } catch (err) {
      handleServerError(err)
    } finally {
      setRollingBackId(null)
    }
  }

  return (
    <>
      <PrototypeDialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        closeOnOutsideClick={false}
        title={t('workspace.memory.dialogTitle')}
        description={t('workspace.memory.dialogDesc')}
        headerIcon={
          <span className='memory-head-icon'>
            <Brain size={17} aria-hidden='true' />
          </span>
        }
        headingClassName='memory-head-copy'
        headerActions={
          activeTab === 'tidy' ? (
            <button
              type='button'
              className='memory-add'
              data-testid='memory-tab-list'
              onClick={() => setActiveTab('memories')}
            >
              <ArrowLeft size={12} aria-hidden='true' />{' '}
              {t('workspace.memory.backToMemoriesBtn')}
            </button>
          ) : (
            <button
              type='button'
              className='memory-add'
              data-testid='memory-add-btn'
              onClick={() => {
                setCreating((v) => !v)
                setActiveTab('memories')
              }}
            >
              <Plus size={12} aria-hidden='true' />{' '}
              {t('workspace.memory.addBtn')}
            </button>
          )
        }
        titleClassName='memory-head-slot'
        headerClassName='memory-head-wrap'
        contentClassName='memory-dialog sm:max-w-[520px]'
        bodyClassName='memory-body'
      >
        {/* Top notice banner when Long-Term Memory switch is OFF */}
        {!memoryEnabled ? (
          <div
            data-testid='memory-disabled-banner'
            role='status'
            className='mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300'
          >
            <span className='inline-flex items-center gap-1.5'>
              <AlertTriangle size={14} aria-hidden='true' />
              <span>{t('workspace.memory.disabledBanner')}</span>
            </span>
            <button
              type='button'
              className='secondary-button !px-2.5 !py-1 !text-[11px]'
              onClick={() => {
                props.onOpenChange(false)
                dispatchOpenAdvancedSettings({
                  scrollToRow: 'long_term_memory',
                })
              }}
            >
              {t('workspace.memory.openAdvancedSettingsBtn')}
            </button>
          </div>
        ) : null}

        {/* Prototype Tidy Records Entry Bar (shown only on Memories list view) */}
        {activeTab === 'memories' ? (
          <button
            type='button'
            data-testid='memory-tab-tidy'
            className='memory-tidy-entry'
            onClick={() => setActiveTab('tidy')}
          >
            <Moon size={14} className='memory-tidy-icon' aria-hidden='true' />
            <strong>{t('workspace.memory.tabTidyLogs')}</strong>
            <span>
              {`${formatNumber(tidyLogs.length, locale)} · ${t('workspace.memory.tidyEntrySubtitle')}`}
            </span>
            <ChevronRight
              size={14}
              className='memory-tidy-chevron'
              aria-hidden='true'
            />
          </button>
        ) : null}

        {/* Tab 2: Memory Tidy Logs & Incremental Rollback */}
        {activeTab === 'tidy' ? (
          <div className='memory-tidy-view'>
            <div className='memory-tidy-copy'>
              <strong>{t('workspace.memory.tabTidyLogs')}</strong>
              <p>{t('workspace.memory.tidyRulesDesc')}</p>
            </div>
            <div className='flex items-center gap-2'>
              <button
                type='button'
                data-testid='memory-tidy-now-btn'
                className='memory-gradient-button'
                disabled={runningTidy}
                onClick={() => void handleRunTidy()}
              >
                <Sparkles size={13} aria-hidden='true' />
                <span>{t('workspace.memory.tidyNowBtn')}</span>
              </button>
            </div>

            <div className='memory-records'>
              {tidyLogs.length === 0 ? (
                <p className='memory-empty-note'>
                  {t('workspace.memory.tidyLogsEmpty')}
                </p>
              ) : (
                tidyLogs.map((log) => (
                  <div
                    className='memory-record'
                    key={log.id}
                    data-testid={`memory-tidy-log-${log.id}`}
                  >
                    <div className='min-w-0 flex-1 space-y-1'>
                      <div className='flex flex-wrap items-center gap-1.5'>
                        <Badge
                          variant={tidyStatusVariant(log.status)}
                          className='px-1.5 py-0 text-[10px]'
                        >
                          {t(`workspace.memory.tidyStatus.${log.status}`)}
                        </Badge>
                        <span className='memory-record-meta'>
                          {formatTimestamp(log.created_at, locale)} ·{' '}
                          {t(`workspace.memory.tidyTrigger.${log.trigger}`)}
                        </span>
                      </div>
                      <div className='memory-record-summary'>{log.summary}</div>
                      {log.error_message ? (
                        <p
                          data-testid={`memory-tidy-error-${log.id}`}
                          className='text-destructive text-xs break-words'
                        >
                          {log.error_message}
                        </p>
                      ) : null}
                      <span className='memory-record-meta'>
                        {t('workspace.memory.tidyCountDelta', {
                          before: formatNumber(log.before_count, locale),
                          after: formatNumber(log.after_count, locale),
                        })}
                      </span>
                    </div>
                    {log.status === 'succeeded' ? (
                      <button
                        type='button'
                        className='text-button shrink-0'
                        data-testid={`memory-rollback-btn-${log.id}`}
                        disabled={rollingBackId === log.id}
                        onClick={() => setRollbackTarget(log)}
                      >
                        <RotateCcw size={11} aria-hidden='true' />{' '}
                        {t('workspace.memory.rollbackBtn')}
                      </button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Inline Create Form */}
            {creating ? (
              <div className='memory-form' data-testid='memory-create-form'>
                <input
                  className='form-input'
                  data-testid='memory-create-category'
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder={t('workspace.memory.categoryPlaceholder')}
                  aria-label={t('workspace.memory.categoryPlaceholder')}
                />
                <textarea
                  className='form-textarea'
                  data-testid='memory-create-content'
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder={t('workspace.memory.contentPlaceholder')}
                  aria-label={t('workspace.memory.contentPlaceholder')}
                />
                <div className='memory-form-actions'>
                  <label className='memory-image-button'>
                    <ImagePlus size={12} aria-hidden='true' />{' '}
                    {t('workspace.memory.attachImageBtn')}
                    <input
                      ref={createFileRef}
                      type='file'
                      accept='image/*'
                      hidden
                      disabled={uploadingImg}
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) void handleUploadImage(f)
                        e.target.value = ''
                      }}
                    />
                  </label>
                  <button
                    type='button'
                    className='memory-gradient-button'
                    data-testid='memory-create-submit'
                    disabled={!newContent.trim()}
                    onClick={() => void handleCreate()}
                  >
                    {t('workspace.memory.saveEntryBtn')}
                  </button>
                  <button
                    type='button'
                    className='secondary-button'
                    onClick={() => {
                      setCreating(false)
                      setNewImageAssetId('')
                      setNewImageUrl('')
                    }}
                  >
                    {t('workspace.common.cancel')}
                  </button>
                </div>
                {newImageUrl ? (
                  <div className='flex items-center gap-2'>
                    <img
                      src={newImageUrl}
                      alt=''
                      className='memory-form-image'
                    />
                    <button
                      type='button'
                      className='icon-button'
                      aria-label={t('workspace.memory.removeImageAria')}
                      onClick={() => {
                        setNewImageAssetId('')
                        setNewImageUrl('')
                      }}
                    >
                      <X size={12} aria-hidden='true' />
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Search & Category Filter Row when memories exist */}
            {memories.length > 0 ? (
              <div className='mb-2.5 space-y-2'>
                <div className='flex items-center gap-2'>
                  <label className='model-search flex-1'>
                    <Search size={13} aria-hidden='true' />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t('workspace.memory.searchPlaceholder')}
                      aria-label={t('workspace.memory.searchPlaceholder')}
                    />
                  </label>
                  <button
                    type='button'
                    data-testid='memory-interview-btn'
                    className='memory-gradient-button shrink-0 !px-3 !py-1.5 !text-xs'
                    onClick={() => setInterviewConfirmOpen(true)}
                  >
                    <MessageCircleQuestion size={13} aria-hidden='true' />
                    <span>{t('workspace.memory.interviewBtn')}</span>
                  </button>
                </div>

                {categories.length > 0 ? (
                  <div className='flex flex-wrap gap-1.5'>
                    <button
                      type='button'
                      onClick={() => setCategoryFilter('all')}
                      className={`jngc-cat ${categoryFilter === 'all' ? 'active' : ''}`}
                    >
                      {t('workspace.memory.categoryAll')}
                    </button>
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type='button'
                        onClick={() => setCategoryFilter(cat)}
                        className={`jngc-cat ${categoryFilter === cat ? 'active' : ''}`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Prototype Radial-Violet Memory Panel */}
            <div
              className='memory-panel'
              data-empty={filteredMemories.length === 0}
            >
              {(() => {
                if (loading && memories.length === 0) {
                  return (
                    <div className='memory-empty'>
                      <p>{t('workspace.memory.loading')}</p>
                    </div>
                  )
                }
                if (filteredMemories.length === 0) {
                  const isTrulyEmpty = memories.length === 0
                  return (
                    <div className='memory-empty'>
                      <span className='memory-empty-icon'>
                        <Sparkles size={19} aria-hidden='true' />
                      </span>
                      <strong>
                        {isTrulyEmpty
                          ? t('workspace.memory.emptyTitle')
                          : t('workspace.memory.noMatchTitle')}
                      </strong>
                      <p>
                        {isTrulyEmpty
                          ? t('workspace.memory.emptyDesc')
                          : t('workspace.memory.noMatchDesc')}
                      </p>
                      {isTrulyEmpty ? (
                        <button
                          type='button'
                          data-testid='memory-interview-btn'
                          className='memory-gradient-button memory-interview-cta'
                          onClick={() => setInterviewConfirmOpen(true)}
                        >
                          <MessageCircleQuestion size={13} aria-hidden='true' />
                          <span>{t('workspace.memory.interviewBtn')}</span>
                        </button>
                      ) : null}
                    </div>
                  )
                }
                return (
                  <div className='memory-cards'>
                    {filteredMemories.map((item) => {
                      const isProtected =
                        item.source === 'manual' || item.user_edited
                      const isEditing = editingId === item.id
                      return (
                        <div
                          className='memory-card'
                          key={item.id}
                          data-testid={`memory-item-${item.id}`}
                        >
                          <div className='flex flex-wrap items-center gap-1.5'>
                            <span className='memory-category'>
                              {item.category}
                            </span>
                            <Badge
                              variant='secondary'
                              className='h-4 px-1.5 py-0 text-[10px] font-medium'
                            >
                              {t(`workspace.memory.source.${item.source}`)}
                            </Badge>
                            {isProtected ? (
                              <span
                                data-testid={`memory-protected-${item.id}`}
                                className='gjsz-fee-tag tag-free inline-flex items-center gap-0.5'
                              >
                                <ShieldCheck size={10} aria-hidden='true' />
                                <span>
                                  {t('workspace.memory.protectedBadge')}
                                </span>
                              </span>
                            ) : null}
                          </div>

                          {isEditing ? (
                            <div className='memory-edit'>
                              <input
                                className='form-input'
                                value={editCategory}
                                onChange={(e) =>
                                  setEditCategory(e.target.value)
                                }
                              />
                              <textarea
                                className='form-textarea'
                                value={editContent}
                                onChange={(e) => setEditContent(e.target.value)}
                              />
                              <div className='memory-form-actions'>
                                <label className='memory-image-button'>
                                  <ImagePlus size={12} aria-hidden='true' />{' '}
                                  {t('workspace.memory.attachImageBtn')}
                                  <input
                                    ref={editFileRef}
                                    data-testid={`memory-edit-image-input-${item.id}`}
                                    type='file'
                                    accept='image/*'
                                    hidden
                                    disabled={uploadingEditImg}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0]
                                      if (f) void handleUploadEditImage(f)
                                      e.target.value = ''
                                    }}
                                  />
                                </label>
                                <button
                                  type='button'
                                  className='memory-gradient-button'
                                  disabled={
                                    uploadingEditImg || !editContent.trim()
                                  }
                                  onClick={() => void handleSaveEdit(item.id)}
                                >
                                  {t('workspace.memory.saveEntryBtn')}
                                </button>
                                <button
                                  type='button'
                                  className='secondary-button'
                                  onClick={() => {
                                    setEditingId(null)
                                    setEditImageAssetId('')
                                    setEditImageUrl('')
                                  }}
                                >
                                  {t('workspace.common.cancel')}
                                </button>
                              </div>
                              {editImageUrl ? (
                                <div className='flex items-center gap-2'>
                                  <img
                                    src={editImageUrl}
                                    alt=''
                                    className='memory-form-image'
                                  />
                                  <button
                                    type='button'
                                    className='icon-button'
                                    data-testid={`memory-edit-remove-image-${item.id}`}
                                    aria-label={t(
                                      'workspace.memory.removeImageAria'
                                    )}
                                    onClick={() => {
                                      setEditImageAssetId('')
                                      setEditImageUrl('')
                                    }}
                                  >
                                    <X size={12} aria-hidden='true' />
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <>
                              <div className='memory-content whitespace-pre-wrap'>
                                {item.content}
                              </div>
                              {item.image_url ? (
                                <img
                                  src={item.image_url}
                                  alt=''
                                  className='memory-card-image'
                                />
                              ) : null}
                              <div className='memory-actions'>
                                <span className='memory-record-meta mr-auto'>
                                  {formatTimestamp(item.updated_at, locale)}
                                </span>
                                <button
                                  type='button'
                                  className='text-button'
                                  aria-label={t('workspace.memory.editAria')}
                                  onClick={() => {
                                    setEditingId(item.id)
                                    setEditCategory(item.category)
                                    setEditContent(item.content)
                                    setEditImageAssetId(
                                      item.image_asset_id ?? ''
                                    )
                                    setEditImageUrl(item.image_url ?? '')
                                  }}
                                >
                                  <Pencil size={10} aria-hidden='true' />
                                </button>
                                <button
                                  type='button'
                                  className='text-button'
                                  aria-label={t('workspace.memory.deleteAria')}
                                  onClick={() => setDeleteTarget(item)}
                                >
                                  <Trash2 size={10} aria-hidden='true' />
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )
              })()}
            </div>
          </>
        )}
      </PrototypeDialog>

      {/* Guided Conversational Interview Confirmation Modal (A18) */}
      <ConfirmDialog
        open={interviewConfirmOpen}
        onOpenChange={setInterviewConfirmOpen}
        className='ws-nested-dialog'
        title={t('workspace.memory.interviewConfirmTitle')}
        desc={
          <div
            data-testid='memory-interview-confirm-desc'
            className='space-y-2 text-xs leading-relaxed'
          >
            <p>{t('workspace.memory.interviewConfirmLine1')}</p>
            <p>{t('workspace.memory.interviewConfirmLine2')}</p>
            <p>{t('workspace.memory.interviewConfirmLine3')}</p>
          </div>
        }
        cancelBtnText={t('workspace.common.cancel')}
        confirmText={t('workspace.memory.interviewStartConfirmBtn')}
        isLoading={startingInterview}
        handleConfirm={() => void handleConfirmInterview()}
      />

      {/* Incremental Rollback Confirmation Modal */}
      <ConfirmDialog
        open={rollbackTarget !== null}
        onOpenChange={(next) => {
          if (!next) setRollbackTarget(null)
        }}
        className='ws-nested-dialog'
        title={t('workspace.memory.rollbackConfirmTitle')}
        desc={t('workspace.memory.rollbackConfirmDesc')}
        cancelBtnText={t('workspace.common.cancel')}
        confirmText={t('workspace.memory.rollbackConfirmOk')}
        isLoading={rollingBackId !== null}
        handleConfirm={() => void handleConfirmRollback()}
      />

      {/* Delete Single Memory Confirmation */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(next) => {
          if (!next) setDeleteTarget(null)
        }}
        className='ws-nested-dialog'
        destructive
        title={t('workspace.memory.deleteConfirmTitle')}
        desc={t('workspace.memory.deleteConfirmDesc')}
        handleConfirm={() => {
          if (deleteTarget) void handleDelete(deleteTarget)
        }}
      />
    </>
  )
}
