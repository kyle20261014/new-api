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
  ChevronLeft,
  ChevronRight,
  Download,
  ListOrdered,
  Search,
  Trash2,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  buildConversationExportContent,
  triggerTextDownload,
} from './export-utils'
import type {
  ConversationExportFormat,
  WorkspaceConversationItem,
  WorkspaceMessageItem,
} from './types'

export interface TurnNavigatorProps {
  conversation: WorkspaceConversationItem | null
  messages: WorkspaceMessageItem[]
  onJumpToTurn: (turnIndex: number) => void
  onBatchDeleteTurns: (turnIndices: number[]) => Promise<void>
}

interface TurnSummary {
  turnIndex: number
  userPrompt: string
  messageCount: number
}

const EXPORT_FORMATS: readonly ConversationExportFormat[] = [
  'md',
  'json',
  'txt',
  'html',
]

/**
 * Collapsible right-hand Q&A turn navigator with keyword search, smooth-scroll jump,
 * multi-turn batch export (MD/JSON/TXT/HTML), and batch delete (A8).
 */
export function TurnNavigator(props: TurnNavigatorProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const [collapsed, setCollapsed] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedTurns, setSelectedTurns] = useState<number[]>([])
  const [exportFormat, setExportFormat] =
    useState<ConversationExportFormat>('md')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const turns = useMemo<TurnSummary[]>(() => {
    const map = new Map<number, TurnSummary>()
    for (const msg of props.messages) {
      const existing = map.get(msg.turn_index)
      if (!existing) {
        map.set(msg.turn_index, {
          turnIndex: msg.turn_index,
          userPrompt: msg.role === 'user' ? msg.content : '',
          messageCount: 1,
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

  if (collapsed) {
    return (
      <div className='border-border/60 hidden shrink-0 border-l p-2 xl:flex xl:flex-col xl:items-center'>
        <Button
          type='button'
          size='icon'
          variant='ghost'
          aria-label={t('workspace.history.expandTurnNav')}
          onClick={() => setCollapsed(false)}
          className='size-8'
        >
          <ChevronLeft className='size-4' aria-hidden='true' />
        </Button>
      </div>
    )
  }

  return (
    <>
      <aside
        data-testid='turn-navigator-panel'
        aria-label={t('workspace.history.turnNavTitle')}
        className='border-border/60 hidden w-64 shrink-0 flex-col gap-2.5 border-l p-3 text-xs xl:flex'
      >
        <div className='flex items-center justify-between gap-1'>
          <div className='flex items-center gap-1.5 font-semibold'>
            <ListOrdered className='size-3.5 text-sky-500' aria-hidden='true' />
            <span>
              {t('workspace.history.turnNavTitle')} (
              {formatNumber(turns.length, locale)})
            </span>
          </div>
          <Button
            type='button'
            size='icon'
            variant='ghost'
            aria-label={t('workspace.history.collapseTurnNav')}
            onClick={() => setCollapsed(true)}
            className='size-7'
          >
            <ChevronRight className='size-3.5' aria-hidden='true' />
          </Button>
        </div>

        <div className='relative'>
          <Search
            className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
            aria-hidden='true'
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('workspace.history.turnSearchPlaceholder')}
            aria-label={t('workspace.history.turnSearchPlaceholder')}
            className='h-8 pl-8 text-xs'
          />
        </div>

        <div className='flex items-center justify-between gap-1'>
          <label className='inline-flex cursor-pointer items-center gap-1.5'>
            <input
              type='checkbox'
              checked={allSelected}
              onChange={() =>
                setSelectedTurns(
                  allSelected
                    ? []
                    : filteredTurns.map((tItem) => tItem.turnIndex)
                )
              }
              className='size-3.5 rounded accent-sky-500'
            />
            <span>{t('workspace.history.selectAll')}</span>
          </label>
          <span className='mowan-workspace-muted text-[11px]'>
            {formatNumber(selectedTurns.length, locale)}/
            {formatNumber(turns.length, locale)}
          </span>
        </div>

        <div className='min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5'>
          {filteredTurns.map((turn) => {
            const checked = selectedTurns.includes(turn.turnIndex)
            return (
              <div
                key={turn.turnIndex}
                className={cn(
                  'flex items-start gap-2 rounded-lg border p-2 transition-colors',
                  checked
                    ? 'border-sky-500/50 bg-sky-500/10'
                    : 'border-border/70 bg-card/60 hover:bg-accent/40'
                )}
              >
                <input
                  type='checkbox'
                  checked={checked}
                  onChange={() => toggleTurn(turn.turnIndex)}
                  aria-label={t('workspace.history.turnCheckboxAria', {
                    index: formatNumber(turn.turnIndex, locale),
                  })}
                  className='mt-0.5 size-3.5 rounded accent-sky-500'
                />
                <button
                  type='button'
                  onClick={() => props.onJumpToTurn(turn.turnIndex)}
                  className='min-w-0 flex-1 text-left'
                >
                  <div className='text-foreground font-medium'>
                    Q{formatNumber(turn.turnIndex, locale)}
                  </div>
                  <div className='mowan-workspace-muted line-clamp-2 text-[11px]'>
                    {turn.userPrompt || t('workspace.history.untitledTurn')}
                  </div>
                </button>
              </div>
            )
          })}
        </div>

        {/* Batch Export & Delete Selected Turns */}
        <div className='border-border/60 space-y-2 border-t pt-2'>
          <div className='flex items-center gap-1'>
            <select
              value={exportFormat}
              aria-label={t('workspace.history.exportFormatAria')}
              onChange={(e) =>
                setExportFormat(e.target.value as ConversationExportFormat)
              }
              className='border-input bg-background h-7 rounded-md border px-1.5 text-[11px] uppercase'
            >
              {EXPORT_FORMATS.map((fmt) => (
                <option key={fmt} value={fmt}>
                  .{fmt}
                </option>
              ))}
            </select>
            <Button
              type='button'
              size='sm'
              variant='outline'
              disabled={selectedTurns.length === 0}
              onClick={handleExportSelected}
              className='h-7 flex-1 gap-1 px-2 text-[11px]'
            >
              <Download className='size-3' aria-hidden='true' />
              <span>{t('workspace.history.batchExportTurnsBtn')}</span>
            </Button>
          </div>
          <Button
            type='button'
            size='sm'
            variant='destructive'
            disabled={selectedTurns.length === 0}
            onClick={() => setDeleteOpen(true)}
            className='h-7 w-full gap-1 text-[11px]'
          >
            <Trash2 className='size-3' aria-hidden='true' />
            <span>{t('workspace.history.batchDeleteTurnsBtn')}</span>
          </Button>
        </div>
      </aside>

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
