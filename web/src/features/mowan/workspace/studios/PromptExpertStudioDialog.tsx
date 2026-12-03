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
  Check,
  ChevronDown,
  History,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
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
import {
  getChatModelCapabilityBadges,
  groupExpertsForDisplay,
  loadPinnedExpertIds,
  resolveExpertDurationOptions,
  resolveStudioRefModeKey,
  savePinnedExpertIds,
  type ModelCapabilityBadge,
} from './prompt-expert-meta'
import { PromptExpertCard, type ExpertCardReadiness } from './PromptExpertCard'
import { PromptExpertFormDialog } from './PromptExpertFormDialog'
import { PromptExpertHistorySheet } from './PromptExpertHistorySheet'
import { PromptExpertResultsColumn } from './PromptExpertResultsColumn'

import './prompt-expert-studio.css'
import type {
  PromptExpertHistoryItem,
  PromptExpertItem,
  PromptExpertVersionCard,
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
  availableDurations?: number[]
  maxRefImages?: number
  refModeLabel?: string
  routingStrategy?: string
  onApplyPrompt: (
    prompt: string,
    recommendedCameras?: string[],
    syncedRefs?: StudioRefAsset[]
  ) => void
}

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

const CAPABILITY_BADGE_KEYS: Record<ModelCapabilityBadge, string> = {
  image: 'workspace.promptExpert.capBadgeImage',
  video: 'workspace.promptExpert.capBadgeVideo',
  audio: 'workspace.promptExpert.capBadgeAudio',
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

function evaluateExpertRefReadiness(
  expert: PromptExpertItem,
  refs: StudioRefAsset[],
  studioMaxRefs: number
): ExpertCardReadiness {
  let minReq = 0
  if (expert.min_ref_images > 0) {
    minReq = expert.min_ref_images
  } else if (expert.requires_ref) {
    minReq = 1
  }

  const maxAllowed =
    expert.max_ref_images && expert.max_ref_images > 0
      ? Math.min(expert.max_ref_images, studioMaxRefs)
      : studioMaxRefs

  const requiredSlots = Array.isArray(expert.required_slots)
    ? expert.required_slots.filter(Boolean)
    : []
  const missingSlots: string[] = []

  if (requiredSlots.length > 0) {
    const usedIndices = new Set<number>()
    for (const reqSlot of requiredSlots) {
      const canonicalReq = normalizeSlotKey(reqSlot)
      const exactIdx = refs.findIndex(
        (r, i) =>
          !usedIndices.has(i) && normalizeSlotKey(r.slot) === canonicalReq
      )
      if (exactIdx >= 0) {
        usedIndices.add(exactIdx)
        continue
      }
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

function matchesExpertSearch(
  expert: PromptExpertItem,
  queryLower: string
): boolean {
  if (!queryLower) return true
  const haystack = [
    expert.name,
    expert.description,
    expert.category,
    expert.ref_note ?? '',
    ...(expert.tags ?? []),
  ]
    .join(' ')
    .toLowerCase()
  return haystack.includes(queryLower)
}

interface GenerateMutationVars {
  mode: 'generate' | 'refine'
  previousPrompt?: string
  followUpInstruction?: string
}

/**
 * Shared 3-Column `AI 帮写` Prompt Expert Studio Modal:
 * - Header: Brand orange `AI` badge + `AI 帮写` + History toggle + `[× Esc]`
 * - Column 1 (`1 专家会看到的`): Reference media grid with index badges & interactive slot pills + Idea textarea + Video duration pills & camera rec checkbox
 * - Column 2 (`2 选一位专家`): Search + Official/Mine tabs + `+ 新建专家` + Grouped 3-column visual cards with Example popover & Pinning
 * - Column 3 (`3 写出来的提示词`): Stacked multi-version result cards (newest on top) + bottom pinned follow-up refinement bar + built-in slide-over History drawer
 * - Footer: Upward-opening Writing Model & Routing Strategy pickers + dynamic guard hint + Close + primary orange `开始写` CTA
 */
export function PromptExpertStudioDialog(props: PromptExpertStudioDialogProps) {
  if (!props.open) return null
  return <PromptExpertStudioDialogContent {...props} />
}

function PromptExpertStudioDialogContent(props: PromptExpertStudioDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const studioMaxRefs = Math.max(1, Math.min(16, props.maxRefImages ?? 16))
  const durationOptions = useMemo(
    () => resolveExpertDurationOptions(props.availableDurations),
    [props.availableDurations]
  )

  const [idea, setIdea] = useState(props.initialIdea)
  const [refs, setRefs] = useState<StudioRefAsset[]>(() =>
    props.initialRefs.slice(0, studioMaxRefs)
  )
  const [durationSec, setDurationSec] = useState(() => {
    if (
      props.initialDurationSec !== undefined &&
      props.initialDurationSec >= 0
    ) {
      return props.initialDurationSec
    }
    return durationOptions[0] ?? 5
  })
  const [recommendCamera, setRecommendCamera] = useState(props.kind === 'video')

  const [expertTab, setExpertTab] = useState<'official' | 'user'>('official')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedExpertId, setSelectedExpertId] = useState('')
  const [failedRefUrls, setFailedRefUrls] = useState<Record<string, boolean>>(
    {}
  )
  const [pinnedIds, setPinnedIds] = useState<string[]>(() =>
    loadPinnedExpertIds(props.kind)
  )

  const [formDialogOpen, setFormDialogOpen] = useState(false)
  const [editingExpert, setEditingExpert] = useState<PromptExpertItem | null>(
    null
  )
  const [deleteTarget, setDeleteTarget] = useState<PromptExpertItem | null>(
    null
  )
  const [historyOpen, setHistoryOpen] = useState(false)
  const [modelPickerOpen, setModelPickerOpen] = useState(false)
  const [routingPickerOpen, setRoutingPickerOpen] = useState(false)

  const [chatModel, setChatModel] = useState(
    props.chatModels[0]?.model_name ?? ''
  )
  const [routingStrategy, setRoutingStrategy] = useState<AutoRoutingStrategy>(
    () => normalizeAutoStrategy(props.routingStrategy)
  )

  const [versions, setVersions] = useState<PromptExpertVersionCard[]>([])
  const [activeVersionId, setActiveVersionId] = useState('')
  const [followUpText, setFollowUpText] = useState('')
  const [activeMutationMode, setActiveMutationMode] = useState<
    'generate' | 'refine'
  >('generate')
  const versionCounterRef = useRef(0)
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
  const pinnedSet = useMemo(() => new Set(pinnedIds), [pinnedIds])

  const searchNormalized = searchQuery.trim().toLowerCase()

  const scopeCounts = useMemo(() => {
    let official = 0
    let user = 0
    for (const e of allExperts) {
      if (!matchesExpertSearch(e, searchNormalized)) continue
      if (e.scope === 'official') official += 1
      else user += 1
    }
    return { official, user }
  }, [allExperts, searchNormalized])

  const totalUserExperts = useMemo(
    () => allExperts.filter((e) => e.scope === 'user').length,
    [allExperts]
  )

  const visibleExperts = useMemo(
    () =>
      allExperts.filter(
        (e) => e.scope === expertTab && matchesExpertSearch(e, searchNormalized)
      ),
    [allExperts, expertTab, searchNormalized]
  )

  const expertGroups = useMemo(
    () => groupExpertsForDisplay(visibleExperts, pinnedIds, expertTab),
    [visibleExperts, pinnedIds, expertTab]
  )

  const selectedExpert = useMemo(() => {
    const found = allExperts.find((e) => e.id === selectedExpertId)
    if (
      found &&
      !evaluateExpertRefReadiness(found, refs, studioMaxRefs).blocked
    ) {
      return found
    }
    const firstValid = allExperts.find(
      (e) => !evaluateExpertRefReadiness(e, refs, studioMaxRefs).blocked
    )
    return firstValid ?? found ?? null
  }, [allExperts, selectedExpertId, refs, studioMaxRefs])

  const selectedReadiness = useMemo(
    () =>
      selectedExpert
        ? evaluateExpertRefReadiness(selectedExpert, refs, studioMaxRefs)
        : null,
    [selectedExpert, refs, studioMaxRefs]
  )

  const selectedChatModel = useMemo(
    () =>
      props.chatModels.find((m) => m.model_name === chatModel) ??
      props.chatModels[0] ??
      null,
    [props.chatModels, chatModel]
  )

  const selectedChatCapabilities = useMemo(
    () =>
      selectedChatModel ? getChatModelCapabilityBadges(selectedChatModel) : [],
    [selectedChatModel]
  )

  const activeRoutingMeta = useMemo(
    () =>
      SMART_ROUTING_STRATEGIES.find((s) => s.id === routingStrategy) ??
      SMART_ROUTING_STRATEGIES[0],
    [routingStrategy]
  )

  const activeVersion = useMemo(
    () => versions.find((v) => v.id === activeVersionId) ?? versions[0] ?? null,
    [versions, activeVersionId]
  )

  const effectiveRefLimit = selectedReadiness?.maxAllowed ?? studioMaxRefs
  const hasIdeaOrRef = Boolean(idea.trim()) || refs.length > 0
  const selectedBlocked = selectedReadiness ? selectedReadiness.blocked : true
  const cameraSupportedByExpert =
    props.kind === 'video' &&
    (selectedExpert ? selectedExpert.supports_camera_rec !== false : true)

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
      return t('workspace.promptExpert.disabledNeedIdeaOrRefShort')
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

  const refModePillText =
    props.refModeLabel || t(resolveStudioRefModeKey(props.kind, refs))

  const togglePinExpert = (expertId: string) => {
    setPinnedIds((prev) => {
      const exists = prev.includes(expertId)
      const next = exists
        ? prev.filter((id) => id !== expertId)
        : [expertId, ...prev]
      savePinnedExpertIds(props.kind, next)
      return next
    })
  }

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
    mutationFn: (vars: GenerateMutationVars) => {
      if (!selectedExpert) {
        return Promise.reject(
          new Error(t('workspace.promptExpert.selectExpertError'))
        )
      }
      setActiveMutationMode(vars.mode)
      return generateExpertPrompt({
        kind: props.kind,
        expert_id: selectedExpert.id,
        idea: idea.trim(),
        previous_prompt: vars.previousPrompt,
        follow_up_instruction: vars.followUpInstruction,
        model_name:
          selectedChatModel?.model_name ||
          chatModel ||
          props.chatModels[0]?.model_name ||
          '',
        routing_strategy: routingStrategy,
        reference_assets: refs,
        target_duration_sec: props.kind === 'video' ? durationSec : 0,
        recommend_camera:
          props.kind === 'video' && recommendCamera && cameraSupportedByExpert,
      })
    },
    onSuccess: (res, vars) => {
      versionCounterRef.current += 1
      const nextVersion = versionCounterRef.current
      const cardId = res.id || `ver_${Date.now()}_${nextVersion}`
      const card: PromptExpertVersionCard = {
        id: cardId,
        version: nextVersion,
        expertId: selectedExpert?.id ?? res.history_item?.expert_id ?? '',
        expertName: selectedExpert?.name ?? res.history_item?.expert_name ?? '',
        expertAvatarUrl: selectedExpert?.avatar_url,
        modelName: res.model_name || selectedChatModel?.model_name || '',
        modelDisplayName:
          selectedChatModel?.display_name || res.model_name || '',
        prompt: res.prompt,
        recommendedCameras: res.recommended_cameras ?? [],
        followUpInstruction: vars.followUpInstruction,
        createdAt:
          res.history_item?.created_at || Math.floor(Date.now() / 1000),
      }
      setVersions((prev) => [card, ...prev])
      setActiveVersionId(cardId)
      if (vars.mode === 'refine') {
        setFollowUpText('')
      }
      setHistoryOpen(false)
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'experts', 'history', props.kind],
      })
      toast.success(
        vars.mode === 'refine'
          ? t('workspace.promptExpert.refinedToast')
          : t('workspace.promptExpert.generatedToast')
      )
    },
    onError: (err) => handleServerError(err),
  })

  const triggerGenerate = () => {
    if (!canGenerate || generateMutation.isPending) return
    generateMutation.mutate({ mode: 'generate' })
  }

  const triggerFollowUp = () => {
    const trimmed = followUpText.trim()
    if (!trimmed || !activeVersion || generateMutation.isPending) return
    if (selectedBlocked || props.chatModels.length === 0) {
      if (disabledReason) toast.warning(disabledReason)
      return
    }
    generateMutation.mutate({
      mode: 'refine',
      previousPrompt: activeVersion.prompt,
      followUpInstruction: trimmed,
    })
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
    versionCounterRef.current += 1
    const nextVersion = versionCounterRef.current
    const cardId = `hist_${item.id}_${nextVersion}`
    const matchedModel = props.chatModels.find(
      (m) => m.model_name === item.model_name
    )
    const card: PromptExpertVersionCard = {
      id: cardId,
      version: nextVersion,
      expertId: item.expert_id,
      expertName: item.expert_name,
      modelName: item.model_name,
      modelDisplayName: matchedModel?.display_name || item.model_name,
      prompt: item.generated_prompt,
      recommendedCameras: item.recommended_cameras ?? [],
      restoredFromHistory: true,
      createdAt: item.created_at,
    }
    setVersions((prev) => [card, ...prev])
    setActiveVersionId(cardId)
    toast.success(t('workspace.promptExpert.historyRestoredToast'))
  }

  const handleApplyHistoryDirectly = (item: PromptExpertHistoryItem) => {
    props.onApplyPrompt(
      item.generated_prompt.trim(),
      item.recommended_cameras ?? [],
      refs
    )
    props.onOpenChange(false)
  }

  const handleUseExampleIdea = (exampleIdea: string, expertId: string) => {
    setIdea(exampleIdea)
    const target = allExperts.find((e) => e.id === expertId)
    if (
      target &&
      !evaluateExpertRefReadiness(target, refs, studioMaxRefs).blocked
    ) {
      setSelectedExpertId(expertId)
    }
    toast.success(t('workspace.promptExpert.exampleAppliedToast'))
  }

  const historyItems = historyQuery.data ?? []

  const footerContent = (
    <>
      <div className='bxgzt-foot-left'>
        {/* Upward-opening Writing Model Picker */}
        <Popover open={modelPickerOpen} onOpenChange={setModelPickerOpen}>
          <PopoverTrigger
            render={
              <button
                type='button'
                data-testid='expert-chat-model-trigger'
                className='bxgzt-foot-picker'
              />
            }
          >
            <span className='bxgzt-foot-picker-label'>
              {t('workspace.promptExpert.writingModelShort')}
            </span>
            {selectedChatModel ? (
              <span className='flex min-w-0 items-center gap-1.5'>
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
                <span className='max-w-[140px] truncate font-medium'>
                  {selectedChatModel.display_name ||
                    selectedChatModel.model_name}
                </span>
                {selectedChatCapabilities.includes('image') ? (
                  <span
                    data-testid='expert-model-multimodal-badge'
                    className='rounded bg-orange-500/15 px-1 py-0.25 text-[10px] font-medium text-orange-500 dark:text-orange-400'
                  >
                    {t('workspace.promptExpert.capBadgeImage')}
                  </span>
                ) : null}
              </span>
            ) : (
              <span className='text-muted-foreground'>—</span>
            )}
            <ChevronDown
              className='size-3.5 shrink-0 opacity-65'
              aria-hidden='true'
            />
          </PopoverTrigger>
          <PopoverContent
            align='start'
            side='top'
            sideOffset={8}
            className='max-h-72 w-80 overflow-y-auto p-1.5'
          >
            <div className='space-y-0.5'>
              {props.chatModels.map((m) => {
                const active = selectedChatModel?.model_name === m.model_name
                const capBadges = getChatModelCapabilityBadges(m)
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
                        ? 'bg-orange-500/15 text-orange-600 dark:text-orange-300'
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
                    <span className='min-w-0 flex-1 truncate font-medium'>
                      {m.display_name || m.model_name}
                    </span>
                    <span className='flex shrink-0 items-center gap-1'>
                      {capBadges.map((cap) => (
                        <Badge
                          key={cap}
                          variant='secondary'
                          className='h-4 px-1.5 text-[10px] font-normal'
                        >
                          {t(CAPABILITY_BADGE_KEYS[cap])}
                        </Badge>
                      ))}
                    </span>
                    {active ? (
                      <Check
                        className='size-3.5 shrink-0 text-orange-500'
                        aria-hidden='true'
                      />
                    ) : null}
                  </button>
                )
              })}
            </div>
          </PopoverContent>
        </Popover>

        {/* Upward-opening Routing Strategy Picker */}
        <Popover open={routingPickerOpen} onOpenChange={setRoutingPickerOpen}>
          <PopoverTrigger
            render={
              <button
                type='button'
                data-testid='expert-routing-trigger'
                className='bxgzt-foot-picker'
              />
            }
          >
            <span className='bxgzt-foot-picker-label'>
              {t('workspace.promptExpert.routingModeShort')}
            </span>
            <span className='font-medium'>{t(activeRoutingMeta.labelKey)}</span>
            <ChevronDown
              className='size-3.5 shrink-0 opacity-65'
              aria-hidden='true'
            />
          </PopoverTrigger>
          <PopoverContent
            align='start'
            side='top'
            sideOffset={8}
            className='w-44 p-1.5'
          >
            <div
              role='radiogroup'
              aria-label={t('workspace.promptExpert.routingStrategyLabel')}
              className='space-y-0.5'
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
                    onClick={() => {
                      setRoutingStrategy(strat.id)
                      setRoutingPickerOpen(false)
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors',
                      active
                        ? 'bg-orange-500/15 font-medium text-orange-600 dark:text-orange-300'
                        : 'hover:bg-accent'
                    )}
                  >
                    <span>{t(strat.labelKey)}</span>
                    {active ? (
                      <Check
                        className='size-3.5 shrink-0 text-orange-500'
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

      <div className='bxgzt-foot-right'>
        {!canGenerate && !generateMutation.isPending && disabledReason ? (
          <span
            data-testid='expert-generate-disabled-reason'
            className='bxgzt-reason'
          >
            {disabledReason}
          </span>
        ) : null}
        <Button
          type='button'
          size='sm'
          variant='outline'
          onClick={() => props.onOpenChange(false)}
          className='bxgzt-cancel-btn'
        >
          {t('workspace.common.close')}
        </Button>
        <Button
          type='button'
          size='sm'
          data-testid='expert-generate-btn'
          title={t('workspace.promptExpert.shortcutHint')}
          disabled={!canGenerate || generateMutation.isPending}
          onClick={triggerGenerate}
          className='bxgzt-start-btn gap-1.5'
        >
          {generateMutation.isPending && activeMutationMode === 'generate' ? (
            <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
          ) : (
            <Play className='size-3.5 fill-current' aria-hidden='true' />
          )}
          <span>
            {generateMutation.isPending && activeMutationMode === 'generate'
              ? t('workspace.promptExpert.writingBtn')
              : t('workspace.promptExpert.startWriteBtn')}
          </span>
        </Button>
      </div>
    </>
  )

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title={t('workspace.promptExpert.titleShort')}
        showCloseButton={false}
        headerLeading={
          <span className='bxgzt-brand-badge' aria-hidden='true'>
            AI
          </span>
        }
        contentClassName='bxgzt-dialog'
        headerClassName='bxgzt-head'
        titleClassName='bxgzt-title'
        footerClassName='bxgzt-foot'
        headerActions={
          <>
            <button
              type='button'
              data-testid='expert-history-drawer-btn'
              data-active={historyOpen ? 'true' : 'false'}
              aria-expanded={historyOpen}
              aria-label={t('workspace.promptExpert.historyTitle')}
              title={t('workspace.promptExpert.historyTitle')}
              onClick={() => setHistoryOpen((prev) => !prev)}
              className='bxgzt-head-btn'
            >
              <History className='size-3.5' aria-hidden='true' />
              {historyItems.length > 0 ? (
                <span className='text-[11px] tabular-nums'>
                  {formatNumber(historyItems.length, locale)}
                </span>
              ) : null}
            </button>
            <button
              type='button'
              aria-label={t('workspace.common.close')}
              onClick={() => props.onOpenChange(false)}
              className='bxgzt-head-btn'
            >
              <X className='size-3.5' aria-hidden='true' />
              <kbd className='bxgzt-kbd'>Esc</kbd>
            </button>
          </>
        }
        footer={footerContent}
      >
        <div data-testid='prompt-expert-studio-grid' className='bxgzt-body'>
          {/* Column 1: 1 专家会看到的 */}
          <section className='bxgzt-col bxgzt-col--inputs'>
            <div className='bxgzt-col-head'>
              <span className='bxgzt-step-num' aria-hidden='true'>
                1
              </span>
              <span>{t('workspace.promptExpert.col1Heading')}</span>
            </div>

            <div className='bxgzt-col-scroll'>
              {/* Media Materials Block */}
              <div className='scq-block'>
                <div className='scq-block-head'>
                  <span className='flex items-center gap-1.5'>
                    <span>{t('workspace.promptExpert.materialTitle')}</span>
                    <span className='scq-mode-pill'>{refModePillText}</span>
                  </span>
                  <span
                    className={cn(
                      'scq-limit',
                      refs.length > effectiveRefLimit && 'scq-limit--over'
                    )}
                  >
                    {t('workspace.promptExpert.maxRefsShort', {
                      max: formatNumber(effectiveRefLimit, locale),
                    })}
                  </span>
                </div>

                <div className='scq-media-grid'>
                  {refs.map((ref, idx) => {
                    const isImg = (ref.kind || 'image') === 'image'
                    const refUrl = ref.url?.trim() || ''
                    const slotLabel = localizeSlotName(
                      ref.slot || 'referenceImage',
                      t
                    )
                    return (
                      <div
                        key={`${ref.asset_id || ref.url || idx}`}
                        className='scq-thumb'
                      >
                        {refUrl && isImg && !failedRefUrls[refUrl] ? (
                          <img
                            src={refUrl}
                            alt={ref.name || `ref-${idx + 1}`}
                            decoding='async'
                            onError={() =>
                              setFailedRefUrls((prev) => ({
                                ...prev,
                                [refUrl]: true,
                              }))
                            }
                            className='size-full object-cover'
                          />
                        ) : (
                          <div className='text-muted-foreground flex size-full items-center justify-center px-1 text-center text-[10px]'>
                            <span className='line-clamp-2'>
                              {ref.name || slotLabel}
                            </span>
                          </div>
                        )}
                        <span className='scq-thumb-index'>{idx + 1}</span>
                        <button
                          type='button'
                          aria-label={t('workspace.promptExpert.removeRefAria')}
                          onClick={() =>
                            setRefs((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className='scq-thumb-remove'
                        >
                          <X className='size-2.5' aria-hidden='true' />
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
                            'scq-thumb-role',
                            isImg && 'scq-thumb-role--interactive'
                          )}
                        >
                          {slotLabel}
                        </button>
                      </div>
                    )
                  })}

                  <button
                    type='button'
                    data-testid='expert-add-ref-tile'
                    disabled={refs.length >= studioMaxRefs}
                    onClick={() => setRefPickerOpen(true)}
                    className='scq-add-tile'
                  >
                    <Plus className='size-4' aria-hidden='true' />
                    <span>
                      {props.kind === 'video'
                        ? t('workspace.promptExpert.addRefBtn')
                        : t('workspace.promptExpert.addImageTileBtn')}
                    </span>
                  </button>
                </div>

                {refs.length === 0 ? (
                  <p className='text-[11px] text-[var(--bxgzt-muted)]'>
                    {t('workspace.promptExpert.noRefsTextOnlyHint')}
                  </p>
                ) : null}
              </div>

              {/* Creative Idea Block */}
              <div className='scq-block scq-block--idea'>
                <div className='scq-block-head'>
                  <label htmlFor='expert-idea-input'>
                    {t('workspace.promptExpert.ideaHeading')}
                  </label>
                  <span className='scq-limit'>
                    {formatNumber([...idea].length, locale)}
                  </span>
                </div>
                <Textarea
                  id='expert-idea-input'
                  data-testid='expert-idea-input'
                  maxLength={4000}
                  value={idea}
                  onChange={(e) => setIdea(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault()
                      triggerGenerate()
                    }
                  }}
                  placeholder={t('workspace.promptExpert.ideaPlaceholderRef')}
                  className='scq-textarea'
                />
              </div>

              {/* Video-Only Duration Pills & Camera Recommendation Block */}
              {props.kind === 'video' ? (
                <div className='scq-block'>
                  <div className='space-y-2'>
                    <div className='scq-block-head'>
                      <span>
                        {t('workspace.promptExpert.videoDurationShort')}
                      </span>
                    </div>
                    <div
                      role='radiogroup'
                      aria-label={t(
                        'workspace.promptExpert.videoDurationLabel'
                      )}
                      data-testid='expert-video-duration-select'
                      className='scq-duration-grid'
                    >
                      {durationOptions.map((d) => {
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
                            className='scq-duration-pill'
                          >
                            {d}
                          </button>
                        )
                      })}
                      <button
                        type='button'
                        role='radio'
                        aria-checked={durationSec === 0}
                        value='0'
                        data-testid='expert-duration-pill-0'
                        onClick={() => setDurationSec(0)}
                        className='scq-duration-pill px-2'
                      >
                        {t('workspace.promptExpert.durationUnlimited')}
                      </button>
                    </div>
                  </div>

                  <div className='space-y-1.5 border-t border-[var(--bxgzt-border)] pt-2.5'>
                    <div className='text-[11px] font-semibold text-[var(--bxgzt-text-2)]'>
                      {t('workspace.promptExpert.cameraSectionTitle')}
                    </div>
                    <label
                      className='scq-camera-row'
                      data-disabled={
                        !cameraSupportedByExpert ? 'true' : 'false'
                      }
                    >
                      <input
                        type='checkbox'
                        data-testid='expert-recommend-camera-toggle'
                        disabled={!cameraSupportedByExpert}
                        checked={recommendCamera && cameraSupportedByExpert}
                        onChange={(e) => setRecommendCamera(e.target.checked)}
                        className='scq-camera-checkbox'
                      />
                      <span className='space-y-0.5'>
                        <span className='block text-xs font-medium text-[var(--bxgzt-text)]'>
                          {t('workspace.promptExpert.recommendCameraShort')}
                        </span>
                        <span className='block text-[11px] leading-snug text-[var(--bxgzt-muted)]'>
                          {cameraSupportedByExpert
                            ? t('workspace.promptExpert.recommendCameraDesc')
                            : t(
                                'workspace.promptExpert.recommendCameraUnsupported'
                              )}
                        </span>
                      </span>
                    </label>
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          {/* Column 2: 2 选一位专家 */}
          <section className='bxgzt-col'>
            <div className='bxgzt-col-head'>
              <span className='bxgzt-step-num' aria-hidden='true'>
                2
              </span>
              <span>{t('workspace.promptExpert.col2Heading')}</span>
            </div>

            <div className='zjlb-search-wrap'>
              <Search
                className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2'
                aria-hidden='true'
              />
              <Input
                data-testid='expert-search-input'
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('workspace.promptExpert.searchPlaceholderShort')}
                className='zjlb-search-input'
              />
              {searchQuery ? (
                <button
                  type='button'
                  aria-label={t('workspace.common.clear')}
                  onClick={() => setSearchQuery('')}
                  className='text-muted-foreground hover:text-foreground absolute top-1/2 right-2.5 -translate-y-1/2'
                >
                  <X className='size-3.5' aria-hidden='true' />
                </button>
              ) : null}
            </div>

            <div className='zjlb-toolbar'>
              <div className='zjlb-tabs' role='tablist'>
                {(['official', 'user'] as const).map((tab) => (
                  <button
                    key={tab}
                    type='button'
                    role='tab'
                    aria-selected={expertTab === tab}
                    data-testid={`expert-tab-${tab}`}
                    data-active={expertTab === tab ? 'true' : 'false'}
                    onClick={() => setExpertTab(tab)}
                    className='zjlb-tab'
                  >
                    <span>
                      {tab === 'official'
                        ? t('workspace.promptExpert.tabOfficial')
                        : t('workspace.promptExpert.tabMine')}
                    </span>
                    <span className='zjlb-tab-count'>
                      {formatNumber(scopeCounts[tab], locale)}
                    </span>
                  </button>
                ))}
              </div>

              <button
                type='button'
                data-testid='expert-new-custom-btn'
                onClick={() => {
                  setEditingExpert(null)
                  setFormDialogOpen(true)
                }}
                className='zjlb-new-btn'
              >
                <Plus className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.promptExpert.newCustomShortBtn')}</span>
              </button>
            </div>

            <div className='zjlb-scroll' data-testid='expert-cards-grid'>
              {expertTab === 'user' &&
              totalUserExperts === 0 &&
              !searchNormalized ? (
                <div className='flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--bxgzt-border-strong)] px-4 py-12 text-center'>
                  <div className='jgq-empty-icon' aria-hidden='true'>
                    <Sparkles className='size-5' />
                  </div>
                  <p className='max-w-xs text-xs leading-relaxed text-[var(--bxgzt-text-2)]'>
                    {t('workspace.promptExpert.emptyMineHint')}
                  </p>
                  <button
                    type='button'
                    onClick={() => {
                      setEditingExpert(null)
                      setFormDialogOpen(true)
                    }}
                    className='zjlb-new-btn h-9 px-4 text-xs'
                  >
                    <Plus className='size-3.5' aria-hidden='true' />
                    <span>{t('workspace.promptExpert.newCustomShortBtn')}</span>
                  </button>
                </div>
              ) : null}

              {!(
                expertTab === 'user' &&
                totalUserExperts === 0 &&
                !searchNormalized
              ) && expertGroups.length === 0 ? (
                <div className='rounded-xl border border-dashed border-[var(--bxgzt-border)] py-12 text-center text-xs text-[var(--bxgzt-muted)]'>
                  {t('workspace.promptExpert.emptyMatch')}
                </div>
              ) : null}

              {expertGroups.map((group) => (
                <div key={group.id} data-testid={`expert-group-${group.id}`}>
                  {group.labelKey || group.rawLabel ? (
                    <div className='zjlb-group-head'>
                      <span>
                        {group.labelKey ? t(group.labelKey) : group.rawLabel}
                      </span>
                      <span className='zjlb-group-count'>
                        {formatNumber(group.items.length, locale)}
                      </span>
                    </div>
                  ) : null}

                  <div className='zjlb-grid'>
                    {group.items.map((expert) => {
                      const readiness = evaluateExpertRefReadiness(
                        expert,
                        refs,
                        studioMaxRefs
                      )
                      const localizedMissingSlots = readiness.missingSlots.map(
                        (s) => localizeSlotName(s, t)
                      )
                      return (
                        <PromptExpertCard
                          key={expert.id}
                          expert={expert}
                          readiness={readiness}
                          selected={selectedExpert?.id === expert.id}
                          pinned={pinnedSet.has(expert.id)}
                          localizedMissingSlots={localizedMissingSlots}
                          onSelect={setSelectedExpertId}
                          onTogglePin={togglePinExpert}
                          onUseExampleIdea={handleUseExampleIdea}
                          onEdit={(item) => {
                            setEditingExpert(item)
                            setFormDialogOpen(true)
                          }}
                          onDelete={setDeleteTarget}
                        />
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Column 3: 3 写出来的提示词 */}
          <section className='bxgzt-col'>
            <div className='bxgzt-col-head'>
              <span className='bxgzt-step-num' aria-hidden='true'>
                3
              </span>
              <span>{t('workspace.promptExpert.col3Heading')}</span>
            </div>

            <PromptExpertResultsColumn
              versions={versions}
              activeVersionId={activeVersion?.id ?? ''}
              isGenerating={generateMutation.isPending}
              isRefining={activeMutationMode === 'refine'}
              activeExpertName={selectedExpert?.name}
              activeModelDisplayName={
                selectedChatModel?.display_name || selectedChatModel?.model_name
              }
              followUpText={followUpText}
              onFollowUpChange={setFollowUpText}
              onSubmitFollowUp={triggerFollowUp}
              onSelectActiveVersion={setActiveVersionId}
              onUpdateVersionPrompt={(id, nextPrompt) =>
                setVersions((prev) =>
                  prev.map((v) =>
                    v.id === id ? { ...v, prompt: nextPrompt } : v
                  )
                )
              }
              onRemoveVersionCamera={(id, cameraKey) =>
                setVersions((prev) =>
                  prev.map((v) =>
                    v.id === id
                      ? {
                          ...v,
                          recommendedCameras: v.recommendedCameras.filter(
                            (k) => k !== cameraKey
                          ),
                        }
                      : v
                  )
                )
              }
              onApplyVersion={(ver) => {
                props.onApplyPrompt(
                  ver.prompt.trim(),
                  ver.recommendedCameras,
                  refs
                )
                props.onOpenChange(false)
              }}
            />
          </section>

          {/* Built-In Slide-Over History Panel Overlaying Column 3 */}
          <PromptExpertHistorySheet
            embedded
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            items={historyItems}
            isLoading={historyQuery.isLoading}
            onRestore={handleRestoreHistory}
            onApplyDirectly={handleApplyHistoryDirectly}
          />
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
          queryClient.setQueryData<PromptExpertItem[]>(
            ['workspace', 'studios', 'experts', props.kind],
            (prev) => {
              if (!prev) return [saved]
              const idx = prev.findIndex((item) => item.id === saved.id)
              if (idx >= 0) {
                const next = [...prev]
                next[idx] = saved
                return next
              }
              return [saved, ...prev]
            }
          )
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

      <ReferenceAssetPickerDialog
        open={refPickerOpen}
        onOpenChange={setRefPickerOpen}
        allowedKinds={
          props.kind === 'video'
            ? ['image', 'video', 'audio', 'document']
            : ['image']
        }
        maxSelect={Math.max(1, studioMaxRefs - refs.length)}
        onConfirm={(picked) => {
          setRefs((prev) => {
            const next = [...prev]
            for (const asset of picked) {
              if (next.length >= studioMaxRefs) break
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
