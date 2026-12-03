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
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  Eye,
  History,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { ReferenceAssetPickerDialog } from '../assets'
import { PrototypeDialog as Dialog, ModelAvatar } from '../components/shared'
import { SMART_ROUTING_STRATEGIES } from '../constants'
import type { AutoRoutingStrategy, WorkspaceModelItem } from '../types'
import {
  deletePromptExpert,
  generateExpertPrompt,
  listPromptExpertHistory,
  listPromptExperts,
} from './api'
import { CAMERA_PRESET_MAP } from './camera-presets'
import { PromptExpertFormDialog } from './PromptExpertFormDialog'
import { PromptExpertHistorySheet } from './PromptExpertHistorySheet'
import type {
  PromptExpertHistoryItem,
  PromptExpertItem,
  StudioRefAsset,
} from './types'

export interface PromptExpertStudioDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  kind: 'image' | 'video'
  chatModels: WorkspaceModelItem[]
  initialIdea: string
  initialRefs: StudioRefAsset[]
  initialDurationSec?: number
  routingStrategy?: string
  onApplyPrompt: (
    prompt: string,
    recommendedCameras?: string[],
    syncedRefs?: StudioRefAsset[]
  ) => void
}

const VIDEO_DURATION_OPTIONS = [0, 4, 5, 8, 10, 15, 20, 30] as const

const EXPERT_CATEGORY_FILTERS = [
  { id: 'all', labelKey: 'workspace.promptExpert.categoryAll' },
  { id: '通用', labelKey: 'workspace.promptExpert.categoryGeneral' },
  { id: '行业', labelKey: 'workspace.promptExpert.categoryIndustry' },
  { id: '任务型', labelKey: 'workspace.promptExpert.categoryTask' },
] as const

const SLOT_ALIAS_MAP: Record<string, string> = {
  firstframe: 'firstFrame',
  first_frame: 'firstFrame',
  lastframe: 'lastFrame',
  last_frame: 'lastFrame',
  referenceimage: 'referenceImage',
  reference_image: 'referenceImage',
  reference: 'referenceImage',
  referencevideo: 'referenceVideo',
  reference_video: 'referenceVideo',
  referenceaudio: 'referenceAudio',
  reference_audio: 'referenceAudio',
  personimage: 'personImage',
  person_image: 'personImage',
  lipreference: 'lipReference',
  lip_reference: 'lipReference',
  referencedoc: 'referenceDoc',
  reference_doc: 'referenceDoc',
  scriptdoc: 'referenceDoc',
  script_doc: 'referenceDoc',
}

const SLOT_LABEL_KEYS: Record<string, string> = {
  firstFrame: 'workspace.videoStudio.slots.firstFrame',
  lastFrame: 'workspace.videoStudio.slots.lastFrame',
  referenceImage: 'workspace.videoStudio.slots.referenceImage',
  referenceVideo: 'workspace.videoStudio.slots.referenceVideo',
  referenceAudio: 'workspace.videoStudio.slots.referenceAudio',
  personImage: 'workspace.videoStudio.slots.personImage',
  lipReference: 'workspace.admin.slotLipReference',
  referenceDoc: 'workspace.videoStudio.slots.scriptDoc',
}

const IMAGE_SLOT_CYCLE: Record<'image' | 'video', ReadonlyArray<string>> = {
  image: ['referenceImage', 'personImage'],
  video: ['referenceImage', 'firstFrame', 'lastFrame', 'personImage'],
}

function normalizeSlotKey(raw?: string): string {
  if (!raw) return 'referenceImage'
  const trimmed = raw.trim()
  return SLOT_ALIAS_MAP[trimmed.toLowerCase()] ?? trimmed
}

function localizeSlotName(
  slot: string,
  t: (key: string, opts?: Record<string, unknown>) => string
): string {
  const canonical = normalizeSlotKey(slot)
  const labelKey = SLOT_LABEL_KEYS[canonical]
  if (labelKey) return t(labelKey)
  return t('workspace.videoStudio.slots.referenceImage')
}

function expectedKindForSlot(
  slot: string
): 'image' | 'video' | 'audio' | 'document' {
  const lower = slot.toLowerCase()
  if (lower.includes('video') || lower.includes('motion')) return 'video'
  if (lower.includes('audio')) return 'audio'
  if (lower.includes('doc') || lower.includes('script')) return 'document'
  return 'image'
}

function isImageUrl(raw?: string): boolean {
  if (!raw) return false
  const trimmed = raw.trim()
  return (
    trimmed.startsWith('/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  )
}

function isMultimodalChatModel(m: WorkspaceModelItem): boolean {
  if ((m.attachment_limits?.max_image_count ?? 0) > 0) return true
  const types = m.attachment_limits?.supported_types ?? []
  return types.some((tp) => tp.toLowerCase().includes('image'))
}

function buildFallbackCoverGradient(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 360
  }
  const h1 = Math.abs(hash) % 360
  const h2 = (h1 + 40) % 360
  return `linear-gradient(135deg, hsl(${h1}, 48%, 24%), hsl(${h2}, 54%, 15%))`
}

interface ExpertReadiness {
  blocked: boolean
  minRequired: number
  maxAllowed: number
  tooManyRefs: boolean
  missingSlots: string[]
}

/**
 * Checks `min_ref_images` / `requires_ref`, `max_ref_images`, AND `required_slots` completeness (A2 / W-41).
 */
function evaluateExpertRefReadiness(
  expert: PromptExpertItem,
  refs: StudioRefAsset[]
): ExpertReadiness {
  let minReq = 0
  if (expert.min_ref_images > 0) {
    minReq = expert.min_ref_images
  } else if (expert.requires_ref) {
    minReq = 1
  }

  const maxAllowed =
    expert.max_ref_images && expert.max_ref_images > 0
      ? expert.max_ref_images
      : 16

  const requiredSlots = Array.isArray(expert.required_slots)
    ? expert.required_slots.filter(Boolean)
    : []
  const missingSlots: string[] = []

  if (requiredSlots.length > 0) {
    const usedIndices = new Set<number>()
    for (const reqSlot of requiredSlots) {
      const canonicalReq = normalizeSlotKey(reqSlot)
      // 1. Exact slot match (camelCase & snake_case normalized)
      const exactIdx = refs.findIndex(
        (r, i) =>
          !usedIndices.has(i) && normalizeSlotKey(r.slot) === canonicalReq
      )
      if (exactIdx >= 0) {
        usedIndices.add(exactIdx)
        continue
      }
      // 2. Compatible media kind fallback
      const expectedKind = expectedKindForSlot(canonicalReq)
      const kindIdx = refs.findIndex(
        (r, i) => !usedIndices.has(i) && (r.kind || 'image') === expectedKind
      )
      if (kindIdx >= 0) {
        usedIndices.add(kindIdx)
        continue
      }
      missingSlots.push(canonicalReq)
    }
    minReq = Math.max(minReq, requiredSlots.length)
  }

  const tooManyRefs = refs.length > maxAllowed
  const blocked = refs.length < minReq || missingSlots.length > 0 || tooManyRefs
  return {
    blocked,
    minRequired: Math.max(1, minReq),
    maxAllowed,
    tooManyRefs,
    missingSlots,
  }
}

function expertCardClassName(blocked: boolean, selected: boolean): string {
  if (blocked) {
    return 'border-border/60 bg-muted/30 opacity-70'
  }
  if (selected) {
    return 'border-sky-500 ring-2 ring-sky-500/25 bg-card'
  }
  return 'border-border bg-card hover:border-sky-500/50'
}

function normalizeAutoStrategy(raw?: string): AutoRoutingStrategy {
  if (
    raw === 'balanced' ||
    raw === 'price' ||
    raw === 'speed' ||
    raw === 'success'
  ) {
    return raw
  }
  return 'balanced'
}

/**
 * Shared 3-Column `AI 帮写提示词` Expert Studio Modal (A2 / A3 / W-41):
 * - Column 1: Reference assets with interactive slot tags + Idea input (Ctrl/Cmd+Enter) + Video duration pill group + Camera rec toggle
 * - Column 2: Search + Category pills with counts + 2-column 16:9 cover/avatar/tag cards + Localized slot readiness guard + Nested Form Dialog
 * - Column 3: Writing model selector with vendor icon & multimodal badge + Routing strategy + Pure-ref generation + Disabled reason hint + Copy/Apply
 * - Header Action: Dedicated History Drawer (`PromptExpertHistorySheet`)
 */
export function PromptExpertStudioDialog(props: PromptExpertStudioDialogProps) {
  if (!props.open) return null
  return <PromptExpertStudioDialogContent {...props} />
}

function PromptExpertStudioDialogContent(props: PromptExpertStudioDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const [idea, setIdea] = useState(props.initialIdea)
  const [refs, setRefs] = useState<StudioRefAsset[]>(() =>
    props.initialRefs.slice(0, 16)
  )
  const [durationSec, setDurationSec] = useState(
    props.initialDurationSec !== undefined && props.initialDurationSec >= 0
      ? props.initialDurationSec
      : 5
  )
  const [recommendCamera, setRecommendCamera] = useState(props.kind === 'video')

  const [expertTab, setExpertTab] = useState<'official' | 'user'>('official')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedExpertId, setSelectedExpertId] = useState('')
  const [failedCovers, setFailedCovers] = useState<Record<string, boolean>>({})

  const [formDialogOpen, setFormDialogOpen] = useState(false)
  const [editingExpert, setEditingExpert] = useState<PromptExpertItem | null>(
    null
  )
  const [deleteTarget, setDeleteTarget] = useState<PromptExpertItem | null>(
    null
  )
  const [historyOpen, setHistoryOpen] = useState(false)
  const [modelPickerOpen, setModelPickerOpen] = useState(false)

  const [chatModel, setChatModel] = useState(
    props.chatModels[0]?.model_name ?? ''
  )
  const [routingStrategy, setRoutingStrategy] = useState<AutoRoutingStrategy>(
    () => normalizeAutoStrategy(props.routingStrategy)
  )
  const [generatedPrompt, setGeneratedPrompt] = useState('')
  const [recommendedCameras, setRecommendedCameras] = useState<string[]>([])
  const [refPickerOpen, setRefPickerOpen] = useState(false)

  const expertsQuery = useQuery({
    queryKey: ['workspace', 'studios', 'experts', props.kind],
    queryFn: ({ signal }) =>
      listPromptExperts({ kind: props.kind, scope: 'all' }, signal),
    enabled: props.open,
  })

  const historyQuery = useQuery({
    queryKey: ['workspace', 'studios', 'experts', 'history', props.kind],
    queryFn: ({ signal }) => listPromptExpertHistory(props.kind, signal),
    enabled: props.open,
  })

  const allExperts = useMemo(() => expertsQuery.data ?? [], [expertsQuery.data])
  const scopedExperts = useMemo(
    () => allExperts.filter((e) => e.scope === expertTab),
    [allExperts, expertTab]
  )

  const scopeCounts = useMemo(() => {
    let official = 0
    let user = 0
    for (const e of allExperts) {
      if (e.scope === 'official') official += 1
      else user += 1
    }
    return { official, user }
  }, [allExperts])

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: scopedExperts.length,
      通用: 0,
      行业: 0,
      任务型: 0,
    }
    for (const e of scopedExperts) {
      const cat = e.category?.trim()
      if (cat && Object.hasOwn(counts, cat)) {
        counts[cat] += 1
      }
    }
    return counts
  }, [scopedExperts])

  const visibleExperts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return scopedExperts.filter((e) => {
      if (
        categoryFilter !== 'all' &&
        (e.category?.trim() || '') !== categoryFilter
      ) {
        return false
      }
      if (!q) return true
      const haystack = [
        e.name,
        e.description,
        e.category,
        e.ref_note ?? '',
        ...(e.tags ?? []),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [scopedExperts, categoryFilter, searchQuery])

  const selectedExpert = useMemo(() => {
    const found = allExperts.find((e) => e.id === selectedExpertId)
    if (found && !evaluateExpertRefReadiness(found, refs).blocked) return found
    const firstValid = allExperts.find(
      (e) => !evaluateExpertRefReadiness(e, refs).blocked
    )
    return firstValid ?? found ?? null
  }, [allExperts, selectedExpertId, refs])

  const selectedReadiness = useMemo(
    () =>
      selectedExpert ? evaluateExpertRefReadiness(selectedExpert, refs) : null,
    [selectedExpert, refs]
  )

  const selectedChatModel = useMemo(
    () =>
      props.chatModels.find((m) => m.model_name === chatModel) ??
      props.chatModels[0] ??
      null,
    [props.chatModels, chatModel]
  )

  const effectiveRefLimit = selectedReadiness?.maxAllowed ?? 16
  const hasIdeaOrRef = Boolean(idea.trim()) || refs.length > 0
  const selectedBlocked = selectedReadiness ? selectedReadiness.blocked : true

  const disabledReason = useMemo(() => {
    if (props.chatModels.length === 0) {
      return t('workspace.promptExpert.disabledNoChatModel')
    }
    if (!selectedExpert) {
      return t('workspace.promptExpert.selectExpertError')
    }
    if (selectedReadiness?.tooManyRefs) {
      return t('workspace.promptExpert.disabledTooManyRefs', {
        max: formatNumber(selectedReadiness.maxAllowed, locale),
      })
    }
    if (selectedReadiness?.blocked) {
      const slotLabels = selectedReadiness.missingSlots.map((s) =>
        localizeSlotName(s, t)
      )
      const base = t('workspace.promptExpert.missingRefGuard', {
        min: formatNumber(selectedReadiness.minRequired, locale),
      })
      return slotLabels.length > 0 ? `${base} · ${slotLabels.join('、')}` : base
    }
    if (!hasIdeaOrRef) {
      return t('workspace.promptExpert.disabledNeedIdeaOrRef')
    }
    return null
  }, [
    props.chatModels.length,
    selectedExpert,
    selectedReadiness,
    hasIdeaOrRef,
    locale,
    t,
  ])

  const canGenerate =
    hasIdeaOrRef && !selectedBlocked && props.chatModels.length > 0

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePromptExpert(id),
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'experts', props.kind],
      })
      toast.success(t('workspace.promptExpert.deletedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const generateMutation = useMutation({
    mutationFn: () => {
      if (!selectedExpert) {
        return Promise.reject(
          new Error(t('workspace.promptExpert.selectExpertError'))
        )
      }
      return generateExpertPrompt({
        kind: props.kind,
        expert_id: selectedExpert.id,
        idea: idea.trim(),
        model_name:
          selectedChatModel?.model_name ||
          chatModel ||
          props.chatModels[0]?.model_name ||
          '',
        routing_strategy: routingStrategy,
        reference_assets: refs,
        target_duration_sec: props.kind === 'video' ? durationSec : 0,
        recommend_camera: props.kind === 'video' && recommendCamera,
      })
    },
    onSuccess: (res) => {
      setGeneratedPrompt(res.prompt)
      setRecommendedCameras(res.recommended_cameras ?? [])
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'experts', 'history', props.kind],
      })
      toast.success(t('workspace.promptExpert.generatedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const triggerGenerate = () => {
    if (!canGenerate || generateMutation.isPending) return
    generateMutation.mutate()
  }

  const cycleRefSlot = (idx: number) => {
    setRefs((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item
        const mediaKind = item.kind || 'image'
        if (mediaKind !== 'image') return item
        const options = IMAGE_SLOT_CYCLE[props.kind]
        const current = normalizeSlotKey(item.slot)
        const currentPos = options.indexOf(current)
        const nextSlot = options[(currentPos + 1) % options.length]
        return { ...item, slot: nextSlot }
      })
    )
  }

  const handleRestoreHistory = (item: PromptExpertHistoryItem) => {
    setGeneratedPrompt(item.generated_prompt)
    setRecommendedCameras(item.recommended_cameras ?? [])
    toast.success(t('workspace.promptExpert.historyRestoredToast'))
  }

  const historyItems = historyQuery.data ?? []

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title={t('workspace.promptExpert.title')}
        description={t('workspace.promptExpert.subtitle')}
        contentClassName='sm:max-w-6xl max-h-[92vh]'
        headerActions={
          <Button
            type='button'
            size='sm'
            variant='outline'
            data-testid='expert-history-drawer-btn'
            onClick={() => setHistoryOpen(true)}
            className='mr-8 h-8 gap-1.5 text-xs'
          >
            <History className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.promptExpert.historyTitle')}</span>
            {historyItems.length > 0 ? (
              <Badge
                variant='secondary'
                className='h-4 px-1.5 text-[10px] tabular-nums'
              >
                {formatNumber(historyItems.length, locale)}
              </Badge>
            ) : null}
          </Button>
        }
      >
        <div
          data-testid='prompt-expert-studio-grid'
          className='grid grid-cols-1 gap-4 text-xs lg:grid-cols-12'
        >
          {/* Column 1 (3 cols): What the Expert Sees */}
          <section className='border-border bg-muted/20 flex flex-col gap-3 rounded-xl border p-3 lg:col-span-3'>
            <div className='text-foreground font-semibold'>
              {t('workspace.promptExpert.col1Title')}
            </div>

            <div className='space-y-1.5'>
              <div className='flex items-center justify-between gap-2'>
                <span
                  className={cn(
                    'text-[11px]',
                    refs.length > effectiveRefLimit
                      ? 'font-medium text-amber-700 dark:text-amber-400'
                      : 'text-muted-foreground'
                  )}
                >
                  {t('workspace.promptExpert.refsLabel', {
                    count: formatNumber(refs.length, locale),
                    max: formatNumber(effectiveRefLimit, locale),
                  })}
                </span>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  disabled={refs.length >= 16}
                  onClick={() => setRefPickerOpen(true)}
                  className='h-7 gap-1 px-2 text-[11px]'
                >
                  <ImagePlus className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.promptExpert.addRefBtn')}</span>
                </Button>
              </div>
              {refs.length > 0 ? (
                <div className='grid grid-cols-3 gap-1.5'>
                  {refs.map((ref, idx) => {
                    const isImg = (ref.kind || 'image') === 'image'
                    const slotLabel = localizeSlotName(
                      ref.slot || 'referenceImage',
                      t
                    )
                    return (
                      <div
                        key={`${ref.asset_id || ref.url || idx}`}
                        className='border-border bg-card relative aspect-square overflow-hidden rounded-lg border'
                      >
                        {ref.url && isImg ? (
                          <img
                            src={ref.url}
                            alt={ref.name || `ref-${idx + 1}`}
                            className='size-full object-cover'
                          />
                        ) : (
                          <div className='text-muted-foreground flex size-full items-center justify-center px-1 text-center text-[10px]'>
                            <span className='line-clamp-2'>
                              {ref.name || slotLabel}
                            </span>
                          </div>
                        )}
                        <button
                          type='button'
                          aria-label={t('workspace.promptExpert.removeRefAria')}
                          onClick={() =>
                            setRefs((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className='absolute top-0.5 right-0.5 rounded-full bg-black/70 p-0.5 text-white hover:bg-black/90'
                        >
                          <X className='size-3' aria-hidden='true' />
                        </button>
                        <button
                          type='button'
                          data-testid={`expert-ref-slot-${idx}`}
                          disabled={!isImg}
                          title={
                            isImg
                              ? t('workspace.promptExpert.cycleSlotTitle')
                              : slotLabel
                          }
                          onClick={() => cycleRefSlot(idx)}
                          className={cn(
                            'absolute right-0 bottom-0 left-0 truncate bg-black/70 px-1 py-0.5 text-center text-[10px] font-medium text-white backdrop-blur-xs',
                            isImg && 'cursor-pointer hover:bg-sky-600/85'
                          )}
                        >
                          {slotLabel}
                        </button>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className='border-border/70 text-muted-foreground rounded-lg border border-dashed p-3 text-center text-[11px]'>
                  {t('workspace.promptExpert.noRefsHint')}
                </div>
              )}
            </div>

            <div className='space-y-1'>
              <div className='flex items-center justify-between gap-2'>
                <label
                  htmlFor='expert-idea-input'
                  className='text-foreground font-medium'
                >
                  {t('workspace.promptExpert.ideaLabel')}
                </label>
                <span className='text-muted-foreground text-[10px]'>
                  {t('workspace.promptExpert.shortcutHint')}
                </span>
              </div>
              <Textarea
                id='expert-idea-input'
                data-testid='expert-idea-input'
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault()
                    triggerGenerate()
                  }
                }}
                placeholder={t('workspace.promptExpert.ideaPlaceholderWithRef')}
                className='min-h-[120px] text-xs'
              />
            </div>

            {props.kind === 'video' ? (
              <div className='border-border/60 space-y-2.5 border-t pt-2.5'>
                <div className='space-y-1.5'>
                  <span className='text-muted-foreground block text-[11px]'>
                    {t('workspace.promptExpert.videoDurationLabel')}
                  </span>
                  <div
                    role='radiogroup'
                    aria-label={t('workspace.promptExpert.videoDurationLabel')}
                    data-testid='expert-video-duration-select'
                    className='flex flex-wrap gap-1'
                  >
                    {VIDEO_DURATION_OPTIONS.map((d) => {
                      const active = durationSec === d
                      return (
                        <button
                          key={d}
                          type='button'
                          role='radio'
                          aria-checked={active}
                          value={String(d)}
                          data-testid={`expert-duration-pill-${d}`}
                          onClick={() => setDurationSec(d)}
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors',
                            active
                              ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                              : 'border-border bg-card text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {d === 0
                            ? t('workspace.promptExpert.durationUnlimited')
                            : `${d}s`}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <label className='flex cursor-pointer items-center justify-between gap-2'>
                  <span className='text-foreground'>
                    {t('workspace.promptExpert.recommendCameraToggle')}
                  </span>
                  <input
                    type='checkbox'
                    data-testid='expert-recommend-camera-toggle'
                    checked={recommendCamera}
                    onChange={(e) => setRecommendCamera(e.target.checked)}
                  />
                </label>
              </div>
            ) : null}
          </section>

          {/* Column 2 (5 cols): Choose an Expert (Search + Category Pills + 2-Col Visual Cards) */}
          <section className='border-border bg-muted/20 flex flex-col gap-2.5 rounded-xl border p-3 lg:col-span-5'>
            <div className='flex items-center justify-between gap-2'>
              <span className='text-foreground font-semibold'>
                {t('workspace.promptExpert.col2Title')}
              </span>
              <Button
                type='button'
                size='sm'
                variant='outline'
                data-testid='expert-new-custom-btn'
                onClick={() => {
                  setEditingExpert(null)
                  setFormDialogOpen(true)
                }}
                className='h-7 gap-1 px-2 text-[11px]'
              >
                <Plus className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.promptExpert.newCustomBtn')}</span>
              </Button>
            </div>

            {/* Scope Tabs + Search */}
            <div className='flex flex-wrap items-center gap-2'>
              <div className='flex items-center gap-1'>
                {(['official', 'user'] as const).map((tab) => (
                  <button
                    key={tab}
                    type='button'
                    data-testid={`expert-tab-${tab}`}
                    onClick={() => {
                      setExpertTab(tab)
                      setCategoryFilter('all')
                    }}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                      expertTab === tab
                        ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                        : 'border-border text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <span>{t(`workspace.promptExpert.scope.${tab}`)}</span>
                    <span className='tabular-nums opacity-75'>
                      ({formatNumber(scopeCounts[tab], locale)})
                    </span>
                  </button>
                ))}
              </div>
              <div className='relative min-w-[140px] flex-1'>
                <Search
                  className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
                  aria-hidden='true'
                />
                <Input
                  data-testid='expert-search-input'
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('workspace.promptExpert.searchPlaceholder')}
                  className='h-7 pr-7 pl-8 text-[11px]'
                />
                {searchQuery ? (
                  <button
                    type='button'
                    aria-label={t('workspace.common.clear')}
                    onClick={() => setSearchQuery('')}
                    className='text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2'
                  >
                    <X className='size-3' aria-hidden='true' />
                  </button>
                ) : null}
              </div>
            </div>

            {/* Category Filter Pills with Counts */}
            <div
              role='group'
              aria-label={t('workspace.admin.fieldCategory')}
              className='flex flex-wrap items-center gap-1.5'
            >
              {EXPERT_CATEGORY_FILTERS.map((cat) => {
                const active = categoryFilter === cat.id
                const count = categoryCounts[cat.id] ?? 0
                return (
                  <button
                    key={cat.id}
                    type='button'
                    aria-pressed={active}
                    data-testid={`expert-cat-${cat.id}`}
                    onClick={() => setCategoryFilter(cat.id)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors',
                      active
                        ? 'border-sky-500 bg-sky-500/12 font-medium text-sky-600 dark:text-sky-300'
                        : 'border-border/70 bg-background text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <span>{t(cat.labelKey)}</span>
                    <span className='text-[10px] tabular-nums opacity-75'>
                      {formatNumber(count, locale)}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* 2-Column 16:9 Visual Expert Cards Grid */}
            <div className='max-h-[430px] overflow-y-auto pr-1'>
              {visibleExperts.length === 0 ? (
                <div className='border-border/70 text-muted-foreground rounded-xl border border-dashed py-10 text-center text-xs'>
                  {t('workspace.promptExpert.emptyMatch')}
                </div>
              ) : (
                <div
                  data-testid='expert-cards-grid'
                  className='grid grid-cols-1 gap-2.5 sm:grid-cols-2'
                >
                  {visibleExperts.map((expert) => {
                    const readiness = evaluateExpertRefReadiness(expert, refs)
                    const selected = selectedExpert?.id === expert.id
                    const hasCover =
                      isImageUrl(expert.cover_url) && !failedCovers[expert.id]
                    const hasAvatarImg = isImageUrl(expert.avatar_url)
                    const localizedMissingSlots = readiness.missingSlots.map(
                      (s) => localizeSlotName(s, t)
                    )
                    const tags = expert.tags ?? []

                    return (
                      <div
                        key={expert.id}
                        data-testid={`expert-card-${expert.id}`}
                        data-blocked={readiness.blocked ? 'true' : 'false'}
                        className={cn(
                          'relative flex flex-col overflow-hidden rounded-xl border transition-all',
                          expertCardClassName(readiness.blocked, selected)
                        )}
                      >
                        <button
                          type='button'
                          disabled={readiness.blocked}
                          onClick={() => setSelectedExpertId(expert.id)}
                          className='flex flex-1 flex-col text-left disabled:cursor-not-allowed'
                        >
                          {/* 16:9 Cover Header + Dark Gradient Mask + Floating Avatar + Selected Badge */}
                          <div
                            className='relative aspect-video w-full overflow-hidden'
                            style={
                              hasCover
                                ? undefined
                                : {
                                    background: buildFallbackCoverGradient(
                                      expert.id || expert.name
                                    ),
                                  }
                            }
                          >
                            {hasCover && expert.cover_url ? (
                              <img
                                src={expert.cover_url}
                                alt={expert.name}
                                loading='lazy'
                                onError={() =>
                                  setFailedCovers((prev) => ({
                                    ...prev,
                                    [expert.id]: true,
                                  }))
                                }
                                className='size-full object-cover'
                              />
                            ) : null}
                            <div className='absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent' />

                            {/* Selected Corner Checkmark */}
                            {selected && !readiness.blocked ? (
                              <span
                                data-testid={`expert-selected-badge-${expert.id}`}
                                className='absolute top-2 right-2 flex size-5 items-center justify-center rounded-full bg-sky-500 text-white shadow-sm'
                              >
                                <Check
                                  className='size-3'
                                  strokeWidth={3}
                                  aria-hidden='true'
                                />
                              </span>
                            ) : null}

                            {/* Floating Circular Avatar + Name Overlay */}
                            <div className='absolute right-2 bottom-2 left-2 flex items-center gap-2'>
                              <span className='bg-card/95 ring-background/85 flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-semibold shadow-sm ring-2'>
                                {hasAvatarImg && expert.avatar_url ? (
                                  <img
                                    src={expert.avatar_url}
                                    alt=''
                                    loading='lazy'
                                    className='size-full object-cover'
                                  />
                                ) : (
                                  <span>
                                    {expert.avatar_url?.trim() ||
                                      expert.name.slice(0, 1)}
                                  </span>
                                )}
                              </span>
                              <div className='min-w-0 flex-1'>
                                <div className='truncate text-xs font-semibold text-white drop-shadow-xs'>
                                  {expert.name}
                                </div>
                                {expert.category ? (
                                  <span className='inline-block rounded bg-black/45 px-1.5 py-0.25 text-[10px] text-white/90'>
                                    {expert.category}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          {/* Card Body: Description, Tags, Ref Note */}
                          <div className='flex flex-1 flex-col gap-1.5 p-2.5'>
                            {expert.description ? (
                              <p className='text-muted-foreground line-clamp-2 text-[11px] leading-relaxed'>
                                {expert.description}
                              </p>
                            ) : null}

                            {tags.length > 0 ? (
                              <div className='flex flex-wrap gap-1'>
                                {tags.slice(0, 3).map((tag) => (
                                  <span
                                    key={tag}
                                    className='bg-muted text-muted-foreground inline-flex items-center gap-0.5 rounded px-1.5 py-0.25 text-[10px]'
                                  >
                                    <Tag
                                      className='size-2.5 opacity-60'
                                      aria-hidden='true'
                                    />
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            ) : null}

                            {expert.ref_note ? (
                              <p className='text-muted-foreground/90 bg-muted/40 line-clamp-2 rounded px-1.5 py-1 text-[10px] leading-snug'>
                                {expert.ref_note}
                              </p>
                            ) : null}

                            {readiness.blocked ? (
                              <div
                                data-testid={`expert-missing-ref-guard-${expert.id}`}
                                className='mt-auto flex items-start gap-1 pt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400'
                              >
                                <AlertCircle
                                  className='mt-0.5 size-3.5 shrink-0'
                                  aria-hidden='true'
                                />
                                <span>
                                  {readiness.tooManyRefs
                                    ? t(
                                        'workspace.promptExpert.disabledTooManyRefs',
                                        {
                                          max: formatNumber(
                                            readiness.maxAllowed,
                                            locale
                                          ),
                                        }
                                      )
                                    : `${t(
                                        'workspace.promptExpert.missingRefGuard',
                                        {
                                          min: formatNumber(
                                            readiness.minRequired,
                                            locale
                                          ),
                                        }
                                      )}${
                                        localizedMissingSlots.length > 0
                                          ? ` · ${localizedMissingSlots.join('、')}`
                                          : ''
                                      }`}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        </button>

                        {expert.scope === 'user' ? (
                          <div className='border-border/60 bg-muted/20 flex items-center justify-end gap-1 border-t px-2 py-1'>
                            <button
                              type='button'
                              data-testid={`expert-edit-${expert.id}`}
                              aria-label={t(
                                'workspace.promptExpert.editCustomAria'
                              )}
                              onClick={() => {
                                setEditingExpert(expert)
                                setFormDialogOpen(true)
                              }}
                              className='text-muted-foreground hover:text-foreground rounded p-1'
                            >
                              <Pencil className='size-3.5' aria-hidden='true' />
                            </button>
                            <button
                              type='button'
                              aria-label={t(
                                'workspace.promptExpert.deleteCustomAria'
                              )}
                              onClick={() => setDeleteTarget(expert)}
                              className='text-muted-foreground hover:text-destructive rounded p-1'
                            >
                              <Trash2 className='size-3.5' aria-hidden='true' />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Column 3 (4 cols): Generated Prompt, Vendor-Icon Model Selector & Routing Strategy */}
          <section className='border-border bg-muted/20 flex flex-col gap-3 rounded-xl border p-3 lg:col-span-4'>
            <div className='text-foreground font-semibold'>
              {t('workspace.promptExpert.col3Title')}
            </div>

            {/* Writing Model Selector with Vendor Icon & Multimodal Badge */}
            <div className='space-y-1'>
              <span className='text-muted-foreground block text-[11px]'>
                {t('workspace.promptExpert.writingModelLabel')}
              </span>
              <Popover open={modelPickerOpen} onOpenChange={setModelPickerOpen}>
                <PopoverTrigger
                  render={
                    <button
                      type='button'
                      data-testid='expert-chat-model-trigger'
                      className='border-input bg-background hover:bg-accent/50 flex h-9 w-full items-center justify-between gap-2 rounded-lg border px-2.5 text-left text-xs transition-colors'
                    />
                  }
                >
                  {selectedChatModel ? (
                    <span className='flex min-w-0 flex-1 items-center gap-2'>
                      <ModelAvatar
                        iconUrl={selectedChatModel.icon_url}
                        displayName={
                          selectedChatModel.display_name ||
                          selectedChatModel.model_name
                        }
                        modelName={selectedChatModel.model_name}
                        vendor={selectedChatModel.vendor}
                        size='tiny'
                      />
                      <span className='truncate font-medium'>
                        {selectedChatModel.display_name ||
                          selectedChatModel.model_name}
                      </span>
                      {isMultimodalChatModel(selectedChatModel) ? (
                        <Badge
                          variant='secondary'
                          data-testid='expert-model-multimodal-badge'
                          className='shrink-0 gap-0.5 px-1.5 py-0 text-[10px]'
                        >
                          <Eye className='size-2.5' aria-hidden='true' />
                          <span>
                            {t('workspace.promptExpert.multimodalBadge')}
                          </span>
                        </Badge>
                      ) : null}
                    </span>
                  ) : (
                    <span className='text-muted-foreground'>
                      {t('workspace.promptExpert.disabledNoChatModel')}
                    </span>
                  )}
                  <ChevronDown
                    className='text-muted-foreground size-3.5 shrink-0'
                    aria-hidden='true'
                  />
                </PopoverTrigger>
                <PopoverContent
                  align='start'
                  className='max-h-64 w-80 overflow-y-auto p-1.5'
                >
                  <div className='space-y-0.5'>
                    {props.chatModels.map((m) => {
                      const active =
                        selectedChatModel?.model_name === m.model_name
                      const multimodal = isMultimodalChatModel(m)
                      return (
                        <button
                          key={m.model_name}
                          type='button'
                          data-testid={`expert-chat-model-option-${m.model_name}`}
                          onClick={() => {
                            setChatModel(m.model_name)
                            setModelPickerOpen(false)
                          }}
                          className={cn(
                            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                            active
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : 'hover:bg-accent'
                          )}
                        >
                          <ModelAvatar
                            iconUrl={m.icon_url}
                            displayName={m.display_name || m.model_name}
                            modelName={m.model_name}
                            vendor={m.vendor}
                            size='tiny'
                          />
                          <div className='min-w-0 flex-1'>
                            <div className='truncate font-medium'>
                              {m.display_name || m.model_name}
                            </div>
                            <div className='text-muted-foreground truncate font-mono text-[10px]'>
                              {m.model_name}
                            </div>
                          </div>
                          {multimodal ? (
                            <Badge
                              variant='outline'
                              className='shrink-0 gap-0.5 px-1.5 py-0 text-[10px]'
                            >
                              <Eye className='size-2.5' aria-hidden='true' />
                              <span>
                                {t('workspace.promptExpert.multimodalBadge')}
                              </span>
                            </Badge>
                          ) : null}
                          {active ? (
                            <Check
                              className='size-3.5 shrink-0 text-sky-500'
                              aria-hidden='true'
                            />
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            {/* Smart Routing Strategy Switcher */}
            <div className='space-y-1'>
              <span className='text-muted-foreground text-[11px]'>
                {t('workspace.promptExpert.routingStrategyLabel')}
              </span>
              <div
                role='radiogroup'
                aria-label={t('workspace.promptExpert.routingStrategyLabel')}
                className='grid grid-cols-2 gap-1'
              >
                {SMART_ROUTING_STRATEGIES.map((strat) => {
                  const active = routingStrategy === strat.id
                  return (
                    <button
                      key={strat.id}
                      type='button'
                      role='radio'
                      aria-checked={active}
                      data-testid={`expert-routing-${strat.id}`}
                      onClick={() => setRoutingStrategy(strat.id)}
                      className={cn(
                        'rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors',
                        active
                          ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                          : 'border-border bg-card text-muted-foreground hover:bg-accent'
                      )}
                    >
                      {t(strat.labelKey)}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className='space-y-1.5'>
              <Button
                type='button'
                size='sm'
                data-testid='expert-generate-btn'
                disabled={!canGenerate || generateMutation.isPending}
                onClick={triggerGenerate}
                className='w-full gap-1.5'
              >
                {generateMutation.isPending ? (
                  <Loader2
                    className='size-3.5 animate-spin'
                    aria-hidden='true'
                  />
                ) : (
                  <Sparkles className='size-3.5' aria-hidden='true' />
                )}
                <span>{t('workspace.promptExpert.generateBtn')}</span>
              </Button>
              {!canGenerate && !generateMutation.isPending && disabledReason ? (
                <p
                  data-testid='expert-generate-disabled-reason'
                  className='text-muted-foreground flex items-start gap-1 text-[11px]'
                >
                  <AlertCircle
                    className='mt-0.5 size-3 shrink-0 text-amber-600 dark:text-amber-400'
                    aria-hidden='true'
                  />
                  <span>{disabledReason}</span>
                </p>
              ) : null}
            </div>

            <Textarea
              data-testid='expert-generated-output'
              value={generatedPrompt}
              onChange={(e) => setGeneratedPrompt(e.target.value)}
              placeholder={t('workspace.promptExpert.outputPlaceholder')}
              className='min-h-[190px] flex-1 text-xs leading-relaxed'
            />

            {recommendedCameras.length > 0 ? (
              <div className='flex flex-wrap items-center gap-1'>
                <span className='text-muted-foreground text-[11px]'>
                  {t('workspace.promptExpert.recommendedCamerasLabel')}
                </span>
                {recommendedCameras.map((key) => {
                  const preset = CAMERA_PRESET_MAP.get(key)
                  return (
                    <Badge
                      key={key}
                      variant='secondary'
                      className='text-[10px]'
                    >
                      {preset ? t(preset.labelKey) : key}
                    </Badge>
                  )
                })}
              </div>
            ) : null}

            <div className='flex items-center gap-2'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={!generatedPrompt.trim()}
                onClick={() => {
                  void navigator.clipboard?.writeText(generatedPrompt)
                  toast.success(t('workspace.promptExpert.copiedToast'))
                }}
                className='flex-1 gap-1 text-xs'
              >
                <Copy className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.common.copy')}</span>
              </Button>
              <Button
                type='button'
                size='sm'
                data-testid='expert-apply-btn'
                disabled={!generatedPrompt.trim()}
                onClick={() => {
                  props.onApplyPrompt(
                    generatedPrompt.trim(),
                    recommendedCameras,
                    refs
                  )
                  props.onOpenChange(false)
                }}
                className='flex-1 text-xs'
              >
                {t('workspace.promptExpert.applyToComposerBtn')}
              </Button>
            </div>
          </section>
        </div>
      </Dialog>

      <PromptExpertFormDialog
        open={formDialogOpen}
        onOpenChange={setFormDialogOpen}
        kind={props.kind}
        editingExpert={editingExpert}
        chatModels={props.chatModels}
        defaultModelName={selectedChatModel?.model_name || chatModel}
        routingStrategy={routingStrategy}
        onSaved={(saved, wasEditing) => {
          void queryClient.invalidateQueries({
            queryKey: ['workspace', 'studios', 'experts', props.kind],
          })
          setExpertTab('user')
          setSelectedExpertId(saved.id)
          toast.success(
            wasEditing
              ? t('workspace.promptExpert.updatedToast')
              : t('workspace.promptExpert.createdToast')
          )
        }}
      />

      <PromptExpertHistorySheet
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        items={historyItems}
        isLoading={historyQuery.isLoading}
        onRestore={handleRestoreHistory}
      />

      <ReferenceAssetPickerDialog
        open={refPickerOpen}
        onOpenChange={setRefPickerOpen}
        allowedKinds={
          props.kind === 'video'
            ? ['image', 'video', 'audio', 'document']
            : ['image']
        }
        maxSelect={Math.max(1, 16 - refs.length)}
        onConfirm={(picked) => {
          setRefs((prev) => {
            const next = [...prev]
            for (const asset of picked) {
              if (next.length >= 16) break
              let slot = 'referenceImage'
              if (asset.kind === 'video') slot = 'referenceVideo'
              else if (asset.kind === 'audio') slot = 'referenceAudio'
              else if (asset.kind === 'document') slot = 'referenceDoc'
              next.push({
                asset_id: asset.id,
                url: asset.url,
                name: asset.name,
                kind: asset.kind,
                mime_type: asset.mime_type,
                slot,
              })
            }
            return next
          })
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        className='ws-nested-dialog'
        destructive
        isLoading={deleteMutation.isPending}
        title={t('workspace.promptExpert.deleteCustomAria')}
        desc={t('workspace.promptExpert.deleteConfirmDesc', {
          name: deleteTarget?.name ?? '',
        })}
        handleConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id)
          }
        }}
      />
    </>
  )
}
