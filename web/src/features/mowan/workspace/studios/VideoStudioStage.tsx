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
  ArrowUp,
  Camera,
  Clock,
  CornerDownLeft,
  Eraser,
  Film,
  Grid2x2,
  Hash,
  HelpCircle,
  Layers,
  Link2,
  Loader2,
  Maximize2,
  Mic,
  Plus,
  QrCode,
  Ratio,
  Shuffle,
  Wand2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { getServerErrorMessage } from '@/lib/server-error-message'

import {
  QrUploadDialog,
  ReferenceAssetPickerDialog,
  TextAssetPickerDialog,
  type WorkspaceAssetItem,
} from '../assets'
import { BillingRuleModal, PrototypeDialog } from '../components/shared'
import { SmartRoutingPicker } from '../components/SmartRoutingControls'
import type { WorkspaceStageProps } from '../components/WorkspaceStage'
import { openMediaProcessor } from '../media-tools'
import type { WorkspaceModelItem } from '../types'
import { generateStudioVideo, remixStudioVideo } from './api'
import { CAMERA_PRESET_MAP } from './camera-presets'
import { CameraDialog } from './CameraDialog'
import { FullscreenPromptDialog } from './FullscreenPromptDialog'
import { probeMediaDuration } from './media-probe'
import { MediaTaskFeed } from './MediaTaskFeed'
import {
  buildOptimisticStudioTask,
  generateClientTaskId,
  useStudioOptimisticTasksStore,
} from './optimistic-tasks'
import { PromptExpertStudioDialog } from './PromptExpertStudioDialog'
import { formatCatalogQuote } from './studio-quote'
import {
  resolveSmartDurationMaxSec,
  resolveVideoCapabilities,
  resolveVideoFlowSlots,
  VIDEO_FLOW_MAP,
  VIDEO_FLOW_SPECS,
  VIDEO_MAX_SLOT_DURATION_SEC,
  type VideoSlotSpec,
} from './studio-schemas'
import { StudioCountPill, StudioSelectPill } from './StudioParamControls'
import { dispatchStudioTaskAction } from './task-feed-utils'
import type {
  StudioRefAsset,
  StudioTaskItem,
  VideoFlow,
  VideoGeneratePayload,
  VideoRemixPayload,
} from './types'
import { useStudioVoiceInput } from './useStudioVoiceInput'

export function VideoStudioStage(props: WorkspaceStageProps) {
  if (!props.activeModel) return null
  return (
    <VideoStudioStageInner
      key={props.activeModel.model_name}
      {...props}
      model={props.activeModel}
    />
  )
}

function VideoStudioStageInner(
  props: WorkspaceStageProps & { model: WorkspaceModelItem }
) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const { model } = props

  const caps = useMemo(() => resolveVideoCapabilities(model), [model])
  const chatModels = useMemo(
    () => (props.models ?? []).filter((m) => m.category === 'chat'),
    [props.models]
  )

  const [flow, setFlow] = useState<VideoFlow>(() => caps.flows[0] ?? 'text')
  const [prompt, setPrompt] = useState('')
  const [duration, setDuration] = useState<number>(() =>
    caps.durations.includes(5) ? 5 : (caps.durations[0] ?? 5)
  )
  const [aspectRatio, setAspectRatio] = useState(() =>
    caps.ratios.includes('16:9') ? '16:9' : (caps.ratios[0] ?? '16:9')
  )
  const [resolution, setResolution] = useState(() =>
    caps.resolutions.includes('1080p')
      ? '1080p'
      : (caps.resolutions[0] ?? '1080p')
  )
  const [count, setCount] = useState(1)
  const [cameras, setCameras] = useState<string[]>([])
  const [slotAssets, setSlotAssets] = useState<
    Record<string, StudioRefAsset[]>
  >({})
  const [referenceLink, setReferenceLink] = useState('')
  const [showRefLinkInput, setShowRefLinkInput] = useState(false)

  const [activeSlotPicker, setActiveSlotPicker] =
    useState<VideoSlotSpec | null>(null)
  const [qrUploadOpen, setQrUploadOpen] = useState(false)
  const [cameraDialogOpen, setCameraDialogOpen] = useState(false)
  const [textPickerOpen, setTextPickerOpen] = useState(false)
  const [expertOpen, setExpertOpen] = useState(false)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)
  const [remixTask, setRemixTask] = useState<StudioTaskItem | null>(null)
  const [remixPrompt, setRemixPrompt] = useState('')

  // Listen for ModelGuideDialog "Try prompt" events (W-19)
  useEffect(() => {
    const onFillPrompt = (event: Event) => {
      const detail = (
        event as CustomEvent<{ prompt?: string; modelName?: string }>
      ).detail
      if (!detail?.prompt) return
      if (detail.modelName && detail.modelName !== model.model_name) return
      setPrompt(detail.prompt)
    }
    window.addEventListener('mowan-workspace:fill-prompt', onFillPrompt)
    return () =>
      window.removeEventListener('mowan-workspace:fill-prompt', onFillPrompt)
  }, [model.model_name])

  const voice = useStudioVoiceInput({
    onTranscribed: (text) =>
      setPrompt((prev) => (prev ? `${prev} ${text}` : text)),
  })

  const flowSpec = VIDEO_FLOW_MAP.get(flow) ?? VIDEO_FLOW_SPECS[0]
  const activeSlots = useMemo(
    () => resolveVideoFlowSlots(flow, caps),
    [flow, caps]
  )

  const flattenedRefs = useMemo(() => {
    const out: StudioRefAsset[] = []
    for (const slot of activeSlots) {
      for (const item of slotAssets[slot.slot] ?? []) {
        out.push({ ...item, slot: slot.slot })
      }
    }
    return out
  }, [activeSlots, slotAssets])

  const missingRequiredSlots = useMemo(
    () =>
      activeSlots.filter(
        (s) => s.required && (slotAssets[s.slot]?.length ?? 0) === 0
      ),
    [activeSlots, slotAssets]
  )

  const isSmartDuration = duration === -1
  const mountedRef = useRef(true)
  const activeModelNameRef = useRef(model.model_name)
  activeModelNameRef.current = model.model_name
  const submitTickGuardRef = useRef(false)
  const regenGuardRef = useRef<Record<string, number>>({})

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const submitVideoOptimistically = (
    payload: VideoGeneratePayload,
    restoreSnapshot?: {
      prompt: string
      slotAssets: Record<string, StudioRefAsset[]>
    }
  ) => {
    const clientTaskId = payload.client_task_id || generateClientTaskId()
    const payloadWithId: VideoGeneratePayload = {
      ...payload,
      client_task_id: clientTaskId,
    }
    const localKey = `opt_${clientTaskId}`
    const targetModel = payloadWithId.model_name || model.model_name
    const isSmart = payloadWithId.duration === -1
    const smartCap = isSmart
      ? payloadWithId.smart_duration_max_sec ||
        resolveSmartDurationMaxSec(targetModel)
      : 0

    const optimisticTask = buildOptimisticStudioTask({
      localKey,
      category: 'video',
      modelName: targetModel,
      protocol: 'task_plugin',
      prompt: payloadWithId.prompt,
      params: {
        flow: payloadWithId.flow,
        mode: payloadWithId.flow,
        duration: payloadWithId.duration,
        smart_duration: isSmart,
        smart_duration_max_sec: smartCap,
        aspect_ratio: payloadWithId.aspect_ratio,
        resolution: payloadWithId.resolution,
        count: payloadWithId.count,
        version: payloadWithId.version,
        cameras: payloadWithId.cameras ?? [],
        reference_link: payloadWithId.reference_link,
      },
      referenceAssets: payloadWithId.reference_assets ?? [],
      smartDuration: isSmart,
      smartDurationMaxSec: smartCap,
    })

    const runRequest = () => {
      void generateStudioVideo(payloadWithId)
        .then((serverTask) => {
          useStudioOptimisticTasksStore
            .getState()
            .reconcileSuccess(localKey, serverTask, queryClient)
          toast.success(t('workspace.videoStudio.submittedToast'))
        })
        .catch((err: unknown) => {
          const errMsg =
            getServerErrorMessage(err) ||
            (err instanceof Error ? err.message : String(err))
          useStudioOptimisticTasksStore.getState().markFailed(localKey, errMsg)
          handleServerError(err)
        })
    }

    const onRetry = () => {
      useStudioOptimisticTasksStore.getState().markSubmitting(localKey)
      runRequest()
    }

    const onRestore = restoreSnapshot
      ? () => {
          if (mountedRef.current) {
            if (targetModel && targetModel !== activeModelNameRef.current) {
              props.onSelectModel?.(targetModel)
            }
            setPrompt(restoreSnapshot.prompt)
            setSlotAssets(restoreSnapshot.slotAssets)
          } else {
            dispatchStudioTaskAction({
              action: 'reedit',
              category: 'video',
              task: {
                ...optimisticTask,
                prompt: restoreSnapshot.prompt,
                reference_assets: payloadWithId.reference_assets ?? [],
              },
            })
          }
          useStudioOptimisticTasksStore.getState().removeOptimistic(localKey)
        }
      : undefined

    useStudioOptimisticTasksStore.getState().addOptimistic({
      localKey,
      clientTaskId,
      category: 'video',
      modelName: targetModel,
      task: optimisticTask,
      onRetry,
      onRestore,
    })

    runRequest()
  }

  const remixMutation = useMutation({
    mutationFn: (payload: VideoRemixPayload) => remixStudioVideo(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'tasks'],
      })
      setRemixTask(null)
      setRemixPrompt('')
      toast.success(
        t('workspace.videoStudio.remixSubmittedToast', {
          defaultValue: 'Video Remix task submitted',
        })
      )
    },
    onError: (err) => handleServerError(err),
  })

  /**
   * Validates & appends picked assets to a video slot, running `HTMLMediaElement`
   * duration pre-check (`<= 300s`) for audio/video assets before accepting (W-40).
   */
  const attachAssetsToSlot = async (
    slot: VideoSlotSpec,
    picked: WorkspaceAssetItem[]
  ) => {
    const accepted: StudioRefAsset[] = []
    for (const asset of picked) {
      let durSec =
        asset.meta && typeof asset.meta.duration_sec === 'number'
          ? asset.meta.duration_sec
          : undefined
      if (
        slot.maxDurationSec &&
        (asset.kind === 'video' || asset.kind === 'audio')
      ) {
        if (durSec === undefined && asset.url) {
          const probed = await probeMediaDuration(asset.url, asset.kind)
          if (probed !== null) {
            durSec = probed
          }
        }
        if (durSec !== undefined && durSec > slot.maxDurationSec) {
          toast.error(
            t('workspace.videoStudio.slotDurationExceededError', {
              max: formatNumber(VIDEO_MAX_SLOT_DURATION_SEC, locale),
            })
          )
          continue
        }
      }
      accepted.push({
        asset_id: asset.id,
        url: asset.url,
        name: asset.name,
        kind: asset.kind,
        mime_type: asset.mime_type,
        slot: slot.slot,
        duration_sec: durSec,
      })
    }
    if (accepted.length === 0) return
    setSlotAssets((prev) => {
      const next = [...(prev[slot.slot] ?? [])]
      for (const item of accepted) {
        if (next.length >= slot.maxItems) break
        next.push(item)
      }
      return { ...prev, [slot.slot]: next }
    })
  }

  const handleQrUploadedAssets = async (assets: WorkspaceAssetItem[]) => {
    if (assets.length === 0) return
    let targetSlots = activeSlots
    if (targetSlots.length === 0) {
      const hasMedia = assets.some(
        (a) => a.kind === 'video' || a.kind === 'audio'
      )
      const nextFlow: VideoFlow = hasMedia ? 'omni' : 'reference'
      if (caps.flows.includes(nextFlow)) {
        setFlow(nextFlow)
        targetSlots = resolveVideoFlowSlots(nextFlow, caps)
      }
    }
    for (const asset of assets) {
      const matched =
        targetSlots.find((s) =>
          s.acceptKinds.includes(
            asset.kind as 'image' | 'video' | 'audio' | 'document'
          )
        ) ?? targetSlots[0]
      if (matched) {
        await attachAssetsToSlot(matched, [asset])
      }
    }
    toast.success(
      t('workspace.studios.qrUploadedFilledToast', {
        count: formatNumber(assets.length, locale),
        defaultValue: 'Added {{count}} file(s) from phone upload',
      })
    )
  }

  const handleSubmitCurrent = () => {
    if (submitTickGuardRef.current) return
    const trimmedPrompt = prompt.trim()
    const trimmedLink = referenceLink.trim()
    if (!trimmedPrompt && flattenedRefs.length === 0 && !trimmedLink) return
    for (const slot of activeSlots) {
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
    if (trimmedLink && !/^https?:\/\/\S+/i.test(trimmedLink)) {
      toast.error(
        t('workspace.videoStudio.invalidRefLinkError', {
          defaultValue: 'Please enter a valid http(s) reference URL',
        })
      )
      return
    }

    submitTickGuardRef.current = true
    queueMicrotask(() => {
      submitTickGuardRef.current = false
    })

    const savedSlots: Record<string, StudioRefAsset[]> = {}
    for (const [k, list] of Object.entries(slotAssets)) {
      savedSlots[k] = [...list]
    }
    const payload: VideoGeneratePayload = {
      model_name: model.model_name,
      flow,
      prompt: trimmedPrompt,
      duration,
      smart_duration_max_sec: isSmartDuration
        ? resolveSmartDurationMaxSec(model.model_name)
        : undefined,
      aspect_ratio: aspectRatio,
      resolution,
      count: Math.max(1, Math.min(caps.maxCount, count)),
      cameras: caps.supportsCamera ? [...cameras] : [],
      reference_assets: [...flattenedRefs],
      reference_link:
        caps.supportsReferenceLink && trimmedLink ? trimmedLink : undefined,
    }

    // Match reference site Composer.tsx: clear prompt & reference slots at 0ms while keeping parameters.
    setPrompt('')
    setSlotAssets({})
    setReferenceLink('')
    submitVideoOptimistically(payload, {
      prompt: trimmedPrompt,
      slotAssets: savedSlots,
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
      count: Math.max(1, Math.min(caps.maxCount, Number(p.count) || 1)),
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
    let restoredDur =
      Number(p.duration ?? p.duration_sec) || caps.durations[0] || 5
    if (task.smart_duration) {
      restoredDur = caps.supportsSmartDuration ? -1 : (caps.durations[0] ?? 5)
    }
    setDuration(restoredDur)
    setAspectRatio(String(p.aspect_ratio || caps.ratios[0] || '16:9'))
    setResolution(String(p.resolution || caps.resolutions[0] || '1080p'))
    setCount(Math.max(1, Math.min(caps.maxCount, Number(p.count) || 1)))
    setCameras(
      caps.supportsCamera && Array.isArray(p.cameras)
        ? (p.cameras as string[])
        : []
    )
    const link = p.reference_link ? String(p.reference_link) : ''
    setReferenceLink(link)
    setShowRefLinkInput(Boolean(link))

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
    const now = Date.now()
    if (now - (regenGuardRef.current[task.id] ?? 0) < 600) return
    regenGuardRef.current[task.id] = now
    const payload = buildVideoPayloadFromTask(task)
    handleReEdit(task)
    submitVideoOptimistically(payload)
  }

  const canSubmit =
    (Boolean(prompt.trim()) ||
      flattenedRefs.length > 0 ||
      Boolean(referenceLink.trim())) &&
    missingRequiredSlots.length === 0

  const openFirstSlot = () => {
    const targetSlot = activeSlots[0]
    if (targetSlot) {
      setActiveSlotPicker(targetSlot)
    } else {
      const refFlow: VideoFlow = caps.flows.includes('reference')
        ? 'reference'
        : (caps.flows[0] ?? 'reference')
      setFlow(refFlow)
      const nextSlots = resolveVideoFlowSlots(refFlow, caps)
      if (nextSlots[0]) {
        setActiveSlotPicker(nextSlots[0])
      }
    }
  }

  // W-37: Real-time Video quote pill with "预计" prefix
  const formattedQuote = formatCatalogQuote(model.quote, {
    multiplier: count,
    locale,
  })
  const costBadgeLabel = formattedQuote
    ? `⚡ ${t('workspace.studios.estimatedCostPill', {
        cost: formattedQuote,
        defaultValue: 'Est. {{cost}}',
      })}`
    : `⚡ ${t('workspace.videoStudio.billingRuleBtn')}`

  const flowOptions = useMemo(
    () =>
      caps.flows
        .map((id) => VIDEO_FLOW_MAP.get(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
        .map((spec) => ({
          value: spec.id,
          label: t(spec.labelKey),
          description: t(spec.descKey),
          testId: `video-flow-${spec.id}`,
        })),
    [caps.flows, t]
  )

  const durationOptions = useMemo(
    () => [
      ...(caps.supportsSmartDuration
        ? [
            {
              value: '-1',
              label: t('workspace.videoStudio.smartDurationOption'),
            },
          ]
        : []),
      ...caps.durations.map((d) => ({
        value: String(d),
        label: `${d}s`,
      })),
    ],
    [caps.supportsSmartDuration, caps.durations, t]
  )

  const ratioOptions = useMemo(
    () => caps.ratios.map((r) => ({ value: r, label: r })),
    [caps.ratios]
  )

  const resolutionOptions = useMemo(
    () => caps.resolutions.map((res) => ({ value: res, label: res })),
    [caps.resolutions]
  )

  const qrAllowedKinds = useMemo<
    Array<'image' | 'video' | 'audio' | 'document'>
  >(() => {
    const kinds = new Set<'image' | 'video' | 'audio' | 'document'>()
    for (const slot of activeSlots) {
      for (const k of slot.acceptKinds) {
        kinds.add(k)
      }
    }
    if (kinds.size === 0) {
      return ['image', 'video', 'audio']
    }
    return [...kinds]
  }, [activeSlots])

  return (
    <div data-testid='video-studio-stage' className='media-layout'>
      <MediaTaskFeed
        category='video'
        model={model}
        models={props.models}
        onReEdit={handleReEdit}
        onRegenerate={handleRegenerate}
        onRemix={(task) => {
          setRemixTask(task)
          setRemixPrompt(task.prompt ?? '')
        }}
      />

      <div className='composer-wrap'>
        <div className='composer-rail'>
          <button
            type='button'
            className='rail-button'
            data-tool='assets'
            aria-label={t('workspace.videoStudio.pickSlotAssetBtn')}
            title={t('workspace.videoStudio.pickSlotAssetBtn')}
            onClick={openFirstSlot}
          >
            <Layers size={15} aria-hidden='true' />
          </button>
          <button
            type='button'
            className='rail-button'
            data-tool='qr-upload'
            data-testid='video-qr-upload-btn'
            aria-label={t('workspace.studios.qrUploadBtn', {
              defaultValue: 'Phone QR Upload',
            })}
            title={t('workspace.studios.qrUploadBtn', {
              defaultValue: 'Phone QR Upload',
            })}
            onClick={() => setQrUploadOpen(true)}
          >
            <QrCode size={15} aria-hidden='true' />
          </button>
          {caps.supportsCamera ? (
            <button
              type='button'
              data-testid='video-open-camera-plaza-btn'
              className='rail-button'
              data-tool='camera'
              data-active={cameras.length > 0}
              aria-label={t('workspace.cameraPlaza.triggerBtn')}
              title={t('workspace.cameraPlaza.triggerBtn')}
              onClick={() => setCameraDialogOpen(true)}
            >
              <Camera size={15} aria-hidden='true' />
            </button>
          ) : null}
          <button
            type='button'
            className='rail-button'
            data-tool='media-tools'
            aria-label={t('workspace.mediaTools.toolbarBtn')}
            title={t('workspace.mediaTools.toolbarBtn')}
            onClick={() => openMediaProcessor()}
          >
            <Wand2 size={15} aria-hidden='true' />
          </button>
        </div>

        <div className='composer'>
          {/* Desktop Named Slots for Active VideoFlow */}
          {activeSlots.length > 0 ? (
            <div className='material-slots'>
              {activeSlots.map((slot) => {
                const items = slotAssets[slot.slot] ?? []
                return (
                  <div
                    key={slot.slot}
                    data-testid={`video-slot-${slot.slot}`}
                    className='inline-flex items-center gap-1'
                  >
                    <button
                      type='button'
                      className='material-slot'
                      data-filled={items.length > 0}
                      disabled={items.length >= slot.maxItems}
                      onClick={() => setActiveSlotPicker(slot)}
                    >
                      <Plus size={11} aria-hidden='true' />
                      <span>
                        {t(slot.labelKey)}
                        {slot.required ? ' *' : ''} ({items.length}/
                        {slot.maxItems})
                      </span>
                    </button>
                    {items.map((item, idx) => (
                      <span
                        key={`${item.asset_id || item.url || idx}`}
                        className='setting-chip inline-flex items-center gap-1'
                      >
                        <span className='max-w-[96px] truncate'>
                          {item.name || item.slot}
                        </span>
                        <button
                          type='button'
                          aria-label={t('workspace.videoStudio.removeSlotAria')}
                          onClick={() =>
                            setSlotAssets((prev) => ({
                              ...prev,
                              [slot.slot]: (prev[slot.slot] ?? []).filter(
                                (_, i) => i !== idx
                              ),
                            }))
                          }
                        >
                          <X size={10} aria-hidden='true' />
                        </button>
                      </span>
                    ))}
                  </div>
                )
              })}
            </div>
          ) : null}

          {/* W-40: Reference Link URL input when toggled open or populated */}
          {caps.supportsReferenceLink && (showRefLinkInput || referenceLink) ? (
            <div className='flex items-center gap-1.5 px-3 pt-1.5'>
              <Link2
                size={13}
                className='text-muted-foreground shrink-0'
                aria-hidden='true'
              />
              <Input
                type='url'
                data-testid='video-reference-link-input'
                value={referenceLink}
                onChange={(e) => setReferenceLink(e.target.value)}
                placeholder={t('workspace.videoStudio.refLinkPlaceholder', {
                  defaultValue: 'Paste reference video/image URL (https://…)',
                })}
                aria-label={t('workspace.videoStudio.refLinkLabel', {
                  defaultValue: 'Reference URL',
                })}
                className='h-7 flex-1 text-xs'
              />
              <button
                type='button'
                className='text-muted-foreground hover:text-foreground p-1'
                aria-label={t('workspace.common.clear')}
                onClick={() => {
                  setReferenceLink('')
                  setShowRefLinkInput(false)
                }}
              >
                <X size={12} aria-hidden='true' />
              </button>
            </div>
          ) : null}

          <div
            className='composer-top composer-input-shell'
            data-recording={voice.recording ? 'true' : undefined}
            {...voice.shellProps}
          >
            {/* W-11: Mobile named material flow (renders all 12-flow named slots on <=760px) */}
            <div
              className='mobile-material-flow'
              data-testid='video-mobile-material-flow'
            >
              {activeSlots.length > 0 ? (
                activeSlots.map((slot, index) => {
                  const items = slotAssets[slot.slot] ?? []
                  return (
                    <span className='mobile-material-item' key={slot.slot}>
                      <button
                        type='button'
                        className='mobile-material-card'
                        data-filled={items.length > 0}
                        disabled={items.length >= slot.maxItems}
                        onClick={() => setActiveSlotPicker(slot)}
                      >
                        <Plus size={15} aria-hidden='true' />
                        <span>
                          {t(slot.labelKey)}
                          {slot.required ? ' *' : ''}
                        </span>
                        <span>
                          {formatNumber(items.length, locale)}/
                          {formatNumber(slot.maxItems, locale)}
                        </span>
                      </button>
                      {index < activeSlots.length - 1 ? (
                        <span
                          className='mobile-material-arrow'
                          aria-hidden='true'
                        >
                          →
                        </span>
                      ) : null}
                    </span>
                  )
                })
              ) : (
                <button
                  type='button'
                  className='mobile-material-card'
                  aria-label={t('workspace.videoStudio.pickSlotAssetBtn')}
                  onClick={openFirstSlot}
                >
                  <Plus size={15} aria-hidden='true' />
                  <span>{t('workspace.videoStudio.refCardShort')}</span>
                </button>
              )}
            </div>

            <textarea
              data-testid='video-prompt-textarea'
              className='composer-input'
              value={prompt}
              onChange={(e) => {
                submitTickGuardRef.current = false
                setPrompt(e.target.value)
              }}
              placeholder={t('workspace.videoStudio.promptPlaceholder')}
              aria-label={t('workspace.videoStudio.promptPlaceholder')}
              rows={2}
              onKeyDown={(e) => {
                if (
                  e.nativeEvent.isComposing ||
                  e.key !== 'Enter' ||
                  e.shiftKey
                ) {
                  return
                }
                if (props.prefs.enter_to_send || e.ctrlKey || e.metaKey) {
                  e.preventDefault()
                  if (canSubmit) handleSubmitCurrent()
                }
              }}
            />

            <button
              type='button'
              className='composer-asset-button shurukuang-asset-btn'
              aria-label={t('workspace.assets.textPickerTitle')}
              title={t('workspace.assets.textPickerTitle')}
              onClick={() => setTextPickerOpen(true)}
            >
              <Layers size={13} strokeWidth={3.2} aria-hidden='true' />
            </button>
          </div>

          {voice.recording || voice.transcribing ? (
            <div
              className='composer-hint flex items-center gap-2'
              role='status'
            >
              {voice.transcribing ? (
                <>
                  <Loader2
                    size={12}
                    className='animate-spin'
                    aria-hidden='true'
                  />
                  <span>
                    {t('workspace.studios.voiceTranscribing', {
                      defaultValue: 'Transcribing speech…',
                    })}
                  </span>
                </>
              ) : (
                <>
                  <Mic
                    size={12}
                    className='text-orange-500'
                    aria-hidden='true'
                  />
                  <span>
                    {t('workspace.studios.voiceRecordingHint', {
                      seconds: formatNumber(voice.recordSeconds, locale),
                      defaultValue:
                        'Recording {{seconds}}s — release to transcribe, Esc or drag out to cancel',
                    })}
                  </span>
                </>
              )}
            </div>
          ) : null}

          {isSmartDuration ? (
            <div
              data-testid='video-smart-duration-notice'
              className='composer-hint'
            >
              {t('workspace.videoStudio.smartDurationNotice', {
                max: formatNumber(
                  resolveSmartDurationMaxSec(model.model_name),
                  locale
                ),
              })}
            </div>
          ) : null}

          <div className='composer-bottom'>
            <div className='param-row'>
              <SmartRoutingPicker model={model} />

              {/* W-37: Compact PopoverMenu for 12 VideoFlow modes (replaces redundant 2-row top bar) */}
              <StudioSelectPill
                paramKey='flow'
                label={t('workspace.videoStudio.help.flowTitle')}
                value={flow}
                options={flowOptions}
                icon={<Film size={12} />}
                width={260}
                keepOptionsMounted
                helpTitle={t('workspace.videoStudio.help.flowTitle')}
                helpBody={<p>{t(flowSpec.descKey)}</p>}
                onChange={(nextFlow) => {
                  if (VIDEO_FLOW_MAP.has(nextFlow as VideoFlow)) {
                    setFlow(nextFlow as VideoFlow)
                  }
                }}
              />

              {/* Duration */}
              <StudioSelectPill
                paramKey='duration'
                label={t('workspace.videoStudio.durationLabel')}
                value={String(duration)}
                options={durationOptions}
                icon={<Clock size={12} />}
                selectTestId='video-duration-select'
                helpTitle={t('workspace.videoStudio.help.durationTitle')}
                helpBody={<p>{t('workspace.videoStudio.help.durationBody')}</p>}
                onChange={(v) => setDuration(Number(v))}
              />

              {/* Aspect Ratio */}
              <StudioSelectPill
                paramKey='ratio'
                label={t('workspace.imageStudio.ratioLabel')}
                value={aspectRatio}
                options={ratioOptions}
                icon={<Ratio size={12} />}
                helpTitle={t('workspace.videoStudio.help.ratioTitle')}
                helpBody={<p>{t('workspace.videoStudio.help.ratioBody')}</p>}
                onChange={setAspectRatio}
              />

              {/* Resolution */}
              <StudioSelectPill
                paramKey='resolution'
                label={t('workspace.imageStudio.resolutionLabel')}
                value={resolution}
                options={resolutionOptions}
                icon={<Grid2x2 size={12} />}
                helpTitle={t('workspace.videoStudio.help.resolutionTitle')}
                helpBody={
                  <p>{t('workspace.videoStudio.help.resolutionBody')}</p>
                }
                onChange={setResolution}
              />

              {/* Count (Golden .param-pill-count, capped by caps.maxCount) */}
              <StudioCountPill
                label={t('workspace.imageStudio.countLabel')}
                value={count}
                max={caps.maxCount}
                presets={[1, 2, 3, 4]}
                icon={<Hash size={12} />}
                onChange={setCount}
              />

              {/* W-40: Reference Link toggle capsule */}
              {caps.supportsReferenceLink ? (
                <button
                  type='button'
                  data-testid='video-ref-link-toggle'
                  className='param-pill'
                  data-active={showRefLinkInput || Boolean(referenceLink)}
                  aria-pressed={showRefLinkInput || Boolean(referenceLink)}
                  onClick={() => setShowRefLinkInput((v) => !v)}
                >
                  <Link2 size={12} aria-hidden='true' />
                  <span>
                    {t('workspace.videoStudio.refLinkLabel', {
                      defaultValue: 'Reference URL',
                    })}
                  </span>
                </button>
              ) : null}

              {/* Selected Camera Pills */}
              {caps.supportsCamera
                ? cameras.map((key) => {
                    const preset = CAMERA_PRESET_MAP.get(key)
                    const label = preset ? t(preset.labelKey) : key
                    return (
                      <span key={key} className='param-pill' data-accent='true'>
                        <span>{label}</span>
                        <button
                          type='button'
                          aria-label={t(
                            'workspace.cameraPlaza.removePresetAria',
                            {
                              name: label,
                            }
                          )}
                          onClick={() =>
                            setCameras((prev) => prev.filter((k) => k !== key))
                          }
                        >
                          <X size={10} aria-hidden='true' />
                        </button>
                      </span>
                    )
                  })
                : null}
            </div>

            <div className='composer-toolbar'>
              <button
                type='button'
                className='tool-pill ws-media-tool-pill'
                data-tool='assets'
                onClick={openFirstSlot}
              >
                <Layers size={13} aria-hidden='true' />{' '}
                {t('workspace.videoStudio.pickSlotAssetBtn')}
              </button>
              {caps.supportsCamera ? (
                <button
                  type='button'
                  className='tool-pill ws-media-tool-pill'
                  data-tool='camera'
                  onClick={() => setCameraDialogOpen(true)}
                >
                  <Camera size={13} aria-hidden='true' />{' '}
                  {t('workspace.cameraPlaza.triggerBtn')}
                  {cameras.length > 0
                    ? ` (${formatNumber(cameras.length, locale)})`
                    : ''}
                </button>
              ) : null}
              <button
                type='button'
                className='tool-pill ws-media-tool-pill'
                data-tool='qr-upload'
                onClick={() => setQrUploadOpen(true)}
              >
                <QrCode size={13} aria-hidden='true' />{' '}
                {t('workspace.studios.qrUploadBtn', {
                  defaultValue: 'Phone QR Upload',
                })}
              </button>
              <button
                type='button'
                className='tool-pill ws-media-tool-pill'
                data-tool='media-tools'
                onClick={() => openMediaProcessor()}
              >
                <Wand2 size={13} aria-hidden='true' />{' '}
                {t('workspace.mediaTools.toolbarBtn')}
              </button>

              <div className='media-composer-actions'>
                <button
                  type='button'
                  data-testid='video-voice-input-btn'
                  className='rail-button composer-round-action media-prompt-action'
                  data-active={voice.recording}
                  aria-pressed={voice.recording}
                  aria-label={t('workspace.studios.voiceHoldBtn', {
                    defaultValue: 'Hold to speak',
                  })}
                  title={t('workspace.studios.voiceHoldBtn', {
                    defaultValue: 'Hold to speak',
                  })}
                  {...voice.micButtonProps}
                >
                  {voice.transcribing ? (
                    <Loader2
                      size={13}
                      className='animate-spin'
                      aria-hidden='true'
                    />
                  ) : (
                    <Mic size={13} aria-hidden='true' />
                  )}
                </button>
                <button
                  type='button'
                  className='rail-button composer-round-action media-prompt-action'
                  data-active={!props.prefs.enter_to_send}
                  aria-pressed={props.prefs.enter_to_send}
                  aria-label={t('workspace.stage.enterMode')}
                  title={t('workspace.stage.enterMode')}
                  onClick={() =>
                    props.onToggleEnterToSend(!props.prefs.enter_to_send)
                  }
                >
                  <CornerDownLeft size={13} aria-hidden='true' />
                </button>
                <button
                  type='button'
                  className='rail-button composer-round-action media-prompt-action'
                  aria-label={t('workspace.imageStudio.fullscreenBtn')}
                  title={t('workspace.imageStudio.fullscreenBtn')}
                  onClick={() => setFullscreenOpen(true)}
                >
                  <Maximize2 size={13} aria-hidden='true' />
                </button>
                <button
                  type='button'
                  className='rail-button composer-round-action media-prompt-action'
                  aria-label={t('workspace.common.clear')}
                  title={t('workspace.common.clear')}
                  onClick={() => setPrompt('')}
                >
                  <Eraser size={13} aria-hidden='true' />
                </button>
                <button
                  type='button'
                  className='rail-button composer-round-action media-prompt-action composer-help-action'
                  aria-label={t('workspace.guide.title')}
                  title={t('workspace.guide.title')}
                  onClick={props.onOpenGuide}
                >
                  <HelpCircle size={13} aria-hidden='true' />
                </button>
              </div>

              <button
                type='button'
                data-testid='video-generate-submit-btn'
                className='composer-send'
                disabled={!canSubmit}
                aria-label={t('workspace.videoStudio.generateBtn')}
                title={t('workspace.videoStudio.generateBtn')}
                onClick={handleSubmitCurrent}
              >
                <ArrowUp size={16} aria-hidden='true' />
              </button>
            </div>
          </div>

          <BillingRuleModal
            triggerClassName='estimated-cost'
            triggerLabel={costBadgeLabel}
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

          <button
            type='button'
            data-testid='video-open-prompt-expert-btn'
            className='composer-ai media-prompt-ai'
            aria-label={t('workspace.promptExpert.openBtn')}
            title={t('workspace.promptExpert.openBtn')}
            onClick={() => setExpertOpen(true)}
          >
            AI
          </button>
        </div>
      </div>

      {caps.supportsCamera ? (
        <CameraDialog
          open={cameraDialogOpen}
          onOpenChange={setCameraDialogOpen}
          selectedCameras={cameras}
          onConfirm={setCameras}
        />
      ) : null}

      <TextAssetPickerDialog
        open={textPickerOpen}
        onOpenChange={setTextPickerOpen}
        onInsertText={(text) =>
          setPrompt((prev) => (prev ? `${prev}\n${text}` : text))
        }
      />

      <QrUploadDialog
        open={qrUploadOpen}
        onOpenChange={setQrUploadOpen}
        allowedKinds={qrAllowedKinds}
        maxCount={4}
        onUploaded={(assets) => {
          void handleQrUploadedAssets(assets)
        }}
      />

      {/* W-41: onApplyPrompt backfills 3rd parameter syncedRefs into video slots */}
      <PromptExpertStudioDialog
        open={expertOpen}
        onOpenChange={setExpertOpen}
        kind='video'
        chatModels={chatModels}
        initialIdea={prompt}
        initialRefs={flattenedRefs}
        initialDurationSec={duration > 0 ? duration : (caps.durations[0] ?? 5)}
        availableDurations={caps.durations}
        maxRefImages={Math.max(
          4,
          Math.min(
            16,
            activeSlots.reduce((sum, s) => sum + s.maxItems, 0) || 16
          )
        )}
        routingStrategy={props.prefs.routing_strategy}
        onApplyPrompt={(nextPrompt, recommended, syncedRefs) => {
          setPrompt(nextPrompt)
          if (recommended && recommended.length > 0 && caps.supportsCamera) {
            setCameras(recommended.slice(0, 3))
          }
          if (syncedRefs && syncedRefs.length > 0) {
            let targetFlow = flow
            if (activeSlots.length === 0) {
              const hasAudioOrVideo = syncedRefs.some(
                (r) => r.kind === 'audio' || r.kind === 'video'
              )
              const candidate: VideoFlow = hasAudioOrVideo
                ? 'omni'
                : 'reference'
              if (caps.flows.includes(candidate)) {
                targetFlow = candidate
                setFlow(candidate)
              }
            }
            const targetSlots = resolveVideoFlowSlots(targetFlow, caps)
            const grouped: Record<string, StudioRefAsset[]> = {}
            for (const ref of syncedRefs) {
              const direct = targetSlots.find((s) => s.slot === ref.slot)
              const byKind = targetSlots.find((s) =>
                s.acceptKinds.includes(
                  (ref.kind || 'image') as
                    | 'image'
                    | 'video'
                    | 'audio'
                    | 'document'
                )
              )
              const chosenSlot = direct ?? byKind ?? targetSlots[0]
              if (!chosenSlot) continue
              const arr = grouped[chosenSlot.slot] ?? []
              if (arr.length < chosenSlot.maxItems) {
                arr.push({ ...ref, slot: chosenSlot.slot })
                grouped[chosenSlot.slot] = arr
              }
            }
            setSlotAssets(grouped)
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

      {/* W-40: Video Remix Dialog */}
      <PrototypeDialog
        open={remixTask !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRemixTask(null)
            setRemixPrompt('')
          }
        }}
        title={t('workspace.videoStudio.remixTitle', {
          defaultValue: 'Remix Video',
        })}
        description={t('workspace.videoStudio.remixDesc', {
          defaultValue:
            'Describe the visual edits or style adjustments to apply on top of the generated video.',
        })}
        contentClassName='sm:max-w-xl'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => setRemixTask(null)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              size='sm'
              data-testid='video-remix-submit-btn'
              disabled={!remixPrompt.trim() || remixMutation.isPending}
              onClick={() => {
                if (!remixTask) return
                remixMutation.mutate({
                  model_name: model.model_name,
                  origin_video_id: remixTask.gateway_task_id || remixTask.id,
                  prompt: remixPrompt.trim(),
                })
              }}
              className='gap-1.5'
            >
              {remixMutation.isPending ? (
                <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
              ) : (
                <Shuffle className='size-3.5' aria-hidden='true' />
              )}
              <span>
                {t('workspace.videoStudio.remixSubmitBtn', {
                  defaultValue: 'Start Remix',
                })}
              </span>
            </Button>
          </>
        }
      >
        <div className='space-y-3 text-xs'>
          {remixTask?.outputs[0]?.url ? (
            <video
              src={remixTask.outputs[0].url}
              controls
              preload='metadata'
              className='max-h-56 w-full rounded-lg bg-black'
            />
          ) : null}
          <div className='space-y-1'>
            <label
              htmlFor='video-remix-prompt-input'
              className='text-foreground font-medium'
            >
              {t('workspace.videoStudio.remixPromptLabel', {
                defaultValue: 'Remix Instructions',
              })}
            </label>
            <Textarea
              id='video-remix-prompt-input'
              data-testid='video-remix-prompt-input'
              value={remixPrompt}
              onChange={(e) => setRemixPrompt(e.target.value)}
              placeholder={t('workspace.videoStudio.remixPromptPlaceholder', {
                defaultValue:
                  'e.g. Change lighting to golden sunset, keep camera movement…',
              })}
              className='min-h-[96px] text-xs'
            />
          </div>
        </div>
      </PrototypeDialog>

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
            const target = activeSlotPicker
            setActiveSlotPicker(null)
            void attachAssetsToSlot(target, picked)
          }}
        />
      ) : null}
    </div>
  )
}
