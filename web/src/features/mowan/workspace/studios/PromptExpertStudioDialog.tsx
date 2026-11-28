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
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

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
import type { WorkspaceModelItem } from '../types'
import {
  createPromptExpert,
  deletePromptExpert,
  generateExpertPrompt,
  listPromptExpertHistory,
  listPromptExperts,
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

/**
 * Shared 3-Column `AI 帮写提示词` Expert Studio Modal (A13 Image & A14 Video):
 * - Column 1 (`专家会看到的`): refs (<= 16) + idea + video duration + `是否让专家推荐运镜`
 * - Column 2 (`选一位专家`): Official / My Experts tabs + inline `+ 新建自定义专家` + Missing-Reference Guard
 * - Column 3 (`写出来的提示词`): permitted chat model picker + Generate + versioned history + Copy + 1-click Apply
 */
function isExpertMissingRefs(
  expert: PromptExpertItem,
  refCount: number
): boolean {
  let minReq = 0
  if (expert.min_ref_images > 0) {
    minReq = expert.min_ref_images
  } else if (expert.requires_ref) {
    minReq = 1
  }
  return refCount < minReq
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
  const [creatingExpert, setCreatingExpert] = useState(false)
  const [newExpertName, setNewExpertName] = useState('')
  const [newExpertDesc, setNewExpertDesc] = useState('')
  const [newExpertPrompt, setNewExpertPrompt] = useState('')
  const [newExpertMinRef, setNewExpertMinRef] = useState(0)

  const [chatModel, setChatModel] = useState(
    props.chatModels[0]?.model_name ?? ''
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
    const refCount = refs.length
    const found = allExperts.find((e) => e.id === selectedExpertId)
    if (found && !isExpertMissingRefs(found, refCount)) return found
    const firstValid = allExperts.find((e) => !isExpertMissingRefs(e, refCount))
    return firstValid ?? found ?? null
  }, [allExperts, selectedExpertId, refs.length])

  const createMutation = useMutation({
    mutationFn: () =>
      createPromptExpert({
        kind: props.kind,
        name: newExpertName.trim(),
        description: newExpertDesc.trim(),
        system_prompt: newExpertPrompt.trim(),
        requires_ref: newExpertMinRef > 0,
        min_ref_images: newExpertMinRef,
        supports_camera_rec: props.kind === 'video',
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'experts', props.kind],
      })
      setCreatingExpert(false)
      setNewExpertName('')
      setNewExpertDesc('')
      setNewExpertPrompt('')
      setNewExpertMinRef(0)
      setExpertTab('user')
      setSelectedExpertId(created.id)
      toast.success(t('workspace.promptExpert.createdToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePromptExpert(id),
    onSuccess: () => {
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
        routing_strategy: props.routingStrategy,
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
    ? isExpertMissingRefs(selectedExpert, refs.length)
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
                      {ref.url ? (
                        <img
                          src={ref.url}
                          alt={ref.name || `ref-${idx + 1}`}
                          className='size-full object-cover'
                        />
                      ) : (
                        <div className='text-muted-foreground flex size-full items-center justify-center text-[10px]'>
                          {ref.name || `#${idx + 1}`}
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
                    value={durationSec}
                    onChange={(e) => setDurationSec(Number(e.target.value))}
                    className='border-input bg-background h-7 rounded-md border px-2 text-xs'
                  >
                    {[5, 8, 10, 15, 20, 30].map((d) => (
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

          {/* Column 2: Choose an Expert (with Missing-Ref Guard) */}
          <section className='border-border bg-muted/20 flex flex-col gap-2.5 rounded-xl border p-3'>
            <div className='flex items-center justify-between gap-2'>
              <span className='text-foreground font-semibold'>
                {t('workspace.promptExpert.col2Title')}
              </span>
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() => setCreatingExpert((v) => !v)}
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

            {creatingExpert ? (
              <div className='border-border bg-card space-y-2 rounded-lg border p-2.5'>
                <Input
                  value={newExpertName}
                  onChange={(e) => setNewExpertName(e.target.value)}
                  placeholder={t(
                    'workspace.promptExpert.customNamePlaceholder'
                  )}
                  className='h-8 text-xs'
                />
                <Input
                  value={newExpertDesc}
                  onChange={(e) => setNewExpertDesc(e.target.value)}
                  placeholder={t(
                    'workspace.promptExpert.customDescPlaceholder'
                  )}
                  className='h-8 text-xs'
                />
                <Textarea
                  value={newExpertPrompt}
                  onChange={(e) => setNewExpertPrompt(e.target.value)}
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
                    value={newExpertMinRef}
                    onChange={(e) =>
                      setNewExpertMinRef(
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
                    onClick={() => setCreatingExpert(false)}
                    className='h-7 text-[11px]'
                  >
                    {t('workspace.common.cancel')}
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    disabled={
                      !newExpertName.trim() ||
                      !newExpertPrompt.trim() ||
                      createMutation.isPending
                    }
                    onClick={() => createMutation.mutate()}
                    className='h-7 text-[11px]'
                  >
                    {t('workspace.promptExpert.saveCustomBtn')}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className='max-h-[300px] space-y-2 overflow-y-auto pr-1'>
              {visibleExperts.map((expert) => {
                const blocked = isExpertMissingRefs(expert, refs.length)
                const selected = selectedExpert?.id === expert.id
                return (
                  <div
                    key={expert.id}
                    data-testid={`expert-card-${expert.id}`}
                    data-blocked={blocked ? 'true' : 'false'}
                    className={cn(
                      'rounded-xl border p-2.5 transition-colors',
                      expertCardClassName(blocked, selected)
                    )}
                  >
                    <div className='flex items-start justify-between gap-1.5'>
                      <button
                        type='button'
                        disabled={blocked}
                        onClick={() => setSelectedExpertId(expert.id)}
                        className='min-w-0 flex-1 text-left disabled:cursor-not-allowed'
                      >
                        <div className='flex items-center gap-1.5'>
                          <span className='text-foreground truncate font-semibold'>
                            {expert.name}
                          </span>
                          {selected && !blocked ? (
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
                        <button
                          type='button'
                          aria-label={t(
                            'workspace.promptExpert.deleteCustomAria'
                          )}
                          onClick={() => deleteMutation.mutate(expert.id)}
                          className='text-muted-foreground hover:text-destructive p-1'
                        >
                          <Trash2 className='size-3.5' aria-hidden='true' />
                        </button>
                      ) : null}
                    </div>

                    {blocked ? (
                      <div
                        data-testid={`expert-missing-ref-guard-${expert.id}`}
                        className='mt-1.5 flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400'
                      >
                        <AlertCircle
                          className='size-3.5 shrink-0'
                          aria-hidden='true'
                        />
                        <span>
                          {t('workspace.promptExpert.missingRefGuard', {
                            min: formatNumber(
                              Math.max(1, expert.min_ref_images),
                              locale
                            ),
                          })}
                        </span>
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </div>
          </section>

          {/* Column 3: Generated Prompt & Versioned History */}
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
        allowedKinds={['image']}
        maxSelect={Math.max(1, 16 - refs.length)}
        onConfirm={(picked) => {
          setRefs((prev) => {
            const next = [...prev]
            for (const asset of picked) {
              if (next.length >= 16) break
              next.push({
                asset_id: asset.id,
                url: asset.url,
                name: asset.name,
                kind: asset.kind,
                mime_type: asset.mime_type,
                slot: 'reference',
              })
            }
            return next
          })
        }}
      />
    </>
  )
}
