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
  Copy,
  History,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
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
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { ReferenceAssetPickerDialog } from '../assets'
import { PrototypeDialog as Dialog } from '../components/shared'
import { SMART_ROUTING_STRATEGIES } from '../constants'
import type { AutoRoutingStrategy, WorkspaceModelItem } from '../types'
import {
  createPromptExpert,
  deletePromptExpert,
  generateExpertPrompt,
  listPromptExpertHistory,
  listPromptExperts,
  updatePromptExpert,
} from './api'
import { CAMERA_PRESET_MAP } from './camera-presets'
import type { PromptExpertItem, StudioRefAsset } from './types'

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

function expectedKindForSlot(slot: string): 'image' | 'video' | 'audio' | 'document' {
  const lower = slot.toLowerCase()
  if (lower.includes('video') || lower.includes('motion')) return 'video'
  if (lower.includes('audio')) return 'audio'
  if (lower.includes('doc') || lower.includes('script')) return 'document'
  return 'image'
}

/**
 * Checks both `min_ref_images` / `requires_ref` AND `expert.required_slots` completeness (W-41).
 */
function evaluateExpertRefReadiness(
  expert: PromptExpertItem,
  refs: StudioRefAsset[]
): { blocked: boolean; minRequired: number; missingSlots: string[] } {
  let minReq = 0
  if (expert.min_ref_images > 0) {
    minReq = expert.min_ref_images
  } else if (expert.requires_ref) {
    minReq = 1
  }

  const requiredSlots = Array.isArray(expert.required_slots)
    ? expert.required_slots.filter(Boolean)
    : []
  const missingSlots: string[] = []

  if (requiredSlots.length > 0) {
    const usedIndices = new Set<number>()
    for (const reqSlot of requiredSlots) {
      // 1. Exact slot match
      const exactIdx = refs.findIndex(
        (r, i) => !usedIndices.has(i) && r.slot === reqSlot
      )
      if (exactIdx >= 0) {
        usedIndices.add(exactIdx)
        continue
      }
      // 2. Compatible media kind fallback
      const expectedKind = expectedKindForSlot(reqSlot)
      const kindIdx = refs.findIndex(
        (r, i) => !usedIndices.has(i) && (r.kind || 'image') === expectedKind
      )
      if (kindIdx >= 0) {
        usedIndices.add(kindIdx)
        continue
      }
      missingSlots.push(reqSlot)
    }
    minReq = Math.max(minReq, requiredSlots.length)
  }

  const blocked = refs.length < minReq || missingSlots.length > 0
  return { blocked, minRequired: Math.max(1, minReq), missingSlots }
}

function expertCardClassName(blocked: boolean, selected: boolean): string {
  if (blocked) {
    return 'border-border/60 bg-muted/40 opacity-65'
  }
  if (selected) {
    return 'border-sky-500 bg-sky-500/10'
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
 * Shared 3-Column `AI 帮写提示词` Expert Studio Modal (W-41 / A13 & A14):
 * - Column 1 (`专家会看到的`): refs (<= 16) + idea + video duration (incl. 4s) + camera rec toggle
 * - Column 2 (`选一位专家`): Official / My Experts tabs + create & edit (`updatePromptExpert`) + Missing-Reference & `required_slots` Guard
 * - Column 3 (`写出来的提示词`): chat model picker + routing strategy switcher + Generate + versioned history + Copy + 1-click Apply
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
    props.initialDurationSec && props.initialDurationSec > 0
      ? props.initialDurationSec
      : 5
  )
  const [recommendCamera, setRecommendCamera] = useState(props.kind === 'video')

  const [expertTab, setExpertTab] = useState<'official' | 'user'>('official')
  const [selectedExpertId, setSelectedExpertId] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingExpertId, setEditingExpertId] = useState<string | null>(null)
  const [draftExpertName, setDraftExpertName] = useState('')
  const [draftExpertDesc, setDraftExpertDesc] = useState('')
  const [draftExpertPrompt, setDraftExpertPrompt] = useState('')
  const [draftExpertMinRef, setDraftExpertMinRef] = useState(0)
  const [deleteTarget, setDeleteTarget] = useState<PromptExpertItem | null>(
    null
  )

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
  const visibleExperts = useMemo(
    () => allExperts.filter((e) => e.scope === expertTab),
    [allExperts, expertTab]
  )

  const selectedExpert = useMemo(() => {
    const found = allExperts.find((e) => e.id === selectedExpertId)
    if (found && !evaluateExpertRefReadiness(found, refs).blocked) return found
    const firstValid = allExperts.find(
      (e) => !evaluateExpertRefReadiness(e, refs).blocked
    )
    return firstValid ?? found ?? null
  }, [allExperts, selectedExpertId, refs])

  const resetEditorForm = () => {
    setEditorOpen(false)
    setEditingExpertId(null)
    setDraftExpertName('')
    setDraftExpertDesc('')
    setDraftExpertPrompt('')
    setDraftExpertMinRef(0)
  }

  const openCreateEditor = () => {
    setEditingExpertId(null)
    setDraftExpertName('')
    setDraftExpertDesc('')
    setDraftExpertPrompt('')
    setDraftExpertMinRef(0)
    setEditorOpen(true)
  }

  const openEditExpert = (expert: PromptExpertItem) => {
    setEditingExpertId(expert.id)
    setDraftExpertName(expert.name)
    setDraftExpertDesc(expert.description)
    setDraftExpertPrompt(expert.system_prompt)
    setDraftExpertMinRef(expert.min_ref_images || 0)
    setEditorOpen(true)
  }

  const saveExpertMutation = useMutation({
    mutationFn: () => {
      const payload = {
        kind: props.kind,
        name: draftExpertName.trim(),
        description: draftExpertDesc.trim(),
        system_prompt: draftExpertPrompt.trim(),
        requires_ref: draftExpertMinRef > 0,
        min_ref_images: draftExpertMinRef,
        supports_camera_rec: props.kind === 'video',
      }
      if (editingExpertId) {
        return updatePromptExpert(editingExpertId, payload)
      }
      return createPromptExpert(payload)
    },
    onSuccess: (saved) => {
      const wasEditing = Boolean(editingExpertId)
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'experts', props.kind],
      })
      resetEditorForm()
      setExpertTab('user')
      setSelectedExpertId(saved.id)
      toast.success(
        wasEditing
          ? t('workspace.promptExpert.updatedToast', {
              defaultValue: 'Custom expert updated',
            })
          : t('workspace.promptExpert.createdToast')
      )
    },
    onError: (err) => handleServerError(err),
  })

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
        model_name: chatModel || props.chatModels[0]?.model_name || '',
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

  const selectedBlocked = selectedExpert
    ? evaluateExpertRefReadiness(selectedExpert, refs).blocked
    : true

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title={t('workspace.promptExpert.title')}
        description={t('workspace.promptExpert.subtitle')}
        contentClassName='sm:max-w-5xl'
      >
        <div
          data-testid='prompt-expert-studio-grid'
          className='grid grid-cols-1 gap-4 text-xs lg:grid-cols-3'
        >
          {/* Column 1: What the Expert Sees */}
          <section className='border-border bg-muted/20 flex flex-col gap-3 rounded-xl border p-3'>
            <div className='text-foreground font-semibold'>
              {t('workspace.promptExpert.col1Title')}
            </div>

            <div className='space-y-1.5'>
              <div className='flex items-center justify-between'>
                <span className='text-muted-foreground text-[11px]'>
                  {t('workspace.promptExpert.refsLabel', {
                    count: formatNumber(refs.length, locale),
                    max: formatNumber(16, locale),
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
                <div className='grid grid-cols-4 gap-1.5'>
                  {refs.map((ref, idx) => (
                    <div
                      key={`${ref.asset_id || ref.url || idx}`}
                      className='border-border bg-card relative aspect-square overflow-hidden rounded-lg border'
                    >
                      {ref.url && (ref.kind || 'image') === 'image' ? (
                        <img
                          src={ref.url}
                          alt={ref.name || `ref-${idx + 1}`}
                          className='size-full object-cover'
                        />
                      ) : (
                        <div className='text-muted-foreground flex size-full items-center justify-center px-1 text-center text-[10px]'>
                          <span className='line-clamp-2'>
                            {ref.name || ref.slot || `#${idx + 1}`}
                          </span>
                        </div>
                      )}
                      <button
                        type='button'
                        aria-label={t('workspace.promptExpert.removeRefAria')}
                        onClick={() =>
                          setRefs((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className='absolute top-0.5 right-0.5 rounded-full bg-black/70 p-0.5 text-white'
                      >
                        <X className='size-3' aria-hidden='true' />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className='border-border/70 text-muted-foreground rounded-lg border border-dashed p-3 text-center text-[11px]'>
                  {t('workspace.promptExpert.noRefsHint')}
                </div>
              )}
            </div>

            <div className='space-y-1'>
              <label
                htmlFor='expert-idea-input'
                className='text-foreground font-medium'
              >
                {t('workspace.promptExpert.ideaLabel')}
              </label>
              <Textarea
                id='expert-idea-input'
                value={idea}
                onChange={(e) => setIdea(e.target.value)}
                placeholder={t('workspace.promptExpert.ideaPlaceholder')}
                className='min-h-[110px] text-xs'
              />
            </div>

            {props.kind === 'video' ? (
              <div className='border-border/60 space-y-2 border-t pt-2'>
                <div className='flex items-center justify-between gap-2'>
                  <label
                    htmlFor='expert-video-duration'
                    className='text-muted-foreground'
                  >
                    {t('workspace.promptExpert.videoDurationLabel')}
                  </label>
                  <select
                    id='expert-video-duration'
                    data-testid='expert-video-duration-select'
                    value={durationSec}
                    onChange={(e) => setDurationSec(Number(e.target.value))}
                    className='border-input bg-background h-7 rounded-md border px-2 text-xs'
                  >
                    {[4, 5, 8, 10, 15, 20, 30].map((d) => (
                      <option key={d} value={d}>
                        {d}s
                      </option>
                    ))}
                  </select>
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

          {/* Column 2: Choose an Expert (with Missing-Ref & required_slots Guard + Edit My Experts) */}
          <section className='border-border bg-muted/20 flex flex-col gap-2.5 rounded-xl border p-3'>
            <div className='flex items-center justify-between gap-2'>
              <span className='text-foreground font-semibold'>
                {t('workspace.promptExpert.col2Title')}
              </span>
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() =>
                  editorOpen && !editingExpertId
                    ? resetEditorForm()
                    : openCreateEditor()
                }
                className='h-7 gap-1 px-2 text-[11px]'
              >
                <Plus className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.promptExpert.newCustomBtn')}</span>
              </Button>
            </div>

            <div className='flex items-center gap-1.5'>
              {(['official', 'user'] as const).map((tab) => (
                <button
                  key={tab}
                  type='button'
                  data-testid={`expert-tab-${tab}`}
                  onClick={() => setExpertTab(tab)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[11px] font-medium',
                    expertTab === tab
                      ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                      : 'border-border text-muted-foreground'
                  )}
                >
                  {t(`workspace.promptExpert.scope.${tab}`)}
                </button>
              ))}
            </div>

            {editorOpen ? (
              <div
                data-testid='expert-custom-editor-form'
                className='border-border bg-card space-y-2 rounded-lg border p-2.5'
              >
                <Input
                  data-testid='expert-editor-name-input'
                  value={draftExpertName}
                  onChange={(e) => setDraftExpertName(e.target.value)}
                  placeholder={t(
                    'workspace.promptExpert.customNamePlaceholder'
                  )}
                  className='h-8 text-xs'
                />
                <Input
                  data-testid='expert-editor-desc-input'
                  value={draftExpertDesc}
                  onChange={(e) => setDraftExpertDesc(e.target.value)}
                  placeholder={t(
                    'workspace.promptExpert.customDescPlaceholder'
                  )}
                  className='h-8 text-xs'
                />
                <Textarea
                  data-testid='expert-editor-prompt-input'
                  value={draftExpertPrompt}
                  onChange={(e) => setDraftExpertPrompt(e.target.value)}
                  placeholder={t(
                    'workspace.promptExpert.customSystemPromptPlaceholder'
                  )}
                  className='min-h-[70px] text-xs'
                />
                <div className='flex items-center justify-between gap-2'>
                  <label className='text-muted-foreground text-[11px]'>
                    {t('workspace.promptExpert.minRefsInputLabel')}
                  </label>
                  <Input
                    type='number'
                    min={0}
                    max={16}
                    value={draftExpertMinRef}
                    onChange={(e) =>
                      setDraftExpertMinRef(
                        Math.max(0, Math.min(16, Number(e.target.value) || 0))
                      )
                    }
                    className='h-7 w-16 text-xs'
                  />
                </div>
                <div className='flex justify-end gap-1.5'>
                  <Button
                    type='button'
                    size='sm'
                    variant='ghost'
                    onClick={resetEditorForm}
                    className='h-7 text-[11px]'
                  >
                    {t('workspace.common.cancel')}
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    data-testid='expert-editor-save-btn'
                    disabled={
                      !draftExpertName.trim() ||
                      !draftExpertPrompt.trim() ||
                      saveExpertMutation.isPending
                    }
                    onClick={() => saveExpertMutation.mutate()}
                    className='h-7 text-[11px]'
                  >
                    {editingExpertId
                      ? t('workspace.promptExpert.updateCustomBtn', {
                          defaultValue: 'Update Expert',
                        })
                      : t('workspace.promptExpert.saveCustomBtn')}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className='max-h-[300px] space-y-2 overflow-y-auto pr-1'>
              {visibleExperts.map((expert) => {
                const readiness = evaluateExpertRefReadiness(expert, refs)
                const selected = selectedExpert?.id === expert.id
                return (
                  <div
                    key={expert.id}
                    data-testid={`expert-card-${expert.id}`}
                    data-blocked={readiness.blocked ? 'true' : 'false'}
                    className={cn(
                      'rounded-xl border p-2.5 transition-colors',
                      expertCardClassName(readiness.blocked, selected)
                    )}
                  >
                    <div className='flex items-start justify-between gap-1.5'>
                      <button
                        type='button'
                        disabled={readiness.blocked}
                        onClick={() => setSelectedExpertId(expert.id)}
                        className='min-w-0 flex-1 text-left disabled:cursor-not-allowed'
                      >
                        <div className='flex items-center gap-1.5'>
                          <span className='text-foreground truncate font-semibold'>
                            {expert.name}
                          </span>
                          {selected && !readiness.blocked ? (
                            <Check
                              className='size-3.5 shrink-0 text-sky-500'
                              aria-hidden='true'
                            />
                          ) : null}
                        </div>
                        <p className='text-muted-foreground mt-0.5 line-clamp-2 text-[11px]'>
                          {expert.description}
                        </p>
                      </button>

                      {expert.scope === 'user' ? (
                        <div className='flex shrink-0 items-center gap-0.5'>
                          <button
                            type='button'
                            data-testid={`expert-edit-${expert.id}`}
                            aria-label={t(
                              'workspace.promptExpert.editCustomAria',
                              { defaultValue: 'Edit custom expert' }
                            )}
                            onClick={() => openEditExpert(expert)}
                            className='text-muted-foreground hover:text-foreground p-1'
                          >
                            <Pencil className='size-3.5' aria-hidden='true' />
                          </button>
                          <button
                            type='button'
                            aria-label={t(
                              'workspace.promptExpert.deleteCustomAria'
                            )}
                            onClick={() => setDeleteTarget(expert)}
                            className='text-muted-foreground hover:text-destructive p-1'
                          >
                            <Trash2 className='size-3.5' aria-hidden='true' />
                          </button>
                        </div>
                      ) : null}
                    </div>

                    {readiness.blocked ? (
                      <div
                        data-testid={`expert-missing-ref-guard-${expert.id}`}
                        className='mt-1.5 flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400'
                      >
                        <AlertCircle
                          className='size-3.5 shrink-0'
                          aria-hidden='true'
                        />
                        <span>
                          {t('workspace.promptExpert.missingRefGuard', {
                            min: formatNumber(readiness.minRequired, locale),
                          })}
                          {readiness.missingSlots.length > 0
                            ? ` · ${readiness.missingSlots.join(', ')}`
                            : ''}
                        </span>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </section>

          {/* Column 3: Generated Prompt, Routing Strategy & Versioned History */}
          <section className='border-border bg-muted/20 flex flex-col gap-2.5 rounded-xl border p-3'>
            <div className='text-foreground font-semibold'>
              {t('workspace.promptExpert.col3Title')}
            </div>

            <div className='space-y-1'>
              <label
                htmlFor='expert-chat-model-select'
                className='text-muted-foreground text-[11px]'
              >
                {t('workspace.promptExpert.writingModelLabel')}
              </label>
              <select
                id='expert-chat-model-select'
                value={chatModel}
                onChange={(e) => setChatModel(e.target.value)}
                className='border-input bg-background h-8 w-full rounded-lg border px-2 text-xs'
              >
                {props.chatModels.map((m) => (
                  <option key={m.model_name} value={m.model_name}>
                    {m.display_name} ({m.model_name})
                  </option>
                ))}
              </select>
            </div>

            {/* W-41: Smart Routing Strategy Switcher */}
            <div className='space-y-1'>
              <span className='text-muted-foreground text-[11px]'>
                {t('workspace.promptExpert.routingStrategyLabel', {
                  defaultValue: 'Smart Routing Strategy',
                })}
              </span>
              <div
                role='radiogroup'
                aria-label={t('workspace.promptExpert.routingStrategyLabel', {
                  defaultValue: 'Smart Routing Strategy',
                })}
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

            <Button
              type='button'
              size='sm'
              data-testid='expert-generate-btn'
              disabled={
                !idea.trim() ||
                selectedBlocked ||
                generateMutation.isPending ||
                props.chatModels.length === 0
              }
              onClick={() => generateMutation.mutate()}
              className='w-full gap-1.5'
            >
              {generateMutation.isPending ? (
                <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
              ) : (
                <Sparkles className='size-3.5' aria-hidden='true' />
              )}
              <span>{t('workspace.promptExpert.generateBtn')}</span>
            </Button>

            <Textarea
              data-testid='expert-generated-output'
              value={generatedPrompt}
              onChange={(e) => setGeneratedPrompt(e.target.value)}
              placeholder={t('workspace.promptExpert.outputPlaceholder')}
              className='min-h-[120px] text-xs'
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

            {/* Versioned History */}
            <div className='border-border/60 mt-1 space-y-1.5 border-t pt-2'>
              <div className='text-muted-foreground flex items-center gap-1 text-[11px] font-medium'>
                <History className='size-3' aria-hidden='true' />
                <span>{t('workspace.promptExpert.historyTitle')}</span>
              </div>
              <div className='max-h-[110px] space-y-1 overflow-y-auto pr-1'>
                {(historyQuery.data ?? []).map((item, idx) => (
                  <button
                    key={item.id}
                    type='button'
                    data-testid={`expert-history-item-${idx}`}
                    onClick={() => {
                      setGeneratedPrompt(item.generated_prompt)
                      setRecommendedCameras(item.recommended_cameras ?? [])
                    }}
                    className='border-border/60 bg-card block w-full rounded-lg border px-2 py-1.5 text-left hover:border-sky-500/50'
                  >
                    <div className='flex items-center justify-between gap-1 text-[10px]'>
                      <span className='text-foreground truncate font-medium'>
                        v{(historyQuery.data?.length ?? 0) - idx} ·{' '}
                        {item.expert_name}
                      </span>
                      <span className='text-muted-foreground shrink-0'>
                        {item.model_name}
                      </span>
                    </div>
                    <p className='text-muted-foreground mt-0.5 line-clamp-1 text-[11px]'>
                      {item.generated_prompt}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      </Dialog>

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
              let slot = 'reference'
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
        destructive
        isLoading={deleteMutation.isPending}
        title={t('workspace.promptExpert.deleteCustomAria')}
        desc={t('workspace.promptExpert.deleteConfirmDesc', {
          name: deleteTarget?.name ?? '',
          defaultValue:
            'Delete custom expert "{{name}}"? This action cannot be undone.',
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
