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
import { Download, MessagesSquare, Search, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { downloadWorkspaceConversationExport } from './api'
import {
  buildConversationExportContent,
  triggerTextDownload,
} from './export-utils'
import type {
  ConversationExportFormat,
  WorkspaceConversationItem,
  WorkspaceMessageItem,
} from './types'

const RAIL_SCOPE = { 'data-v-929cd25d': '' } as const
const PANEL_SCOPE = { 'data-v-126c7a4a': '' } as const

export interface TurnNavigatorProps {
  conversation: WorkspaceConversationItem | null
  messages: WorkspaceMessageItem[]
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onJumpToTurn: (turnIndex: number) => void
  onBatchDeleteTurns: (turnIndices: number[]) => Promise<void>
}

interface TurnSummary {
  turnIndex: number
  userPrompt: string
  messageCount: number
  createdAt: number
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

/**
 * Right-Edge Vertical Tab (`.floating-tabs.msg-quick`) + Floating Message List
 * Panel (`.msg-quick-dialog`) aligned 1:1 with 雪狼AI: live search, single-line
 * prompt + timestamp rows, active jump highlight, inline multi-format export
 * popover, and batch turn deletion (A8).
 */
export function TurnNavigator(props: TurnNavigatorProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const [uncontrolledOpen, setUncontrolledOpen] = useState(
    props.defaultOpen ?? true
  )
  const isControlled = props.open !== undefined
  const open = isControlled ? Boolean(props.open) : uncontrolledOpen
  const onOpenChangeRef = useRef(props.onOpenChange)
  onOpenChangeRef.current = props.onOpenChange
  const openRef = useRef(open)
  openRef.current = open
  const setOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved =
        typeof next === 'function' ? next(openRef.current) : next
      if (!isControlled) {
        setUncontrolledOpen(resolved)
      }
      onOpenChangeRef.current?.(resolved)
    },
    [isControlled]
  )
  const [search, setSearch] = useState('')
  const [selectedTurns, setSelectedTurns] = useState<number[]>([])
  const [activeTurnIndex, setActiveTurnIndex] = useState<number | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportFormat, setExportFormat] =
    useState<ConversationExportFormat>('md')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const panelRef = useRef<HTMLElement>(null)
  const railRef = useRef<HTMLButtonElement>(null)
  const exportPopoverRef = useRef<HTMLDivElement>(null)

  const turns = useMemo<TurnSummary[]>(() => {
    const map = new Map<number, TurnSummary>()
    for (const msg of props.messages) {
      const normalized =
        msg.role === 'user' ? msg.content.replaceAll(/\s+/g, ' ').trim() : ''
      const existing = map.get(msg.turn_index)
      if (!existing) {
        map.set(msg.turn_index, {
          turnIndex: msg.turn_index,
          userPrompt: normalized,
          messageCount: 1,
          createdAt: msg.created_at,
        })
      } else {
        existing.messageCount++
        if (msg.role === 'user' && !existing.userPrompt && normalized) {
          existing.userPrompt = normalized
        }
        if (
          msg.created_at &&
          (!existing.createdAt || msg.created_at < existing.createdAt)
        ) {
          existing.createdAt = msg.created_at
        }
      }
    }
    return [...map.values()].sort((a, b) => a.turnIndex - b.turnIndex)
  }, [props.messages])

  const filteredTurns = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return turns
    return turns.filter(
      (turn) =>
        turn.userPrompt.toLowerCase().includes(q) ||
        String(turn.turnIndex).includes(q)
    )
  }, [search, turns])

  useEffect(() => {
    const visibleSet = new Set(filteredTurns.map((item) => item.turnIndex))
    setSelectedTurns((prev) => {
      const next = prev.filter((idx) => visibleSet.has(idx))
      return next.length === prev.length ? prev : next
    })
    setActiveTurnIndex((prev) =>
      prev !== null && turns.some((item) => item.turnIndex === prev)
        ? prev
        : null
    )
  }, [filteredTurns, turns])

  useEffect(() => {
    if (selectedTurns.length === 0 && exportOpen) {
      setExportOpen(false)
    }
  }, [exportOpen, selectedTurns.length])

  useEffect(() => {
    if (!exportOpen) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (!target) return
      if (
        exportPopoverRef.current?.contains(target) ||
        target.closest('.task-list-tool.is-export')
      ) {
        return
      }
      setExportOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setExportOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [exportOpen])

  useEffect(() => {
    if (!open || props.defaultOpen !== false) return
    const closeFromOutside = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (!target) return
      if (
        panelRef.current?.contains(target) ||
        railRef.current?.contains(target) ||
        target.closest('[role="alertdialog"], [role="dialog"]')
      ) {
        return
      }
      setExportOpen(false)
      setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deleteOpen && !exportOpen) {
        setOpen(false)
        railRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeFromOutside)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeFromOutside)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [deleteOpen, exportOpen, open, props.defaultOpen, setOpen])

  if (turns.length === 0) {
    return null
  }

  const toggleTurn = (turnIndex: number) => {
    setSelectedTurns((prev) =>
      prev.includes(turnIndex)
        ? prev.filter((item) => item !== turnIndex)
        : [...prev, turnIndex]
    )
  }

  const allSelected =
    filteredTurns.length > 0 &&
    filteredTurns.every((turn) => selectedTurns.includes(turn.turnIndex))

  const handleExportSelected = async () => {
    if (!props.conversation || selectedTurns.length === 0 || exporting) return
    const sortedTurns = [...selectedTurns].sort((a, b) => a - b)
    setExporting(true)
    try {
      if (props.conversation.id) {
        try {
          await downloadWorkspaceConversationExport(
            props.conversation.id,
            exportFormat,
            props.conversation.title || props.conversation.model_name,
            sortedTurns
          )
          setExportOpen(false)
          toast.success(t('workspace.history.exportedToast'))
          return
        } catch {
          // Fallback to local export if server export is unavailable
        }
      }
      const selectedMsgs = props.messages.filter((m) =>
        sortedTurns.includes(m.turn_index)
      )
      const built = buildConversationExportContent(
        props.conversation,
        selectedMsgs,
        exportFormat,
        {
          modelLabel: t('workspace.history.exportModelLabel'),
          exportedLabel: t('workspace.history.exportTimeLabel'),
          turnLabel: t('workspace.history.exportTurnLabel'),
          reasoningLabel: t('workspace.chat.reasoningTitle'),
          roleUser: t('workspace.history.exportRoleUser'),
          roleAssistant: t('workspace.history.exportRoleAssistant'),
          roleSystem: t('workspace.history.exportRoleSystem'),
        }
      )
      const baseName =
        (props.conversation.title || props.conversation.id)
          .replaceAll(/[/\\?%*:|"<>]/g, '_')
          .slice(0, 40) || 'conversation'
      triggerTextDownload(
        `${baseName}-turns${built.ext}`,
        built.mimeType,
        built.content
      )
      setExportOpen(false)
      toast.success(t('workspace.history.exportedToast'))
    } finally {
      setExporting(false)
    }
  }

  const handleConfirmBatchDelete = async () => {
    if (selectedTurns.length === 0) return
    setDeleting(true)
    try {
      await props.onBatchDeleteTurns(selectedTurns)
      setSelectedTurns([])
      setDeleteOpen(false)
    } finally {
      setDeleting(false)
    }
  }

  const selectedCountFormatted = formatNumber(selectedTurns.length, locale)
  const exportTooltip = t('workspace.history.turnExportTooltip', {
    count: selectedCountFormatted,
  })
  const deleteTooltip = t('workspace.history.turnDeleteTooltip', {
    count: selectedCountFormatted,
  })

  return (
    <>
      {/* Prototype Right-Edge Vertical Tab (`消息列表`) */}
      <div className='floating-tabs msg-quick' {...RAIL_SCOPE}>
        <button
          ref={railRef}
          type='button'
          data-testid='turn-navigator-rail'
          className='floating-tab msg-quick__rail'
          {...RAIL_SCOPE}
          data-active={open}
          aria-expanded={open}
          aria-label={t('workspace.history.turnNavTitle')}
          title={t('workspace.history.turnNavTitle')}
          onClick={() => setOpen((v) => !v)}
        >
          <span className='msg-quick__rail-icon' {...RAIL_SCOPE}>
            <MessagesSquare size={15} strokeWidth={2} aria-hidden='true' />
          </span>
          <span className='msg-quick__rail-label' {...RAIL_SCOPE}>
            {t('workspace.history.turnNavTitle')}
          </span>
          <span className='msg-quick__rail-divider' {...RAIL_SCOPE} />
          <span className='msg-quick__rail-count' {...RAIL_SCOPE}>
            {turns.length > 99 ? '99+' : formatNumber(turns.length, locale)}
          </span>
        </button>
      </div>

      {/* Floating Message List Panel (`.msg-quick-dialog`, 1:1 aligned with 雪狼AI) */}
      {open ? (
        <aside
          ref={panelRef}
          data-testid='turn-navigator-panel'
          data-state='open'
          className='chat-side-panel messages-panel task-dialog-panel msg-quick-dialog animate-in fade-in slide-in-from-right-3 duration-200'
          {...PANEL_SCOPE}
          aria-label={t('workspace.history.turnNavTitle')}
        >
          <div className='task-dialog-header' {...PANEL_SCOPE}>
            <h2 className='task-dialog-title' {...PANEL_SCOPE}>
              {t('workspace.history.turnNavTitle')}
            </h2>
            <button
              type='button'
              className='task-dialog-close'
              {...PANEL_SCOPE}
              aria-label={t('workspace.history.collapseTurnNav')}
              onClick={() => {
                setExportOpen(false)
                setOpen(false)
                railRef.current?.focus()
              }}
            >
              <X size={15} strokeWidth={2} aria-hidden='true' />
            </button>
          </div>

          <div className='task-dialog-toolbar' {...PANEL_SCOPE}>
            <label className='task-search-box' {...PANEL_SCOPE}>
              <Search size={14} aria-hidden='true' />
              <input
                type='text'
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('workspace.history.turnSearchPlaceholder')}
                aria-label={t('workspace.history.turnSearchPlaceholder')}
              />
              {search ? (
                <button
                  type='button'
                  className='task-search-clear'
                  aria-label={t('workspace.common.close')}
                  onClick={() => setSearch('')}
                >
                  <X size={11} aria-hidden='true' />
                </button>
              ) : null}
            </label>
          </div>

          <div className='task-list-toolbar' {...PANEL_SCOPE}>
            <label className='task-list-check-all' {...PANEL_SCOPE}>
              <input
                type='checkbox'
                className='task-list-checkbox'
                checked={allSelected}
                onChange={() =>
                  setSelectedTurns(
                    allSelected
                      ? []
                      : filteredTurns.map((tItem) => tItem.turnIndex)
                  )
                }
              />
              <span>{t('workspace.history.selectAll')}</span>
            </label>

            <div className='task-list-toolbar-actions' {...PANEL_SCOPE}>
              <button
                type='button'
                data-testid='turn-export-btn'
                className='task-list-tool is-export'
                {...PANEL_SCOPE}
                title={exportTooltip}
                aria-label={t('workspace.history.batchExportTurnsBtn')}
                aria-expanded={exportOpen}
                aria-haspopup='dialog'
                disabled={selectedTurns.length === 0}
                onClick={() => {
                  setExportFormat('md')
                  setExportOpen((prev) => !prev)
                }}
              >
                <Download size={12.5} aria-hidden='true' />
              </button>

              <button
                type='button'
                data-testid='turn-delete-btn'
                className='task-list-tool is-danger'
                {...PANEL_SCOPE}
                title={deleteTooltip}
                aria-label={t('workspace.history.batchDeleteTurnsBtn')}
                disabled={selectedTurns.length === 0}
                onClick={() => {
                  setExportOpen(false)
                  setDeleteOpen(true)
                }}
              >
                <Trash2 size={12.5} aria-hidden='true' />
              </button>
            </div>
          </div>

          {exportOpen && selectedTurns.length > 0 ? (
            <div
              ref={exportPopoverRef}
              data-testid='turn-export-popover'
              className='ws-turn-export-popover'
              role='dialog'
              aria-label={t('workspace.history.turnExportSelectedTitle')}
            >
              <div className='ws-turn-export-header'>
                <div className='ws-turn-export-copy'>
                  <h3 className='ws-turn-export-title'>
                    {t('workspace.history.turnExportSelectedTitle')}
                  </h3>
                  <p className='ws-turn-export-subtitle'>
                    {t('workspace.history.turnExportSelectedCount', {
                      count: selectedCountFormatted,
                    })}
                  </p>
                </div>
                <button
                  type='button'
                  className='ws-turn-export-close'
                  aria-label={t('workspace.common.close')}
                  onClick={() => setExportOpen(false)}
                >
                  <X size={13} aria-hidden='true' />
                </button>
              </div>

              <div
                className='ws-export-popover-types'
                role='radiogroup'
                aria-label={t('workspace.history.exportFormatAria')}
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
                      data-testid={`turn-export-format-${fmt}`}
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
                  data-testid='turn-export-cancel-btn'
                  className='ws-export-popover-cancel'
                  onClick={() => setExportOpen(false)}
                >
                  {t('workspace.common.cancel')}
                </button>
                <button
                  type='button'
                  data-testid='turn-export-confirm-btn'
                  className='ws-export-popover-confirm'
                  disabled={exporting}
                  onClick={() => void handleExportSelected()}
                >
                  {t('workspace.history.exportConfirmBtn')}
                </button>
              </div>
            </div>
          ) : null}

          <div className='task-list-caption' {...PANEL_SCOPE}>
            <span className='task-list-caption__title'>
              {t('workspace.history.turnNavTitle')}
            </span>
            <span className='task-list-caption__count'>
              {t('workspace.history.turnShownCount', {
                count: formatNumber(filteredTurns.length, locale),
              })}
            </span>
          </div>

          <div className='message-index task-list' {...PANEL_SCOPE}>
            {filteredTurns.length === 0 ? (
              <div className='task-list-empty'>
                {t('workspace.history.turnSearchEmpty')}
              </div>
            ) : (
              filteredTurns.map((turn) => {
                const checked = selectedTurns.includes(turn.turnIndex)
                const isCurrent = activeTurnIndex === turn.turnIndex
                const ts =
                  turn.createdAt > 1e12
                    ? turn.createdAt
                    : turn.createdAt * 1000
                const timeStr = ts
                  ? new Intl.DateTimeFormat(locale ?? 'zh-CN', {
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    }).format(ts)
                  : ''
                const label =
                  turn.userPrompt || t('workspace.history.untitledTurn')
                return (
                  <div
                    key={turn.turnIndex}
                    data-testid={`turn-item-${turn.turnIndex}`}
                    data-checked={checked ? 'true' : 'false'}
                    data-current={isCurrent ? 'true' : 'false'}
                    className={`task-list-option message-index-row ${isCurrent ? 'is-current' : ''} ${checked ? 'is-checked' : ''}`}
                    {...PANEL_SCOPE}
                  >
                    <input
                      type='checkbox'
                      className='task-list-checkbox'
                      checked={checked}
                      onChange={() => toggleTurn(turn.turnIndex)}
                      aria-label={t('workspace.history.turnCheckboxAria', {
                        index: formatNumber(turn.turnIndex, locale),
                      })}
                    />
                    <button
                      type='button'
                      className='task-list-option__title message-index-jump'
                      {...PANEL_SCOPE}
                      title={label}
                      onClick={() => {
                        setActiveTurnIndex(turn.turnIndex)
                        props.onJumpToTurn(turn.turnIndex)
                      }}
                    >
                      {label}
                    </button>
                    {timeStr ? (
                      <span className='task-list-option__time' {...PANEL_SCOPE}>
                        {timeStr}
                      </span>
                    ) : null}
                  </div>
                )
              })
            )}
          </div>
        </aside>
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        destructive
        isLoading={deleting}
        title={t('workspace.history.batchDeleteTurnsConfirmTitle')}
        desc={t('workspace.history.batchDeleteTurnsConfirmDesc', {
          count: selectedCountFormatted,
        })}
        handleConfirm={() => void handleConfirmBatchDelete()}
      />
    </>
  )
}
