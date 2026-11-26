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
  BarChart3,
  Brain,
  ChevronRight,
  Clock,
  Cpu,
  DollarSign,
  FileText,
  Film,
  Flame,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Mic,
  Network,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Video,
  Wand2,
  Wrench,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { HelpPopover } from '../components/shared'
import type { WorkspaceModelItem } from '../types'
import {
  EVENT_ADVANCED_SETTINGS_SAVED,
  getAdvancedSettings,
  saveAdvancedSettings,
} from './api'
import { ModelMultiSelectDialog } from './ModelMultiSelectDialog'
import {
  computeEffectiveChunkThreshold,
  DEFAULT_ADVANCED_SETTINGS,
  type UserAdvancedSettings,
} from './types'

export interface AdvancedSettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  multiModelMode?: boolean
  scrollToRow?: string
  modelsOverride?: WorkspaceModelItem[]
  onSaved?: (settings: UserAdvancedSettings) => void
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, Math.round(v)))
}

function snapshotSettings(s: UserAdvancedSettings): string {
  return JSON.stringify({
    ...s,
    updated_at: 0,
    user_id: 0,
  })
}

/**
 * Full 29-Item Chat Agent Advanced Settings Dialog (A16):
 * - Header 3-line fixed rules
 * - All 29 items + sub-controls with Wave-1 HelpPopover (`?`) bubbles (zero native title=)
 * - 70% effective chunk threshold live formula + inline clamped hint
 * - Auto recent turns dual-branch + dynamic Carry History OFF notice
 * - Cross-conversation recall hard dependency on History Recall
 * - Smart Context Opt OFF 3-paragraph Risk Confirmation Modal
 * - Deep Research High-Consumption Confirmation + 4-row non-destructive Takeover & Restore
 * - Mandatory model selection validation on Save + smooth scroll to invalid row
 * - Long-press stepper (400ms delay -> 60ms repeat) on Max Submit Tokens
 * - Cascading clamp from Task Token Budget -> Max Submit -> Chunk Thresholds
 * - Unsaved-changes close guard (`继续编辑 / 放弃修改`) & Load-Failure Save Lock!
 */
export function AdvancedSettingsDialog(props: AdvancedSettingsDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const isMultiModel = Boolean(props.multiModelMode)

  const [draft, setDraft] = useState<UserAdvancedSettings>(
    DEFAULT_ADVANCED_SETTINGS
  )
  const draftRef = useRef<UserAdvancedSettings>(draft)
  useEffect(() => {
    draftRef.current = draft
  }, [draft])
  const [baselineSnap, setBaselineSnap] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [validationErrorShown, setValidationErrorShown] = useState(false)

  // 3 Confirmation Modals
  const [deepResearchConfirmOpen, setDeepResearchConfirmOpen] = useState(false)
  const [smartContextOffConfirmOpen, setSmartContextOffConfirmOpen] =
    useState(false)
  const [unsavedCloseConfirmOpen, setUnsavedCloseConfirmOpen] = useState(false)

  // Model multi-select sub-dialog
  const [pickerCategory, setPickerCategory] = useState<
    'image' | 'video' | 'audio' | null
  >(null)

  // Long-press stepper timers (exact 400ms delay -> 60ms repeat interval)
  const holdDelayRef = useRef<number | null>(null)
  const holdIntervalRef = useRef<number | null>(null)

  const stopLongPress = useCallback(() => {
    if (holdDelayRef.current !== null) {
      window.clearTimeout(holdDelayRef.current)
      holdDelayRef.current = null
    }
    if (holdIntervalRef.current !== null) {
      window.clearInterval(holdIntervalRef.current)
      holdIntervalRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => stopLongPress()
  }, [stopLongPress])

  const loadSettings = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    setValidationErrorShown(false)
    try {
      const res = await getAdvancedSettings(isMultiModel)
      const loaded: UserAdvancedSettings = {
        ...DEFAULT_ADVANCED_SETTINGS,
        ...res.settings,
        image_gen_models: res.settings.image_gen_models ?? [],
        video_gen_models: res.settings.video_gen_models ?? [],
        audio_gen_models: res.settings.audio_gen_models ?? [],
      }
      setDraft(loaded)
      setBaselineSnap(snapshotSettings(loaded))
    } catch (err) {
      setLoadFailed(true)
      handleServerError(err, t('workspace.advancedSettings.loadFailedToast'))
    } finally {
      setLoading(false)
    }
  }, [isMultiModel, t])

  useEffect(() => {
    if (props.open) {
      void loadSettings()
    }
  }, [props.open, loadSettings])

  // Smooth-scroll to a specific row when directed from SkillsDialog / MemoryDialog
  useEffect(() => {
    if (!props.open || !props.scrollToRow || loading) return
    const timer = window.setTimeout(() => {
      const target = document.querySelector<HTMLElement>(
        `[data-adv-row="${props.scrollToRow}"]`
      )
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 80)
    return () => window.clearTimeout(timer)
  }, [props.open, props.scrollToRow, loading])

  const isDirty = useMemo(() => {
    if (!baselineSnap || loadFailed) return false
    return snapshotSettings(draft) !== baselineSnap
  }, [baselineSnap, draft, loadFailed])

  const deepResearchActive = draft.deep_research && !isMultiModel

  // Exact 70% effective chunk threshold calculation (matches backend 1:1)
  const cap70 = Math.floor(draft.max_submit_tokens * 0.7)
  const effectiveDocChunk = computeEffectiveChunkThreshold(
    draft.doc_chunk_threshold,
    draft.max_submit_tokens
  )
  const effectiveToolChunk = computeEffectiveChunkThreshold(
    draft.tool_chunk_threshold,
    draft.max_submit_tokens
  )

  const handleRequestClose = (nextOpen: boolean) => {
    if (nextOpen) {
      props.onOpenChange(true)
      return
    }
    if (isDirty) {
      setUnsavedCloseConfirmOpen(true)
      return
    }
    props.onOpenChange(false)
  }

  const handleDiscardAndClose = () => {
    setUnsavedCloseConfirmOpen(false)
    props.onOpenChange(false)
  }

  const adjustSubmitTokens = useCallback(
    (deltaSteps: number) => {
      const prev = draftRef.current
      let clampedToBudget = false
      let clampedChunk = false
      let nextSubmit = clamp(
        prev.max_submit_tokens + deltaSteps * 10_000,
        100_000,
        1_000_000
      )
      if (nextSubmit > prev.task_token_budget) {
        nextSubmit = clamp(prev.task_token_budget, 100_000, 1_000_000)
        clampedToBudget = true
      }
      let nextDoc = prev.doc_chunk_threshold
      let nextTool = prev.tool_chunk_threshold
      if (nextDoc > nextSubmit) {
        nextDoc = clamp(nextSubmit, 10_000, 1_000_000)
        clampedChunk = true
      }
      if (nextTool > nextSubmit) {
        nextTool = clamp(nextSubmit, 10_000, 1_000_000)
        clampedChunk = true
      }
      const next: UserAdvancedSettings = {
        ...prev,
        max_submit_tokens: nextSubmit,
        doc_chunk_threshold: nextDoc,
        tool_chunk_threshold: nextTool,
      }
      draftRef.current = next
      setDraft(next)
      if (clampedToBudget) {
        toast.info(t('workspace.advancedSettings.submitClampedToBudgetToast'))
      } else if (clampedChunk) {
        toast.info(t('workspace.advancedSettings.chunkClampedToSubmitToast'))
      }
    },
    [t]
  )

  const startSubmitLongPress = (deltaSteps: number) => {
    stopLongPress()
    adjustSubmitTokens(deltaSteps)
    holdDelayRef.current = window.setTimeout(() => {
      holdIntervalRef.current = window.setInterval(() => {
        adjustSubmitTokens(deltaSteps)
      }, 60)
    }, 400)
  }

  const adjustTaskBudget = (deltaSteps: number) => {
    const prev = draftRef.current
    let cascaded = false
    const nextBudget = clamp(
      prev.task_token_budget + deltaSteps * 100_000,
      500_000,
      3_000_000
    )
    let nextSubmit = prev.max_submit_tokens
    let nextDoc = prev.doc_chunk_threshold
    let nextTool = prev.tool_chunk_threshold
    if (nextSubmit > nextBudget) {
      nextSubmit = clamp(nextBudget, 100_000, 1_000_000)
      cascaded = true
    }
    if (nextDoc > nextSubmit) {
      nextDoc = clamp(nextSubmit, 10_000, 1_000_000)
      cascaded = true
    }
    if (nextTool > nextSubmit) {
      nextTool = clamp(nextSubmit, 10_000, 1_000_000)
      cascaded = true
    }
    const next: UserAdvancedSettings = {
      ...prev,
      task_token_budget: nextBudget,
      max_submit_tokens: nextSubmit,
      doc_chunk_threshold: nextDoc,
      tool_chunk_threshold: nextTool,
    }
    draftRef.current = next
    setDraft(next)
    if (cascaded) {
      toast.info(t('workspace.advancedSettings.budgetCascadeClampToast'))
    }
  }

  const adjustChunkThreshold = (
    field: 'doc_chunk_threshold' | 'tool_chunk_threshold',
    deltaSteps: number
  ) => {
    const prev = draftRef.current
    let exceeded = false
    let nextVal = clamp(prev[field] + deltaSteps * 10_000, 10_000, 1_000_000)
    if (nextVal > prev.max_submit_tokens) {
      nextVal = clamp(prev.max_submit_tokens, 10_000, 1_000_000)
      exceeded = true
    }
    const next: UserAdvancedSettings = { ...prev, [field]: nextVal }
    draftRef.current = next
    setDraft(next)
    if (exceeded) {
      toast.info(t('workspace.advancedSettings.chunkClampedToSubmitToast'))
    }
  }

  const handleToggleHistoryRecall = (checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
      history_recall: checked,
      // Strict dependency: turning History Recall OFF automatically turns Cross-Chat Recall OFF!
      cross_chat_recall: checked ? prev.cross_chat_recall : false,
    }))
  }

  const handleToggleCrossChatRecall = () => {
    if (!draft.history_recall) {
      toast.warning(
        t('workspace.advancedSettings.crossChatRequiresRecallToast')
      )
      return
    }
    setDraft((prev) => ({
      ...prev,
      cross_chat_recall: !prev.cross_chat_recall,
    }))
  }

  const handleToggleSmartContext = (nextVal: boolean) => {
    if (nextVal) {
      setDraft((prev) => ({ ...prev, smart_context_opt: true }))
      return
    }
    setSmartContextOffConfirmOpen(true)
  }

  const handleToggleDeepResearch = (nextVal: boolean) => {
    if (isMultiModel) return
    if (!nextVal) {
      setDraft((prev) => ({ ...prev, deep_research: false }))
      return
    }
    setDeepResearchConfirmOpen(true)
  }

  const handleResetDefaults = () => {
    setDraft((prev) => ({
      ...DEFAULT_ADVANCED_SETTINGS,
      user_id: prev.user_id,
    }))
    setValidationErrorShown(false)
  }

  const handleSave = async () => {
    if (saving || loading) return
    if (loadFailed) {
      toast.error(t('workspace.advancedSettings.loadFailSaveBlocked'))
      return
    }
    // Mandatory Model-Pick Validation for Image / Video / Audio generation (A16)
    const missingModelRows: Array<{ row: string; label: string }> = []
    if (draft.image_gen && draft.image_gen_models.length === 0) {
      missingModelRows.push({
        row: 'image_gen',
        label: t('workspace.advancedSettings.items.image_gen.label'),
      })
    }
    if (draft.video_gen && draft.video_gen_models.length === 0) {
      missingModelRows.push({
        row: 'video_gen',
        label: t('workspace.advancedSettings.items.video_gen.label'),
      })
    }
    if (draft.audio_gen && draft.audio_gen_models.length === 0) {
      missingModelRows.push({
        row: 'audio_gen',
        label: t('workspace.advancedSettings.items.audio_gen.label'),
      })
    }
    if (missingModelRows.length > 0) {
      setValidationErrorShown(true)
      const first = missingModelRows[0]
      toast.error(
        t('workspace.advancedSettings.missingModelValidationToast', {
          name: first.label,
        })
      )
      const el = document.querySelector<HTMLElement>(
        `[data-adv-row="${first.row}"]`
      )
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }

    setSaving(true)
    try {
      const saved = await saveAdvancedSettings(draft)
      setDraft(saved.settings)
      setBaselineSnap(snapshotSettings(saved.settings))
      toast.success(t('workspace.advancedSettings.saveSuccessToast'))
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(EVENT_ADVANCED_SETTINGS_SAVED, {
            detail: saved.settings,
          })
        )
      }
      props.onSaved?.(saved.settings)
      props.onOpenChange(false)
    } catch (err) {
      handleServerError(err, t('workspace.advancedSettings.saveFailedToast'))
    } finally {
      setSaving(false)
    }
  }

  const renderHelp = (itemKey: string, side: 'top' | 'bottom' = 'top') => (
    <HelpPopover
      title={t(`workspace.advancedSettings.items.${itemKey}.label`)}
      ariaLabel={t('workspace.advancedSettings.helpAria', {
        name: t(`workspace.advancedSettings.items.${itemKey}.label`),
      })}
      preferredSide={side}
      triggerClassName='adv-help-trigger'
    >
      <p>{t(`workspace.advancedSettings.items.${itemKey}.help`)}</p>
    </HelpPopover>
  )

  const renderTakeoverBadge = () =>
    deepResearchActive ? (
      <Badge
        variant='warning'
        data-testid='deep-research-takeover-badge'
        className='px-1.5 py-0 text-[10px]'
      >
        {t('workspace.advancedSettings.deepResearchTakeoverBadge')}
      </Badge>
    ) : null

  const mediaGenRows = [
    {
      key: 'image_gen' as const,
      kind: 'image' as const,
      icon: ImageIcon,
      enabled: draft.image_gen,
      countKey: 'max_image_gen' as const,
      countVal: draft.max_image_gen,
      countMax: 100,
      models: draft.image_gen_models,
      onToggle: (v: boolean) => setDraft((p) => ({ ...p, image_gen: v })),
      onCount: (v: number) =>
        setDraft((p) => ({ ...p, max_image_gen: clamp(v, 1, 100) })),
    },
    {
      key: 'video_gen' as const,
      kind: 'video' as const,
      icon: Video,
      enabled: draft.video_gen,
      countKey: 'max_video_gen' as const,
      countVal: draft.max_video_gen,
      countMax: 30,
      models: draft.video_gen_models,
      onToggle: (v: boolean) => setDraft((p) => ({ ...p, video_gen: v })),
      onCount: (v: number) =>
        setDraft((p) => ({ ...p, max_video_gen: clamp(v, 1, 30) })),
    },
    {
      key: 'audio_gen' as const,
      kind: 'audio' as const,
      icon: Mic,
      enabled: draft.audio_gen,
      countKey: 'max_audio_gen' as const,
      countVal: draft.max_audio_gen,
      countMax: 30,
      models: draft.audio_gen_models,
      onToggle: (v: boolean) => setDraft((p) => ({ ...p, audio_gen: v })),
      onCount: (v: number) =>
        setDraft((p) => ({ ...p, max_audio_gen: clamp(v, 1, 30) })),
    },
  ]

  let pickerSelectedModels: string[] = []
  if (pickerCategory === 'image') {
    pickerSelectedModels = draft.image_gen_models
  } else if (pickerCategory === 'video') {
    pickerSelectedModels = draft.video_gen_models
  } else if (pickerCategory === 'audio') {
    pickerSelectedModels = draft.audio_gen_models
  }

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={handleRequestClose}
        title={
          <div className='flex items-center justify-between gap-3 pr-6'>
            <span className='inline-flex items-center gap-2'>
              <Wrench className='size-4 text-sky-500' aria-hidden='true' />
              <span>{t('workspace.advancedSettings.dialogTitle')}</span>
            </span>
            <Button
              type='button'
              size='sm'
              variant='outline'
              disabled={loading || loadFailed}
              data-testid='adv-reset-defaults-btn'
              onClick={handleResetDefaults}
              className='h-7 gap-1 rounded-full px-2.5 text-xs'
            >
              <RotateCcw className='size-3' aria-hidden='true' />
              <span>{t('workspace.advancedSettings.resetDefaults')}</span>
            </Button>
          </div>
        }
        description={
          <span
            data-testid='adv-header-fixed-rules'
            className='text-muted-foreground mt-1 block space-y-0.5 text-xs leading-relaxed'
          >
            <span className='block'>
              1. {t('workspace.advancedSettings.headerLine1')}
            </span>
            <span className='block'>
              2. {t('workspace.advancedSettings.headerLine2')}
            </span>
            <span className='block'>
              3. {t('workspace.advancedSettings.headerLine3')}
            </span>
          </span>
        }
        contentClassName='sm:max-w-3xl'
        contentHeight='68vh'
        footer={
          <div className='flex w-full flex-wrap items-center justify-between gap-2'>
            {loadFailed ? (
              <div
                data-testid='adv-load-fail-lock'
                className='text-destructive flex items-center gap-2 text-xs'
              >
                <AlertTriangle className='size-4 shrink-0' aria-hidden='true' />
                <span>
                  {t('workspace.advancedSettings.loadFailSaveBlocked')}
                </span>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  data-testid='adv-reload-btn'
                  disabled={loading}
                  onClick={() => void loadSettings()}
                  className='h-7 gap-1 text-xs'
                >
                  <RefreshCw className='size-3' aria-hidden='true' />
                  <span>{t('workspace.advancedSettings.reloadBtn')}</span>
                </Button>
              </div>
            ) : (
              <span className='text-muted-foreground text-xs'>
                {isDirty
                  ? t('workspace.advancedSettings.unsavedIndicator')
                  : t('workspace.advancedSettings.syncedIndicator')}
              </span>
            )}
            <div className='flex items-center gap-2'>
              <Button
                type='button'
                variant='ghost'
                size='sm'
                onClick={() => handleRequestClose(false)}
              >
                {t('workspace.common.cancel')}
              </Button>
              <Button
                type='button'
                size='sm'
                data-testid='adv-save-btn'
                disabled={saving || loading || loadFailed}
                onClick={() => void handleSave()}
                className='gap-1.5'
              >
                <Save className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.advancedSettings.saveBtn')}</span>
              </Button>
            </div>
          </div>
        }
      >
        <div data-testid='advanced-settings-body' className='space-y-5 text-xs'>
          {/* =============================================================== */}
          {/* SECTION 1: SMART TOOLS (15 items)                               */}
          {/* =============================================================== */}
          <section className='border-border bg-card/50 space-y-2.5 rounded-2xl border p-4'>
            <div className='flex items-center gap-1.5 text-sm font-semibold'>
              <Sparkles className='size-4 text-sky-500' aria-hidden='true' />
              <span>{t('workspace.advancedSettings.sectionSmartTools')}</span>
            </div>

            {/* 1. Web Search + 2. Max Search Count */}
            <div
              data-adv-row='web_search'
              data-takeover={deepResearchActive ? 'true' : 'false'}
              className={cn(
                'border-border/60 rounded-xl border p-3 transition-opacity',
                deepResearchActive && 'bg-muted/40 opacity-65'
              )}
            >
              <div className='flex items-center justify-between gap-2'>
                <div className='flex flex-wrap items-center gap-1.5'>
                  <Search
                    className='size-3.5 text-sky-500'
                    aria-hidden='true'
                  />
                  <span className='font-medium'>
                    {t('workspace.advancedSettings.items.web_search.label')}
                  </span>
                  <Badge
                    variant='secondary'
                    className='px-1.5 py-0 text-[10px]'
                  >
                    {t('workspace.advancedSettings.freeTag')}
                  </Badge>
                  {renderTakeoverBadge()}
                  {renderHelp('web_search', 'bottom')}
                </div>
                <Switch
                  data-testid='adv-switch-web_search'
                  checked={deepResearchActive ? true : draft.web_search}
                  disabled={deepResearchActive}
                  onCheckedChange={(checked) =>
                    setDraft((p) => ({ ...p, web_search: checked }))
                  }
                />
              </div>

              {(deepResearchActive || draft.web_search) && (
                <div
                  data-adv-row='max_search_count'
                  className='border-border/50 mt-2.5 flex items-center justify-between gap-2 border-t pt-2.5'
                >
                  <div className='flex items-center gap-1.5'>
                    <span className='text-muted-foreground'>
                      {t(
                        'workspace.advancedSettings.items.max_search_count.label'
                      )}
                    </span>
                    {renderTakeoverBadge()}
                    {renderHelp('max_search_count', 'bottom')}
                  </div>
                  <div className='flex items-center gap-1.5'>
                    <Button
                      type='button'
                      size='icon'
                      variant='outline'
                      className='size-6'
                      disabled={
                        deepResearchActive || draft.max_search_count <= 1
                      }
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          max_search_count: clamp(
                            p.max_search_count - 1,
                            1,
                            20
                          ),
                        }))
                      }
                    >
                      −
                    </Button>
                    <span
                      data-testid='adv-val-max_search_count'
                      className='w-8 text-center font-medium tabular-nums'
                    >
                      {formatNumber(
                        deepResearchActive ? 20 : draft.max_search_count,
                        locale
                      )}
                    </span>
                    <Button
                      type='button'
                      size='icon'
                      variant='outline'
                      className='size-6'
                      disabled={
                        deepResearchActive || draft.max_search_count >= 20
                      }
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          max_search_count: clamp(
                            p.max_search_count + 1,
                            1,
                            20
                          ),
                        }))
                      }
                    >
                      +
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Web Fetch */}
            <div
              data-adv-row='web_fetch'
              data-takeover={deepResearchActive ? 'true' : 'false'}
              className={cn(
                'border-border/60 flex items-center justify-between gap-2 rounded-xl border p-3 transition-opacity',
                deepResearchActive && 'bg-muted/40 opacity-65'
              )}
            >
              <div className='flex flex-wrap items-center gap-1.5'>
                <Globe className='size-3.5 text-sky-500' aria-hidden='true' />
                <span className='font-medium'>
                  {t('workspace.advancedSettings.items.web_fetch.label')}
                </span>
                <Badge variant='secondary' className='px-1.5 py-0 text-[10px]'>
                  {t('workspace.advancedSettings.freeTag')}
                </Badge>
                {renderTakeoverBadge()}
                {renderHelp('web_fetch', 'bottom')}
              </div>
              <Switch
                data-testid='adv-switch-web_fetch'
                checked={deepResearchActive ? true : draft.web_fetch}
                disabled={deepResearchActive}
                onCheckedChange={(checked) =>
                  setDraft((p) => ({ ...p, web_fetch: checked }))
                }
              />
            </div>

            {/* 4. Carry History + 5. History Turns (Auto / 1..50) */}
            <div
              data-adv-row='carry_history'
              className='border-border/60 rounded-xl border p-3'
            >
              <div className='flex items-center justify-between gap-2'>
                <div className='flex flex-wrap items-center gap-1.5'>
                  <History
                    className='size-3.5 text-sky-500'
                    aria-hidden='true'
                  />
                  <span className='font-medium'>
                    {t('workspace.advancedSettings.items.carry_history.label')}
                  </span>
                  {renderHelp('carry_history', 'bottom')}
                </div>
                <Switch
                  data-testid='adv-switch-carry_history'
                  checked={draft.carry_history}
                  onCheckedChange={(checked) =>
                    setDraft((p) => ({ ...p, carry_history: checked }))
                  }
                />
              </div>

              {draft.carry_history ? (
                <div
                  data-adv-row='history_turns'
                  className='border-border/50 mt-2.5 flex items-center justify-between gap-2 border-t pt-2.5'
                >
                  <div className='flex items-center gap-1.5'>
                    <span className='text-muted-foreground'>
                      {t(
                        'workspace.advancedSettings.items.history_turns.label'
                      )}
                    </span>
                    {renderHelp('history_turns', 'bottom')}
                  </div>
                  <div className='flex items-center gap-1.5'>
                    <Button
                      type='button'
                      size='icon'
                      variant='outline'
                      className='size-6'
                      disabled={draft.history_turns <= 0}
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          history_turns: clamp(p.history_turns - 1, 0, 50),
                        }))
                      }
                    >
                      −
                    </Button>
                    <span
                      data-testid='adv-val-history_turns'
                      className='min-w-12 text-center font-medium tabular-nums'
                    >
                      {draft.history_turns === 0
                        ? t('workspace.advancedSettings.autoTurnsLabel')
                        : formatNumber(draft.history_turns, locale)}
                    </span>
                    <Button
                      type='button'
                      size='icon'
                      variant='outline'
                      className='size-6'
                      disabled={draft.history_turns >= 50}
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          history_turns: clamp(p.history_turns + 1, 0, 50),
                        }))
                      }
                    >
                      +
                    </Button>
                  </div>
                </div>
              ) : (
                <p
                  data-testid='adv-carry-history-off-hint'
                  className='mt-2 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300'
                >
                  {!draft.history_recall
                    ? t('workspace.advancedSettings.carryHistoryAllOffHint')
                    : t(
                        'workspace.advancedSettings.carryHistoryOffWithRecallHint'
                      )}
                </p>
              )}
            </div>

            {/* 6. History Recall */}
            <div
              data-adv-row='history_recall'
              className='border-border/60 flex items-center justify-between gap-2 rounded-xl border p-3'
            >
              <div className='flex flex-wrap items-center gap-1.5'>
                <Clock className='size-3.5 text-sky-500' aria-hidden='true' />
                <span className='font-medium'>
                  {t('workspace.advancedSettings.items.history_recall.label')}
                </span>
                <Badge variant='secondary' className='px-1.5 py-0 text-[10px]'>
                  {t('workspace.advancedSettings.freeTag')}
                </Badge>
                {renderHelp('history_recall')}
              </div>
              <Switch
                data-testid='adv-switch-history_recall'
                checked={draft.history_recall}
                onCheckedChange={handleToggleHistoryRecall}
              />
            </div>

            {/* 7. Long-Term Memory */}
            <div
              data-adv-row='long_term_memory'
              className='border-border/60 flex items-center justify-between gap-2 rounded-xl border p-3'
            >
              <div className='flex flex-wrap items-center gap-1.5'>
                <Brain
                  className='size-3.5 text-purple-500'
                  aria-hidden='true'
                />
                <span className='font-medium'>
                  {t('workspace.advancedSettings.items.long_term_memory.label')}
                </span>
                <Badge variant='secondary' className='px-1.5 py-0 text-[10px]'>
                  {t('workspace.advancedSettings.freeTag')}
                </Badge>
                {renderHelp('long_term_memory')}
              </div>
              <Switch
                data-testid='adv-switch-long_term_memory'
                checked={draft.long_term_memory}
                onCheckedChange={(checked) =>
                  setDraft((p) => ({ ...p, long_term_memory: checked }))
                }
              />
            </div>

            {/* 8. Auto Recall (<= 2,500 tokens) */}
            <div
              data-adv-row='auto_recall'
              className='border-border/60 flex items-center justify-between gap-2 rounded-xl border p-3'
            >
              <div className='flex flex-wrap items-center gap-1.5'>
                <Sparkles
                  className='size-3.5 text-purple-500'
                  aria-hidden='true'
                />
                <span className='font-medium'>
                  {t('workspace.advancedSettings.items.auto_recall.label')}
                </span>
                <Badge variant='secondary' className='px-1.5 py-0 text-[10px]'>
                  {t('workspace.advancedSettings.freeTag')}
                </Badge>
                {renderHelp('auto_recall')}
              </div>
              <Switch
                data-testid='adv-switch-auto_recall'
                checked={draft.auto_recall}
                onCheckedChange={(checked) =>
                  setDraft((p) => ({ ...p, auto_recall: checked }))
                }
              />
            </div>

            {/* 9. Cross-Conversation Recall (strictly dependent on History Recall!) */}
            <div
              data-adv-row='cross_chat_recall'
              className={cn(
                'border-border/60 rounded-xl border p-3',
                !draft.history_recall && 'opacity-70'
              )}
            >
              <div
                onClick={() => {
                  if (!draft.history_recall) {
                    toast.warning(
                      t(
                        'workspace.advancedSettings.crossChatRequiresRecallToast'
                      )
                    )
                  }
                }}
                className='flex items-center justify-between gap-2'
              >
                <div className='flex flex-wrap items-center gap-1.5'>
                  <Network
                    className='size-3.5 text-sky-500'
                    aria-hidden='true'
                  />
                  <span className='font-medium'>
                    {t(
                      'workspace.advancedSettings.items.cross_chat_recall.label'
                    )}
                  </span>
                  {renderHelp('cross_chat_recall')}
                </div>
                <button
                  type='button'
                  role='switch'
                  data-testid='adv-switch-cross_chat_recall'
                  aria-checked={draft.history_recall && draft.cross_chat_recall}
                  aria-disabled={!draft.history_recall}
                  onClick={(e) => {
                    e.stopPropagation()
                    handleToggleCrossChatRecall()
                  }}
                  className={cn(
                    'relative inline-flex h-[18.4px] w-[32px] shrink-0 items-center rounded-full border border-transparent transition-colors',
                    draft.history_recall && draft.cross_chat_recall
                      ? 'bg-primary'
                      : 'bg-input',
                    !draft.history_recall && 'cursor-not-allowed opacity-50'
                  )}
                >
                  <span
                    className={cn(
                      'bg-background pointer-events-none block size-4 rounded-full transition-transform',
                      draft.history_recall && draft.cross_chat_recall
                        ? 'translate-x-[14px]'
                        : 'translate-x-0'
                    )}
                  />
                </button>
              </div>
              {!draft.history_recall && (
                <p
                  data-testid='adv-cross-chat-dep-hint'
                  className='text-muted-foreground mt-1.5 text-[11px]'
                >
                  {t('workspace.advancedSettings.crossChatRequiresRecallToast')}
                </p>
              )}
              {draft.history_recall && draft.cross_chat_recall && (
                <p
                  data-testid='adv-cross-chat-privacy-hint'
                  className='mt-1.5 rounded-lg bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-700 dark:text-sky-300'
                >
                  {t('workspace.advancedSettings.crossChatPrivacyNotice')}
                </p>
              )}
            </div>

            {/* 10. Memory Background Tidy */}
            <div
              data-adv-row='memory_bg_tidy'
              className='border-border/60 flex items-center justify-between gap-2 rounded-xl border p-3'
            >
              <div className='flex flex-wrap items-center gap-1.5'>
                <Wand2
                  className='size-3.5 text-purple-500'
                  aria-hidden='true'
                />
                <span className='font-medium'>
                  {t('workspace.advancedSettings.items.memory_bg_tidy.label')}
                </span>
                <Badge variant='secondary' className='px-1.5 py-0 text-[10px]'>
                  {t('workspace.advancedSettings.freeTag')}
                </Badge>
                {renderHelp('memory_bg_tidy')}
              </div>
              <Switch
                data-testid='adv-switch-memory_bg_tidy'
                checked={draft.memory_bg_tidy}
                onCheckedChange={(checked) =>
                  setDraft((p) => ({ ...p, memory_bg_tidy: checked }))
                }
              />
            </div>

            {/* 11. Smart Context Optimization + 12. Doc Chunk Threshold + 13. Tool Chunk Threshold */}
            <div
              data-adv-row='smart_context_opt'
              className='border-border/60 rounded-xl border p-3'
            >
              <div className='flex items-center justify-between gap-2'>
                <div className='flex flex-wrap items-center gap-1.5'>
                  <Layers
                    className='size-3.5 text-emerald-500'
                    aria-hidden='true'
                  />
                  <span className='font-medium'>
                    {t(
                      'workspace.advancedSettings.items.smart_context_opt.label'
                    )}
                  </span>
                  <Badge
                    variant='secondary'
                    className='px-1.5 py-0 text-[10px]'
                  >
                    {t('workspace.advancedSettings.freeTag')}
                  </Badge>
                  {renderHelp('smart_context_opt')}
                </div>
                <Switch
                  data-testid='adv-switch-smart_context_opt'
                  checked={draft.smart_context_opt}
                  onCheckedChange={handleToggleSmartContext}
                />
              </div>

              {draft.smart_context_opt && (
                <div className='border-border/50 mt-2.5 space-y-2.5 border-t pt-2.5'>
                  {/* 12. Doc Chunk Threshold */}
                  <div data-adv-row='doc_chunk_threshold' className='space-y-1'>
                    <div className='flex items-center justify-between gap-2'>
                      <div className='flex items-center gap-1.5'>
                        <span className='text-muted-foreground'>
                          {t(
                            'workspace.advancedSettings.items.doc_chunk_threshold.label'
                          )}
                        </span>
                        {renderHelp('doc_chunk_threshold')}
                      </div>
                      <div className='flex items-center gap-1.5'>
                        <Button
                          type='button'
                          size='icon'
                          variant='outline'
                          className='size-6'
                          disabled={draft.doc_chunk_threshold <= 10_000}
                          onClick={() =>
                            adjustChunkThreshold('doc_chunk_threshold', -1)
                          }
                        >
                          −
                        </Button>
                        <span
                          data-testid='adv-val-doc_chunk_threshold'
                          className='min-w-20 text-center font-medium tabular-nums'
                        >
                          {formatNumber(draft.doc_chunk_threshold, locale)}
                        </span>
                        <Button
                          type='button'
                          size='icon'
                          variant='outline'
                          className='size-6'
                          data-testid='adv-inc-doc_chunk_threshold'
                          disabled={
                            draft.doc_chunk_threshold >=
                            Math.min(1_000_000, draft.max_submit_tokens)
                          }
                          onClick={() =>
                            adjustChunkThreshold('doc_chunk_threshold', 1)
                          }
                        >
                          +
                        </Button>
                      </div>
                    </div>
                    {draft.doc_chunk_threshold > cap70 ? (
                      <p
                        data-testid='adv-effective-doc-chunk-hint'
                        className='text-[11px] text-amber-600 dark:text-amber-300'
                      >
                        {t(
                          'workspace.advancedSettings.effectiveThresholdHint',
                          {
                            value: formatNumber(effectiveDocChunk, locale),
                          }
                        )}
                      </p>
                    ) : null}
                  </div>

                  {/* 13. Tool Result Chunk Threshold */}
                  <div
                    data-adv-row='tool_chunk_threshold'
                    className='space-y-1'
                  >
                    <div className='flex items-center justify-between gap-2'>
                      <div className='flex items-center gap-1.5'>
                        <span className='text-muted-foreground'>
                          {t(
                            'workspace.advancedSettings.items.tool_chunk_threshold.label'
                          )}
                        </span>
                        {renderHelp('tool_chunk_threshold')}
                      </div>
                      <div className='flex items-center gap-1.5'>
                        <Button
                          type='button'
                          size='icon'
                          variant='outline'
                          className='size-6'
                          disabled={draft.tool_chunk_threshold <= 10_000}
                          onClick={() =>
                            adjustChunkThreshold('tool_chunk_threshold', -1)
                          }
                        >
                          −
                        </Button>
                        <span
                          data-testid='adv-val-tool_chunk_threshold'
                          className='min-w-20 text-center font-medium tabular-nums'
                        >
                          {formatNumber(draft.tool_chunk_threshold, locale)}
                        </span>
                        <Button
                          type='button'
                          size='icon'
                          variant='outline'
                          className='size-6'
                          data-testid='adv-inc-tool_chunk_threshold'
                          disabled={
                            draft.tool_chunk_threshold >=
                            Math.min(1_000_000, draft.max_submit_tokens)
                          }
                          onClick={() =>
                            adjustChunkThreshold('tool_chunk_threshold', 1)
                          }
                        >
                          +
                        </Button>
                      </div>
                    </div>
                    {draft.tool_chunk_threshold > cap70 ? (
                      <p
                        data-testid='adv-effective-tool-chunk-hint'
                        className='text-[11px] text-amber-600 dark:text-amber-300'
                      >
                        {t(
                          'workspace.advancedSettings.effectiveThresholdHint',
                          {
                            value: formatNumber(effectiveToolChunk, locale),
                          }
                        )}
                      </p>
                    ) : null}
                  </div>
                </div>
              )}
            </div>

            {/* 14. Large Doc Auto Summary */}
            <div
              data-adv-row='doc_auto_summary'
              className='border-border/60 flex items-center justify-between gap-2 rounded-xl border p-3'
            >
              <div className='flex flex-wrap items-center gap-1.5'>
                <FileText
                  className='size-3.5 text-amber-500'
                  aria-hidden='true'
                />
                <span className='font-medium'>
                  {t('workspace.advancedSettings.items.doc_auto_summary.label')}
                </span>
                <Badge variant='outline' className='px-1.5 py-0 text-[10px]'>
                  {t('workspace.advancedSettings.modelBilledTag')}
                </Badge>
                {renderHelp('doc_auto_summary')}
              </div>
              <Switch
                data-testid='adv-switch-doc_auto_summary'
                checked={draft.doc_auto_summary}
                onCheckedChange={(checked) =>
                  setDraft((p) => ({ ...p, doc_auto_summary: checked }))
                }
              />
            </div>

            {/* 15. Deep Research */}
            <div
              data-adv-row='deep_research'
              className={cn(
                'border-border/60 rounded-xl border p-3',
                isMultiModel && 'opacity-65'
              )}
            >
              <div className='flex items-center justify-between gap-2'>
                <div className='flex flex-wrap items-center gap-1.5'>
                  <Flame
                    className='size-3.5 text-rose-500'
                    aria-hidden='true'
                  />
                  <span className='font-medium'>
                    {t('workspace.advancedSettings.items.deep_research.label')}
                  </span>
                  <Badge
                    variant='destructive'
                    className='px-1.5 py-0 text-[10px]'
                  >
                    {t('workspace.advancedSettings.highCostTag')}
                  </Badge>
                  {renderHelp('deep_research')}
                </div>
                <Switch
                  data-testid='adv-switch-deep_research'
                  checked={deepResearchActive}
                  disabled={isMultiModel}
                  onCheckedChange={handleToggleDeepResearch}
                />
              </div>
              {isMultiModel && (
                <p
                  data-testid='adv-deep-research-multimodel-hint'
                  className='text-muted-foreground mt-1.5 text-[11px]'
                >
                  {t('workspace.advancedSettings.deepResearchSingleModelOnly')}
                </p>
              )}
              {!isMultiModel && deepResearchActive && (
                <p
                  data-testid='adv-deep-research-active-hint'
                  className='mt-1.5 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-600 dark:text-rose-300'
                >
                  {t('workspace.advancedSettings.deepResearchActiveHint')}
                </p>
              )}
            </div>
          </section>

          {/* =============================================================== */}
          {/* SECTION 2: AI GENERATION (11 items)                             */}
          {/* =============================================================== */}
          <section className='border-border bg-card/50 space-y-2.5 rounded-2xl border p-4'>
            <div className='flex items-center gap-1.5 text-sm font-semibold'>
              <Wand2 className='size-4 text-purple-500' aria-hidden='true' />
              <span>{t('workspace.advancedSettings.sectionAiGeneration')}</span>
            </div>

            {/* 16–21: Image / Video / Audio Gen (Shared Quota + Mandatory Model Picker) */}
            {mediaGenRows.map((row) => {
              const Icon = row.icon
              const invalid =
                validationErrorShown && row.enabled && row.models.length === 0
              return (
                <div
                  key={row.key}
                  data-adv-row={row.key}
                  className={cn(
                    'rounded-xl border p-3 transition-colors',
                    invalid
                      ? 'border-destructive bg-destructive/5'
                      : 'border-border/60'
                  )}
                >
                  <div className='flex items-center justify-between gap-2'>
                    <div className='flex flex-wrap items-center gap-1.5'>
                      <Icon
                        className='size-3.5 text-purple-500'
                        aria-hidden='true'
                      />
                      <span className='font-medium'>
                        {t(`workspace.advancedSettings.items.${row.key}.label`)}
                      </span>
                      <Badge
                        variant='outline'
                        className='gap-0.5 border-amber-500/40 bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-600 dark:text-amber-300'
                      >
                        <DollarSign className='size-2.5' aria-hidden='true' />
                        {t('workspace.advancedSettings.modelBilledTag')}
                      </Badge>
                      {renderHelp(row.key)}
                    </div>
                    <Switch
                      data-testid={`adv-switch-${row.key}`}
                      checked={row.enabled}
                      onCheckedChange={row.onToggle}
                    />
                  </div>

                  {row.enabled && (
                    <div className='border-border/50 mt-2.5 space-y-2 border-t pt-2.5'>
                      {/* Shared max count per message */}
                      <div className='flex items-center justify-between gap-2'>
                        <div className='flex items-center gap-1.5'>
                          <span className='text-muted-foreground'>
                            {t(
                              `workspace.advancedSettings.items.${row.countKey}.label`
                            )}
                          </span>
                          {renderHelp(row.countKey)}
                        </div>
                        <div className='flex items-center gap-1.5'>
                          <Button
                            type='button'
                            size='icon'
                            variant='outline'
                            className='size-6'
                            disabled={row.countVal <= 1}
                            onClick={() => row.onCount(row.countVal - 1)}
                          >
                            −
                          </Button>
                          <span
                            data-testid={`adv-val-${row.countKey}`}
                            className='w-8 text-center font-medium tabular-nums'
                          >
                            {formatNumber(row.countVal, locale)}
                          </span>
                          <Button
                            type='button'
                            size='icon'
                            variant='outline'
                            className='size-6'
                            disabled={row.countVal >= row.countMax}
                            onClick={() => row.onCount(row.countVal + 1)}
                          >
                            +
                          </Button>
                        </div>
                      </div>

                      {/* Authorized model multi-select */}
                      <div className='flex items-center justify-between gap-2'>
                        <div className='flex items-center gap-1.5'>
                          <span className='text-muted-foreground'>
                            {t(
                              'workspace.advancedSettings.items.gen_models.label'
                            )}
                          </span>
                          {renderHelp('gen_models')}
                        </div>
                        <Button
                          type='button'
                          size='sm'
                          variant='outline'
                          data-testid={`adv-pick-models-${row.kind}`}
                          onClick={() => setPickerCategory(row.kind)}
                          className='h-7 gap-1 rounded-full px-2.5 text-xs'
                        >
                          <span>
                            {row.models.length > 0
                              ? t('workspace.advancedSettings.selectedCount', {
                                  count: formatNumber(
                                    row.models.length,
                                    locale
                                  ),
                                })
                              : t('workspace.advancedSettings.pickModelsBtn')}
                          </span>
                          <ChevronRight className='size-3' aria-hidden='true' />
                        </Button>
                      </div>

                      {row.models.length === 0 ? (
                        <p
                          data-testid={`adv-missing-model-hint-${row.key}`}
                          className={cn(
                            'text-[11px]',
                            invalid
                              ? 'text-destructive font-medium'
                              : 'text-amber-600 dark:text-amber-300'
                          )}
                        >
                          {t('workspace.advancedSettings.noModelSelectedHint')}
                        </p>
                      ) : null}
                    </div>
                  )}
                </div>
              )
            })}

            {/* 22–26: Doc Gen, Media Process, Mindmap, Chart, Webpage */}
            {(
              [
                { key: 'doc_gen', icon: FileText },
                { key: 'media_process', icon: Film },
                { key: 'mindmap', icon: Network },
                { key: 'chart', icon: BarChart3 },
                { key: 'webpage', icon: Globe },
              ] as const
            ).map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.key}
                  data-adv-row={item.key}
                  className='border-border/60 flex items-center justify-between gap-2 rounded-xl border p-3'
                >
                  <div className='flex flex-wrap items-center gap-1.5'>
                    <Icon
                      className='size-3.5 text-emerald-500'
                      aria-hidden='true'
                    />
                    <span className='font-medium'>
                      {t(`workspace.advancedSettings.items.${item.key}.label`)}
                    </span>
                    <Badge
                      variant='secondary'
                      className='px-1.5 py-0 text-[10px]'
                    >
                      {t('workspace.advancedSettings.freeTag')}
                    </Badge>
                    {renderHelp(item.key)}
                  </div>
                  <Switch
                    data-testid={`adv-switch-${item.key}`}
                    checked={draft[item.key]}
                    onCheckedChange={(checked) =>
                      setDraft((p) => ({ ...p, [item.key]: checked }))
                    }
                  />
                </div>
              )
            })}
          </section>

          {/* =============================================================== */}
          {/* SECTION 3: CONSUMPTION CONTROL (3 items)                        */}
          {/* =============================================================== */}
          <section className='border-border bg-card/50 space-y-2.5 rounded-2xl border p-4'>
            <div className='flex items-center gap-1.5 text-sm font-semibold'>
              <Cpu className='size-4 text-amber-500' aria-hidden='true' />
              <span>
                {t('workspace.advancedSettings.sectionConsumptionControl')}
              </span>
            </div>

            {/* 27. Max Tool Loops (1–100, default 30 — 4th row taken over by Deep Research!) */}
            <div
              data-adv-row='max_tool_loops'
              data-takeover={deepResearchActive ? 'true' : 'false'}
              className={cn(
                'border-border/60 flex items-center justify-between gap-2 rounded-xl border p-3 transition-opacity',
                deepResearchActive && 'bg-muted/40 opacity-65'
              )}
            >
              <div className='flex flex-wrap items-center gap-1.5'>
                <span className='font-medium'>
                  {t('workspace.advancedSettings.items.max_tool_loops.label')}
                </span>
                {renderTakeoverBadge()}
                {renderHelp('max_tool_loops', 'top')}
              </div>
              <div className='flex items-center gap-1.5'>
                <Button
                  type='button'
                  size='icon'
                  variant='outline'
                  className='size-6'
                  disabled={deepResearchActive || draft.max_tool_loops <= 1}
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      max_tool_loops: clamp(p.max_tool_loops - 1, 1, 100),
                    }))
                  }
                >
                  −
                </Button>
                <span
                  data-testid='adv-val-max_tool_loops'
                  className='w-10 text-center font-medium tabular-nums'
                >
                  {formatNumber(
                    deepResearchActive ? 60 : draft.max_tool_loops,
                    locale
                  )}
                </span>
                <Button
                  type='button'
                  size='icon'
                  variant='outline'
                  className='size-6'
                  disabled={deepResearchActive || draft.max_tool_loops >= 100}
                  onClick={() =>
                    setDraft((p) => ({
                      ...p,
                      max_tool_loops: clamp(p.max_tool_loops + 1, 1, 100),
                    }))
                  }
                >
                  +
                </Button>
              </div>
            </div>

            {/* 28. Max Submit Tokens (100K–1M, step 10K, exact 400ms -> 60ms long-press stepper!) */}
            <div
              data-adv-row='max_submit_tokens'
              className='border-border/60 flex items-center justify-between gap-2 rounded-xl border p-3'
            >
              <div className='flex flex-wrap items-center gap-1.5'>
                <span className='font-medium'>
                  {t(
                    'workspace.advancedSettings.items.max_submit_tokens.label'
                  )}
                </span>
                {renderHelp('max_submit_tokens', 'top')}
              </div>
              <div className='flex items-center gap-1.5'>
                <Button
                  type='button'
                  size='icon'
                  variant='outline'
                  className='size-7 select-none'
                  data-testid='adv-dec-max_submit_tokens'
                  aria-label={`${t('workspace.advancedSettings.items.max_submit_tokens.label')} -`}
                  disabled={draft.max_submit_tokens <= 100_000}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    startSubmitLongPress(-1)
                  }}
                  onPointerUp={stopLongPress}
                  onPointerLeave={stopLongPress}
                  onPointerCancel={stopLongPress}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      adjustSubmitTokens(-1)
                    }
                  }}
                >
                  −
                </Button>
                <span
                  data-testid='adv-val-max_submit_tokens'
                  className='min-w-24 text-center font-medium tabular-nums'
                >
                  {formatNumber(draft.max_submit_tokens, locale)} tokens
                </span>
                <Button
                  type='button'
                  size='icon'
                  variant='outline'
                  className='size-7 select-none'
                  data-testid='adv-inc-max_submit_tokens'
                  aria-label={`${t('workspace.advancedSettings.items.max_submit_tokens.label')} +`}
                  disabled={
                    draft.max_submit_tokens >=
                    Math.min(1_000_000, draft.task_token_budget)
                  }
                  onPointerDown={(e) => {
                    e.preventDefault()
                    startSubmitLongPress(1)
                  }}
                  onPointerUp={stopLongPress}
                  onPointerLeave={stopLongPress}
                  onPointerCancel={stopLongPress}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      adjustSubmitTokens(1)
                    }
                  }}
                >
                  +
                </Button>
              </div>
            </div>

            {/* 29. Task Total Token Budget (500K–3M, step 100K, cascades clamp downward) */}
            <div
              data-adv-row='task_token_budget'
              className='border-border/60 flex items-center justify-between gap-2 rounded-xl border p-3'
            >
              <div className='flex flex-wrap items-center gap-1.5'>
                <span className='font-medium'>
                  {t(
                    'workspace.advancedSettings.items.task_token_budget.label'
                  )}
                </span>
                {renderHelp('task_token_budget', 'top')}
              </div>
              <div className='flex items-center gap-1.5'>
                <Button
                  type='button'
                  size='icon'
                  variant='outline'
                  className='size-7'
                  data-testid='adv-dec-task_token_budget'
                  disabled={draft.task_token_budget <= 500_000}
                  onClick={() => adjustTaskBudget(-1)}
                >
                  −
                </Button>
                <span
                  data-testid='adv-val-task_token_budget'
                  className='min-w-24 text-center font-medium tabular-nums'
                >
                  {formatNumber(draft.task_token_budget, locale)} tokens
                </span>
                <Button
                  type='button'
                  size='icon'
                  variant='outline'
                  className='size-7'
                  data-testid='adv-inc-task_token_budget'
                  disabled={draft.task_token_budget >= 3_000_000}
                  onClick={() => adjustTaskBudget(1)}
                >
                  +
                </Button>
              </div>
            </div>
          </section>
        </div>
      </Dialog>

      {/* Confirmation 1: Deep Research High-Consumption Modal */}
      <ConfirmDialog
        open={deepResearchConfirmOpen}
        onOpenChange={setDeepResearchConfirmOpen}
        title={t('workspace.advancedSettings.deepResearchConfirmTitle')}
        desc={t('workspace.advancedSettings.deepResearchConfirmDesc')}
        cancelBtnText={t('workspace.common.cancel')}
        confirmText={t('workspace.advancedSettings.deepResearchConfirmOk')}
        handleConfirm={() => {
          setDeepResearchConfirmOpen(false)
          setDraft((p) => ({ ...p, deep_research: true }))
        }}
      />

      {/* Confirmation 2: Smart Context Optimization OFF 3-Paragraph Risk Modal */}
      <ConfirmDialog
        open={smartContextOffConfirmOpen}
        onOpenChange={setSmartContextOffConfirmOpen}
        destructive
        title={t('workspace.advancedSettings.smartContextOffConfirmTitle')}
        desc={
          <div
            data-testid='smart-context-risk-paragraphs'
            className='space-y-2 text-xs leading-relaxed'
          >
            <p>{t('workspace.advancedSettings.smartContextOffRisk1')}</p>
            <p>{t('workspace.advancedSettings.smartContextOffRisk2')}</p>
            <p>{t('workspace.advancedSettings.smartContextOffRisk3')}</p>
          </div>
        }
        cancelBtnText={t('workspace.advancedSettings.keepEnabledBtn')}
        confirmText={t('workspace.advancedSettings.confirmTurnOffBtn')}
        handleConfirm={() => {
          setSmartContextOffConfirmOpen(false)
          setDraft((p) => ({ ...p, smart_context_opt: false }))
        }}
      />

      {/* Confirmation 3: Unsaved Changes Close Guard (`继续编辑 / 放弃修改`) */}
      <ConfirmDialog
        open={unsavedCloseConfirmOpen}
        onOpenChange={setUnsavedCloseConfirmOpen}
        destructive
        title={t('workspace.advancedSettings.unsavedCloseTitle')}
        desc={t('workspace.advancedSettings.unsavedCloseDesc')}
        cancelBtnText={t('workspace.advancedSettings.continueEditingBtn')}
        confirmText={t('workspace.advancedSettings.discardChangesBtn')}
        handleConfirm={handleDiscardAndClose}
      />

      {/* Media Generation Authorized Model Multi-Select Modal */}
      {pickerCategory !== null && (
        <ModelMultiSelectDialog
          open={pickerCategory !== null}
          onOpenChange={(next) => {
            if (!next) setPickerCategory(null)
          }}
          category={pickerCategory}
          selected={pickerSelectedModels}
          modelsOverride={props.modelsOverride}
          onConfirm={(chosen) => {
            if (pickerCategory === 'image') {
              setDraft((p) => ({ ...p, image_gen_models: chosen }))
            } else if (pickerCategory === 'video') {
              setDraft((p) => ({ ...p, video_gen_models: chosen }))
            } else if (pickerCategory === 'audio') {
              setDraft((p) => ({ ...p, audio_gen_models: chosen }))
            }
          }}
        />
      )}
    </>
  )
}
