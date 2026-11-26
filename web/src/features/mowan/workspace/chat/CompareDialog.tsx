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
  Brain,
  ChevronDown,
  ChevronUp,
  Info,
  RotateCcw,
  Send,
  Square,
  Zap,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Response } from '@/components/ai-elements/response'
import { CopyButton } from '@/components/copy-button'
import { Dialog } from '@/components/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { dispatchOpenAdvancedSettings } from '../agent/api'
import type { WorkspaceModelItem } from '../types'
import { stopWorkspaceCompareRun, streamCompareColumn } from './api'
import type { CompareColumnState } from './types'

export interface CompareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  chatModels: WorkspaceModelItem[]
  defaultModelName: string
  privacyMode: boolean
}

function createInitialColumn(
  index: number,
  model: WorkspaceModelItem
): CompareColumnState {
  return {
    columnIndex: index,
    modelName: model.model_name,
    displayName: model.display_name,
    runId: null,
    status: 'idle',
    reasoning: '',
    content: '',
    error: '',
    promptTokens: 0,
    completionTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
    quotaCost: 0,
    latencyMs: 0,
    channelName: '',
  }
}

/**
 * Side-by-side 2–4 model concurrent streaming comparison dialog (A8).
 * Each column runs an independent POST SSE stream with independent Stop, Retry, and Copy.
 * Deep Research is explicitly disabled in multi-model compare mode.
 */
function compareGridClass(count: number): string {
  if (count === 2) return 'grid-cols-1 md:grid-cols-2'
  if (count === 3) return 'grid-cols-1 md:grid-cols-3'
  return 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'
}

export function CompareDialog(props: CompareDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const defaultSelectedModels = useMemo(() => {
    const initial: string[] = []
    if (
      props.defaultModelName &&
      props.chatModels.some((m) => m.model_name === props.defaultModelName)
    ) {
      initial.push(props.defaultModelName)
    }
    for (const m of props.chatModels) {
      if (initial.length >= 2) break
      if (!initial.includes(m.model_name)) {
        initial.push(m.model_name)
      }
    }
    return initial
  }, [props.chatModels, props.defaultModelName])

  const [customSelectedModels, setCustomSelectedModels] = useState<
    string[] | null
  >(null)
  const selectedModels = customSelectedModels ?? defaultSelectedModels
  const [prompt, setPrompt] = useState('')
  const [columns, setColumns] = useState<CompareColumnState[]>([])
  const [expandedReasoning, setExpandedReasoning] = useState<
    Record<number, boolean>
  >({})

  const controllersRef = useRef<Map<number, AbortController>>(new Map())

  // Abort any in-flight streams on unmount
  useEffect(() => {
    const controllers = controllersRef.current
    return () => {
      for (const ctrl of controllers.values()) {
        ctrl.abort()
      }
      controllers.clear()
    }
  }, [])

  const modelByName = useMemo(
    () => new Map(props.chatModels.map((m) => [m.model_name, m])),
    [props.chatModels]
  )

  const toggleModel = (modelName: string) => {
    setCustomSelectedModels((prev) => {
      const base = prev ?? defaultSelectedModels
      if (base.includes(modelName)) {
        return base.filter((item) => item !== modelName)
      }
      if (base.length >= 4) {
        toast.warning(t('workspace.compare.maxFourWarning'))
        return base
      }
      return [...base, modelName]
    })
  }

  const runColumn = (
    colIndex: number,
    modelName: string,
    promptText: string
  ) => {
    const prevCtrl = controllersRef.current.get(colIndex)
    if (prevCtrl) prevCtrl.abort()
    const ctrl = new AbortController()
    controllersRef.current.set(colIndex, ctrl)

    setColumns((prev) =>
      prev.map((col) =>
        col.columnIndex === colIndex
          ? {
              ...col,
              runId: null,
              status: 'streaming',
              reasoning: '',
              content: '',
              error: '',
              promptTokens: 0,
              completionTokens: 0,
              reasoningTokens: 0,
              totalTokens: 0,
              quotaCost: 0,
              latencyMs: 0,
              channelName: '',
            }
          : col
      )
    )

    void streamCompareColumn(
      {
        model_name: modelName,
        column_index: colIndex,
        prompt: promptText,
      },
      (ev) => {
        const d = ev.data
        setColumns((prev) =>
          prev.map((col) => {
            if (col.columnIndex !== colIndex) return col
            if (ev.event === 'column_started') {
              return {
                ...col,
                runId: typeof d.run_id === 'string' ? d.run_id : col.runId,
              }
            }
            if (ev.event === 'reasoning_delta') {
              return {
                ...col,
                reasoning:
                  col.reasoning + (typeof d.delta === 'string' ? d.delta : ''),
              }
            }
            if (ev.event === 'content_delta') {
              return {
                ...col,
                content:
                  col.content + (typeof d.delta === 'string' ? d.delta : ''),
              }
            }
            if (ev.event === 'usage') {
              return {
                ...col,
                promptTokens: Number(d.prompt_tokens ?? col.promptTokens),
                completionTokens: Number(
                  d.completion_tokens ?? col.completionTokens
                ),
                reasoningTokens: Number(
                  d.reasoning_tokens ?? col.reasoningTokens
                ),
                totalTokens: Number(d.total_tokens ?? col.totalTokens),
                quotaCost: Number(d.quota_cost ?? col.quotaCost),
                latencyMs: Number(d.latency_ms ?? col.latencyMs),
                channelName:
                  typeof d.channel_name === 'string'
                    ? d.channel_name
                    : col.channelName,
              }
            }
            if (ev.event === 'done') {
              return {
                ...col,
                status: 'complete',
                latencyMs: Number(d.latency_ms ?? col.latencyMs),
              }
            }
            if (ev.event === 'interrupted') {
              return {
                ...col,
                status: 'interrupted',
                latencyMs: Number(d.latency_ms ?? col.latencyMs),
              }
            }
            if (ev.event === 'error') {
              return {
                ...col,
                status: 'error',
                error: typeof d.error === 'string' ? d.error : 'Request failed',
              }
            }
            return col
          })
        )
      },
      ctrl.signal
    ).catch((err: unknown) => {
      if (ctrl.signal.aborted) {
        setColumns((prev) =>
          prev.map((col) =>
            col.columnIndex === colIndex && col.status === 'streaming'
              ? { ...col, status: 'interrupted' }
              : col
          )
        )
        return
      }
      const message = err instanceof Error ? err.message : String(err)
      setColumns((prev) =>
        prev.map((col) =>
          col.columnIndex === colIndex
            ? { ...col, status: 'error', error: message }
            : col
        )
      )
    })
  }

  const handleStopColumn = (col: CompareColumnState) => {
    const ctrl = controllersRef.current.get(col.columnIndex)
    if (ctrl) {
      ctrl.abort()
      controllersRef.current.delete(col.columnIndex)
    }
    if (col.runId) {
      void stopWorkspaceCompareRun(col.runId).catch(() => {
        // best effort
      })
    }
    setColumns((prev) =>
      prev.map((item) =>
        item.columnIndex === col.columnIndex
          ? { ...item, status: 'interrupted' }
          : item
      )
    )
  }

  const handleStartCompare = () => {
    const trimmed = prompt.trim()
    if (!trimmed) return
    if (selectedModels.length < 2 || selectedModels.length > 4) {
      toast.warning(t('workspace.compare.selectRangeWarning'))
      return
    }
    const nextCols = selectedModels
      .map((name, idx) => {
        const m = modelByName.get(name)
        return m ? createInitialColumn(idx, m) : null
      })
      .filter((c): c is CompareColumnState => c !== null)

    setColumns(nextCols)
    for (const col of nextCols) {
      runColumn(col.columnIndex, col.modelName, trimmed)
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.compare.dialogTitle')}
      description={t('workspace.compare.dialogDesc')}
      contentClassName='sm:max-w-6xl'
    >
      <div className='space-y-4 text-xs'>
        {/* Explicit Deep Research Disabled Notice (A8/A16) */}
        <div
          data-testid='compare-deep-research-notice'
          className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300'
        >
          <span className='flex items-center gap-2'>
            <Info className='size-4 shrink-0' aria-hidden='true' />
            <span>{t('workspace.compare.deepResearchDisabledNotice')}</span>
          </span>
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={() => dispatchOpenAdvancedSettings({ multiModel: true })}
            className='h-6 rounded-full px-2.5 text-[11px]'
          >
            {t('workspace.advancedSettings.pillLabel')}
          </Button>
        </div>

        {/* Model Selection (2-4 permitted chat models) */}
        <div className='space-y-1.5'>
          <div className='flex items-center justify-between'>
            <span className='font-medium'>
              {t('workspace.compare.selectModelsLabel', {
                count: formatNumber(selectedModels.length, locale),
              })}
            </span>
            <span className='text-muted-foreground text-[11px]'>
              {t('workspace.compare.selectModelsHint')}
            </span>
          </div>
          <div className='flex flex-wrap gap-1.5'>
            {props.chatModels.map((m) => {
              const selected = selectedModels.includes(m.model_name)
              return (
                <button
                  key={m.model_name}
                  type='button'
                  aria-pressed={selected}
                  onClick={() => toggleModel(m.model_name)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs transition-colors',
                    selected
                      ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                      : 'border-border text-muted-foreground hover:bg-accent'
                  )}
                >
                  {m.display_name}
                </button>
              )
            })}
          </div>
        </div>

        {/* Shared Question Input */}
        <div className='flex flex-col gap-2 sm:flex-row'>
          <Textarea
            data-testid='compare-prompt-input'
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t('workspace.compare.promptPlaceholder')}
            aria-label={t('workspace.compare.promptPlaceholder')}
            className='min-h-[72px] flex-1 text-sm'
          />
          <Button
            type='button'
            disabled={
              !prompt.trim() ||
              selectedModels.length < 2 ||
              selectedModels.length > 4
            }
            onClick={handleStartCompare}
            className='h-auto gap-1.5 self-end px-4 py-2.5 text-xs sm:self-stretch'
          >
            <Send className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.compare.startBtn')}</span>
          </Button>
        </div>

        {/* Side-by-Side Independent Streaming Columns */}
        {columns.length > 0 ? (
          <div
            data-testid='compare-columns-grid'
            className={cn('grid gap-3', compareGridClass(columns.length))}
          >
            {columns.map((col) => {
              const isReasoningOpen = Boolean(
                expandedReasoning[col.columnIndex]
              )
              const quotaStr = props.privacyMode
                ? '🔒••••'
                : formatQuotaWithCurrency(col.quotaCost, { locale })
              return (
                <section
                  key={`${col.columnIndex}-${col.modelName}`}
                  data-testid={`compare-col-${col.modelName}`}
                  className='border-border bg-card flex max-h-[440px] flex-col rounded-xl border p-3'
                >
                  <header className='border-border/60 mb-2 flex items-center justify-between gap-2 border-b pb-2'>
                    <div className='min-w-0'>
                      <div className='truncate font-semibold'>
                        {col.displayName}
                      </div>
                      <div className='text-muted-foreground truncate text-[11px]'>
                        {col.modelName}
                      </div>
                    </div>

                    <div className='flex shrink-0 items-center gap-1'>
                      {col.status === 'streaming' ? (
                        <Button
                          type='button'
                          size='icon'
                          variant='destructive'
                          className='size-7'
                          aria-label={t('workspace.compare.stopColAria', {
                            model: col.displayName,
                          })}
                          onClick={() => handleStopColumn(col)}
                        >
                          <Square className='size-3 fill-current' />
                        </Button>
                      ) : (
                        <Button
                          type='button'
                          size='icon'
                          variant='ghost'
                          className='size-7'
                          aria-label={t('workspace.compare.retryColAria', {
                            model: col.displayName,
                          })}
                          onClick={() =>
                            runColumn(
                              col.columnIndex,
                              col.modelName,
                              prompt.trim()
                            )
                          }
                        >
                          <RotateCcw className='size-3.5' />
                        </Button>
                      )}
                      <CopyButton
                        value={col.content}
                        size='icon'
                        variant='ghost'
                        className='size-7'
                        iconClassName='size-3.5'
                        aria-label={t('workspace.chat.actionCopy')}
                      />
                    </div>
                  </header>

                  <div className='min-h-[160px] flex-1 space-y-2 overflow-y-auto pr-1'>
                    {col.reasoning ? (
                      <div className='border-border/60 bg-muted/30 rounded-lg border p-2 text-[11px]'>
                        <button
                          type='button'
                          onClick={() =>
                            setExpandedReasoning((prev) => ({
                              ...prev,
                              [col.columnIndex]: !isReasoningOpen,
                            }))
                          }
                          className='text-muted-foreground flex w-full items-center justify-between gap-1 font-medium'
                        >
                          <span className='inline-flex items-center gap-1'>
                            <Brain className='size-3 text-purple-500' />
                            <span>{t('workspace.chat.reasoningTitle')}</span>
                          </span>
                          {isReasoningOpen ? (
                            <ChevronUp className='size-3' />
                          ) : (
                            <ChevronDown className='size-3' />
                          )}
                        </button>
                        {isReasoningOpen ? (
                          <div className='text-muted-foreground mt-1.5 whitespace-pre-wrap'>
                            {col.reasoning}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {col.content ? (
                      <div className='prose prose-xs dark:prose-invert max-w-none'>
                        <Response final={col.status !== 'streaming'}>
                          {col.content}
                        </Response>
                      </div>
                    ) : null}
                    {!col.content && col.status === 'streaming' ? (
                      <span className='text-muted-foreground animate-pulse'>
                        {t('workspace.chat.generatingPlaceholder')}
                      </span>
                    ) : null}

                    {col.error ? (
                      <div
                        role='alert'
                        className='border-destructive/40 bg-destructive/10 text-destructive rounded-lg border p-2 text-[11px]'
                      >
                        {col.error}
                      </div>
                    ) : null}
                  </div>

                  <footer className='border-border/60 text-muted-foreground mt-2 flex flex-wrap items-center justify-between gap-1 border-t pt-2 text-[11px]'>
                    <div className='flex items-center gap-1.5'>
                      {col.status === 'interrupted' ? (
                        <Badge
                          variant='outline'
                          className='px-1 py-0 text-[10px]'
                        >
                          {t('workspace.chat.statusInterrupted')}
                        </Badge>
                      ) : null}
                      <span>{formatNumber(col.latencyMs, locale)} ms</span>
                    </div>
                    <div className='flex items-center gap-2'>
                      <span>
                        {t('workspace.compare.tokenCount', {
                          count: formatNumber(col.totalTokens, locale),
                        })}
                      </span>
                      <span className='inline-flex items-center gap-0.5 text-amber-500'>
                        <Zap className='size-3' aria-hidden='true' />
                        <span>{quotaStr}</span>
                      </span>
                    </div>
                  </footer>
                </section>
              )
            })}
          </div>
        ) : null}
      </div>
    </Dialog>
  )
}
