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
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowUp,
  Camera,
  CornerDownLeft,
  Eraser,
  HelpCircle,
  Layers,
  Maximize2,
  Plus,
  Wand2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { getServerErrorMessage } from '@/lib/server-error-message'

import { ReferenceAssetPickerDialog, TextAssetPickerDialog } from '../assets'
import { BillingRuleModal, HelpPopover } from '../components/shared'
import { SmartRoutingPicker } from '../components/SmartRoutingControls'
import type { WorkspaceStageProps } from '../components/WorkspaceStage'
import { openMediaProcessor } from '../media-tools'
import type { WorkspaceModelItem } from '../types'
import { generateStudioVideo } from './api'
import { CAMERA_PRESET_MAP } from './camera-presets'
import { CameraDialog } from './CameraDialog'
import { FullscreenPromptDialog } from './FullscreenPromptDialog'
import { MediaTaskFeed } from './MediaTaskFeed'
import {
  buildOptimisticStudioTask,
  generateClientTaskId,
  useStudioOptimisticTasksStore,
} from './optimistic-tasks'
import { PromptExpertStudioDialog } from './PromptExpertStudioDialog'
import { dispatchStudioTaskAction } from './task-feed-utils'
import {
  resolveSmartDurationMaxSec,
  supportsSmartDuration,
  VIDEO_FLOW_MAP,
  VIDEO_FLOW_SPECS,
  VIDEO_MAX_SLOT_DURATION_SEC,
  type VideoSlotSpec,
} from './studio-schemas'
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
  const [textPickerOpen, setTextPickerOpen] = useState(false)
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
          useStudioOptimisticTasksStore
            .getState()
            .markFailed(localKey, errMsg)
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

  const handleSubmitCurrent = () => {
    if (submitTickGuardRef.current) return
    const trimmedPrompt = prompt.trim()
    if (!trimmedPrompt && flattenedRefs.length === 0) return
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
      count,
      cameras: [...cameras],
      reference_assets: [...flattenedRefs],
    }

    // Match reference site Composer.tsx: clear prompt & reference slots at 0ms while keeping parameters.
    setPrompt('')
    setSlotAssets({})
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
    const now = Date.now()
    if (now - (regenGuardRef.current[task.id] ?? 0) < 600) return
    regenGuardRef.current[task.id] = now
    const payload = buildVideoPayloadFromTask(task)
    handleReEdit(task)
    submitVideoOptimistically(payload)
  }

  const canSubmit =
    (Boolean(prompt.trim()) || flattenedRefs.length > 0) &&
    missingRequiredSlots.length === 0

  const openFirstSlot = () => {
    const targetSlot = flowSpec.slots[0]
    if (targetSlot) {
      setActiveSlotPicker(targetSlot)
    } else {
      const refFlow = VIDEO_FLOW_MAP.get('reference')
      setFlow('reference')
      if (refFlow?.slots[0]) {
        setActiveSlotPicker(refFlow.slots[0])
      }
    }
  }

  return (
    <div data-testid='video-studio-stage' className='media-layout'>
      <MediaTaskFeed
        category='video'
        model={model}
        onReEdit={handleReEdit}
        onRegenerate={handleRegenerate}
      />

      <div className='composer-wrap'>
        <div className='composer-rail'>
          <button
            type='button'
            className='rail-button'
            aria-label={t('workspace.videoStudio.pickSlotAssetBtn')}
            title={t('workspace.videoStudio.pickSlotAssetBtn')}
            onClick={openFirstSlot}
          >
            <Layers size={15} aria-hidden='true' />
          </button>
          <button
            type='button'
            data-testid='video-open-camera-plaza-btn'
            className='rail-button'
            data-active={cameras.length > 0}
            aria-label={t('workspace.cameraPlaza.triggerBtn')}
            title={t('workspace.cameraPlaza.triggerBtn')}
            onClick={() => setCameraDialogOpen(true)}
          >
            <Camera size={15} aria-hidden='true' />
          </button>
          <button
            type='button'
            className='rail-button'
            aria-label={t('workspace.mediaTools.toolbarBtn')}
            title={t('workspace.mediaTools.toolbarBtn')}
            onClick={() => openMediaProcessor()}
          >
            <Wand2 size={15} aria-hidden='true' />
          </button>
        </div>

        <div className='composer'>
          {/* 12 VideoFlow Mode Selector Pills */}
          <div data-testid='video-flow-pills' className='ws-studio-subbar'>
            {VIDEO_FLOW_SPECS.map((spec) => (
              <button
                key={spec.id}
                type='button'
                data-testid={`video-flow-${spec.id}`}
                aria-pressed={flow === spec.id}
                className='ws-flow-pill'
                onClick={() => setFlow(spec.id)}
              >
                {t(spec.labelKey)}
              </button>
            ))}
            <HelpPopover
              ariaLabel={t('workspace.videoStudio.help.flowTitle')}
              title={t('workspace.videoStudio.help.flowTitle')}
            >
              <p>{t(flowSpec.descKey)}</p>
            </HelpPopover>
          </div>

          {/* Named Slots for Active VideoFlow */}
          {flowSpec.slots.length > 0 ? (
            <div className='material-slots'>
              {flowSpec.slots.map((slot) => {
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

          <div className='composer-top'>
            <button
              type='button'
              className='mobile-ref-card media-ref-video'
              aria-label={t('workspace.videoStudio.pickSlotAssetBtn')}
              title={t('workspace.videoStudio.pickSlotAssetBtn')}
              onClick={openFirstSlot}
            >
              <span className='mobile-ref-plus'>+</span>
              <span>{t('workspace.videoStudio.refCardShort')}</span>
              <span>{formatNumber(flattenedRefs.length, locale)}</span>
            </button>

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

              {/* Duration */}
              <div className='param-pill ws-param-capsule'>
                <span className='ws-param-label'>
                  {t('workspace.videoStudio.durationLabel')}
                </span>
                <select
                  data-testid='video-duration-select'
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className='ws-param-select'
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
                <HelpPopover
                  ariaLabel={t('workspace.videoStudio.help.durationTitle')}
                  title={t('workspace.videoStudio.help.durationTitle')}
                >
                  <p>{t('workspace.videoStudio.help.durationBody')}</p>
                </HelpPopover>
              </div>

              {/* Aspect Ratio */}
              <div className='param-pill ws-param-capsule'>
                <span className='ws-param-label'>
                  {t('workspace.imageStudio.ratioLabel')}
                </span>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value)}
                  className='ws-param-select'
                >
                  {['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'].map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <HelpPopover
                  ariaLabel={t('workspace.videoStudio.help.ratioTitle')}
                  title={t('workspace.videoStudio.help.ratioTitle')}
                >
                  <p>{t('workspace.videoStudio.help.ratioBody')}</p>
                </HelpPopover>
              </div>

              {/* Resolution */}
              <div className='param-pill ws-param-capsule'>
                <span className='ws-param-label'>
                  {t('workspace.imageStudio.resolutionLabel')}
                </span>
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  className='ws-param-select'
                >
                  {['720p', '1080p', '4K'].map((res) => (
                    <option key={res} value={res}>
                      {res}
                    </option>
                  ))}
                </select>
                <HelpPopover
                  ariaLabel={t('workspace.videoStudio.help.resolutionTitle')}
                  title={t('workspace.videoStudio.help.resolutionTitle')}
                >
                  <p>{t('workspace.videoStudio.help.resolutionBody')}</p>
                </HelpPopover>
              </div>

              {/* Count */}
              <div className='param-pill ws-param-capsule'>
                <span className='ws-param-label'>
                  {t('workspace.imageStudio.countLabel')}
                </span>
                <input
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
                  className='ws-param-number'
                />
              </div>

              {/* Selected Camera Pills */}
              {cameras.map((key) => {
                const preset = CAMERA_PRESET_MAP.get(key)
                const label = preset ? t(preset.labelKey) : key
                return (
                  <span key={key} className='param-pill' data-accent='true'>
                    <span>{label}</span>
                    <button
                      type='button'
                      aria-label={t('workspace.cameraPlaza.removePresetAria', {
                        name: label,
                      })}
                      onClick={() =>
                        setCameras((prev) => prev.filter((k) => k !== key))
                      }
                    >
                      <X size={10} aria-hidden='true' />
                    </button>
                  </span>
                )
              })}
            </div>

            <div className='composer-toolbar'>
              <button
                type='button'
                className='tool-pill'
                onClick={() => setCameraDialogOpen(true)}
              >
                <Camera size={13} aria-hidden='true' />{' '}
                {t('workspace.cameraPlaza.triggerBtn')}
                {cameras.length > 0
                  ? ` (${formatNumber(cameras.length, locale)})`
                  : ''}
              </button>
              <button
                type='button'
                className='tool-pill'
                onClick={() => openMediaProcessor()}
              >
                <Wand2 size={13} aria-hidden='true' />{' '}
                {t('workspace.mediaTools.toolbarBtn')}
              </button>

              <div className='media-composer-actions'>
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
            triggerLabel={`⚡ ${t('workspace.videoStudio.billingRuleBtn')}`}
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

      <CameraDialog
        open={cameraDialogOpen}
        onOpenChange={setCameraDialogOpen}
        selectedCameras={cameras}
        onConfirm={setCameras}
      />

      <TextAssetPickerDialog
        open={textPickerOpen}
        onOpenChange={setTextPickerOpen}
        onInsertText={(text) =>
          setPrompt((prev) => (prev ? `${prev}\n${text}` : text))
        }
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
