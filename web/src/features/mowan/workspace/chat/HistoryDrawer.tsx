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
  ArrowRightLeft,
  Check,
  Download,
  GitMerge,
  History,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import type { WorkspaceModelItem } from '../types'
import {
  batchDeleteWorkspaceConversations,
  deleteWorkspaceConversation,
  getConversationExportUrl,
  listWorkspaceConversations,
  mergeWorkspaceConversations,
  transferWorkspaceConversation,
  updateWorkspaceConversation,
} from './api'
import type {
  ConversationExportFormat,
  WorkspaceConversationItem,
} from './types'

export interface HistoryDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeConversationId: string | null
  activeModelName: string
  chatModels: WorkspaceModelItem[]
  onSelectConversation: (conv: WorkspaceConversationItem) => void
  onNewConversation: () => void
  onConversationDeleted: (ids: string[]) => void
}

const EXPORT_FORMATS: readonly ConversationExportFormat[] = [
  'md',
  'json',
  'txt',
  'html',
]

export function HistoryDrawer(props: HistoryDrawerProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')

  const [transferTarget, setTransferTarget] =
    useState<WorkspaceConversationItem | null>(null)
  const [transferModel, setTransferModel] = useState('')

  const [mergeModalOpen, setMergeModalOpen] = useState(false)
  const [mergeTargetModel, setMergeTargetModel] = useState(
    props.activeModelName
  )
  const [mergeTitle, setMergeTitle] = useState('')

  const [exportConv, setExportConv] =
    useState<WorkspaceConversationItem | null>(null)
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false)

  const convsQuery = useQuery({
    queryKey: ['workspace', 'conversations', search.trim()],
    queryFn: ({ signal }) =>
      listWorkspaceConversations({ q: search.trim() || undefined }, signal),
    enabled: props.open,
  })

  const items = useMemo(() => convsQuery.data ?? [], [convsQuery.data])

  const invalidateConvs = () => {
    void queryClient.invalidateQueries({
      queryKey: ['workspace', 'conversations'],
    })
  }

  const updateMutation = useMutation({
    mutationFn: (payload: {
      id: string
      patch: { title?: string; pinned?: boolean }
    }) => updateWorkspaceConversation(payload.id, payload.patch),
    onSuccess: () => {
      setRenamingId(null)
      invalidateConvs()
    },
    onError: (err) => handleServerError(err),
  })

  const deleteOneMutation = useMutation({
    mutationFn: (id: string) => deleteWorkspaceConversation(id),
    onSuccess: (_data, id) => {
      setSelectedIds((prev) => prev.filter((item) => item !== id))
      props.onConversationDeleted([id])
      invalidateConvs()
      toast.success(t('workspace.history.deletedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const batchDeleteMutation = useMutation({
    mutationFn: (ids: string[]) => batchDeleteWorkspaceConversations(ids),
    onSuccess: (_data, ids) => {
      setSelectedIds([])
      setBatchDeleteOpen(false)
      props.onConversationDeleted(ids)
      invalidateConvs()
      toast.success(
        t('workspace.history.batchDeletedToast', {
          count: formatNumber(ids.length, locale),
        })
      )
    },
    onError: (err) => handleServerError(err),
  })

  const transferMutation = useMutation({
    mutationFn: () => {
      if (!transferTarget) throw new Error('Missing transfer target')
      return transferWorkspaceConversation(transferTarget.id, transferModel)
    },
    onSuccess: (updated) => {
      setTransferTarget(null)
      invalidateConvs()
      props.onSelectConversation(updated)
      toast.success(t('workspace.history.transferredToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const mergeMutation = useMutation({
    mutationFn: () =>
      mergeWorkspaceConversations({
        conversation_ids: selectedIds,
        target_model_name: mergeTargetModel || props.activeModelName,
        title: mergeTitle.trim() || undefined,
      }),
    onSuccess: (res) => {
      setMergeModalOpen(false)
      setSelectedIds([])
      setMergeTitle('')
      invalidateConvs()
      props.onSelectConversation(res.conversation)
      props.onOpenChange(false)
      toast.success(
        t('workspace.history.mergedToast', {
          count: formatNumber(res.merged_count, locale),
          deduped: formatNumber(res.deduped_out, locale),
        })
      )
    },
    onError: (err) => handleServerError(err),
  })

  const allSelected =
    items.length > 0 && items.every((item) => selectedIds.includes(item.id))

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([])
    } else {
      setSelectedIds(items.map((item) => item.id))
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    )
  }

  return (
    <>
      {/* Left-edge Pull Handle (`对话历史`, A8) */}
      <button
        type='button'
        data-testid='history-drawer-handle'
        aria-label={t('workspace.history.drawerTitle')}
        onClick={() => props.onOpenChange(true)}
        className='border-border bg-card/90 text-muted-foreground hover:text-foreground fixed top-1/2 left-1 z-20 flex -translate-y-1/2 flex-col items-center gap-1 rounded-r-xl border px-1.5 py-3 text-[11px] shadow-md backdrop-blur-xs transition-colors lg:left-auto'
      >
        <History className='size-3.5 text-sky-500' aria-hidden='true' />
        <span className='[writing-mode:vertical-rl]'>
          {t('workspace.history.drawerTitle')}
        </span>
      </button>

      <Sheet open={props.open} onOpenChange={props.onOpenChange}>
        <SheetContent
          side='left'
          className='flex w-[360px] max-w-[92vw] flex-col gap-3 p-4 sm:max-w-md'
        >
          <SheetHeader className='p-0'>
            <div className='flex items-center justify-between pr-8'>
              <SheetTitle className='text-sm font-semibold'>
                {t('workspace.history.drawerTitle')}
              </SheetTitle>
              <Button
                type='button'
                size='sm'
                onClick={() => {
                  props.onNewConversation()
                  props.onOpenChange(false)
                }}
                className='h-7 gap-1 rounded-full px-2.5 text-xs'
              >
                <Plus className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.topbar.newChat')}</span>
              </Button>
            </div>
            <SheetDescription className='text-xs'>
              {t('workspace.history.drawerDesc')}
            </SheetDescription>
          </SheetHeader>

          <div className='relative'>
            <Search
              className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
              aria-hidden='true'
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('workspace.history.searchPlaceholder')}
              aria-label={t('workspace.history.searchPlaceholder')}
              className='h-8 pl-8 text-xs'
            />
          </div>

          {/* Batch actions toolbar (Select All, Merge >=2, Batch Delete) */}
          {items.length > 0 ? (
            <div className='border-border flex flex-wrap items-center justify-between gap-2 border-b pb-2 text-xs'>
              <label className='inline-flex cursor-pointer items-center gap-1.5'>
                <input
                  type='checkbox'
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  className='size-3.5 rounded accent-sky-500'
                />
                <span>{t('workspace.history.selectAll')}</span>
              </label>

              <div className='flex items-center gap-1.5'>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  disabled={selectedIds.length < 2}
                  onClick={() => {
                    setMergeTargetModel(props.activeModelName)
                    setMergeModalOpen(true)
                  }}
                  className='h-7 gap-1 px-2 text-xs'
                >
                  <GitMerge className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.history.mergeBtn')}</span>
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='destructive'
                  disabled={selectedIds.length === 0}
                  onClick={() => setBatchDeleteOpen(true)}
                  className='h-7 gap-1 px-2 text-xs'
                >
                  <Trash2 className='size-3.5' aria-hidden='true' />
                  <span>
                    {t('workspace.history.batchDeleteBtn', {
                      count: formatNumber(selectedIds.length, locale),
                    })}
                  </span>
                </Button>
              </div>
            </div>
          ) : null}

          <div className='min-h-0 flex-1 space-y-2 overflow-y-auto pr-1'>
            {items.length === 0 ? (
              <EmptyState
                title={t('workspace.history.emptyTitle')}
                description={t('workspace.history.emptyDesc')}
              />
            ) : (
              items.map((conv) => {
                const isActive = conv.id === props.activeConversationId
                const isSelected = selectedIds.includes(conv.id)
                const isRenaming = renamingId === conv.id
                return (
                  <div
                    key={conv.id}
                    data-testid={`history-item-${conv.id}`}
                    className={cn(
                      'rounded-xl border p-2.5 text-xs transition-colors',
                      isActive
                        ? 'border-sky-500/60 bg-sky-500/10'
                        : 'border-border bg-card hover:bg-accent/40'
                    )}
                  >
                    <div className='flex items-start gap-2'>
                      <input
                        type='checkbox'
                        checked={isSelected}
                        onChange={() => toggleSelect(conv.id)}
                        aria-label={conv.title || conv.model_name}
                        className='mt-0.5 size-3.5 rounded accent-sky-500'
                      />

                      <div className='min-w-0 flex-1'>
                        {isRenaming ? (
                          <div className='flex items-center gap-1'>
                            <Input
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              className='h-7 text-xs'
                              autoFocus
                            />
                            <Button
                              type='button'
                              size='icon'
                              variant='ghost'
                              className='size-7'
                              aria-label={t('workspace.common.save')}
                              onClick={() => {
                                if (!renameDraft.trim()) return
                                updateMutation.mutate({
                                  id: conv.id,
                                  patch: { title: renameDraft.trim() },
                                })
                              }}
                            >
                              <Check className='size-3.5 text-emerald-500' />
                            </Button>
                            <Button
                              type='button'
                              size='icon'
                              variant='ghost'
                              className='size-7'
                              aria-label={t('workspace.common.cancel')}
                              onClick={() => setRenamingId(null)}
                            >
                              <X className='size-3.5' />
                            </Button>
                          </div>
                        ) : (
                          <button
                            type='button'
                            onClick={() => {
                              props.onSelectConversation(conv)
                              props.onOpenChange(false)
                            }}
                            className='w-full text-left'
                          >
                            <div className='flex items-center gap-1.5'>
                              {conv.pinned ? (
                                <Pin
                                  className='size-3 shrink-0 text-amber-500'
                                  aria-hidden='true'
                                />
                              ) : null}
                              <span className='text-foreground truncate font-medium'>
                                {conv.title || conv.model_name}
                              </span>
                            </div>
                            <div className='text-muted-foreground mt-0.5 truncate text-[11px]'>
                              {conv.model_name}
                              {conv.message_count
                                ? ` · ${t('workspace.history.msgCount', {
                                    count: formatNumber(
                                      conv.message_count,
                                      locale
                                    ),
                                  })}`
                                : ''}
                            </div>
                            {conv.snippet ? (
                              <p className='text-muted-foreground mt-1 line-clamp-1 text-[11px] italic'>
                                {conv.snippet}
                              </p>
                            ) : null}
                          </button>
                        )}
                      </div>
                    </div>

                    {!isRenaming ? (
                      <div className='mt-2 flex flex-wrap items-center justify-end gap-1'>
                        <Button
                          type='button'
                          size='icon'
                          variant='ghost'
                          className='size-6'
                          aria-label={
                            conv.pinned
                              ? t('workspace.history.unpinBtn')
                              : t('workspace.history.pinBtn')
                          }
                          onClick={() =>
                            updateMutation.mutate({
                              id: conv.id,
                              patch: { pinned: !conv.pinned },
                            })
                          }
                        >
                          <Pin
                            className={cn(
                              'size-3',
                              conv.pinned ? 'text-amber-500' : ''
                            )}
                          />
                        </Button>
                        <Button
                          type='button'
                          size='icon'
                          variant='ghost'
                          className='size-6'
                          aria-label={t('workspace.history.renameBtn')}
                          onClick={() => {
                            setRenamingId(conv.id)
                            setRenameDraft(conv.title || conv.model_name)
                          }}
                        >
                          <Pencil className='size-3' />
                        </Button>
                        <Button
                          type='button'
                          size='icon'
                          variant='ghost'
                          className='size-6'
                          aria-label={t('workspace.history.transferBtn')}
                          onClick={() => {
                            setTransferTarget(conv)
                            const alt =
                              props.chatModels.find(
                                (m) => m.model_name !== conv.model_name
                              )?.model_name ?? conv.model_name
                            setTransferModel(alt)
                          }}
                        >
                          <ArrowRightLeft className='size-3' />
                        </Button>
                        <Button
                          type='button'
                          size='icon'
                          variant='ghost'
                          className='size-6'
                          aria-label={t('workspace.history.exportBtn')}
                          onClick={() => setExportConv(conv)}
                        >
                          <Download className='size-3' />
                        </Button>
                        <Button
                          type='button'
                          size='icon'
                          variant='ghost'
                          className='text-destructive hover:text-destructive size-6'
                          aria-label={t('workspace.history.deleteBtn')}
                          onClick={() => deleteOneMutation.mutate(conv.id)}
                        >
                          <Trash2 className='size-3' />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                )
              })
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Cross-Model Transfer Dialog (A8) */}
      <Dialog
        open={transferTarget !== null}
        onOpenChange={(open) => {
          if (!open) setTransferTarget(null)
        }}
        title={t('workspace.history.transferTitle')}
        description={t('workspace.history.transferDesc')}
        contentClassName='sm:max-w-md'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setTransferTarget(null)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              disabled={transferMutation.isPending || !transferModel}
              onClick={() => transferMutation.mutate()}
            >
              {t('workspace.history.transferConfirmBtn')}
            </Button>
          </>
        }
      >
        <div className='space-y-2 text-xs'>
          <label className='font-medium' htmlFor='ws-transfer-model-select'>
            {t('workspace.history.targetModelLabel')}
          </label>
          <select
            id='ws-transfer-model-select'
            value={transferModel}
            onChange={(e) => setTransferModel(e.target.value)}
            className='border-input bg-background h-9 w-full rounded-md border px-3 text-xs'
          >
            {props.chatModels.map((m) => (
              <option key={m.model_name} value={m.model_name}>
                {m.display_name} ({m.model_name})
              </option>
            ))}
          </select>
        </div>
      </Dialog>

      {/* Multi-Conversation Chronological Merge Dialog (A8) */}
      <Dialog
        open={mergeModalOpen}
        onOpenChange={setMergeModalOpen}
        title={t('workspace.history.mergeTitle')}
        description={t('workspace.history.mergeDesc', {
          count: formatNumber(selectedIds.length, locale),
        })}
        contentClassName='sm:max-w-md'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setMergeModalOpen(false)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              disabled={mergeMutation.isPending || selectedIds.length < 2}
              onClick={() => mergeMutation.mutate()}
            >
              {t('workspace.history.mergeConfirmBtn')}
            </Button>
          </>
        }
      >
        <div className='space-y-3 text-xs'>
          <div className='space-y-1'>
            <label className='font-medium' htmlFor='ws-merge-title'>
              {t('workspace.history.mergeTitleLabel')}
            </label>
            <Input
              id='ws-merge-title'
              value={mergeTitle}
              onChange={(e) => setMergeTitle(e.target.value)}
              placeholder={t('workspace.history.mergeTitlePlaceholder')}
            />
          </div>
          <div className='space-y-1'>
            <label className='font-medium' htmlFor='ws-merge-model'>
              {t('workspace.history.targetModelLabel')}
            </label>
            <select
              id='ws-merge-model'
              value={mergeTargetModel}
              onChange={(e) => setMergeTargetModel(e.target.value)}
              className='border-input bg-background h-9 w-full rounded-md border px-3 text-xs'
            >
              {props.chatModels.map((m) => (
                <option key={m.model_name} value={m.model_name}>
                  {m.display_name} ({m.model_name})
                </option>
              ))}
            </select>
          </div>
        </div>
      </Dialog>

      {/* 4-Format Conversation Export Dialog (A8: MD / JSON / TXT / HTML) */}
      <Dialog
        open={exportConv !== null}
        onOpenChange={(open) => {
          if (!open) setExportConv(null)
        }}
        title={t('workspace.history.exportTitle')}
        description={exportConv?.title || exportConv?.model_name}
        contentClassName='sm:max-w-sm'
      >
        {exportConv ? (
          <div className='grid grid-cols-2 gap-2'>
            {EXPORT_FORMATS.map((fmt) => (
              <a
                key={fmt}
                href={getConversationExportUrl(exportConv.id, fmt)}
                download
                onClick={() => setExportConv(null)}
                className='border-border hover:bg-accent flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-medium uppercase transition-colors'
              >
                <Download
                  className='size-3.5 text-sky-500'
                  aria-hidden='true'
                />
                <span>.{fmt}</span>
              </a>
            ))}
          </div>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={batchDeleteOpen}
        onOpenChange={setBatchDeleteOpen}
        destructive
        title={t('workspace.history.batchDeleteConfirmTitle')}
        desc={t('workspace.history.batchDeleteConfirmDesc', {
          count: formatNumber(selectedIds.length, locale),
        })}
        isLoading={batchDeleteMutation.isPending}
        handleConfirm={() => batchDeleteMutation.mutate(selectedIds)}
      />
    </>
  )
}
