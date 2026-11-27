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
  Check,
  ChevronDown,
  ChevronUp,
  Info,
  RotateCcw,
  Search,
  Send,
  Square,
  Zap,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Response } from '@/components/ai-elements/response'
import { CopyButton } from '@/components/copy-button'
import { Badge } from '@/components/ui/badge'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'

import { dispatchOpenAdvancedSettings } from '../agent/api'
import { ModelAvatar, PrototypeDialog } from '../components/shared'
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
 * Prototype-styled side-by-side 2–4 model concurrent streaming comparison dialog (A8).
 */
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
  const [modelSearch, setModelSearch] = useState('')
  const [prompt, setPrompt] = useState('')
  const [columns, setColumns] = useState<CompareColumnState[]>([])
  const [expandedReasoning, setExpandedReasoning] = useState<
    Record<number, boolean>
  >({})

  const controllersRef = useRef<Map<number, AbortController>>(new Map())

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

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase()
    if (!q) return props.chatModels
    return props.chatModels.filter(
      (m) =>
        m.display_name.toLowerCase().includes(q) ||
        m.model_name.toLowerCase().includes(q)
    )
  }, [modelSearch, props.chatModels])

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
    <PrototypeDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.compare.dialogTitle')}
      description={t('workspace.compare.dialogDesc')}
      contentClassName='sm:max-w-5xl'
      footer={
        <div className='stack-row w-full items-center'>
          <span className='settings-footer-note'>
            {t('workspace.compare.selectModelsLabel', {
              count: formatNumber(selectedModels.length, locale),
            })}
          </span>
          <button
            type='button'
            className='primary-button ml-auto'
            disabled={
              !prompt.trim() ||
              selectedModels.length < 2 ||
              selectedModels.length > 4
            }
            onClick={handleStartCompare}
          >
            <Send size={13} aria-hidden='true' />
            <span>{t('workspace.compare.startBtn')}</span>
          </button>
        </div>
      }
    >
      <div className='space-y-3 text-xs'>
        {/* Explicit Deep Research Disabled Notice (A8/A16) */}
        <div
          data-testid='compare-deep-research-notice'
          className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300'
        >
          <span className='flex items-center gap-2'>
            <Info size={14} className='shrink-0' aria-hidden='true' />
            <span>{t('workspace.compare.deepResearchDisabledNotice')}</span>
          </span>
          <button
            type='button'
            className='secondary-button !px-2.5 !py-1 !text-[11px]'
            onClick={() => dispatchOpenAdvancedSettings({ multiModel: true })}
          >
            {t('workspace.advancedSettings.pillLabel')}
          </button>
        </div>

        {/* Prototype Model Selection Bar */}
        <div className='compare-picker'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <label className='model-search' style={{ maxWidth: 220 }}>
              <Search size={13} aria-hidden='true' />
              <input
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder={t('workspace.catalog.searchPlaceholder')}
                aria-label={t('workspace.catalog.searchPlaceholder')}
              />
            </label>
            <span className='text-muted-foreground text-[11px]'>
              {t('workspace.compare.selectModelsHint')}
            </span>
          </div>

          <div className='compare-model-list'>
            {filteredModels.map((m) => {
              const selected = selectedModels.includes(m.model_name)
              return (
                <button
                  key={m.model_name}
                  type='button'
                  className='compare-model-chip'
                  data-active={selected}
                  aria-pressed={selected}
                  onClick={() => toggleModel(m.model_name)}
                >
                  <ModelAvatar
                    iconUrl={m.icon_url}
                    displayName={m.display_name}
                    modelName={m.model_name}
                    vendor={m.vendor}
                    size='tiny'
                  />
                  <span>{m.display_name}</span>
                  {selected ? <Check size={10} aria-hidden='true' /> : null}
                </button>
              )
            })}
          </div>
        </div>

        {/* Shared Prompt Input */}
        <textarea
          data-testid='compare-prompt-input'
          className='form-textarea min-h-[76px]'
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={t('workspace.compare.promptPlaceholder')}
          aria-label={t('workspace.compare.promptPlaceholder')}
        />

        {/* Side-by-Side Independent Streaming Columns */}
        {columns.length > 0 ? (
          <div
            data-testid='compare-columns-grid'
            className='compare-grid'
            style={{
              gridTemplateColumns: `repeat(${Math.min(columns.length, 2)}, minmax(0, 1fr))`,
            }}
          >
            {columns.map((col) => {
              const isReasoningOpen = Boolean(
                expandedReasoning[col.columnIndex]
              )
              const modelItem = modelByName.get(col.modelName)
              const quotaStr = props.privacyMode
                ? '🔒••••'
                : formatQuotaWithCurrency(col.quotaCost, { locale })
              return (
                <section
                  key={`${col.columnIndex}-${col.modelName}`}
                  data-testid={`compare-col-${col.modelName}`}
                  className='compare-column flex max-h-[440px] flex-col'
                >
                  <header className='compare-column-head'>
                    <div className='flex min-w-0 items-center gap-2'>
                      <ModelAvatar
                        iconUrl={modelItem?.icon_url}
                        displayName={col.displayName}
                        modelName={col.modelName}
                        vendor={modelItem?.vendor}
                        size='tiny'
                      />
                      <span className='truncate font-semibold'>
                        {col.displayName}
                      </span>
                    </div>

                    <div className='flex shrink-0 items-center gap-1'>
                      {col.status === 'streaming' ? (
                        <button
                          type='button'
                          className='icon-button text-rose-400'
                          aria-label={t('workspace.compare.stopColAria', {
                            model: col.displayName,
                          })}
                          onClick={() => handleStopColumn(col)}
                        >
                          <Square size={12} fill='currentColor' />
                        </button>
                      ) : (
                        <button
                          type='button'
                          className='icon-button'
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
                          <RotateCcw size={13} />
                        </button>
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

                  <div className='compare-content min-h-[160px] flex-1 space-y-2 overflow-y-auto pr-1'>
                    {col.reasoning ? (
                      <div className='seg-think'>
                        <button
                          type='button'
                          className='seg-think-header reasoning-head'
                          onClick={() =>
                            setExpandedReasoning((prev) => ({
                              ...prev,
                              [col.columnIndex]: !isReasoningOpen,
                            }))
                          }
                        >
                          <Brain size={13} className='seg-think-icon' />
                          <span className='seg-think-title'>
                            {t('workspace.chat.reasoningTitle')}
                          </span>
                          {isReasoningOpen ? (
                            <ChevronUp size={12} />
                          ) : (
                            <ChevronDown size={12} />
                          )}
                        </button>
                        {isReasoningOpen ? (
                          <div className='think-content seg-think-body'>
                            <div className='think-content-inner whitespace-pre-wrap'>
                              {col.reasoning}
                            </div>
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
                      <div role='alert' className='error-card'>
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
                        <Zap size={12} aria-hidden='true' />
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
    </PrototypeDialog>
  )
}
