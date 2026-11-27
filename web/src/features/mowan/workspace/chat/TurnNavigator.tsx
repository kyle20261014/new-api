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
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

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
  'json',
  'txt',
  'html',
]

/**
 * Prototype-exact Right-Edge Vertical Tab (`.floating-tabs.msg-quick`) + Frosted
 * Floating Turn Navigator Panel (`.msg-quick-dialog`) with search, jump, 4-format export,
 * and batch turn deletion (A8).
 */
export function TurnNavigator(props: TurnNavigatorProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const [open, setOpen] = useState(props.defaultOpen ?? true)
  const [search, setSearch] = useState('')
  const [selectedTurns, setSelectedTurns] = useState<number[]>([])
  const [exportFormat, setExportFormat] =
    useState<ConversationExportFormat>('md')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const panelRef = useRef<HTMLElement>(null)
  const railRef = useRef<HTMLButtonElement>(null)

  const turns = useMemo<TurnSummary[]>(() => {
    const map = new Map<number, TurnSummary>()
    for (const msg of props.messages) {
      const existing = map.get(msg.turn_index)
      if (!existing) {
        map.set(msg.turn_index, {
          turnIndex: msg.turn_index,
          userPrompt: msg.role === 'user' ? msg.content : '',
          messageCount: 1,
          createdAt: msg.created_at,
        })
      } else {
        existing.messageCount++
        if (msg.role === 'user' && !existing.userPrompt) {
          existing.userPrompt = msg.content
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
      setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deleteOpen) {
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
  }, [deleteOpen, open, props.defaultOpen])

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

  const handleExportSelected = () => {
    if (!props.conversation || selectedTurns.length === 0) return
    const selectedMsgs = props.messages.filter((m) =>
      selectedTurns.includes(m.turn_index)
    )
    const built = buildConversationExportContent(
      props.conversation,
      selectedMsgs,
      exportFormat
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

  return (
    <>
      {/* Prototype Right-Edge Vertical Tab (`消息列表`) */}
      <div className='floating-tabs msg-quick' {...RAIL_SCOPE}>
        <button
          ref={railRef}
          type='button'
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

      {/* Prototype Frosted Floating Panel (`.msg-quick-dialog`) */}
      {open ? (
        <aside
          ref={panelRef}
          data-testid='turn-navigator-panel'
          className='chat-side-panel messages-panel task-dialog-panel msg-quick-dialog'
          {...PANEL_SCOPE}
          aria-label={t('workspace.history.turnNavTitle')}
        >
          <div className='task-dialog-header' {...PANEL_SCOPE}>
            <strong className='task-dialog-title' {...PANEL_SCOPE}>
              {t('workspace.history.turnNavTitle')}
            </strong>
            <button
              type='button'
              className='task-dialog-close'
              {...PANEL_SCOPE}
              aria-label={t('workspace.history.collapseTurnNav')}
              onClick={() => {
                setOpen(false)
                railRef.current?.focus()
              }}
            >
              <X size={16} strokeWidth={2} aria-hidden='true' />
            </button>
          </div>

          <label className='task-search-box' {...PANEL_SCOPE}>
            <Search size={13} aria-hidden='true' />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('workspace.history.turnSearchPlaceholder')}
              aria-label={t('workspace.history.turnSearchPlaceholder')}
            />
          </label>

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

            <span className='task-list-toolbar__selected' {...PANEL_SCOPE}>
              {formatNumber(selectedTurns.length, locale)}/
              {formatNumber(turns.length, locale)}
            </span>

            <select
              value={exportFormat}
              aria-label={t('workspace.history.exportFormatAria')}
              onChange={(e) =>
                setExportFormat(e.target.value as ConversationExportFormat)
              }
              className='border-border bg-transparent h-6 rounded border px-1 text-[10px] uppercase'
            >
              {EXPORT_FORMATS.map((fmt) => (
                <option key={fmt} value={fmt}>
                  .{fmt}
                </option>
              ))}
            </select>

            <button
              type='button'
              className='task-list-tool'
              {...PANEL_SCOPE}
              data-tip={t('workspace.history.batchExportTurnsBtn')}
              aria-label={t('workspace.history.batchExportTurnsBtn')}
              disabled={selectedTurns.length === 0}
              onClick={handleExportSelected}
            >
              <Download size={13} aria-hidden='true' />
            </button>

            <button
              type='button'
              className='task-list-tool is-danger'
              {...PANEL_SCOPE}
              data-tip={t('workspace.history.batchDeleteTurnsBtn')}
              aria-label={t('workspace.history.batchDeleteTurnsBtn')}
              disabled={selectedTurns.length === 0}
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 size={13} aria-hidden='true' />
            </button>
          </div>

          <div className='task-list-caption' {...PANEL_SCOPE}>
            <span>{t('workspace.history.turnNavTitle')}</span>
            <span>{formatNumber(filteredTurns.length, locale)}</span>
          </div>

          <div className='message-index task-list' {...PANEL_SCOPE}>
            {filteredTurns.map((turn) => {
              const checked = selectedTurns.includes(turn.turnIndex)
              return (
                <div
                  key={turn.turnIndex}
                  className={`task-list-option message-index-row ${checked ? 'is-active' : ''}`}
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
                    title={turn.userPrompt || t('workspace.history.untitledTurn')}
                    onClick={() => props.onJumpToTurn(turn.turnIndex)}
                  >
                    <strong className='mr-1'>
                      Q{formatNumber(turn.turnIndex, locale)}
                    </strong>
                    <span>
                      {turn.userPrompt || t('workspace.history.untitledTurn')}
                    </span>
                  </button>
                </div>
              )
            })}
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
          count: formatNumber(selectedTurns.length, locale),
        })}
        handleConfirm={() => void handleConfirmBatchDelete()}
      />
    </>
  )
}
