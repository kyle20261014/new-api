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
  Archive,
  BookOpenText,
  Brain,
  ChartColumn,
  ChevronRight,
  DollarSign,
  FileText,
  Film,
  Gauge,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Moon,
  Music,
  Network,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Telescope,
  Video,
  WandSparkles,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { HelpPopover, PrototypeDialog } from '../components/shared'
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
  type AdvancedSettingsLimits,
  type UserAdvancedSettings,
} from './types'

const DEFAULT_ADVANCED_LIMITS: AdvancedSettingsLimits = {
  max_search_count: 20,
  max_history_turns: 50,
  min_chunk_threshold: 10_000,
  max_chunk_threshold: 1_000_000,
  max_image_gen: 100,
  max_video_gen: 30,
  max_audio_gen: 30,
  max_tool_loops: 100,
  min_submit_tokens: 100_000,
  max_submit_tokens: 1_000_000,
  min_task_token_budget: 500_000,
  max_task_token_budget: 3_000_000,
  min_failover_retries: -1,
  max_failover_retries: 5,
  admin_default_failover_retries: 2,
}

const CLAMP_TOAST_THROTTLE_MS = 2000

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

function ProtoSwitch(props: {
  testId: string
  checked: boolean
  disabled?: boolean
  ariaDisabled?: boolean
  label: string
  onToggle: (next: boolean) => void
}) {
  return (
    <button
      type='button'
      role='switch'
      data-testid={props.testId}
      aria-checked={props.checked}
      aria-label={props.label}
      aria-disabled={props.ariaDisabled || props.disabled || undefined}
      disabled={props.disabled}
      className='switch'
      onClick={(e) => {
        e.stopPropagation()
        props.onToggle(!props.checked)
      }}
    />
  )
}

/**
 * Full 29-Item Chat Agent Advanced Settings Dialog (A16) styled 1:1 to prototype `.gjsz-panel`:
 * - Header 3-line fixed rules (`adv-header-fixed-rules`)
 * - All 29 items + sub-controls with Wave-1 HelpPopover (`?`) bubbles
 * - 70% effective chunk threshold live formula + inline clamped hint
 * - Cross-conversation recall hard dependency on History Recall
 * - Smart Context Opt OFF 3-paragraph Risk Confirmation Modal
 * - Deep Research High-Consumption Confirmation + 4-row non-destructive Takeover & Restore
 * - Mandatory model selection validation on Save + smooth scroll to invalid row
 * - Long-press stepper (400ms delay -> 60ms repeat) on Max Submit Tokens
 * - Cascading clamp from Task Token Budget -> Max Submit -> Chunk Thresholds
 * - Unsaved-changes close guard & Load-Failure Save Lock
 */
export function AdvancedSettingsDialog(props: AdvancedSettingsDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const isMultiModel = Boolean(props.multiModelMode)

  const [draft, setDraftState] = useState<UserAdvancedSettings>(
    DEFAULT_ADVANCED_SETTINGS
  )
  const [limits, setLimits] = useState<AdvancedSettingsLimits>(
    DEFAULT_ADVANCED_LIMITS
  )
  const limitsRef = useRef<AdvancedSettingsLimits>(DEFAULT_ADVANCED_LIMITS)
  useEffect(() => {
    limitsRef.current = limits
  }, [limits])
  const [adminDefaultFailover, setAdminDefaultFailover] = useState(2)
  const draftRef = useRef<UserAdvancedSettings>(draft)
  const setDraft = useCallback(
    (
      updater:
        | UserAdvancedSettings
        | ((prev: UserAdvancedSettings) => UserAdvancedSettings)
    ) => {
      const next =
        typeof updater === 'function' ? updater(draftRef.current) : updater
      draftRef.current = next
      setDraftState(next)
    },
    []
  )
  const [baselineSnap, setBaselineSnap] = useState('')
  const [loading, setLoading] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [validationErrorShown, setValidationErrorShown] = useState(false)

  const [deepResearchConfirmOpen, setDeepResearchConfirmOpen] = useState(false)
  const [smartContextOffConfirmOpen, setSmartContextOffConfirmOpen] =
    useState(false)
  const [unsavedCloseConfirmOpen, setUnsavedCloseConfirmOpen] = useState(false)

  const [pickerCategory, setPickerCategory] = useState<
    'image' | 'video' | 'audio' | null
  >(null)

  const holdDelayRef = useRef<number | null>(null)
  const holdIntervalRef = useRef<number | null>(null)
  const lastClampToastAtRef = useRef<Record<string, number>>({})

  const showThrottledInfoToast = useCallback((key: string, message: string) => {
    const now = Date.now()
    const prevAt = lastClampToastAtRef.current[key] ?? 0
    if (now - prevAt < CLAMP_TOAST_THROTTLE_MS) return
    lastClampToastAtRef.current[key] = now
    toast.info(message)
  }, [])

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
    if (!props.open) {
      stopLongPress()
      return
    }
    window.addEventListener('pointerup', stopLongPress)
    window.addEventListener('pointercancel', stopLongPress)
    window.addEventListener('blur', stopLongPress)
    return () => {
      window.removeEventListener('pointerup', stopLongPress)
      window.removeEventListener('pointercancel', stopLongPress)
      window.removeEventListener('blur', stopLongPress)
      stopLongPress()
    }
  }, [props.open, stopLongPress])

  const loadSettings = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    setValidationErrorShown(false)
    try {
      const res = await getAdvancedSettings(isMultiModel)
      const nextLimits: AdvancedSettingsLimits = {
        ...DEFAULT_ADVANCED_LIMITS,
        ...res.limits,
      }
      limitsRef.current = nextLimits
      setLimits(nextLimits)
      const loaded: UserAdvancedSettings = {
        ...DEFAULT_ADVANCED_SETTINGS,
        ...res.settings,
        failover_retries:
          typeof res.settings.failover_retries === 'number'
            ? res.settings.failover_retries
            : -1,
        image_gen_models: res.settings.image_gen_models ?? [],
        video_gen_models: res.settings.video_gen_models ?? [],
        audio_gen_models: res.settings.audio_gen_models ?? [],
      }
      const admDef =
        nextLimits.admin_default_failover_retries ??
        res.effective?.admin_default_failover_retries ??
        2
      const maxFailover = nextLimits.max_failover_retries ?? 5
      setAdminDefaultFailover(clamp(admDef, 0, maxFailover))
      setDraft(loaded)
      setBaselineSnap(snapshotSettings(loaded))
    } catch (err) {
      setLoadFailed(true)
      handleServerError(err, t('workspace.advancedSettings.loadFailedToast'))
    } finally {
      setLoading(false)
    }
  }, [isMultiModel, setDraft, t])

  useEffect(() => {
    if (props.open) {
      void loadSettings()
    }
  }, [props.open, loadSettings])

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
      const lim = limitsRef.current
      const minSubmit = lim.min_submit_tokens
      const maxSubmit = lim.max_submit_tokens
      const minChunk = lim.min_chunk_threshold
      const maxChunk = lim.max_chunk_threshold
      let clampedToBudget = false
      let clampedChunk = false
      let nextSubmit = clamp(
        prev.max_submit_tokens + deltaSteps * 10_000,
        minSubmit,
        maxSubmit
      )
      if (nextSubmit > prev.task_token_budget) {
        nextSubmit = clamp(prev.task_token_budget, minSubmit, maxSubmit)
        clampedToBudget = true
      }
      let nextDoc = prev.doc_chunk_threshold
      let nextTool = prev.tool_chunk_threshold
      if (nextDoc > nextSubmit) {
        nextDoc = clamp(nextSubmit, minChunk, maxChunk)
        clampedChunk = true
      }
      if (nextTool > nextSubmit) {
        nextTool = clamp(nextSubmit, minChunk, maxChunk)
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
      const hitHardMin = deltaSteps < 0 && nextSubmit <= minSubmit
      const hitHardMax = deltaSteps > 0 && nextSubmit >= maxSubmit
      if (
        clampedToBudget ||
        hitHardMin ||
        hitHardMax ||
        nextSubmit === prev.max_submit_tokens
      ) {
        stopLongPress()
      }
      if (clampedToBudget) {
        showThrottledInfoToast(
          'submit-budget',
          t('workspace.advancedSettings.submitClampedToBudgetToast')
        )
      } else if (clampedChunk) {
        showThrottledInfoToast(
          'chunk-submit',
          t('workspace.advancedSettings.chunkClampedToSubmitToast')
        )
      }
    },
    [setDraft, showThrottledInfoToast, stopLongPress, t]
  )

  const startSubmitLongPress = (deltaSteps: number) => {
    stopLongPress()
    adjustSubmitTokens(deltaSteps)
    const cur = draftRef.current
    const lim = limitsRef.current
    if (
      (deltaSteps < 0 && cur.max_submit_tokens <= lim.min_submit_tokens) ||
      (deltaSteps > 0 &&
        (cur.max_submit_tokens >= lim.max_submit_tokens ||
          cur.max_submit_tokens >= cur.task_token_budget))
    ) {
      return
    }
    holdDelayRef.current = window.setTimeout(() => {
      holdIntervalRef.current = window.setInterval(() => {
        adjustSubmitTokens(deltaSteps)
      }, 60)
    }, 400)
  }

  const adjustTaskBudget = (deltaSteps: number) => {
    const prev = draftRef.current
    const lim = limitsRef.current
    let cascaded = false
    const nextBudget = clamp(
      prev.task_token_budget + deltaSteps * 100_000,
      lim.min_task_token_budget,
      lim.max_task_token_budget
    )
    let nextSubmit = prev.max_submit_tokens
    let nextDoc = prev.doc_chunk_threshold
    let nextTool = prev.tool_chunk_threshold
    if (nextSubmit > nextBudget) {
      nextSubmit = clamp(
        nextBudget,
        lim.min_submit_tokens,
        lim.max_submit_tokens
      )
      cascaded = true
    }
    if (nextDoc > nextSubmit) {
      nextDoc = clamp(
        nextSubmit,
        lim.min_chunk_threshold,
        lim.max_chunk_threshold
      )
      cascaded = true
    }
    if (nextTool > nextSubmit) {
      nextTool = clamp(
        nextSubmit,
        lim.min_chunk_threshold,
        lim.max_chunk_threshold
      )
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
      showThrottledInfoToast(
        'budget-cascade',
        t('workspace.advancedSettings.budgetCascadeClampToast')
      )
    }
  }

  const adjustChunkThreshold = (
    field: 'doc_chunk_threshold' | 'tool_chunk_threshold',
    deltaSteps: number
  ) => {
    const prev = draftRef.current
    const lim = limitsRef.current
    let exceeded = false
    let nextVal = clamp(
      prev[field] + deltaSteps * 10_000,
      lim.min_chunk_threshold,
      lim.max_chunk_threshold
    )
    if (nextVal > prev.max_submit_tokens) {
      nextVal = clamp(
        prev.max_submit_tokens,
        lim.min_chunk_threshold,
        lim.max_chunk_threshold
      )
      exceeded = true
    }
    const next: UserAdvancedSettings = { ...prev, [field]: nextVal }
    draftRef.current = next
    setDraft(next)
    if (exceeded) {
      showThrottledInfoToast(
        `chunk-submit-${field}`,
        t('workspace.advancedSettings.chunkClampedToSubmitToast')
      )
    }
  }

  const handleToggleHistoryRecall = (checked: boolean) => {
    setDraft((prev) => ({
      ...prev,
      history_recall: checked,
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
      triggerClassName='adv-help-trigger gjsz-help'
    >
      <p>{t(`workspace.advancedSettings.items.${itemKey}.help`)}</p>
    </HelpPopover>
  )

  const renderTakeoverBadge = () =>
    deepResearchActive ? (
      <span
        data-testid='deep-research-takeover-badge'
        className='gjsz-fee-tag tag-takeover'
      >
        {t('workspace.advancedSettings.deepResearchTakeoverBadge')}
      </span>
    ) : null

  const mediaGenRows = [
    {
      key: 'image_gen' as const,
      kind: 'image' as const,
      icon: ImageIcon,
      enabled: draft.image_gen,
      countKey: 'max_image_gen' as const,
      countVal: draft.max_image_gen,
      countMax: limits.max_image_gen,
      models: draft.image_gen_models,
      onToggle: (v: boolean) => setDraft((p) => ({ ...p, image_gen: v })),
      onCount: (v: number) =>
        setDraft((p) => ({
          ...p,
          max_image_gen: clamp(v, 1, limitsRef.current.max_image_gen),
        })),
    },
    {
      key: 'video_gen' as const,
      kind: 'video' as const,
      icon: Video,
      enabled: draft.video_gen,
      countKey: 'max_video_gen' as const,
      countVal: draft.max_video_gen,
      countMax: limits.max_video_gen,
      models: draft.video_gen_models,
      onToggle: (v: boolean) => setDraft((p) => ({ ...p, video_gen: v })),
      onCount: (v: number) =>
        setDraft((p) => ({
          ...p,
          max_video_gen: clamp(v, 1, limitsRef.current.max_video_gen),
        })),
    },
    {
      key: 'audio_gen' as const,
      kind: 'audio' as const,
      icon: Music,
      enabled: draft.audio_gen,
      countKey: 'max_audio_gen' as const,
      countVal: draft.max_audio_gen,
      countMax: limits.max_audio_gen,
      models: draft.audio_gen_models,
      onToggle: (v: boolean) => setDraft((p) => ({ ...p, audio_gen: v })),
      onCount: (v: number) =>
        setDraft((p) => ({
          ...p,
          max_audio_gen: clamp(v, 1, limitsRef.current.max_audio_gen),
        })),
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
      <PrototypeDialog
        open={props.open}
        onOpenChange={handleRequestClose}
        closeOnOutsideClick={false}
        title={t('workspace.advancedSettings.dialogTitle')}
        description={
          <span
            data-testid='adv-header-fixed-rules'
            className='gjsz-description-slot'
          >
            <span className='gjsz-subtitle'>
              {t('workspace.advancedSettings.headerLine1')}
            </span>
            <span className='gjsz-header-hint'>
              {t('workspace.advancedSettings.headerLine2')}
            </span>
            <span className='gjsz-header-hint gjsz-header-hint-fee'>
              {t('workspace.advancedSettings.headerLine3')}
            </span>
          </span>
        }
        headerIcon={
          <div className='gjsz-header-icon'>
            <SlidersHorizontal size={20} aria-hidden='true' />
          </div>
        }
        headingClassName='gjsz-title-group'
        descriptionClassName='gjsz-description-slot'
        headerActions={
          <button
            type='button'
            className='gjsz-reset'
            disabled={loading || loadFailed}
            data-testid='adv-reset-defaults-btn'
            onClick={handleResetDefaults}
          >
            <RotateCcw size={12} aria-hidden='true' />{' '}
            {t('workspace.advancedSettings.resetDefaults')}
          </button>
        }
        titleClassName='gjsz-title-slot'
        headerClassName='gjsz-header-slot gjsz-header'
        contentClassName='gjsz-panel sm:max-w-none'
        bodyClassName='gjsz-body'
        footerClassName='gjsz-footer'
        footer={
          <button
            type='button'
            className='gjsz-save w-full'
            data-testid='adv-save-btn'
            disabled={saving || loading || loadFailed}
            onClick={() => void handleSave()}
          >
            {t('workspace.advancedSettings.saveBtn')}
          </button>
        }
      >
        <div
          data-testid='advanced-settings-body'
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault()
              void handleSave()
            }
          }}
        >
          {loadFailed ? (
            <div
              data-testid='adv-load-fail-lock'
              className='text-destructive mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs'
            >
              <span className='inline-flex items-center gap-1.5'>
                <AlertTriangle size={14} aria-hidden='true' />
                <span>
                  {t('workspace.advancedSettings.loadFailSaveBlocked')}
                </span>
              </span>
              <button
                type='button'
                className='secondary-button !px-2.5 !py-1 !text-xs'
                data-testid='adv-reload-btn'
                disabled={loading}
                onClick={() => void loadSettings()}
              >
                <RefreshCw size={12} aria-hidden='true' />
                <span>{t('workspace.advancedSettings.reloadBtn')}</span>
              </button>
            </div>
          ) : null}

          {/* SECTION 1: SMART TOOLS */}
          <div className='gjsz-card'>
            <div className='gjsz-card-label'>
              <span aria-hidden='true'>
                <Sparkles size={15} />
              </span>
              <span>{t('workspace.advancedSettings.sectionSmartTools')}</span>
            </div>
            <p className='gjsz-card-sub'>
              {t('workspace.advancedSettings.sectionSmartToolsSub')}
            </p>

            <div className='gjsz-rows'>
              {/* 1. Web Search + 2. Max Search Count */}
              <div
                className={cn('gjsz-row', deepResearchActive && 'opacity-65')}
                data-adv-row='web_search'
                data-takeover={deepResearchActive ? 'true' : 'false'}
              >
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-icon' aria-hidden='true'>
                    <Globe size={14} />
                  </span>
                  <span className='gjsz-row-label'>
                    {t('workspace.advancedSettings.items.web_search.label')}
                  </span>
                  <span className='gjsz-fee-tag tag-limited'>
                    {t('workspace.advancedSettings.limitedFreeTag')}
                  </span>
                  {renderTakeoverBadge()}
                  {renderHelp('web_search', 'bottom')}
                </div>
                <ProtoSwitch
                  testId='adv-switch-web_search'
                  checked={deepResearchActive ? true : draft.web_search}
                  disabled={deepResearchActive}
                  label={t('workspace.advancedSettings.items.web_search.label')}
                  onToggle={(checked) =>
                    setDraft((p) => ({ ...p, web_search: checked }))
                  }
                />
              </div>

              {deepResearchActive || draft.web_search ? (
                <div className='gjsz-sub-rows'>
                  <div
                    className={cn(
                      'gjsz-row',
                      deepResearchActive && 'opacity-65'
                    )}
                    data-child='true'
                    data-adv-row='max_search_count'
                    data-takeover={deepResearchActive ? 'true' : 'false'}
                  >
                    <div className='gjsz-row-main'>
                      <span className='gjsz-row-label'>
                        {t(
                          'workspace.advancedSettings.items.max_search_count.label'
                        )}
                      </span>
                      {renderTakeoverBadge()}
                      {renderHelp('max_search_count', 'bottom')}
                    </div>
                    <div className='gjsz-stepper'>
                      <button
                        type='button'
                        disabled={
                          deepResearchActive || draft.max_search_count <= 1
                        }
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            max_search_count: clamp(
                              p.max_search_count - 1,
                              1,
                              limitsRef.current.max_search_count
                            ),
                          }))
                        }
                      >
                        −
                      </button>
                      <span
                        data-testid='adv-val-max_search_count'
                        className='gjsz-stepper-val'
                      >
                        {formatNumber(
                          deepResearchActive
                            ? limits.max_search_count
                            : draft.max_search_count,
                          locale
                        )}
                      </span>
                      <button
                        type='button'
                        disabled={
                          deepResearchActive ||
                          draft.max_search_count >= limits.max_search_count
                        }
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            max_search_count: clamp(
                              p.max_search_count + 1,
                              1,
                              limitsRef.current.max_search_count
                            ),
                          }))
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* 3. Web Fetch */}
              <div
                className={cn('gjsz-row', deepResearchActive && 'opacity-65')}
                data-adv-row='web_fetch'
                data-takeover={deepResearchActive ? 'true' : 'false'}
              >
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-icon' aria-hidden='true'>
                    <BookOpenText size={14} />
                  </span>
                  <span className='gjsz-row-label'>
                    {t('workspace.advancedSettings.items.web_fetch.label')}
                  </span>
                  <span className='gjsz-fee-tag tag-limited'>
                    {t('workspace.advancedSettings.limitedFreeTag')}
                  </span>
                  {renderTakeoverBadge()}
                  {renderHelp('web_fetch', 'bottom')}
                </div>
                <ProtoSwitch
                  testId='adv-switch-web_fetch'
                  checked={deepResearchActive ? true : draft.web_fetch}
                  disabled={deepResearchActive}
                  label={t('workspace.advancedSettings.items.web_fetch.label')}
                  onToggle={(checked) =>
                    setDraft((p) => ({ ...p, web_fetch: checked }))
                  }
                />
              </div>

              {/* 4. Carry History + 5. History Turns */}
              <div className='gjsz-row' data-adv-row='carry_history'>
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-icon' aria-hidden='true'>
                    <Layers size={14} />
                  </span>
                  <span className='gjsz-row-label'>
                    {t('workspace.advancedSettings.items.carry_history.label')}
                  </span>
                  {renderHelp('carry_history', 'bottom')}
                </div>
                <ProtoSwitch
                  testId='adv-switch-carry_history'
                  checked={draft.carry_history}
                  label={t(
                    'workspace.advancedSettings.items.carry_history.label'
                  )}
                  onToggle={(checked) =>
                    setDraft((p) => ({ ...p, carry_history: checked }))
                  }
                />
              </div>

              {draft.carry_history ? (
                <div className='gjsz-sub-rows'>
                  <div
                    className='gjsz-row'
                    data-child='true'
                    data-adv-row='history_turns'
                  >
                    <div className='gjsz-row-main'>
                      <span className='gjsz-row-label'>
                        {t(
                          'workspace.advancedSettings.items.history_turns.label'
                        )}
                      </span>
                      {renderHelp('history_turns', 'bottom')}
                    </div>
                    <div className='gjsz-stepper'>
                      <button
                        type='button'
                        disabled={draft.history_turns <= 0}
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            history_turns: clamp(
                              p.history_turns - 1,
                              0,
                              limitsRef.current.max_history_turns
                            ),
                          }))
                        }
                      >
                        −
                      </button>
                      <span
                        data-testid='adv-val-history_turns'
                        className={
                          draft.history_turns === 0
                            ? 'gjsz-stepper-val gjsz-stepper-val-auto'
                            : 'gjsz-stepper-val'
                        }
                      >
                        {draft.history_turns === 0
                          ? t('workspace.advancedSettings.autoTurnsLabel')
                          : formatNumber(draft.history_turns, locale)}
                      </span>
                      <button
                        type='button'
                        disabled={
                          draft.history_turns >= limits.max_history_turns
                        }
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            history_turns: clamp(
                              p.history_turns + 1,
                              0,
                              limitsRef.current.max_history_turns
                            ),
                          }))
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <p
                  data-testid='adv-carry-history-off-hint'
                  className='mx-2 my-1 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300'
                >
                  {!draft.history_recall
                    ? t('workspace.advancedSettings.carryHistoryAllOffHint')
                    : t(
                        'workspace.advancedSettings.carryHistoryOffWithRecallHint'
                      )}
                </p>
              )}

              {/* 6. History Recall */}
              <div className='gjsz-row' data-adv-row='history_recall'>
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-icon' aria-hidden='true'>
                    <History size={14} />
                  </span>
                  <span className='gjsz-row-label'>
                    {t('workspace.advancedSettings.items.history_recall.label')}
                  </span>
                  <span className='gjsz-fee-tag tag-free'>
                    {t('workspace.advancedSettings.freeTag')}
                  </span>
                  {renderHelp('history_recall')}
                </div>
                <ProtoSwitch
                  testId='adv-switch-history_recall'
                  checked={draft.history_recall}
                  label={t(
                    'workspace.advancedSettings.items.history_recall.label'
                  )}
                  onToggle={handleToggleHistoryRecall}
                />
              </div>

              {/* 7. Long-Term Memory */}
              <div className='gjsz-row' data-adv-row='long_term_memory'>
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-icon' aria-hidden='true'>
                    <Brain size={14} />
                  </span>
                  <span className='gjsz-row-label'>
                    {t(
                      'workspace.advancedSettings.items.long_term_memory.label'
                    )}
                  </span>
                  <span className='gjsz-fee-tag tag-free'>
                    {t('workspace.advancedSettings.freeTag')}
                  </span>
                  {renderHelp('long_term_memory')}
                </div>
                <ProtoSwitch
                  testId='adv-switch-long_term_memory'
                  checked={draft.long_term_memory}
                  label={t(
                    'workspace.advancedSettings.items.long_term_memory.label'
                  )}
                  onToggle={(checked) =>
                    setDraft((p) => ({ ...p, long_term_memory: checked }))
                  }
                />
              </div>

              {/* 8. Auto Recall */}
              <div className='gjsz-row' data-adv-row='auto_recall'>
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-icon' aria-hidden='true'>
                    <Sparkles size={14} />
                  </span>
                  <span className='gjsz-row-label'>
                    {t('workspace.advancedSettings.items.auto_recall.label')}
                  </span>
                  <span className='gjsz-fee-tag tag-free'>
                    {t('workspace.advancedSettings.freeTag')}
                  </span>
                  {renderHelp('auto_recall')}
                </div>
                <ProtoSwitch
                  testId='adv-switch-auto_recall'
                  checked={draft.auto_recall}
                  label={t(
                    'workspace.advancedSettings.items.auto_recall.label'
                  )}
                  onToggle={(checked) =>
                    setDraft((p) => ({ ...p, auto_recall: checked }))
                  }
                />
              </div>

              {/* 9. Cross-Conversation Recall */}
              <div
                className={cn(
                  'gjsz-row',
                  !draft.history_recall && 'opacity-70'
                )}
                data-adv-row='cross_chat_recall'
                onClick={() => {
                  if (!draft.history_recall) {
                    toast.warning(
                      t(
                        'workspace.advancedSettings.crossChatRequiresRecallToast'
                      )
                    )
                  }
                }}
              >
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-icon' aria-hidden='true'>
                    <Network size={14} />
                  </span>
                  <span className='gjsz-row-label'>
                    {t(
                      'workspace.advancedSettings.items.cross_chat_recall.label'
                    )}
                  </span>
                  {renderHelp('cross_chat_recall')}
                </div>
                <ProtoSwitch
                  testId='adv-switch-cross_chat_recall'
                  checked={draft.history_recall && draft.cross_chat_recall}
                  ariaDisabled={!draft.history_recall}
                  label={t(
                    'workspace.advancedSettings.items.cross_chat_recall.label'
                  )}
                  onToggle={() => handleToggleCrossChatRecall()}
                />
              </div>
              {!draft.history_recall ? (
                <p
                  data-testid='adv-cross-chat-dep-hint'
                  className='mowan-workspace-muted px-3 pb-1 text-[11px]'
                >
                  {t('workspace.advancedSettings.crossChatRequiresRecallToast')}
                </p>
              ) : null}
              {draft.history_recall && draft.cross_chat_recall ? (
                <p
                  data-testid='adv-cross-chat-privacy-hint'
                  className='mx-2 my-1 rounded-lg bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-700 dark:text-sky-300'
                >
                  {t('workspace.advancedSettings.crossChatPrivacyNotice')}
                </p>
              ) : null}

              {/* 10. Memory Background Tidy */}
              <div className='gjsz-row' data-adv-row='memory_bg_tidy'>
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-icon' aria-hidden='true'>
                    <Moon size={14} />
                  </span>
                  <span className='gjsz-row-label'>
                    {t('workspace.advancedSettings.items.memory_bg_tidy.label')}
                  </span>
                  <span className='gjsz-fee-tag tag-free'>
                    {t('workspace.advancedSettings.freeTag')}
                  </span>
                  {renderHelp('memory_bg_tidy')}
                </div>
                <ProtoSwitch
                  testId='adv-switch-memory_bg_tidy'
                  checked={draft.memory_bg_tidy}
                  label={t(
                    'workspace.advancedSettings.items.memory_bg_tidy.label'
                  )}
                  onToggle={(checked) =>
                    setDraft((p) => ({ ...p, memory_bg_tidy: checked }))
                  }
                />
              </div>

              {/* 11. Smart Context Optimization + 12/13 Chunk Thresholds */}
              <div className='gjsz-row' data-adv-row='smart_context_opt'>
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-icon' aria-hidden='true'>
                    <Archive size={14} />
                  </span>
                  <span className='gjsz-row-label'>
                    {t(
                      'workspace.advancedSettings.items.smart_context_opt.label'
                    )}
                  </span>
                  <span className='gjsz-fee-tag tag-free'>
                    {t('workspace.advancedSettings.freeTag')}
                  </span>
                  {renderHelp('smart_context_opt')}
                </div>
                <ProtoSwitch
                  testId='adv-switch-smart_context_opt'
                  checked={draft.smart_context_opt}
                  label={t(
                    'workspace.advancedSettings.items.smart_context_opt.label'
                  )}
                  onToggle={handleToggleSmartContext}
                />
              </div>

              {draft.smart_context_opt ? (
                <div className='gjsz-sub-rows'>
                  <div
                    className='gjsz-row'
                    data-child='true'
                    data-adv-row='doc_chunk_threshold'
                  >
                    <div className='gjsz-row-main'>
                      <span className='gjsz-row-label'>
                        {t(
                          'workspace.advancedSettings.items.doc_chunk_threshold.label'
                        )}
                      </span>
                      {renderHelp('doc_chunk_threshold')}
                    </div>
                    <div className='gjsz-stepper'>
                      <button
                        type='button'
                        disabled={
                          draft.doc_chunk_threshold <=
                          limits.min_chunk_threshold
                        }
                        onClick={() =>
                          adjustChunkThreshold('doc_chunk_threshold', -1)
                        }
                      >
                        −
                      </button>
                      <span
                        data-testid='adv-val-doc_chunk_threshold'
                        className='gjsz-stepper-val'
                      >
                        {formatNumber(draft.doc_chunk_threshold, locale)}
                      </span>
                      <button
                        type='button'
                        data-testid='adv-inc-doc_chunk_threshold'
                        disabled={
                          draft.doc_chunk_threshold >=
                          limits.max_chunk_threshold
                        }
                        onClick={() =>
                          adjustChunkThreshold('doc_chunk_threshold', 1)
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>
                  {draft.doc_chunk_threshold > cap70 ? (
                    <p
                      data-testid='adv-effective-doc-chunk-hint'
                      className='px-3 pb-1 text-[11px] text-amber-700 dark:text-amber-400'
                    >
                      {t('workspace.advancedSettings.effectiveThresholdHint', {
                        value: formatNumber(effectiveDocChunk, locale),
                      })}
                    </p>
                  ) : null}

                  <div
                    className='gjsz-row'
                    data-child='true'
                    data-adv-row='tool_chunk_threshold'
                  >
                    <div className='gjsz-row-main'>
                      <span className='gjsz-row-label'>
                        {t(
                          'workspace.advancedSettings.items.tool_chunk_threshold.label'
                        )}
                      </span>
                      {renderHelp('tool_chunk_threshold')}
                    </div>
                    <div className='gjsz-stepper'>
                      <button
                        type='button'
                        disabled={
                          draft.tool_chunk_threshold <=
                          limits.min_chunk_threshold
                        }
                        onClick={() =>
                          adjustChunkThreshold('tool_chunk_threshold', -1)
                        }
                      >
                        −
                      </button>
                      <span
                        data-testid='adv-val-tool_chunk_threshold'
                        className='gjsz-stepper-val'
                      >
                        {formatNumber(draft.tool_chunk_threshold, locale)}
                      </span>
                      <button
                        type='button'
                        data-testid='adv-inc-tool_chunk_threshold'
                        disabled={
                          draft.tool_chunk_threshold >=
                          limits.max_chunk_threshold
                        }
                        onClick={() =>
                          adjustChunkThreshold('tool_chunk_threshold', 1)
                        }
                      >
                        +
                      </button>
                    </div>
                  </div>
                  {draft.tool_chunk_threshold > cap70 ? (
                    <p
                      data-testid='adv-effective-tool-chunk-hint'
                      className='px-3 pb-1 text-[11px] text-amber-700 dark:text-amber-400'
                    >
                      {t('workspace.advancedSettings.effectiveThresholdHint', {
                        value: formatNumber(effectiveToolChunk, locale),
                      })}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* 14. Large Doc Auto Summary */}
              <div className='gjsz-row' data-adv-row='doc_auto_summary'>
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-icon' aria-hidden='true'>
                    <FileText size={14} />
                  </span>
                  <span className='gjsz-row-label'>
                    {t(
                      'workspace.advancedSettings.items.doc_auto_summary.label'
                    )}
                  </span>
                  <span className='gjsz-fee-tag tag-billed'>
                    {t('workspace.advancedSettings.modelBilledTag')}
                  </span>
                  {renderHelp('doc_auto_summary')}
                </div>
                <ProtoSwitch
                  testId='adv-switch-doc_auto_summary'
                  checked={draft.doc_auto_summary}
                  label={t(
                    'workspace.advancedSettings.items.doc_auto_summary.label'
                  )}
                  onToggle={(checked) =>
                    setDraft((p) => ({ ...p, doc_auto_summary: checked }))
                  }
                />
              </div>

              {/* 15. Deep Research */}
              <div
                className={cn('gjsz-row', isMultiModel && 'opacity-65')}
                data-adv-row='deep_research'
              >
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-icon' aria-hidden='true'>
                    <Telescope size={14} />
                  </span>
                  <span className='gjsz-row-label'>
                    {t('workspace.advancedSettings.items.deep_research.label')}
                  </span>
                  <span className='gjsz-fee-tag tag-high'>
                    {t('workspace.advancedSettings.highCostTag')}
                  </span>
                  {renderHelp('deep_research')}
                </div>
                <ProtoSwitch
                  testId='adv-switch-deep_research'
                  checked={deepResearchActive}
                  disabled={isMultiModel}
                  label={t(
                    'workspace.advancedSettings.items.deep_research.label'
                  )}
                  onToggle={handleToggleDeepResearch}
                />
              </div>
              {isMultiModel ? (
                <p
                  data-testid='adv-deep-research-multimodel-hint'
                  className='mowan-workspace-muted px-3 pb-1 text-[11px]'
                >
                  {t('workspace.advancedSettings.deepResearchSingleModelOnly')}
                </p>
              ) : null}
              {!isMultiModel && deepResearchActive ? (
                <p
                  data-testid='adv-deep-research-active-hint'
                  className='mx-2 my-1 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-400'
                >
                  {t('workspace.advancedSettings.deepResearchActiveHint')}
                </p>
              ) : null}
            </div>
          </div>

          {/* SECTION 2: AI GENERATION */}
          <div className='gjsz-card'>
            <div className='gjsz-card-label'>
              <span aria-hidden='true'>
                <WandSparkles size={15} />
              </span>
              <span>{t('workspace.advancedSettings.sectionAiGeneration')}</span>
            </div>
            <p className='gjsz-card-sub'>
              {t('workspace.advancedSettings.sectionAiGenerationSub')}
            </p>

            <div className='gjsz-rows'>
              {mediaGenRows.map((row) => {
                const Icon = row.icon
                const invalid =
                  validationErrorShown && row.enabled && row.models.length === 0
                return (
                  <div key={row.key} data-adv-row={row.key}>
                    <div
                      className={cn(
                        'gjsz-row',
                        invalid && 'rounded-lg border border-rose-500/70'
                      )}
                    >
                      <div className='gjsz-row-main'>
                        <span className='gjsz-row-icon' aria-hidden='true'>
                          <Icon size={14} />
                        </span>
                        <span className='gjsz-row-label'>
                          {t(
                            `workspace.advancedSettings.items.${row.key}.label`
                          )}
                        </span>
                        <span className='gjsz-fee-tag tag-billed inline-flex items-center gap-0.5'>
                          <DollarSign size={10} aria-hidden='true' />
                          {t('workspace.advancedSettings.modelBilledTag')}
                        </span>
                        {renderHelp(row.key)}
                      </div>
                      <ProtoSwitch
                        testId={`adv-switch-${row.key}`}
                        checked={row.enabled}
                        label={t(
                          `workspace.advancedSettings.items.${row.key}.label`
                        )}
                        onToggle={row.onToggle}
                      />
                    </div>

                    {row.enabled ? (
                      <div className='gjsz-sub-rows'>
                        <div className='gjsz-row' data-child='true'>
                          <div className='gjsz-row-main'>
                            <span className='gjsz-row-label'>
                              {t(
                                `workspace.advancedSettings.items.${row.countKey}.label`
                              )}
                            </span>
                            {renderHelp(row.countKey)}
                          </div>
                          <div className='gjsz-stepper'>
                            <button
                              type='button'
                              disabled={row.countVal <= 1}
                              onClick={() => row.onCount(row.countVal - 1)}
                            >
                              −
                            </button>
                            <span
                              data-testid={`adv-val-${row.countKey}`}
                              className='gjsz-stepper-val'
                            >
                              {formatNumber(row.countVal, locale)}
                            </span>
                            <button
                              type='button'
                              disabled={row.countVal >= row.countMax}
                              onClick={() => row.onCount(row.countVal + 1)}
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div className='gjsz-row' data-child='true'>
                          <div className='gjsz-row-main'>
                            <span className='gjsz-row-label'>
                              {t(
                                'workspace.advancedSettings.items.gen_models.label'
                              )}
                            </span>
                            {renderHelp('gen_models')}
                          </div>
                          <button
                            type='button'
                            className='secondary-button !px-2.5 !py-1 !text-xs'
                            data-testid={`adv-pick-models-${row.kind}`}
                            onClick={() => setPickerCategory(row.kind)}
                          >
                            <span>
                              {row.models.length > 0
                                ? t(
                                    'workspace.advancedSettings.selectedCount',
                                    {
                                      count: formatNumber(
                                        row.models.length,
                                        locale
                                      ),
                                    }
                                  )
                                : t('workspace.advancedSettings.pickModelsBtn')}
                            </span>
                            <ChevronRight size={12} aria-hidden='true' />
                          </button>
                        </div>

                        {row.models.length === 0 ? (
                          <p
                            data-testid={`adv-missing-model-hint-${row.key}`}
                            className={cn(
                              'px-3 pb-1 text-[11px]',
                              invalid
                                ? 'font-medium text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                            )}
                          >
                            {t(
                              'workspace.advancedSettings.noModelSelectedHint'
                            )}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                )
              })}

              {(
                [
                  { key: 'doc_gen', icon: FileText },
                  { key: 'media_process', icon: Film },
                  { key: 'mindmap', icon: Network },
                  { key: 'chart', icon: ChartColumn },
                  { key: 'webpage', icon: Globe },
                ] as const
              ).map((item) => {
                const Icon = item.icon
                return (
                  <div
                    key={item.key}
                    className='gjsz-row'
                    data-adv-row={item.key}
                  >
                    <div className='gjsz-row-main'>
                      <span className='gjsz-row-icon' aria-hidden='true'>
                        <Icon size={14} />
                      </span>
                      <span className='gjsz-row-label'>
                        {t(
                          `workspace.advancedSettings.items.${item.key}.label`
                        )}
                      </span>
                      <span className='gjsz-fee-tag tag-limited'>
                        {t('workspace.advancedSettings.limitedFreeTag')}
                      </span>
                      {renderHelp(item.key)}
                    </div>
                    <ProtoSwitch
                      testId={`adv-switch-${item.key}`}
                      checked={draft[item.key]}
                      label={t(
                        `workspace.advancedSettings.items.${item.key}.label`
                      )}
                      onToggle={(checked) =>
                        setDraft((p) => ({ ...p, [item.key]: checked }))
                      }
                    />
                  </div>
                )
              })}
            </div>
          </div>

          {/* SECTION 3: CONSUMPTION CONTROL */}
          <div className='gjsz-card'>
            <div className='gjsz-card-label'>
              <span aria-hidden='true'>
                <Gauge size={15} />
              </span>
              <span>
                {t('workspace.advancedSettings.sectionConsumptionControl')}
              </span>
            </div>

            <div className='gjsz-rows gjsz-cost-grid'>
              {/* 27. Max Tool Loops */}
              <div
                className={cn('gjsz-row', deepResearchActive && 'opacity-65')}
                data-adv-row='max_tool_loops'
                data-span='full'
                data-takeover={deepResearchActive ? 'true' : 'false'}
              >
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-label'>
                    {t('workspace.advancedSettings.items.max_tool_loops.label')}
                  </span>
                  {renderTakeoverBadge()}
                  {renderHelp('max_tool_loops', 'top')}
                </div>
                <div className='gjsz-stepper'>
                  <button
                    type='button'
                    disabled={deepResearchActive || draft.max_tool_loops <= 1}
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        max_tool_loops: clamp(
                          p.max_tool_loops - 1,
                          1,
                          limitsRef.current.max_tool_loops
                        ),
                      }))
                    }
                  >
                    −
                  </button>
                  <span
                    data-testid='adv-val-max_tool_loops'
                    className='gjsz-stepper-val'
                  >
                    {formatNumber(
                      deepResearchActive
                        ? Math.min(60, limits.max_tool_loops)
                        : draft.max_tool_loops,
                      locale
                    )}
                  </span>
                  <button
                    type='button'
                    disabled={
                      deepResearchActive ||
                      draft.max_tool_loops >= limits.max_tool_loops
                    }
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        max_tool_loops: clamp(
                          p.max_tool_loops + 1,
                          1,
                          limitsRef.current.max_tool_loops
                        ),
                      }))
                    }
                  >
                    +
                  </button>
                </div>
              </div>

              {/* 28. Max Submit Tokens (400ms -> 60ms long-press stepper!) */}
              <div
                className='gjsz-row'
                data-token='true'
                data-key='maxSubmitTokens'
                data-adv-row='max_submit_tokens'
              >
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-label'>
                    {t(
                      'workspace.advancedSettings.items.max_submit_tokens.label'
                    )}
                  </span>
                  {renderHelp('max_submit_tokens', 'top')}
                </div>
                <div className='gjsz-stepper'>
                  <button
                    type='button'
                    className='select-none'
                    data-testid='adv-dec-max_submit_tokens'
                    aria-label={`${t('workspace.advancedSettings.items.max_submit_tokens.label')} -`}
                    disabled={
                      draft.max_submit_tokens <= limits.min_submit_tokens
                    }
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
                  </button>
                  <span
                    data-testid='adv-val-max_submit_tokens'
                    className='gjsz-stepper-val stepper-value'
                  >
                    {formatNumber(draft.max_submit_tokens, locale)}
                  </span>
                  <button
                    type='button'
                    className='select-none'
                    data-testid='adv-inc-max_submit_tokens'
                    aria-label={`${t('workspace.advancedSettings.items.max_submit_tokens.label')} +`}
                    disabled={
                      draft.max_submit_tokens >= limits.max_submit_tokens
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
                  </button>
                </div>
              </div>

              {/* 29. Task Total Token Budget */}
              <div
                className='gjsz-row'
                data-token='true'
                data-key='taskBudget'
                data-adv-row='task_token_budget'
              >
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-label'>
                    {t(
                      'workspace.advancedSettings.items.task_token_budget.label'
                    )}
                  </span>
                  {renderHelp('task_token_budget', 'top')}
                </div>
                <div className='gjsz-stepper'>
                  <button
                    type='button'
                    data-testid='adv-dec-task_token_budget'
                    disabled={
                      draft.task_token_budget <= limits.min_task_token_budget
                    }
                    onClick={() => adjustTaskBudget(-1)}
                  >
                    −
                  </button>
                  <span
                    data-testid='adv-val-task_token_budget'
                    className='gjsz-stepper-val stepper-value'
                  >
                    {formatNumber(draft.task_token_budget, locale)}
                  </span>
                  <button
                    type='button'
                    data-testid='adv-inc-task_token_budget'
                    disabled={
                      draft.task_token_budget >= limits.max_task_token_budget
                    }
                    onClick={() => adjustTaskBudget(1)}
                  >
                    +
                  </button>
                </div>
              </div>

              {/* 30. Failover Auto-Retry Count (admin default + user override) */}
              <div
                className='gjsz-row'
                data-adv-row='failover_retries'
                data-span='full'
              >
                <div className='gjsz-row-main'>
                  <span className='gjsz-row-label'>
                    {t(
                      'workspace.advancedSettings.items.failover_retries.label'
                    )}
                  </span>
                  {renderHelp('failover_retries', 'top')}
                </div>
                <div className='gjsz-stepper'>
                  <button
                    type='button'
                    data-testid='adv-dec-failover_retries'
                    disabled={
                      (draft.failover_retries ?? -1) <=
                      (limits.min_failover_retries ?? -1)
                    }
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        failover_retries: clamp(
                          (p.failover_retries ?? -1) - 1,
                          limitsRef.current.min_failover_retries ?? -1,
                          limitsRef.current.max_failover_retries ?? 5
                        ),
                      }))
                    }
                  >
                    −
                  </button>
                  <span
                    data-testid='adv-val-failover_retries'
                    className='gjsz-stepper-val'
                  >
                    {(() => {
                      const val = draft.failover_retries ?? -1
                      if (val < 0) {
                        return t(
                          'workspace.advancedSettings.failoverFollowDefault',
                          { count: adminDefaultFailover }
                        )
                      }
                      if (val === 0) {
                        return t('workspace.advancedSettings.failoverDisabled')
                      }
                      return t(
                        'workspace.advancedSettings.failoverCustomCount',
                        { count: val }
                      )
                    })()}
                  </span>
                  <button
                    type='button'
                    data-testid='adv-inc-failover_retries'
                    disabled={
                      (draft.failover_retries ?? -1) >=
                      (limits.max_failover_retries ?? 5)
                    }
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        failover_retries: clamp(
                          (p.failover_retries ?? -1) + 1,
                          limitsRef.current.min_failover_retries ?? -1,
                          limitsRef.current.max_failover_retries ?? 5
                        ),
                      }))
                    }
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </PrototypeDialog>

      {/* Confirmation 1: Deep Research High-Consumption Modal */}
      <ConfirmDialog
        open={deepResearchConfirmOpen}
        onOpenChange={setDeepResearchConfirmOpen}
        className='ws-nested-dialog'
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
        className='ws-nested-dialog'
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

      {/* Confirmation 3: Unsaved Changes Close Guard */}
      <ConfirmDialog
        open={unsavedCloseConfirmOpen}
        onOpenChange={setUnsavedCloseConfirmOpen}
        className='ws-nested-dialog'
        destructive
        title={t('workspace.advancedSettings.unsavedCloseTitle')}
        desc={t('workspace.advancedSettings.unsavedCloseDesc')}
        cancelBtnText={t('workspace.advancedSettings.continueEditingBtn')}
        confirmText={t('workspace.advancedSettings.discardChangesBtn')}
        handleConfirm={handleDiscardAndClose}
      />

      {/* Media Generation Authorized Model Multi-Select Modal */}
      {pickerCategory !== null ? (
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
      ) : null}
    </>
  )
}
