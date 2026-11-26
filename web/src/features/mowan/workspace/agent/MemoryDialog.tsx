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
  Brain,
  History,
  Image as ImageIcon,
  MessageCircleQuestion,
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
import { Dialog } from '@/components/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { uploadWorkspaceAsset } from '../assets/api'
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

/**
 * Long-Term Memory Dialog (A18):
 * - Free category filtering + search + inline Add / Edit / Delete + attached reference image
 * - Top warning banner when `长期记忆` is OFF in Advanced Settings
 * - Guided Conversational Interview (`让 AI 采访我`) with Confirmation Modal explaining
 *   5 dimensions, automatic skipping of already-remembered facts, and normal model billing
 * - `整理记录` tab: manual `立即整理`, status badges, before/after counts, and
 *   strictly incremental `回滚到整理前` rollback preserving post-tidy new memories!
 */
function tidyStatusVariant(
  status: MemoryTidyLogItem['status']
): 'default' | 'destructive' | 'secondary' {
  if (status === 'succeeded') return 'default'
  if (status === 'failed') return 'destructive'
  return 'secondary'
}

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

  // Inline create form
  const [creating, setCreating] = useState(false)
  const [newCategory, setNewCategory] = useState('')
  const [newContent, setNewContent] = useState('')
  const [newImageAssetId, setNewImageAssetId] = useState('')
  const [newImageUrl, setNewImageUrl] = useState('')
  const [uploadingImg, setUploadingImg] = useState(false)
  const createFileRef = useRef<HTMLInputElement>(null)

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editCategory, setEditCategory] = useState('')
  const [editContent, setEditContent] = useState('')

  // Modals & action loading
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
    if (!props.open) return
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

  const handleSaveEdit = async (id: string) => {
    const content = editContent.trim()
    if (!content) return
    try {
      const updated = await updateUserMemory(id, {
        category: editCategory.trim() || 'general',
        content,
      })
      setMemories((prev) => prev.map((m) => (m.id === id ? updated : m)))
      setEditingId(null)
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
      toast.success(
        entry.status === 'succeeded'
          ? t('workspace.memory.tidySucceededToast', {
              before: formatNumber(entry.before_count, locale),
              after: formatNumber(entry.after_count, locale),
            })
          : t('workspace.memory.tidyNoChangeToast')
      )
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
      <Dialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title={
          <div className='flex flex-wrap items-center justify-between gap-2 pr-6'>
            <span className='inline-flex items-center gap-2'>
              <Brain className='size-4 text-purple-500' aria-hidden='true' />
              <span>{t('workspace.memory.dialogTitle')}</span>
              <Badge variant='secondary' className='text-[10px]'>
                {formatNumber(memories.length, locale)}
              </Badge>
            </span>
            <Button
              type='button'
              size='sm'
              variant='outline'
              data-testid='memory-interview-btn'
              onClick={() => setInterviewConfirmOpen(true)}
              className='h-7 gap-1.5 rounded-full px-3 text-xs'
            >
              <MessageCircleQuestion
                className='size-3.5 text-purple-500'
                aria-hidden='true'
              />
              <span>{t('workspace.memory.interviewBtn')}</span>
            </Button>
          </div>
        }
        description={t('workspace.memory.dialogDesc')}
        contentClassName='sm:max-w-3xl'
        contentHeight='68vh'
      >
        <div className='space-y-4 text-xs'>
          {/* Top notice banner when Long-Term Memory switch is OFF in Advanced Settings */}
          {!memoryEnabled ? (
            <div
              data-testid='memory-disabled-banner'
              role='status'
              className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300'
            >
              <span className='inline-flex items-center gap-1.5'>
                <AlertTriangle className='size-4 shrink-0' aria-hidden='true' />
                <span>{t('workspace.memory.disabledBanner')}</span>
              </span>
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() => {
                  props.onOpenChange(false)
                  dispatchOpenAdvancedSettings({
                    scrollToRow: 'long_term_memory',
                  })
                }}
                className='h-7 text-xs'
              >
                {t('workspace.memory.openAdvancedSettingsBtn')}
              </Button>
            </div>
          ) : null}

          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as 'memories' | 'tidy')}
          >
            <TabsList>
              <TabsTrigger value='memories' data-testid='memory-tab-list'>
                <Brain className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.memory.tabList')}</span>
              </TabsTrigger>
              <TabsTrigger value='tidy' data-testid='memory-tab-tidy'>
                <History className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.memory.tabTidyLogs')}</span>
              </TabsTrigger>
            </TabsList>

            {/* Tab 1: Memory Entries CRUD */}
            <TabsContent value='memories' className='mt-3 space-y-3'>
              <div className='flex flex-wrap items-center gap-2'>
                <div className='relative min-w-[180px] flex-1'>
                  <Search
                    className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
                    aria-hidden='true'
                  />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('workspace.memory.searchPlaceholder')}
                    className='h-8 pl-8 text-xs'
                  />
                </div>
                <Button
                  type='button'
                  size='sm'
                  data-testid='memory-add-btn'
                  onClick={() => setCreating((v) => !v)}
                  className='h-8 gap-1 text-xs'
                >
                  <Plus className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.memory.addBtn')}</span>
                </Button>
              </div>

              {/* Free category chips */}
              {categories.length > 0 ? (
                <div className='flex flex-wrap gap-1.5'>
                  <button
                    type='button'
                    onClick={() => setCategoryFilter('all')}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                      categoryFilter === 'all'
                        ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                        : 'border-border text-muted-foreground hover:bg-accent'
                    }`}
                  >
                    {t('workspace.memory.categoryAll')}
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type='button'
                      onClick={() => setCategoryFilter(cat)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                        categoryFilter === cat
                          ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                          : 'border-border text-muted-foreground hover:bg-accent'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              ) : null}

              {/* Inline Add Form */}
              {creating ? (
                <div
                  data-testid='memory-create-form'
                  className='border-border bg-muted/30 space-y-2.5 rounded-xl border p-3'
                >
                  <Input
                    data-testid='memory-create-category'
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    placeholder={t('workspace.memory.categoryPlaceholder')}
                    className='h-8 text-xs'
                  />
                  <Textarea
                    data-testid='memory-create-content'
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    placeholder={t('workspace.memory.contentPlaceholder')}
                    className='min-h-[72px] text-xs'
                  />
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <div className='flex items-center gap-2'>
                      <input
                        ref={createFileRef}
                        type='file'
                        accept='image/*'
                        className='hidden'
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          if (f) void handleUploadImage(f)
                          e.target.value = ''
                        }}
                      />
                      <Button
                        type='button'
                        size='sm'
                        variant='outline'
                        disabled={uploadingImg}
                        onClick={() => createFileRef.current?.click()}
                        className='h-7 gap-1 text-[11px]'
                      >
                        <ImageIcon className='size-3' aria-hidden='true' />
                        <span>{t('workspace.memory.attachImageBtn')}</span>
                      </Button>
                      {newImageUrl ? (
                        <span className='inline-flex items-center gap-1'>
                          <img
                            src={newImageUrl}
                            alt=''
                            className='size-7 rounded object-cover'
                          />
                          <button
                            type='button'
                            onClick={() => {
                              setNewImageAssetId('')
                              setNewImageUrl('')
                            }}
                            aria-label={t('workspace.memory.removeImageAria')}
                            className='text-muted-foreground hover:text-destructive'
                          >
                            <X className='size-3' aria-hidden='true' />
                          </button>
                        </span>
                      ) : null}
                    </div>
                    <div className='flex items-center gap-1.5'>
                      <Button
                        type='button'
                        size='sm'
                        variant='ghost'
                        onClick={() => setCreating(false)}
                      >
                        {t('workspace.common.cancel')}
                      </Button>
                      <Button
                        type='button'
                        size='sm'
                        data-testid='memory-create-submit'
                        disabled={!newContent.trim()}
                        onClick={() => void handleCreate()}
                      >
                        {t('workspace.memory.saveEntryBtn')}
                      </Button>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Memory Items List */}
              {loading && memories.length === 0 && (
                <div className='text-muted-foreground py-8 text-center'>
                  {t('workspace.memory.loading')}
                </div>
              )}
              {(!loading || memories.length > 0) &&
                filteredMemories.length === 0 && (
                  <div className='border-border text-muted-foreground rounded-xl border border-dashed p-8 text-center'>
                    <p>{t('workspace.memory.emptyState')}</p>
                  </div>
                )}
              {filteredMemories.length > 0 && (
                <div className='space-y-2'>
                  {filteredMemories.map((item) => {
                    const isProtected =
                      item.source === 'manual' || item.user_edited
                    const isEditing = editingId === item.id
                    return (
                      <div
                        key={item.id}
                        data-testid={`memory-item-${item.id}`}
                        className='border-border bg-card rounded-xl border p-3'
                      >
                        {isEditing ? (
                          <div className='space-y-2'>
                            <Input
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value)}
                              className='h-8 text-xs'
                            />
                            <Textarea
                              value={editContent}
                              onChange={(e) => setEditContent(e.target.value)}
                              className='min-h-[64px] text-xs'
                            />
                            <div className='flex justify-end gap-1.5'>
                              <Button
                                type='button'
                                size='sm'
                                variant='ghost'
                                onClick={() => setEditingId(null)}
                              >
                                {t('workspace.common.cancel')}
                              </Button>
                              <Button
                                type='button'
                                size='sm'
                                onClick={() => void handleSaveEdit(item.id)}
                              >
                                {t('workspace.memory.saveEntryBtn')}
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className='mb-1.5 flex items-center justify-between gap-2'>
                              <div className='flex flex-wrap items-center gap-1.5'>
                                <Badge
                                  variant='secondary'
                                  className='px-1.5 py-0 text-[10px]'
                                >
                                  {item.category}
                                </Badge>
                                <Badge
                                  variant='outline'
                                  className='px-1.5 py-0 text-[10px]'
                                >
                                  {t(`workspace.memory.source.${item.source}`)}
                                </Badge>
                                {isProtected ? (
                                  <Badge
                                    variant='secondary'
                                    data-testid={`memory-protected-${item.id}`}
                                    className='gap-0.5 bg-emerald-500/15 px-1.5 py-0 text-[10px] text-emerald-700 dark:text-emerald-300'
                                  >
                                    <ShieldCheck
                                      className='size-2.5'
                                      aria-hidden='true'
                                    />
                                    <span>
                                      {t('workspace.memory.protectedBadge')}
                                    </span>
                                  </Badge>
                                ) : null}
                              </div>
                              <div className='flex items-center gap-1'>
                                <Button
                                  type='button'
                                  size='icon'
                                  variant='ghost'
                                  className='size-6'
                                  aria-label={t('workspace.memory.editAria')}
                                  onClick={() => {
                                    setEditingId(item.id)
                                    setEditCategory(item.category)
                                    setEditContent(item.content)
                                  }}
                                >
                                  <Pencil
                                    className='size-3'
                                    aria-hidden='true'
                                  />
                                </Button>
                                <Button
                                  type='button'
                                  size='icon'
                                  variant='ghost'
                                  className='text-muted-foreground hover:text-destructive size-6'
                                  aria-label={t('workspace.memory.deleteAria')}
                                  onClick={() => setDeleteTarget(item)}
                                >
                                  <Trash2
                                    className='size-3'
                                    aria-hidden='true'
                                  />
                                </Button>
                              </div>
                            </div>
                            <p className='text-foreground leading-relaxed whitespace-pre-wrap'>
                              {item.content}
                            </p>
                            {item.image_url ? (
                              <img
                                src={item.image_url}
                                alt=''
                                className='mt-2 max-h-28 rounded-lg object-cover'
                              />
                            ) : null}
                            <div className='text-muted-foreground mt-1.5 text-[10px]'>
                              {formatTimestamp(item.updated_at, locale)}
                            </div>
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </TabsContent>

            {/* Tab 2: Memory Tidy Logs & Incremental Rollback */}
            <TabsContent value='tidy' className='mt-3 space-y-3'>
              <div className='border-border bg-muted/30 flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3'>
                <p className='text-muted-foreground max-w-lg text-xs leading-relaxed'>
                  {t('workspace.memory.tidyRulesDesc')}
                </p>
                <Button
                  type='button'
                  size='sm'
                  data-testid='memory-tidy-now-btn'
                  disabled={runningTidy}
                  onClick={() => void handleRunTidy()}
                  className='gap-1.5 text-xs'
                >
                  <Sparkles className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.memory.tidyNowBtn')}</span>
                </Button>
              </div>

              {tidyLogs.length === 0 ? (
                <div className='border-border text-muted-foreground rounded-xl border border-dashed p-8 text-center'>
                  {t('workspace.memory.tidyLogsEmpty')}
                </div>
              ) : (
                <div className='space-y-2'>
                  {tidyLogs.map((log) => (
                    <div
                      key={log.id}
                      data-testid={`memory-tidy-log-${log.id}`}
                      className='border-border bg-card space-y-2 rounded-xl border p-3'
                    >
                      <div className='flex flex-wrap items-center justify-between gap-2'>
                        <div className='flex flex-wrap items-center gap-1.5'>
                          <Badge
                            variant={tidyStatusVariant(log.status)}
                            className='px-1.5 py-0 text-[10px]'
                          >
                            {t(`workspace.memory.tidyStatus.${log.status}`)}
                          </Badge>
                          <span className='text-muted-foreground text-[11px]'>
                            {formatTimestamp(log.created_at, locale)} ·{' '}
                            {t(`workspace.memory.tidyTrigger.${log.trigger}`)}
                          </span>
                        </div>
                        <span className='text-muted-foreground text-[11px] font-medium'>
                          {t('workspace.memory.tidyCountDelta', {
                            before: formatNumber(log.before_count, locale),
                            after: formatNumber(log.after_count, locale),
                          })}
                        </span>
                      </div>

                      <p className='text-foreground text-xs leading-relaxed'>
                        {log.summary}
                      </p>

                      {log.status === 'succeeded' ? (
                        <div className='flex justify-end'>
                          <Button
                            type='button'
                            size='sm'
                            variant='outline'
                            data-testid={`memory-rollback-btn-${log.id}`}
                            disabled={rollingBackId === log.id}
                            onClick={() => setRollbackTarget(log)}
                            className='h-7 gap-1 text-xs'
                          >
                            <RotateCcw className='size-3' aria-hidden='true' />
                            <span>{t('workspace.memory.rollbackBtn')}</span>
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </Dialog>

      {/* Guided Conversational Interview Confirmation Modal (A18) */}
      <ConfirmDialog
        open={interviewConfirmOpen}
        onOpenChange={setInterviewConfirmOpen}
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
