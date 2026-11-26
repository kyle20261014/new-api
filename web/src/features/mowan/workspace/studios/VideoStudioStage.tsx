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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Camera,
  FolderPlus,
  Lightbulb,
  Loader2,
  Maximize2,
  SlidersHorizontal,
  Video,
  Wand2,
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
import {
  BillingRuleModal,
  HelpPopover,
  ModelAvatar,
} from '../components/shared'
import { SmartRoutingPicker } from '../components/SmartRoutingControls'
import type { WorkspaceStageProps } from '../components/WorkspaceStage'
import { openMediaProcessor } from '../media-tools'
import type { WorkspaceModelItem } from '../types'
import { generateStudioVideo } from './api'
import { CAMERA_PRESET_MAP } from './camera-presets'
import { CameraDialog } from './CameraDialog'
import { FullscreenPromptDialog } from './FullscreenPromptDialog'
import { PromptExpertStudioDialog } from './PromptExpertStudioDialog'
import {
  resolveSmartDurationMaxSec,
  supportsSmartDuration,
  VIDEO_FLOW_MAP,
  VIDEO_FLOW_SPECS,
  VIDEO_MAX_SLOT_DURATION_SEC,
  type VideoSlotSpec,
} from './studio-schemas'
import { TaskPanel } from './TaskPanel'
import type {
  StudioRefAsset,
  StudioTaskItem,
  VideoFlow,
  VideoGeneratePayload,
} from './types'

export function VideoStudioStage(props: WorkspaceStageProps) {
  if (!props.activeModel) return null
  return <VideoStudioStageInner {...props} model={props.activeModel} />
}

function VideoStudioStageInner(
  props: WorkspaceStageProps & { model: WorkspaceModelItem }
) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const { model } = props

  const chatModels = useMemo(
    () => (props.models ?? []).filter((m) => m.category === 'chat'),
    [props.models]
  )
  const smartDurationSupported = useMemo(
    () => supportsSmartDuration(model),
    [model]
  )

  const [flow, setFlow] = useState<VideoFlow>('text')
  const [prompt, setPrompt] = useState('')
  const [duration, setDuration] = useState<number>(5)
  const [aspectRatio, setAspectRatio] = useState('16:9')
  const [resolution, setResolution] = useState('1080p')
  const [count, setCount] = useState(1)
  const [cameras, setCameras] = useState<string[]>([])
  const [slotAssets, setSlotAssets] = useState<
    Record<string, StudioRefAsset[]>
  >({})

  const [activeSlotPicker, setActiveSlotPicker] =
    useState<VideoSlotSpec | null>(null)
  const [cameraDialogOpen, setCameraDialogOpen] = useState(false)
  const [expertOpen, setExpertOpen] = useState(false)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)

  const flowSpec = VIDEO_FLOW_MAP.get(flow) ?? VIDEO_FLOW_SPECS[0]

  const flattenedRefs = useMemo(() => {
    const out: StudioRefAsset[] = []
    for (const slot of flowSpec.slots) {
      for (const item of slotAssets[slot.slot] ?? []) {
        out.push({ ...item, slot: slot.slot })
      }
    }
    return out
  }, [flowSpec.slots, slotAssets])

  const missingRequiredSlots = useMemo(
    () =>
      flowSpec.slots.filter(
        (s) => s.required && (slotAssets[s.slot]?.length ?? 0) === 0
      ),
    [flowSpec.slots, slotAssets]
  )

  const isSmartDuration = duration === -1

  const generateMutation = useMutation({
    mutationFn: (payload: VideoGeneratePayload) => generateStudioVideo(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'tasks'],
      })
      toast.success(t('workspace.videoStudio.submittedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const handleSubmitCurrent = () => {
    for (const slot of flowSpec.slots) {
      const items = slotAssets[slot.slot] ?? []
      if (slot.required && items.length === 0) {
        handleServerError(
          new Error(
            t('workspace.videoStudio.missingSlotError', {
              slot: t(slot.labelKey),
            })
          )
        )
        return
      }
      for (const item of items) {
        if (
          slot.maxDurationSec &&
          item.duration_sec &&
          item.duration_sec > slot.maxDurationSec
        ) {
          handleServerError(
            new Error(
              t('workspace.videoStudio.slotDurationExceededError', {
                max: formatNumber(VIDEO_MAX_SLOT_DURATION_SEC, locale),
              })
            )
          )
          return
        }
      }
    }
    generateMutation.mutate({
      model_name: model.model_name,
      flow,
      prompt: prompt.trim(),
      duration,
      smart_duration_max_sec: isSmartDuration
        ? resolveSmartDurationMaxSec(model.model_name)
        : undefined,
      aspect_ratio: aspectRatio,
      resolution,
      count,
      cameras,
      reference_assets: flattenedRefs,
    })
  }

  const buildVideoPayloadFromTask = (
    task: StudioTaskItem
  ): VideoGeneratePayload => {
    const p = task.params ?? {}
    const restoredFlowRaw = String(p.flow || p.mode || 'text') as VideoFlow
    const restoredFlow: VideoFlow = VIDEO_FLOW_MAP.has(restoredFlowRaw)
      ? restoredFlowRaw
      : 'text'
    const restoredDuration = task.smart_duration
      ? -1
      : Number(p.duration ?? p.duration_sec) || 5
    const smartCap =
      task.smart_duration_max_sec ||
      Number(p.smart_duration_max_sec) ||
      resolveSmartDurationMaxSec(task.model_name || model.model_name)
    return {
      model_name: task.model_name || model.model_name,
      flow: restoredFlow,
      prompt: (task.prompt ?? '').trim(),
      duration: restoredDuration,
      smart_duration_max_sec: restoredDuration === -1 ? smartCap : undefined,
      aspect_ratio: String(p.aspect_ratio || '16:9'),
      resolution: String(p.resolution || '1080p'),
      count: Math.max(1, Math.min(4, Number(p.count) || 1)),
      version: p.version ? String(p.version) : undefined,
      cameras: Array.isArray(p.cameras) ? (p.cameras as string[]) : [],
      reference_assets: task.reference_assets ?? [],
      reference_link: p.reference_link ? String(p.reference_link) : undefined,
    }
  }

  const handleReEdit = (task: StudioTaskItem) => {
    if (task.model_name && task.model_name !== model.model_name) {
      props.onSelectModel?.(task.model_name)
    }
    const p = task.params ?? {}
    const restoredFlow = String(p.flow || p.mode || 'text') as VideoFlow
    setFlow(VIDEO_FLOW_MAP.has(restoredFlow) ? restoredFlow : 'text')
    setPrompt(task.prompt ?? '')
    setDuration(
      task.smart_duration ? -1 : Number(p.duration ?? p.duration_sec) || 5
    )
    setAspectRatio(String(p.aspect_ratio || '16:9'))
    setResolution(String(p.resolution || '1080p'))
    setCount(Number(p.count) || 1)
    setCameras(Array.isArray(p.cameras) ? (p.cameras as string[]) : [])

    const grouped: Record<string, StudioRefAsset[]> = {}
    for (const ref of task.reference_assets ?? []) {
      const s = ref.slot || 'referenceImage'
      if (!grouped[s]) grouped[s] = []
      grouped[s].push(ref)
    }
    setSlotAssets(grouped)
    toast.info(t('workspace.tasks.reEditAppliedToast'))
  }

  const handleRegenerate = (task: StudioTaskItem) => {
    const payload = buildVideoPayloadFromTask(task)
    handleReEdit(task)
    generateMutation.mutate(payload)
  }

  return (
    <div
      data-testid='video-studio-stage'
      className='mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 sm:px-6'
    >
      {/* Header Card */}
      <section className='mowan-workspace-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-sm'>
        <div className='flex items-center gap-3'>
          <ModelAvatar
            iconUrl={model.icon_url}
            displayName={model.display_name}
            className='size-11 rounded-xl text-base'
          />
          <div>
            <div className='flex flex-wrap items-center gap-2'>
              <h1 className='text-base font-bold tracking-tight'>
                {model.display_name}
              </h1>
              <Badge variant='secondary' className='text-[10px]'>
                {model.vendor}
              </Badge>
            </div>
            <p className='mowan-workspace-muted mt-0.5 text-xs'>
              {model.summary || model.model_name}
            </p>
          </div>
        </div>

        <div className='flex flex-wrap items-center gap-2'>
          <SmartRoutingPicker model={model} />
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={() => openMediaProcessor()}
            className='h-8 gap-1 rounded-full px-3 text-xs'
          >
            <SlidersHorizontal className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.mediaTools.toolbarBtn')}</span>
          </Button>
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={props.onOpenGuide}
            className='h-8 gap-1 rounded-full px-3 text-xs'
          >
            <Lightbulb className='size-3.5 text-amber-500' aria-hidden='true' />
            <span>{t('workspace.guide.title')}</span>
          </Button>
        </div>
      </section>

      {/* Composer Card */}
      <section className='mowan-workspace-card space-y-4 rounded-2xl border p-4 shadow-sm'>
        {/* 12 VideoFlow Mode Selector */}
        <div className='space-y-1.5'>
          <div className='flex items-center gap-1.5 text-xs font-medium'>
            <span>{t('workspace.videoStudio.flowSectionTitle')}</span>
            <HelpPopover
              ariaLabel={t('workspace.videoStudio.help.flowTitle')}
              title={t('workspace.videoStudio.help.flowTitle')}
            >
              <p>{t(flowSpec.descKey)}</p>
            </HelpPopover>
          </div>
          <div
            data-testid='video-flow-pills'
            className='flex flex-wrap items-center gap-1.5'
          >
            {VIDEO_FLOW_SPECS.map((spec) => (
              <button
                key={spec.id}
                type='button'
                data-testid={`video-flow-${spec.id}`}
                aria-pressed={flow === spec.id}
                onClick={() => setFlow(spec.id)}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-xs transition-colors',
                  flow === spec.id
                    ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                    : 'border-border text-muted-foreground hover:bg-accent'
                )}
              >
                {t(spec.labelKey)}
              </button>
            ))}
          </div>
        </div>

        {/* Named Slots for Active VideoFlow */}
        {flowSpec.slots.length > 0 ? (
          <div className='grid grid-cols-1 gap-2.5 sm:grid-cols-2'>
            {flowSpec.slots.map((slot) => {
              const items = slotAssets[slot.slot] ?? []
              return (
                <div
                  key={slot.slot}
                  data-testid={`video-slot-${slot.slot}`}
                  className='border-border/80 bg-muted/20 space-y-2 rounded-xl border p-3 text-xs'
                >
                  <div className='flex items-center justify-between gap-2'>
                    <div className='flex items-center gap-1.5'>
                      <span className='font-semibold'>{t(slot.labelKey)}</span>
                      {slot.required ? (
                        <Badge
                          variant='secondary'
                          className='px-1 py-0 text-[10px]'
                        >
                          {t('workspace.videoStudio.slotRequiredTag')}
                        </Badge>
                      ) : null}
                    </div>
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      disabled={items.length >= slot.maxItems}
                      onClick={() => setActiveSlotPicker(slot)}
                      className='h-7 gap-1 px-2 text-[11px]'
                    >
                      <FolderPlus className='size-3.5' aria-hidden='true' />
                      <span>{t('workspace.videoStudio.pickSlotAssetBtn')}</span>
                    </Button>
                  </div>
                  {items.length > 0 ? (
                    <div className='flex flex-wrap gap-1.5'>
                      {items.map((item, idx) => (
                        <Badge
                          key={`${item.asset_id || item.url || idx}`}
                          variant='outline'
                          className='gap-1 pr-1 text-[11px]'
                        >
                          <span className='max-w-[140px] truncate'>
                            {item.name || item.slot}
                          </span>
                          <button
                            type='button'
                            onClick={() =>
                              setSlotAssets((prev) => ({
                                ...prev,
                                [slot.slot]: (prev[slot.slot] ?? []).filter(
                                  (_, i) => i !== idx
                                ),
                              }))
                            }
                            aria-label={t(
                              'workspace.videoStudio.removeSlotAria'
                            )}
                          >
                            <X className='size-3' aria-hidden='true' />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  ) : (
                    <p className='text-muted-foreground text-[11px]'>
                      {slot.maxDurationSec
                        ? t('workspace.videoStudio.slotMaxDurationHint', {
                            max: formatNumber(slot.maxDurationSec, locale),
                          })
                        : t('workspace.videoStudio.slotEmptyHint')}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        ) : null}

        {/* Prompt + Expert Studio + Camera Plaza + Fullscreen */}
        <div className='space-y-2'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='flex flex-wrap items-center gap-2'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                data-testid='video-open-prompt-expert-btn'
                onClick={() => setExpertOpen(true)}
                className='h-7 gap-1.5 rounded-full border-sky-500/40 bg-sky-500/10 px-3 text-xs text-sky-600 hover:bg-sky-500/20 dark:text-sky-300'
              >
                <Wand2 className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.promptExpert.openBtn')}</span>
              </Button>

              <Button
                type='button'
                size='sm'
                variant='outline'
                data-testid='video-open-camera-plaza-btn'
                onClick={() => setCameraDialogOpen(true)}
                className='h-7 gap-1.5 rounded-full px-3 text-xs'
              >
                <Camera className='size-3.5 text-sky-500' aria-hidden='true' />
                <span>
                  {t('workspace.cameraPlaza.triggerBtn')}
                  {cameras.length > 0
                    ? ` (${formatNumber(cameras.length, locale)})`
                    : ''}
                </span>
              </Button>
            </div>

            <Button
              type='button'
              size='sm'
              variant='ghost'
              onClick={() => setFullscreenOpen(true)}
              className='h-7 gap-1 rounded-full px-2.5 text-xs'
            >
              <Maximize2 className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.imageStudio.fullscreenBtn')}</span>
            </Button>
          </div>

          {cameras.length > 0 ? (
            <div className='flex flex-wrap items-center gap-1.5'>
              {cameras.map((key) => {
                const preset = CAMERA_PRESET_MAP.get(key)
                return (
                  <Badge
                    key={key}
                    variant='secondary'
                    className='gap-1 rounded-full pr-1.5 text-[11px]'
                  >
                    <span>{preset ? t(preset.labelKey) : key}</span>
                    <button
                      type='button'
                      onClick={() =>
                        setCameras((prev) => prev.filter((k) => k !== key))
                      }
                      aria-label={t('workspace.cameraPlaza.removePresetAria', {
                        name: preset ? t(preset.labelKey) : key,
                      })}
                    >
                      <X className='size-3' aria-hidden='true' />
                    </button>
                  </Badge>
                )
              })}
            </div>
          ) : null}

          <Textarea
            data-testid='video-prompt-textarea'
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t('workspace.videoStudio.promptPlaceholder')}
            className='min-h-[96px] resize-y text-sm'
          />
        </div>

        {/* Parameter Capsules with `?` Help Popovers */}
        <div className='grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4'>
          {/* Duration (with Smart Duration -1) */}
          <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
            <div className='flex items-center gap-1'>
              <span className='font-medium'>
                {t('workspace.videoStudio.durationLabel')}
              </span>
              <HelpPopover
                ariaLabel={t('workspace.videoStudio.help.durationTitle')}
                title={t('workspace.videoStudio.help.durationTitle')}
              >
                <p>{t('workspace.videoStudio.help.durationBody')}</p>
              </HelpPopover>
            </div>
            <select
              data-testid='video-duration-select'
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className='border-input bg-background h-7 rounded-md border px-2 text-xs'
            >
              {smartDurationSupported ? (
                <option value={-1}>
                  {t('workspace.videoStudio.smartDurationOption')}
                </option>
              ) : null}
              {[4, 5, 8, 10, 15, 20, 30].map((d) => (
                <option key={d} value={d}>
                  {d}s
                </option>
              ))}
            </select>
          </div>

          {/* Aspect Ratio */}
          <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
            <div className='flex items-center gap-1'>
              <span className='font-medium'>
                {t('workspace.imageStudio.ratioLabel')}
              </span>
              <HelpPopover
                ariaLabel={t('workspace.videoStudio.help.ratioTitle')}
                title={t('workspace.videoStudio.help.ratioTitle')}
              >
                <p>{t('workspace.videoStudio.help.ratioBody')}</p>
              </HelpPopover>
            </div>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value)}
              className='border-input bg-background h-7 rounded-md border px-2 text-xs'
            >
              {['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'].map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          {/* Resolution */}
          <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
            <div className='flex items-center gap-1'>
              <span className='font-medium'>
                {t('workspace.imageStudio.resolutionLabel')}
              </span>
              <HelpPopover
                ariaLabel={t('workspace.videoStudio.help.resolutionTitle')}
                title={t('workspace.videoStudio.help.resolutionTitle')}
              >
                <p>{t('workspace.videoStudio.help.resolutionBody')}</p>
              </HelpPopover>
            </div>
            <select
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
              className='border-input bg-background h-7 rounded-md border px-2 text-xs'
            >
              {['720p', '1080p', '4K'].map((res) => (
                <option key={res} value={res}>
                  {res}
                </option>
              ))}
            </select>
          </div>

          {/* Count (1 - 4) */}
          <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
            <span className='font-medium'>
              {t('workspace.imageStudio.countLabel')}
            </span>
            <Input
              type='number'
              min={1}
              max={4}
              value={count}
              onChange={(e) =>
                setCount(
                  Math.max(
                    1,
                    Math.min(4, Math.trunc(Number(e.target.value) || 1))
                  )
                )
              }
              className='h-7 w-16 text-right text-xs'
            />
          </div>
        </div>

        {/* Smart Duration Pre-Deduct Notice */}
        {isSmartDuration ? (
          <div
            data-testid='video-smart-duration-notice'
            className='rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-700 dark:text-sky-300'
          >
            {t('workspace.videoStudio.smartDurationNotice', {
              max: formatNumber(
                resolveSmartDurationMaxSec(model.model_name),
                locale
              ),
            })}
          </div>
        ) : null}

        {/* Footer: Billing Rule Modal + Submit */}
        <div className='border-border/60 flex flex-wrap items-center justify-between gap-2 border-t pt-3'>
          <BillingRuleModal
            triggerLabel={t('workspace.videoStudio.billingRuleBtn')}
            title={t('workspace.videoStudio.billingModalTitle')}
            description={t('workspace.videoStudio.billingModalDesc')}
          >
            <div className='text-muted-foreground space-y-2 text-xs leading-relaxed'>
              <p>{t('workspace.videoStudio.billingModalBody')}</p>
              <p>
                {t('workspace.videoStudio.smartDurationNotice', {
                  max: formatNumber(
                    resolveSmartDurationMaxSec(model.model_name),
                    locale
                  ),
                })}
              </p>
            </div>
          </BillingRuleModal>

          <Button
            type='button'
            size='sm'
            data-testid='video-generate-submit-btn'
            disabled={
              (!prompt.trim() && flattenedRefs.length === 0) ||
              missingRequiredSlots.length > 0 ||
              generateMutation.isPending
            }
            onClick={handleSubmitCurrent}
            className='h-9 gap-1.5 rounded-full px-5 text-xs'
          >
            {generateMutation.isPending ? (
              <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
            ) : (
              <Video className='size-3.5' aria-hidden='true' />
            )}
            <span>{t('workspace.videoStudio.generateBtn')}</span>
          </Button>
        </div>
      </section>

      {/* Unified Async Task Center */}
      <TaskPanel
        category='video'
        activeModelName={model.model_name}
        onReEdit={handleReEdit}
        onRegenerate={handleRegenerate}
      />

      <CameraDialog
        open={cameraDialogOpen}
        onOpenChange={setCameraDialogOpen}
        selectedCameras={cameras}
        onConfirm={setCameras}
      />

      <PromptExpertStudioDialog
        open={expertOpen}
        onOpenChange={setExpertOpen}
        kind='video'
        chatModels={chatModels}
        initialIdea={prompt}
        initialRefs={flattenedRefs}
        initialDurationSec={duration > 0 ? duration : 8}
        routingStrategy={props.prefs.routing_strategy}
        onApplyPrompt={(nextPrompt, recommended) => {
          setPrompt(nextPrompt)
          if (recommended && recommended.length > 0) {
            setCameras(recommended.slice(0, 3))
          }
        }}
      />

      <FullscreenPromptDialog
        open={fullscreenOpen}
        onOpenChange={setFullscreenOpen}
        value={prompt}
        placeholder={t('workspace.videoStudio.promptPlaceholder')}
        onApply={setPrompt}
      />

      {activeSlotPicker ? (
        <ReferenceAssetPickerDialog
          open={Boolean(activeSlotPicker)}
          onOpenChange={(open) => {
            if (!open) setActiveSlotPicker(null)
          }}
          allowedKinds={activeSlotPicker.acceptKinds}
          maxSelect={Math.max(
            1,
            activeSlotPicker.maxItems -
              (slotAssets[activeSlotPicker.slot]?.length ?? 0)
          )}
          onConfirm={(picked) => {
            const slotKey = activeSlotPicker.slot
            setSlotAssets((prev) => {
              const next = [...(prev[slotKey] ?? [])]
              for (const asset of picked) {
                if (next.length >= activeSlotPicker.maxItems) break
                const metaDur =
                  asset.meta && typeof asset.meta.duration_sec === 'number'
                    ? asset.meta.duration_sec
                    : undefined
                next.push({
                  asset_id: asset.id,
                  url: asset.url,
                  name: asset.name,
                  kind: asset.kind,
                  mime_type: asset.mime_type,
                  slot: slotKey,
                  duration_sec: metaDur,
                })
              }
              return { ...prev, [slotKey]: next }
            })
            setActiveSlotPicker(null)
          }}
        />
      ) : null}
    </div>
  )
}
