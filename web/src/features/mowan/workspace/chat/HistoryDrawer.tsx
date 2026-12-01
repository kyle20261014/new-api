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
  ArrowLeftRight,
  Check,
  Download,
  GitMerge,
  History,
  PanelLeftClose,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { ModelAvatar } from '../components/shared'
import type { WorkspaceModelItem } from '../types'
import {
  batchDeleteWorkspaceConversations,
  deleteWorkspaceConversation,
  downloadWorkspaceConversationExport,
  listWorkspaceConversations,
  mergeWorkspaceConversations,
  transferWorkspaceConversation,
  updateWorkspaceConversation,
} from './api'
import type {
  ConversationExportFormat,
  WorkspaceConversationItem,
} from './types'

const CELAN_SCOPE = { 'data-v-6ad33da3': '' } as const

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
  'txt',
  'json',
  'html',
]

const EXPORT_FORMAT_LABELS: Record<ConversationExportFormat, string> = {
  md: 'Markdown',
  txt: 'TXT',
  json: 'JSON',
  html: 'HTML',
}

function formatExactDateTime(rawTs: number): string {
  const ts = rawTs > 1e12 ? rawTs : rawTs * 1000
  if (!ts || !Number.isFinite(ts)) return ''
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

/**
 * Prototype-exact Left Edge Vertical Pull Handle (`.celan-rail`) + Frosted Slide-Out
 * History Panel (`.celan-panel.celan-panel--overlay`) wired to real cloud conversation APIs (A8).
 */
export function HistoryDrawer(props: HistoryDrawerProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [scope, setScope] = useState<'all' | 'current'>('all')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [deleteOneTarget, setDeleteOneTarget] =
    useState<WorkspaceConversationItem | null>(null)
  const [sheetDragOffsetY, setSheetDragOffsetY] = useState(0)
  const sheetDragStartYRef = useRef<number | null>(null)

  const [transferTarget, setTransferTarget] =
    useState<WorkspaceConversationItem | null>(null)
  const [transferModel, setTransferModel] = useState('')
  const [transferSearch, setTransferSearch] = useState('')

  const [mergeModalOpen, setMergeModalOpen] = useState(false)
  const [mergeTitle, setMergeTitle] = useState('')
  const mergeInputRef = useRef<HTMLInputElement | null>(null)

  const [exportConv, setExportConv] =
    useState<WorkspaceConversationItem | null>(null)
  const [exportFormat, setExportFormat] =
    useState<ConversationExportFormat>('md')
  const [exportPopoverPos, setExportPopoverPos] = useState<{
    top: number
    left: number
  } | null>(null)
  const exportPopoverRef = useRef<HTMLDivElement | null>(null)
  const [batchDeleteOpen, setBatchDeleteOpen] = useState(false)
  const [isSheet, setIsSheet] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 900 : false
  )
  const [containerWidth, setContainerWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1024
  )
  const rootRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLElement | null>(null)
  const railRef = useRef<HTMLButtonElement | null>(null)
  const wasOpenRef = useRef(props.open)
  const hoverCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const parent = rootRef.current?.parentElement ?? null
    const readWidth = () => {
      const measured =
        parent?.clientWidth ||
        parent?.getBoundingClientRect().width ||
        window.innerWidth
      setContainerWidth(measured)
      setIsSheet(window.innerWidth <= 900)
    }
    readWidth()
    const observer =
      typeof ResizeObserver === 'undefined' || !parent
        ? null
        : new ResizeObserver((entries) => {
            for (const entry of entries) {
              const nextW =
                entry.contentRect.width ||
                parent.clientWidth ||
                window.innerWidth
              setContainerWidth(nextW)
            }
          })
    if (parent) observer?.observe(parent)
    window.addEventListener('resize', readWidth)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', readWidth)
    }
  }, [])

  let mode: 'sheet' | 'dock' | 'overlay' = 'overlay'
  if (isSheet) {
    mode = 'sheet'
  } else if (containerWidth >= 1200) {
    mode = 'dock'
  }
  const isDock = mode === 'dock'
  const isDockOpen = isDock && props.open
  const panelModeClass = `celan-panel--${mode}`

  const hoverGuardRef = useRef({
    open: props.open,
    isSheet,
    hasSubDialog: false,
    onOpenChange: props.onOpenChange,
  })
  hoverGuardRef.current = {
    open: props.open,
    isSheet,
    hasSubDialog: Boolean(
      transferTarget ||
        mergeModalOpen ||
        exportConv ||
        batchDeleteOpen ||
        deleteOneTarget ||
        renamingId
    ),
    onOpenChange: props.onOpenChange,
  }

  const cancelHoverClose = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      clearTimeout(hoverCloseTimerRef.current)
      hoverCloseTimerRef.current = null
    }
  }, [])

  const scheduleHoverClose = useCallback(() => {
    cancelHoverClose()
    hoverCloseTimerRef.current = setTimeout(() => {
      hoverCloseTimerRef.current = null
      const {
        open,
        isSheet: sheet,
        hasSubDialog,
        onOpenChange,
      } = hoverGuardRef.current
      if (!open || sheet || hasSubDialog) return
      const focusedTextInput = panelRef.current?.querySelector(
        'input:not([type="checkbox"]):not([type="radio"]):focus, textarea:focus, select:focus, [contenteditable="true"]:focus'
      )
      if (focusedTextInput) return
      onOpenChange(false)
    }, 340)
  }, [cancelHoverClose])

  useEffect(() => {
    if (!props.open) {
      cancelHoverClose()
    }
  }, [props.open, cancelHoverClose])

  useEffect(() => cancelHoverClose, [cancelHoverClose])

  useLayoutEffect(() => {
    if (
      wasOpenRef.current &&
      !props.open &&
      panelRef.current?.contains(document.activeElement)
    ) {
      if (!isSheet) {
        railRef.current?.focus()
      } else if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur()
      }
    }
    wasOpenRef.current = props.open
  }, [isSheet, props.open])

  const modelFilter =
    scope === 'current' && props.activeModelName
      ? props.activeModelName
      : undefined

  const convsQuery = useQuery({
    queryKey: ['workspace', 'conversations', search.trim(), modelFilter ?? ''],
    queryFn: ({ signal }) =>
      listWorkspaceConversations(
        {
          q: search.trim() || undefined,
          model: modelFilter,
        },
        signal
      ),
    enabled: props.open || search.trim() === '',
    placeholderData: (previousData) => previousData,
  })

  const items = useMemo(() => {
    const raw = convsQuery.data ?? []
    if (!modelFilter) return raw
    return raw.filter((conv) => conv.model_name === modelFilter)
  }, [convsQuery.data, modelFilter])
  const modelMap = useMemo(
    () => new Map(props.chatModels.map((m) => [m.model_name, m])),
    [props.chatModels]
  )

  useEffect(() => {
    const validIds = new Set(items.map((item) => item.id))
    setSelectedIds((prev) => {
      const next = prev.filter((id) => validIds.has(id))
      return next.length === prev.length ? prev : next
    })
  }, [items])

  useEffect(() => {
    if (!props.open) return
    const hasSubDialog = Boolean(
      transferTarget ||
        mergeModalOpen ||
        exportConv ||
        batchDeleteOpen ||
        deleteOneTarget
    )
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !hasSubDialog) {
        props.onOpenChange(false)
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      if (isSheet || isDock || hasSubDialog) return
      const target = event.target as Element | null
      if (!target) return
      if (
        panelRef.current?.contains(target) ||
        railRef.current?.contains(target) ||
        target.closest(
          '[role="dialog"], [role="alertdialog"], [role="menu"], [data-testid="export-popover"]'
        )
      ) {
        return
      }
      props.onOpenChange(false)
    }
    window.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [
    batchDeleteOpen,
    deleteOneTarget,
    exportConv,
    isDock,
    isSheet,
    mergeModalOpen,
    props,
    transferTarget,
  ])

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
      setDeleteOneTarget(null)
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

  const transferCandidates = useMemo(() => {
    if (!transferTarget) return []
    const keyword = transferSearch.trim().toLowerCase()
    return props.chatModels.filter((m) => {
      if (m.model_name === transferTarget.model_name) return false
      if (!keyword) return true
      const haystack = [m.display_name, m.model_name, m.vendor, m.summary]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(keyword)
    })
  }, [props.chatModels, transferSearch, transferTarget])

  const closeTransferDialog = () => {
    setTransferTarget(null)
    setTransferModel('')
    setTransferSearch('')
  }

  useEffect(() => {
    if (!transferTarget) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setTransferTarget(null)
        setTransferModel('')
        setTransferSearch('')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [transferTarget])

  const transferMutation = useMutation({
    mutationFn: () => {
      if (!transferTarget) throw new Error('Missing transfer target')
      return transferWorkspaceConversation(transferTarget.id, transferModel)
    },
    onSuccess: (updated) => {
      setTransferTarget(null)
      setTransferModel('')
      setTransferSearch('')
      invalidateConvs()
      props.onSelectConversation(updated)
      toast.success(t('workspace.history.transferredToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const closeMergeDialog = () => {
    setMergeModalOpen(false)
    setMergeTitle('')
  }

  useEffect(() => {
    if (!mergeModalOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focusTimer = window.setTimeout(() => {
      mergeInputRef.current?.focus()
    }, 0)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMergeModalOpen(false)
        setMergeTitle('')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(focusTimer)
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [mergeModalOpen])

  const mergeMutation = useMutation({
    mutationFn: () =>
      mergeWorkspaceConversations({
        conversation_ids: selectedIds,
        target_model_name: props.activeModelName || undefined,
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

  const closeExportPopover = () => {
    setExportConv(null)
    setExportPopoverPos(null)
  }

  useEffect(() => {
    if (!props.open) {
      setExportConv(null)
      setExportPopoverPos(null)
    }
  }, [props.open])

  useEffect(() => {
    if (!exportConv) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setExportConv(null)
        setExportPopoverPos(null)
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (!target) return
      if (
        exportPopoverRef.current?.contains(target) ||
        target.closest('.thread-icon.is-export')
      ) {
        return
      }
      setExportConv(null)
      setExportPopoverPos(null)
    }
    const onDismiss = () => {
      setExportConv(null)
      setExportPopoverPos(null)
    }
    const listEl = panelRef.current?.querySelector('.thread-list')
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onDismiss)
    document.addEventListener('pointerdown', onPointerDown)
    listEl?.addEventListener('scroll', onDismiss, { passive: true })
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onDismiss)
      document.removeEventListener('pointerdown', onPointerDown)
      listEl?.removeEventListener('scroll', onDismiss)
    }
  }, [exportConv])

  const exportMutation = useMutation({
    mutationFn: ({
      conv,
      format,
    }: {
      conv: WorkspaceConversationItem
      format: ConversationExportFormat
    }) =>
      downloadWorkspaceConversationExport(
        conv.id,
        format,
        conv.title || conv.model_name
      ),
    onSuccess: () => {
      closeExportPopover()
      toast.success(t('workspace.history.exportedToast'))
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

  const handleSheetGripPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    sheetDragStartYRef.current = event.clientY
    setSheetDragOffsetY(0)
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // ignore synthetic pointer events in tests
    }
  }

  const handleSheetGripPointerMove = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (sheetDragStartYRef.current === null) return
    const delta = Math.max(0, event.clientY - sheetDragStartYRef.current)
    setSheetDragOffsetY(Math.min(delta, 240))
  }

  const handleSheetGripPointerEnd = (
    event: ReactPointerEvent<HTMLDivElement>
  ) => {
    if (sheetDragStartYRef.current === null) return
    const delta = event.clientY - sheetDragStartYRef.current
    sheetDragStartYRef.current = null
    setSheetDragOffsetY(0)
    if (delta >= 64) {
      props.onOpenChange(false)
    }
  }

  const panelNode = (
    <div className='celan-layer' {...CELAN_SCOPE}>
      {isSheet ? (
        <div
          className='celan-backdrop'
          {...CELAN_SCOPE}
          style={{
            opacity: props.open ? 1 : 0,
            visibility: props.open ? 'visible' : 'hidden',
            pointerEvents: props.open ? 'auto' : 'none',
          }}
          onClick={() => props.onOpenChange(false)}
        />
      ) : null}
      <aside
        ref={panelRef}
        data-testid='history-drawer-panel'
        data-mode={mode}
        className={`chat-side-panel celan-panel ${panelModeClass} ${props.open ? 'is-open' : ''}`}
        style={
          isSheet && sheetDragOffsetY > 0
            ? {
                transform: `translateY(${sheetDragOffsetY}px)`,
                transition: 'none',
              }
            : undefined
        }
        {...CELAN_SCOPE}
        aria-label={t('workspace.history.drawerTitle')}
        aria-hidden={!props.open}
        inert={!props.open}
        onMouseEnter={cancelHoverClose}
        onMouseLeave={() => {
          if (!isSheet && props.open) {
            scheduleHoverClose()
          }
        }}
      >
        {isSheet ? (
          <div
            data-testid='history-sheet-grip'
            className='celan-sheet-grip touch-none'
            {...CELAN_SCOPE}
            onPointerDown={handleSheetGripPointerDown}
            onPointerMove={handleSheetGripPointerMove}
            onPointerUp={handleSheetGripPointerEnd}
            onPointerCancel={() => {
              sheetDragStartYRef.current = null
              setSheetDragOffsetY(0)
            }}
          >
            <span className='celan-sheet-grip__bar' {...CELAN_SCOPE} />
          </div>
        ) : null}
        <div className='side-panel-head celan-panel__header' {...CELAN_SCOPE}>
          <span className='celan-panel__heading' {...CELAN_SCOPE}>
            <History size={15} strokeWidth={2} aria-hidden='true' />
            <strong className='celan-panel__title' {...CELAN_SCOPE}>
              {t('workspace.history.drawerTitle')}
            </strong>
            <span
              className='celan-panel__count side-panel-count'
              {...CELAN_SCOPE}
            >
              {formatNumber(items.length, locale)}
            </span>
          </span>
          <button
            type='button'
            className='icon-button celan-icon-btn'
            {...CELAN_SCOPE}
            aria-label={
              isDock
                ? t('workspace.history.collapseSidebarAria')
                : t('workspace.common.close')
            }
            title={
              isDock
                ? t('workspace.history.collapseSidebarAria')
                : t('workspace.common.close')
            }
            onClick={() => props.onOpenChange(false)}
          >
            {isDock ? (
              <PanelLeftClose size={16} strokeWidth={2} aria-hidden='true' />
            ) : (
              <X size={16} strokeWidth={2} aria-hidden='true' />
            )}
          </button>
        </div>

        <div className='celan-panel__actions' {...CELAN_SCOPE}>
          <button
            type='button'
            className='history-new-chat celan-new-btn'
            {...CELAN_SCOPE}
            onClick={() => {
              props.onNewConversation()
              if (!isDock) {
                props.onOpenChange(false)
              }
            }}
          >
            <Plus size={13} aria-hidden='true' />
            <span>{t('workspace.topbar.newChat')}</span>
          </button>
        </div>

        <label className='celan-panel__search' {...CELAN_SCOPE}>
          <Search size={13} aria-hidden='true' />
          <input
            {...CELAN_SCOPE}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('workspace.history.searchPlaceholder')}
            aria-label={t('workspace.history.searchPlaceholder')}
          />
          {search ? (
            <button
              type='button'
              className='celan-search-clear'
              {...CELAN_SCOPE}
              aria-label={t('workspace.common.close')}
              onClick={() => setSearch('')}
            >
              <X size={11} aria-hidden='true' />
            </button>
          ) : null}
        </label>

        <div
          role='tablist'
          data-testid='history-scope-tabs'
          aria-label={t('workspace.history.scopeAria')}
          className='border-border/60 bg-muted/30 mx-3 mb-2 grid grid-cols-2 gap-1 rounded-lg border p-0.5 text-[11px]'
        >
          <button
            type='button'
            role='tab'
            data-testid='history-scope-all'
            aria-selected={scope === 'all'}
            className={`rounded-md px-2 py-1 font-medium transition-colors ${
              scope === 'all'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            onClick={() => setScope('all')}
          >
            {t('workspace.history.scopeAll')}
          </button>
          <button
            type='button'
            role='tab'
            data-testid='history-scope-current'
            aria-selected={scope === 'current'}
            disabled={!props.activeModelName}
            className={`rounded-md px-2 py-1 font-medium transition-colors ${
              scope === 'current'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
            onClick={() => setScope('current')}
          >
            {t('workspace.history.scopeCurrentModel')}
          </button>
        </div>

        {/* Batch tools toolbar */}
        {items.length > 0 ? (
          <div className='thread-tools'>
            <label className='inline-flex cursor-pointer items-center gap-1'>
              <input
                type='checkbox'
                checked={allSelected}
                onChange={toggleSelectAll}
                className='size-3.5 rounded accent-sky-500'
              />
              <span>{t('workspace.history.selectAll')}</span>
            </label>
            <button
              type='button'
              className='text-button'
              aria-label={t('workspace.history.mergeBtn')}
              disabled={selectedIds.length < 2}
              onClick={() => {
                setMergeTitle('')
                setMergeModalOpen(true)
              }}
            >
              <GitMerge size={11} aria-hidden='true' />
              <span>
                {t('workspace.history.mergeBtn')}
                {selectedIds.length > 0
                  ? ` (${formatNumber(selectedIds.length, locale)})`
                  : ''}
              </span>
            </button>
            <button
              type='button'
              className='text-button'
              disabled={selectedIds.length === 0}
              onClick={() => setBatchDeleteOpen(true)}
            >
              <Trash2 size={11} aria-hidden='true' />
              <span>
                {t('workspace.history.batchDeleteBtn', {
                  count: formatNumber(selectedIds.length, locale),
                })}
              </span>
            </button>
          </div>
        ) : null}

        <div className='thread-list'>
          {items.length === 0 ? (
            <p className='settings-footer-note' style={{ padding: 12 }}>
              {t('workspace.history.emptyTitle')}
            </p>
          ) : (
            items.map((conv) => {
              const isActive = conv.id === props.activeConversationId
              const isSelected = selectedIds.includes(conv.id)
              const isRenaming = renamingId === conv.id
              const m = modelMap.get(conv.model_name)
              const displayModelName = m?.display_name || conv.model_name
              const timeStr = formatExactDateTime(conv.updated_at)
              const isMergedThread = Boolean(
                conv.meta?.merged_from || conv.meta?.merged_count
              )
              return (
                <div
                  key={conv.id}
                  data-testid={`history-item-${conv.id}`}
                  className='thread-row'
                  data-active={isActive}
                  data-menu-open={
                    exportConv?.id === conv.id ? 'true' : undefined
                  }
                  role='button'
                  tabIndex={0}
                  onClick={() => {
                    if (isRenaming) return
                    props.onSelectConversation(conv)
                  }}
                  onKeyDown={(event) => {
                    if (isRenaming || event.target !== event.currentTarget) {
                      return
                    }
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      props.onSelectConversation(conv)
                    }
                  }}
                >
                  <input
                    type='checkbox'
                    className='thread-check'
                    checked={isSelected}
                    aria-label={conv.title || conv.model_name}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggleSelect(conv.id)}
                  />

                  <span className='thread-avatar'>
                    <ModelAvatar
                      iconUrl={m?.icon_url}
                      displayName={m?.display_name || conv.model_name}
                      modelName={conv.model_name}
                      vendor={m?.vendor}
                      size='tiny'
                    />
                  </span>

                  <span className='thread-body'>
                    <span className='thread-head'>
                      {isRenaming ? (
                        <span
                          className='flex flex-1 items-center gap-1'
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            className='thread-rename'
                            value={renameDraft}
                            autoFocus
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              e.stopPropagation()
                              if (e.key === 'Enter' && renameDraft.trim()) {
                                updateMutation.mutate({
                                  id: conv.id,
                                  patch: { title: renameDraft.trim() },
                                })
                              }
                              if (e.key === 'Escape') setRenamingId(null)
                            }}
                          />
                          <button
                            type='button'
                            className='thread-icon'
                            aria-label={t('workspace.common.save')}
                            onClick={() => {
                              if (!renameDraft.trim()) return
                              updateMutation.mutate({
                                id: conv.id,
                                patch: { title: renameDraft.trim() },
                              })
                            }}
                          >
                            <Check
                              size={12}
                              className='text-emerald-600 dark:text-emerald-400'
                            />
                          </button>
                          <button
                            type='button'
                            className='thread-icon'
                            aria-label={t('workspace.common.cancel')}
                            onClick={() => setRenamingId(null)}
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ) : (
                        <>
                          {conv.pinned ? (
                            <Pin
                              size={10}
                              className='shrink-0 text-amber-600 dark:text-amber-400'
                              aria-hidden='true'
                            />
                          ) : null}
                          <span className='thread-title'>
                            {conv.title || displayModelName}
                          </span>
                          <span className='thread-type-tag'>
                            {isMergedThread
                              ? t('workspace.history.threadTypeMerged')
                              : t('workspace.history.threadTypeChat')}
                          </span>
                        </>
                      )}
                    </span>

                    <span className='thread-foot'>
                      <span className='thread-meta'>
                        {displayModelName}
                        {conv.message_count
                          ? ` · ${t('workspace.history.msgCount', {
                              count: formatNumber(conv.message_count, locale),
                            })}`
                          : ''}
                      </span>
                      {timeStr ? (
                        <span className='thread-time'>{timeStr}</span>
                      ) : null}
                    </span>
                  </span>

                  {!isRenaming ? (
                    <span
                      className='thread-actions'
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type='button'
                        className='thread-icon is-pin'
                        data-active={conv.pinned}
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
                        <Pin size={12} aria-hidden='true' />
                      </button>
                      <button
                        type='button'
                        className='thread-icon is-rename'
                        aria-label={t('workspace.history.renameBtn')}
                        onClick={() => {
                          setRenamingId(conv.id)
                          setRenameDraft(conv.title || conv.model_name)
                        }}
                      >
                        <Pencil size={12} aria-hidden='true' />
                      </button>
                      <button
                        type='button'
                        className='thread-icon is-transfer'
                        aria-label={t('workspace.history.transferBtn')}
                        onClick={() => {
                          setTransferTarget(conv)
                          setTransferModel('')
                          setTransferSearch('')
                        }}
                      >
                        <ArrowLeftRight size={12} aria-hidden='true' />
                      </button>
                      <button
                        type='button'
                        className='thread-icon is-export'
                        aria-label={t('workspace.history.exportBtn')}
                        aria-expanded={exportConv?.id === conv.id}
                        aria-haspopup='dialog'
                        onClick={(e) => {
                          if (exportConv?.id === conv.id) {
                            closeExportPopover()
                            return
                          }
                          const anchorEl =
                            e.currentTarget.closest('.thread-row') ??
                            e.currentTarget
                          const rect = anchorEl.getBoundingClientRect()
                          const popoverWidth = 256
                          const popoverHeight = 112
                          const vw =
                            typeof window !== 'undefined'
                              ? window.innerWidth
                              : 1280
                          const vh =
                            typeof window !== 'undefined'
                              ? window.innerHeight
                              : 800
                          const left = Math.min(
                            Math.max(rect.right - popoverWidth, 12),
                            Math.max(12, vw - popoverWidth - 12)
                          )
                          const fitsBelow =
                            rect.bottom + 4 + popoverHeight <= vh - 12
                          const top = fitsBelow
                            ? rect.bottom + 4
                            : Math.max(12, rect.top - popoverHeight - 4)
                          setExportFormat('md')
                          setExportPopoverPos({ top, left })
                          setExportConv(conv)
                        }}
                      >
                        <Download size={12} aria-hidden='true' />
                      </button>
                      <button
                        type='button'
                        className='thread-icon is-delete'
                        aria-label={t('workspace.history.deleteBtn')}
                        onClick={() => setDeleteOneTarget(conv)}
                      >
                        <Trash2 size={12} aria-hidden='true' />
                      </button>
                    </span>
                  ) : null}
                </div>
              )
            })
          )}
        </div>
      </aside>
    </div>
  )

  return (
    <div
      ref={rootRef}
      data-testid='history-drawer-root'
      data-mode={mode}
      className={`celan-root ${isDockOpen ? 'is-dock-open' : ''}`}
      {...CELAN_SCOPE}
    >
      {/* Prototype Left-Edge Vertical Pull Handle (`对话历史`, A8) */}
      <button
        ref={railRef}
        type='button'
        data-testid='history-drawer-handle'
        className='celan-rail'
        {...CELAN_SCOPE}
        aria-label={t('workspace.history.drawerTitle')}
        title={t('workspace.history.drawerTitle')}
        aria-expanded={props.open}
        aria-hidden={props.open || isSheet}
        tabIndex={props.open || isSheet ? -1 : 0}
        style={{
          opacity: props.open || isSheet ? 0 : 1,
          pointerEvents: props.open || isSheet ? 'none' : 'auto',
        }}
        onMouseEnter={cancelHoverClose}
        onMouseLeave={() => {
          if (!isSheet && props.open) {
            scheduleHoverClose()
          }
        }}
        onClick={() => props.onOpenChange(true)}
      >
        <span className='celan-rail__icon' {...CELAN_SCOPE}>
          <History size={15} strokeWidth={2} aria-hidden='true' />
        </span>
        <span className='celan-rail__label' {...CELAN_SCOPE}>
          {t('workspace.history.drawerTitle')}
        </span>
        {items.length > 0 ? (
          <>
            <span className='celan-rail__divider' {...CELAN_SCOPE} />
            <span className='celan-rail__count' {...CELAN_SCOPE}>
              {items.length > 99 ? '99+' : items.length}
            </span>
          </>
        ) : null}
      </button>

      {/* Prototype Frosted Overlay Panel (Portaled only in mobile sheet mode so backdrop never occludes panel) */}
      {isSheet && typeof document !== 'undefined'
        ? createPortal(panelNode, document.body)
        : panelNode}

      {/* Cross-Model Transfer Dialog (A8, 1:1 aligned with 雪狼AI) */}
      {transferTarget && typeof document !== 'undefined'
        ? createPortal(
            <div
              data-testid='transfer-dialog-backdrop'
              className='ws-transfer-backdrop'
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  closeTransferDialog()
                }
              }}
            >
              <div
                data-testid='transfer-dialog'
                className='ws-transfer-dialog'
                role='dialog'
                aria-modal='true'
                aria-labelledby='ws-transfer-dialog-title'
              >
                <header className='ws-transfer-header'>
                  <h3
                    id='ws-transfer-dialog-title'
                    className='ws-transfer-title'
                  >
                    {t('workspace.history.transferTitle')}
                  </h3>
                  <button
                    type='button'
                    className='ws-transfer-close'
                    data-testid='transfer-dialog-close-btn'
                    aria-label={t('workspace.common.close')}
                    onClick={closeTransferDialog}
                  >
                    <X size={16} strokeWidth={2} aria-hidden='true' />
                  </button>
                </header>

                <div className='ws-transfer-info'>
                  <span className='ws-transfer-info-label'>
                    {t('workspace.history.currentConversationLabel')}
                  </span>
                  <span
                    className='ws-transfer-info-value'
                    data-testid='transfer-dialog-current-title'
                    title={transferTarget.title || transferTarget.model_name}
                  >
                    {transferTarget.title || transferTarget.model_name}
                  </span>
                </div>

                <div className='ws-transfer-search-wrap'>
                  <label className='ws-transfer-search'>
                    <Search
                      size={14}
                      className='ws-transfer-search-icon'
                      aria-hidden='true'
                    />
                    <input
                      type='text'
                      data-testid='transfer-dialog-search-input'
                      className='ws-transfer-search-input'
                      value={transferSearch}
                      onChange={(e) => setTransferSearch(e.target.value)}
                      placeholder={t(
                        'workspace.history.transferSearchPlaceholder'
                      )}
                      aria-label={t(
                        'workspace.history.transferSearchPlaceholder'
                      )}
                    />
                    {transferSearch ? (
                      <button
                        type='button'
                        className='ws-transfer-search-clear'
                        aria-label={t('workspace.common.close')}
                        onClick={() => setTransferSearch('')}
                      >
                        <X size={12} aria-hidden='true' />
                      </button>
                    ) : null}
                  </label>
                </div>

                <div
                  className='ws-transfer-list'
                  role='radiogroup'
                  aria-label={t('workspace.history.targetModelLabel')}
                >
                  {transferCandidates.length === 0 ? (
                    <div
                      className='ws-transfer-empty'
                      data-testid='transfer-dialog-empty'
                    >
                      {t('workspace.history.transferEmptyModels')}
                    </div>
                  ) : (
                    transferCandidates.map((m) => {
                      const selected = transferModel === m.model_name
                      const desc =
                        m.summary?.trim() ||
                        (m.vendor
                          ? `${m.vendor} · ${m.model_name}`
                          : m.model_name)
                      return (
                        <button
                          key={m.model_name}
                          type='button'
                          role='radio'
                          aria-checked={selected}
                          data-selected={selected ? 'true' : 'false'}
                          data-testid={`transfer-model-card-${m.model_name}`}
                          className='ws-transfer-card'
                          onClick={() => setTransferModel(m.model_name)}
                        >
                          <span className='ws-transfer-avatar'>
                            <ModelAvatar
                              iconUrl={m.icon_url}
                              displayName={m.display_name || m.model_name}
                              modelName={m.model_name}
                              vendor={m.vendor}
                              size='small'
                            />
                          </span>
                          <span className='ws-transfer-card-info'>
                            <span
                              className='ws-transfer-card-name'
                              title={m.display_name || m.model_name}
                            >
                              {m.display_name || m.model_name}
                            </span>
                            <span
                              className='ws-transfer-card-desc'
                              title={desc}
                            >
                              {desc}
                            </span>
                          </span>
                          <span
                            className='ws-transfer-radio'
                            data-selected={selected ? 'true' : 'false'}
                            aria-hidden='true'
                          >
                            {selected ? (
                              <span className='ws-transfer-radio-dot' />
                            ) : null}
                          </span>
                        </button>
                      )
                    })
                  )}
                </div>

                <footer className='ws-transfer-footer'>
                  <button
                    type='button'
                    className='ws-transfer-btn-cancel'
                    data-testid='transfer-dialog-cancel-btn'
                    onClick={closeTransferDialog}
                  >
                    {t('workspace.common.cancel')}
                  </button>
                  <button
                    type='button'
                    className='ws-transfer-btn-save'
                    data-testid='transfer-dialog-save-btn'
                    disabled={transferMutation.isPending || !transferModel}
                    onClick={() => transferMutation.mutate()}
                  >
                    {t('workspace.common.save')}
                  </button>
                </footer>
              </div>
            </div>,
            document.body
          )
        : null}

      {/* Multi-Conversation Chronological Merge Dialog (A8, 1:1 aligned with 雪狼AI) */}
      {mergeModalOpen && typeof document !== 'undefined'
        ? createPortal(
            <div
              data-testid='merge-dialog-backdrop'
              className='ws-merge-backdrop'
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  closeMergeDialog()
                }
              }}
            >
              <div
                data-testid='merge-dialog'
                className='ws-merge-dialog'
                role='dialog'
                aria-modal='true'
                aria-labelledby='ws-merge-dialog-title'
              >
                <header className='ws-merge-header'>
                  <h3 id='ws-merge-dialog-title' className='ws-merge-title'>
                    {t('workspace.history.mergeTitle')}
                  </h3>
                  <button
                    type='button'
                    className='ws-merge-close'
                    data-testid='merge-dialog-close-btn'
                    aria-label={t('workspace.common.close')}
                    onClick={closeMergeDialog}
                  >
                    <X size={15} strokeWidth={2} aria-hidden='true' />
                  </button>
                </header>

                <div className='ws-merge-body'>
                  <p className='ws-merge-desc' data-testid='merge-dialog-desc'>
                    {t('workspace.history.mergeDesc', {
                      count: formatNumber(selectedIds.length, locale),
                    })}
                  </p>

                  <input
                    ref={mergeInputRef}
                    id='ws-merge-title'
                    type='text'
                    data-testid='merge-dialog-title-input'
                    className='ws-merge-input'
                    value={mergeTitle}
                    onChange={(e) => setMergeTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === 'Enter' &&
                        !mergeMutation.isPending &&
                        selectedIds.length >= 2
                      ) {
                        e.preventDefault()
                        mergeMutation.mutate()
                      }
                    }}
                    placeholder={t('workspace.history.mergeTitlePlaceholder')}
                    aria-label={t('workspace.history.mergeTitlePlaceholder')}
                  />
                </div>

                <footer className='ws-merge-footer'>
                  <button
                    type='button'
                    className='ws-merge-btn-cancel'
                    data-testid='merge-dialog-cancel-btn'
                    onClick={closeMergeDialog}
                  >
                    {t('workspace.common.cancel')}
                  </button>
                  <button
                    type='button'
                    className='ws-merge-btn-confirm'
                    data-testid='merge-dialog-confirm-btn'
                    disabled={mergeMutation.isPending || selectedIds.length < 2}
                    onClick={() => mergeMutation.mutate()}
                  >
                    {t('workspace.history.mergeConfirmBtn')}
                  </button>
                </footer>
              </div>
            </div>,
            document.body
          )
        : null}

      {/* Compact Floating Conversation Export Popover (A8: MD / TXT / JSON / HTML, 1:1 aligned with 雪狼AI) */}
      {exportConv && exportPopoverPos && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={exportPopoverRef}
              data-testid='export-popover'
              className='ws-export-popover'
              role='dialog'
              aria-label={t('workspace.history.exportTitle')}
              style={{
                top: `${exportPopoverPos.top}px`,
                left: `${exportPopoverPos.left}px`,
              }}
              onMouseEnter={cancelHoverClose}
              onClick={(e) => e.stopPropagation()}
            >
              <div className='ws-export-popover-title'>
                {t('workspace.history.exportTitle')}
              </div>
              <div
                className='ws-export-popover-types'
                role='radiogroup'
                aria-label={t('workspace.history.exportTitle')}
              >
                {EXPORT_FORMATS.map((fmt) => {
                  const active = exportFormat === fmt
                  return (
                    <button
                      key={fmt}
                      type='button'
                      role='radio'
                      aria-checked={active}
                      data-active={active ? 'true' : 'false'}
                      data-testid={`export-format-${fmt}`}
                      className='ws-export-popover-type'
                      onClick={() => setExportFormat(fmt)}
                    >
                      {EXPORT_FORMAT_LABELS[fmt]}
                    </button>
                  )
                })}
              </div>
              <div className='ws-export-popover-actions'>
                <button
                  type='button'
                  data-testid='export-cancel-btn'
                  className='ws-export-popover-cancel'
                  onClick={closeExportPopover}
                >
                  {t('workspace.common.cancel')}
                </button>
                <button
                  type='button'
                  data-testid='export-confirm-btn'
                  className='ws-export-popover-confirm'
                  disabled={exportMutation.isPending}
                  onClick={() =>
                    exportMutation.mutate({
                      conv: exportConv,
                      format: exportFormat,
                    })
                  }
                >
                  {t('workspace.history.exportConfirmBtn')}
                </button>
              </div>
            </div>,
            document.body
          )
        : null}

      <ConfirmDialog
        open={Boolean(deleteOneTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeleteOneTarget(null)
        }}
        destructive
        title={t('workspace.history.deleteConfirmTitle')}
        desc={t('workspace.history.deleteConfirmDesc', {
          title: deleteOneTarget?.title || deleteOneTarget?.model_name || '',
        })}
        isLoading={deleteOneMutation.isPending}
        handleConfirm={() => {
          if (deleteOneTarget) {
            deleteOneMutation.mutate(deleteOneTarget.id)
          }
        }}
      />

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
    </div>
  )
}
