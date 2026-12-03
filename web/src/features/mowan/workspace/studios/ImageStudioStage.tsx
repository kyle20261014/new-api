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
  Brain,
  Clock,
  CornerDownLeft,
  Eraser,
  Film,
  FileImage,
  Globe,
  Grid2x2,
  Hash,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  Mic,
  Palette,
  Paperclip,
  QrCode,
  Ratio,
  SlidersHorizontal,
  Sparkles,
  Tag,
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

import {
  QrUploadDialog,
  ReferenceAssetPickerDialog,
  TextAssetPickerDialog,
  type WorkspaceAssetItem,
} from '../assets'
import { BillingRuleModal } from '../components/shared'
import { SmartRoutingPicker } from '../components/SmartRoutingControls'
import type { WorkspaceStageProps } from '../components/WorkspaceStage'
import { openMediaProcessor } from '../media-tools'
import type { WorkspaceModelItem } from '../types'
import { generateStudioImage } from './api'
import { FullscreenPromptDialog } from './FullscreenPromptDialog'
import { MediaTaskFeed } from './MediaTaskFeed'
import {
  buildOptimisticStudioTask,
  generateClientTaskId,
  useStudioOptimisticTasksStore,
} from './optimistic-tasks'
import { PromptExpertStudioDialog } from './PromptExpertStudioDialog'
import { formatCatalogQuote } from './studio-quote'
import {
  applyImageParamChange,
  DEFAULT_IMAGE_PARAMS,
  IMAGE_GIF_FRAME_OPTIONS,
  IMAGE_GIF_INTERVAL_MAX_MS,
  IMAGE_GIF_INTERVAL_MIN_MS,
  IMAGE_GIF_INTERVAL_PRESETS,
  IMAGE_MAX_COUNT,
  resolveImageCapabilities,
  validateCustomAspectRatio,
  validateImageCount,
  type ImageParamsState,
} from './studio-schemas'
import {
  StudioCountPill,
  StudioSelectPill,
  StudioTogglePill,
} from './StudioParamControls'
import { dispatchStudioTaskAction } from './task-feed-utils'
import type {
  ImageGeneratePayload,
  StudioRefAsset,
  StudioTaskItem,
} from './types'
import { useStudioVoiceInput } from './useStudioVoiceInput'

function normalizeRestoredImageMode(
  raw: unknown,
  outputFormat: string,
  supportsGif: boolean
): string {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
  if ((s === 'gif' || outputFormat === 'GIF') && supportsGif) return 'gif'
  if (s === 'edit' || s === 'image_to_image') return 'edit'
  return 'generate'
}

export function ImageStudioStage(props: WorkspaceStageProps) {
  if (!props.activeModel) return null
  return (
    <ImageStudioStageInner
      key={props.activeModel.model_name}
      {...props}
      model={props.activeModel}
    />
  )
}

function ImageStudioStageInner(
  props: WorkspaceStageProps & { model: WorkspaceModelItem }
) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const { model } = props

  const caps = useMemo(() => resolveImageCapabilities(model), [model])
  const chatModels = useMemo(
    () => (props.models ?? []).filter((m) => m.category === 'chat'),
    [props.models]
  )

  const [prompt, setPrompt] = useState('')
  const [params, setParams] = useState<ImageParamsState>(() => ({
    ...DEFAULT_IMAGE_PARAMS,
    resolution: caps.defaultResolution,
    version: caps.versions[0] ?? '',
    quality: caps.qualities[0] ?? 'standard',
    complexity: caps.complexities[0] ?? 'standard',
    mode: caps.modes[0] ?? 'generate',
    outputFormat: caps.outputFormats[0] ?? 'PNG',
  }))
  const [useCustomRatio, setUseCustomRatio] = useState(false)
  const [refs, setRefs] = useState<StudioRefAsset[]>([])

  const [refPickerOpen, setRefPickerOpen] = useState(false)
  const [qrUploadOpen, setQrUploadOpen] = useState(false)
  const [textPickerOpen, setTextPickerOpen] = useState(false)
  const [expertOpen, setExpertOpen] = useState(false)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)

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

  const updateParams = (patch: Partial<ImageParamsState>) => {
    setParams((prev) =>
      applyImageParamChange(prev, patch, caps.defaultResolution)
    )
  }

  const effectiveRatio = useMemo(() => {
    if (!useCustomRatio) return params.ratio
    const res = validateCustomAspectRatio(
      params.customRatioW,
      params.customRatioH
    )
    return res.ok ? res.ratio : ''
  }, [useCustomRatio, params.ratio, params.customRatioW, params.customRatioH])

  const customRatioValidation = useMemo(() => {
    if (!useCustomRatio) return null
    return validateCustomAspectRatio(params.customRatioW, params.customRatioH)
  }, [useCustomRatio, params.customRatioW, params.customRatioH])

  const appendImageAssets = (picked: WorkspaceAssetItem[]) => {
    setRefs((prev) => {
      const next = [...prev]
      for (const asset of picked) {
        if (next.length >= caps.referenceMax) break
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
  }

  const mountedRef = useRef(true)
  const submitTickGuardRef = useRef(false)
  const regenGuardRef = useRef<Record<string, number>>({})

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const submitImageOptimistically = (
    payload: ImageGeneratePayload,
    restoreSnapshot?: { prompt: string; refs: StudioRefAsset[] }
  ) => {
    const clientTaskId = payload.client_task_id || generateClientTaskId()
    const payloadWithId: ImageGeneratePayload = {
      ...payload,
      client_task_id: clientTaskId,
    }
    const localKey = `opt_${clientTaskId}`
    const targetModel = payloadWithId.model_name || model.model_name
    const lowerModel = targetModel.toLowerCase()
    const protocol =
      lowerModel.includes('midjourney') || lowerModel.startsWith('mj')
        ? 'midjourney'
        : 'openai_images'

    const optimisticTask = buildOptimisticStudioTask({
      localKey,
      category: 'image',
      modelName: targetModel,
      protocol,
      prompt: payloadWithId.prompt,
      params: {
        mode: payloadWithId.mode,
        count: payloadWithId.count,
        aspect_ratio:
          payloadWithId.aspect_ratio === 'custom' &&
          payloadWithId.custom_ratio_w &&
          payloadWithId.custom_ratio_h
            ? `${payloadWithId.custom_ratio_w}:${payloadWithId.custom_ratio_h}`
            : payloadWithId.aspect_ratio,
        resolution: payloadWithId.resolution,
        quality: payloadWithId.quality,
        complexity: payloadWithId.complexity,
        transparent: payloadWithId.transparent,
        output_format: payloadWithId.output_format,
        version: payloadWithId.version,
        web_search: payloadWithId.web_search,
        thinking: payloadWithId.thinking,
        mj_style: payloadWithId.mj_style,
        mj_quality: payloadWithId.mj_quality,
        mj_stylize: payloadWithId.mj_stylize,
        mj_chaos: payloadWithId.mj_chaos,
      },
      referenceAssets: payloadWithId.reference_assets ?? [],
    })

    const runRequest = () => {
      void generateStudioImage(payloadWithId)
        .then((serverTask) => {
          useStudioOptimisticTasksStore
            .getState()
            .reconcileSuccess(localKey, serverTask, queryClient)
          toast.success(t('workspace.imageStudio.submittedToast'))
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
            setPrompt(restoreSnapshot.prompt)
            setRefs(restoreSnapshot.refs)
          } else {
            dispatchStudioTaskAction({
              action: 'reedit',
              category: 'image',
              task: {
                ...optimisticTask,
                prompt: restoreSnapshot.prompt,
                reference_assets: restoreSnapshot.refs,
              },
            })
          }
          useStudioOptimisticTasksStore.getState().removeOptimistic(localKey)
        }
      : undefined

    useStudioOptimisticTasksStore.getState().addOptimistic({
      localKey,
      clientTaskId,
      category: 'image',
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
    if (!trimmedPrompt) return
    const countCheck = validateImageCount(params.count)
    if (!countCheck.ok) {
      handleServerError(new Error(t(countCheck.errorKey)))
      return
    }
    if (useCustomRatio) {
      const ratioCheck = validateCustomAspectRatio(
        params.customRatioW,
        params.customRatioH
      )
      if (!ratioCheck.ok) {
        handleServerError(new Error(t(ratioCheck.errorKey)))
        return
      }
    }
    submitTickGuardRef.current = true
    queueMicrotask(() => {
      submitTickGuardRef.current = false
    })

    const currentRefs = [...refs]
    const isGif = caps.supportsGif && params.mode === 'gif'
    const payload: ImageGeneratePayload = {
      model_name: model.model_name,
      prompt: trimmedPrompt,
      count: params.count,
      aspect_ratio: useCustomRatio ? 'custom' : effectiveRatio || params.ratio,
      custom_ratio_w: useCustomRatio ? Number(params.customRatioW) : undefined,
      custom_ratio_h: useCustomRatio ? Number(params.customRatioH) : undefined,
      resolution: params.resolution,
      quality: caps.supportsQuality ? params.quality : undefined,
      complexity: caps.supportsComplexity ? params.complexity : undefined,
      transparent: caps.supportsTransparent ? params.transparent : false,
      output_format: params.outputFormat,
      mode: caps.supportsMode ? params.mode : 'generate',
      gif_frames: isGif ? params.gifFrames : undefined,
      gif_interval_ms: isGif ? params.gifIntervalMs : undefined,
      version: params.version || undefined,
      web_search: caps.supportsWebSearch ? params.webSearch : false,
      thinking: caps.supportsThinking ? params.thinking : undefined,
      mj_style: caps.isMidjourney ? params.mjStyle : undefined,
      mj_quality: caps.isMidjourney ? params.mjQuality : undefined,
      mj_stylize: caps.isMidjourney ? params.mjStylize : undefined,
      mj_chaos: caps.isMidjourney ? params.mjChaos : undefined,
      reference_assets: currentRefs,
    }

    // Match reference site Composer.tsx: clear prompt & reference materials at 0ms while keeping parameters.
    setPrompt('')
    setRefs([])
    submitImageOptimistically(payload, {
      prompt: trimmedPrompt,
      refs: currentRefs,
    })
  }

  const buildImagePayloadFromTask = (
    task: StudioTaskItem
  ): ImageGeneratePayload => {
    const p = task.params ?? {}
    const targetModel = task.model_name || model.model_name
    const isMj =
      targetModel.toLowerCase().includes('midjourney') ||
      targetModel.toLowerCase().startsWith('mj')
    const rawFormat = String(p.output_format || 'PNG').toUpperCase()
    const rawModeStr = String(p.mode ?? '')
      .trim()
      .toLowerCase()
    let restoredMode: 'generate' | 'edit' | 'gif' = 'generate'
    if (rawModeStr === 'gif' || rawFormat === 'GIF') {
      restoredMode = 'gif'
    } else if (rawModeStr === 'edit' || rawModeStr === 'image_to_image') {
      restoredMode = 'edit'
    }
    const ratio = String(p.aspect_ratio || p.ratio || '1:1')
    const isPresetRatio = caps.ratios.includes(ratio)
    const isCustom = !isPresetRatio && ratio.includes(':')
    const [cw = '', ch = ''] = isCustom ? ratio.split(':') : ['', '']
    return {
      model_name: targetModel,
      prompt: (task.prompt ?? '').trim(),
      count: Math.max(
        1,
        Math.min(IMAGE_MAX_COUNT, Math.trunc(Number(p.count)) || 1)
      ),
      aspect_ratio: isCustom ? 'custom' : ratio,
      custom_ratio_w: isCustom ? Number(cw) : undefined,
      custom_ratio_h: isCustom ? Number(ch) : undefined,
      resolution: String(p.resolution || caps.defaultResolution),
      quality: String(p.quality || 'standard'),
      complexity: String(p.complexity || 'standard'),
      transparent: Boolean(p.transparent),
      output_format: rawFormat,
      mode: restoredMode,
      gif_frames:
        restoredMode === 'gif' ? Number(p.gif_frames) || 9 : undefined,
      gif_interval_ms:
        restoredMode === 'gif' ? Number(p.gif_interval_ms) || 200 : undefined,
      version: p.version ? String(p.version) : undefined,
      web_search: Boolean(p.web_search),
      thinking: p.thinking ? String(p.thinking) : undefined,
      mj_style: isMj ? String(p.mj_style || 'default') : undefined,
      mj_quality: isMj ? String(p.mj_quality || '1') : undefined,
      mj_stylize: isMj
        ? Math.max(0, Math.min(1000, Number(p.mj_stylize ?? 100)))
        : undefined,
      mj_chaos: isMj
        ? Math.max(0, Math.min(100, Number(p.mj_chaos ?? 0)))
        : undefined,
      reference_assets: task.reference_assets ?? [],
    }
  }

  const handleReEdit = (task: StudioTaskItem) => {
    if (task.model_name && task.model_name !== model.model_name) {
      props.onSelectModel?.(task.model_name)
    }
    setPrompt(task.prompt ?? '')
    setRefs(task.reference_assets ?? [])
    const p = task.params ?? {}
    const ratio = String(p.aspect_ratio || p.ratio || '1:1')
    const isPresetRatio = caps.ratios.includes(ratio)
    setUseCustomRatio(!isPresetRatio && ratio.includes(':'))
    const [cw = '', ch = ''] =
      !isPresetRatio && ratio.includes(':') ? ratio.split(':') : ['', '']
    const rawFormat = String(p.output_format || 'PNG').toUpperCase()
    const restoredMode = normalizeRestoredImageMode(
      p.mode,
      rawFormat,
      caps.supportsGif
    )
    setParams((prev) =>
      applyImageParamChange(
        prev,
        {
          count: Number(p.count) || 1,
          ratio: isPresetRatio ? ratio : prev.ratio,
          customRatioW: cw,
          customRatioH: ch,
          resolution: String(p.resolution || caps.defaultResolution),
          quality: String(p.quality || 'standard'),
          complexity: String(p.complexity || 'standard'),
          transparent: Boolean(p.transparent),
          outputFormat: rawFormat,
          mode: restoredMode,
          gifFrames: Number(p.gif_frames) || prev.gifFrames,
          gifIntervalMs: Number(p.gif_interval_ms) || prev.gifIntervalMs,
          version: String(p.version || prev.version),
          webSearch: Boolean(p.web_search),
          thinking: String(p.thinking || 'off'),
          mjStyle: String(p.mj_style || prev.mjStyle),
          mjQuality: String(p.mj_quality || prev.mjQuality),
          mjStylize:
            p.mj_stylize !== undefined ? Number(p.mj_stylize) : prev.mjStylize,
          mjChaos: p.mj_chaos !== undefined ? Number(p.mj_chaos) : prev.mjChaos,
        },
        caps.defaultResolution
      )
    )
    toast.info(t('workspace.tasks.reEditAppliedToast'))
  }

  const handleRegenerate = (task: StudioTaskItem) => {
    const now = Date.now()
    if (now - (regenGuardRef.current[task.id] ?? 0) < 600) return
    regenGuardRef.current[task.id] = now
    const payload = buildImagePayloadFromTask(task)
    handleReEdit(task)
    submitImageOptimistically(payload)
  }

  const handleOpenImageEdit = () => {
    const firstRef = refs[0]
    openMediaProcessor({
      sourceOrigin: firstRef ? 'asset' : 'upload',
      mediaType: 'image',
      mediaUrl: firstRef?.url,
      assetId: firstRef?.asset_id,
      fileName: firstRef?.name,
      mimeType: firstRef?.mime_type,
      operation: 'crop',
    })
  }

  const formatLocked = params.transparent || params.mode === 'gif'
  const canSubmit =
    Boolean(prompt.trim()) &&
    !(customRatioValidation && !customRatioValidation.ok)

  // W-37: Image studio price capsule omits "预计" prefix and shows direct amount via formatCatalogQuote
  const formattedQuote = formatCatalogQuote(model.quote, {
    multiplier: params.count,
    locale,
  })
  const costBadgeLabel = formattedQuote
    ? `⚡ ${formattedQuote}`
    : `⚡ ${t('workspace.imageStudio.billingRuleBtn')}`

  const ratioOptions = useMemo(
    () => [
      ...caps.ratios.map((r) => ({
        value: r,
        label: r === 'adaptive' ? t('workspace.imageStudio.adaptive') : r,
      })),
      {
        value: '__custom__',
        label: t('workspace.imageStudio.customRatioOption'),
      },
    ],
    [caps.ratios, t]
  )

  const resolutionOptions = useMemo(
    () =>
      caps.resolutions.map((res) => ({
        value: res,
        label: res === 'adaptive' ? t('workspace.imageStudio.adaptive') : res,
      })),
    [caps.resolutions, t]
  )

  const formatOptions = useMemo(
    () => caps.outputFormats.map((fmt) => ({ value: fmt, label: fmt })),
    [caps.outputFormats]
  )

  const qualityOptions = useMemo(
    () =>
      caps.qualities.map((q) => ({
        value: q,
        label: t(`workspace.imageStudio.qualities.${q}`, { defaultValue: q }),
      })),
    [caps.qualities, t]
  )

  const complexityOptions = useMemo(
    () =>
      caps.complexities.map((c) => ({
        value: c,
        label: t(`workspace.imageStudio.complexities.${c}`, {
          defaultValue: c,
        }),
      })),
    [caps.complexities, t]
  )

  const modeOptions = useMemo(
    () =>
      caps.modes.map((m) => ({
        value: m,
        label: t(`workspace.imageStudio.modes.${m}`, { defaultValue: m }),
      })),
    [caps.modes, t]
  )

  return (
    <div data-testid='image-studio-stage' className='media-layout'>
      <MediaTaskFeed
        category='image'
        model={model}
        models={props.models}
        onReEdit={handleReEdit}
        onRegenerate={handleRegenerate}
      />

      <div className='composer-wrap'>
        <div className='composer-rail'>
          {caps.referenceMax > 0 ? (
            <button
              type='button'
              className='rail-button'
              data-tool='assets'
              disabled={refs.length >= caps.referenceMax}
              aria-label={t('workspace.imageStudio.pickRefBtn')}
              title={t('workspace.imageStudio.pickRefBtn')}
              onClick={() => setRefPickerOpen(true)}
            >
              <Layers size={15} aria-hidden='true' />
            </button>
          ) : null}
          {caps.referenceMax > 0 ? (
            <button
              type='button'
              className='rail-button'
              data-tool='qr-upload'
              data-testid='image-qr-upload-btn'
              disabled={refs.length >= caps.referenceMax}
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
          ) : null}
          <button
            type='button'
            className='rail-button'
            data-tool='image-edit'
            data-testid='image-edit-rail-btn'
            aria-label={t('workspace.imageStudio.imageEditBtn', {
              defaultValue: 'Image Edit',
            })}
            title={t('workspace.imageStudio.imageEditBtn', {
              defaultValue: 'Image Edit',
            })}
            onClick={handleOpenImageEdit}
          >
            <ImageIcon size={15} aria-hidden='true' />
          </button>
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
          {/* Reference thumbnails strip when images attached */}
          {refs.length > 0 ? (
            <div className='ws-ref-strip'>
              {refs.map((ref, idx) => (
                <div
                  key={`${ref.asset_id || ref.url || idx}`}
                  className='ws-ref-thumb'
                >
                  {ref.url ? (
                    <img src={ref.url} alt={ref.name || `ref-${idx + 1}`} />
                  ) : null}
                  <button
                    type='button'
                    className='ws-ref-remove'
                    aria-label={t('workspace.imageStudio.removeRefAria')}
                    onClick={() =>
                      setRefs((prev) => prev.filter((_, i) => i !== idx))
                    }
                  >
                    <X size={10} aria-hidden='true' />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          <div
            className='composer-top composer-input-shell'
            data-recording={voice.recording ? 'true' : undefined}
            {...voice.shellProps}
          >
            {/* W-11: Mobile horizontal reference material strip */}
            {caps.referenceMax > 0 ? (
              <div className='mobile-material-flow'>
                <button
                  type='button'
                  className='mobile-ref-card'
                  disabled={refs.length >= caps.referenceMax}
                  aria-label={t('workspace.imageStudio.pickRefBtn')}
                  title={t('workspace.imageStudio.pickRefBtn')}
                  onClick={() => setRefPickerOpen(true)}
                >
                  <span className='mobile-ref-plus'>+</span>
                  <span>{t('workspace.imageStudio.refCardShort')}</span>
                  <span>
                    {formatNumber(refs.length, locale)}/
                    {formatNumber(caps.referenceMax, locale)}
                  </span>
                </button>
              </div>
            ) : null}

            <textarea
              data-testid='image-prompt-textarea'
              className='composer-input'
              value={prompt}
              onChange={(e) => {
                submitTickGuardRef.current = false
                setPrompt(e.target.value)
              }}
              placeholder={t('workspace.imageStudio.promptPlaceholder')}
              aria-label={t('workspace.imageStudio.promptPlaceholder')}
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

          {useCustomRatio &&
          customRatioValidation &&
          !customRatioValidation.ok ? (
            <div
              data-testid='image-custom-ratio-error'
              className='composer-hint'
              data-warn='true'
            >
              {t(customRatioValidation.errorKey)}
            </div>
          ) : null}

          <div className='composer-bottom'>
            <div className='param-row'>
              <SmartRoutingPicker model={model} />

              {/* Count (Golden .param-pill-count) */}
              <StudioCountPill
                label={t('workspace.imageStudio.countLabel')}
                value={params.count}
                max={IMAGE_MAX_COUNT}
                presets={[1, 2, 4, 8]}
                icon={<Hash size={12} />}
                inputTestId='image-count-input'
                onChange={(count) => updateParams({ count })}
                helpTitle={t('workspace.imageStudio.help.countTitle')}
                helpBody={<p>{t('workspace.imageStudio.help.countBody')}</p>}
              />

              {/* Aspect Ratio + Custom Ratio (uses caps.defaultResolution, NOT hardcoded 1K) */}
              <StudioSelectPill
                paramKey='ratio'
                label={t('workspace.imageStudio.ratioLabel')}
                value={useCustomRatio ? '__custom__' : params.ratio}
                options={ratioOptions}
                icon={<Ratio size={12} />}
                selectTestId='image-ratio-select'
                helpTitle={t('workspace.imageStudio.help.ratioTitle')}
                helpBody={<p>{t('workspace.imageStudio.help.ratioBody')}</p>}
                onChange={(nextVal) => {
                  if (nextVal === '__custom__') {
                    setUseCustomRatio(true)
                    if (params.resolution === 'adaptive') {
                      updateParams({ resolution: caps.defaultResolution })
                    }
                  } else {
                    setUseCustomRatio(false)
                    updateParams({ ratio: nextVal })
                  }
                }}
                footerContent={
                  useCustomRatio
                    ? (close) => (
                        <div className='simple-custom'>
                          <input
                            type='number'
                            data-testid='image-custom-ratio-w'
                            min={1}
                            placeholder='W'
                            value={params.customRatioW}
                            onChange={(e) =>
                              updateParams({ customRatioW: e.target.value })
                            }
                            className='param-number'
                          />
                          <span>:</span>
                          <input
                            type='number'
                            data-testid='image-custom-ratio-h'
                            min={1}
                            placeholder='H'
                            value={params.customRatioH}
                            onChange={(e) =>
                              updateParams({ customRatioH: e.target.value })
                            }
                            className='param-number'
                          />
                          <button
                            type='button'
                            className='simple-confirm'
                            onClick={close}
                          >
                            {t('workspace.common.confirm', {
                              defaultValue: 'Confirm',
                            })}
                          </button>
                        </div>
                      )
                    : undefined
                }
              />

              {/* Inline quick W:H inputs when custom ratio is active so editing works immediately */}
              {useCustomRatio ? (
                <div className='param-pill inline-flex items-center gap-1'>
                  <input
                    type='number'
                    min={1}
                    placeholder='W'
                    aria-label='W'
                    value={params.customRatioW}
                    onChange={(e) =>
                      updateParams({ customRatioW: e.target.value })
                    }
                    className='ws-param-number w-10'
                  />
                  <span>:</span>
                  <input
                    type='number'
                    min={1}
                    placeholder='H'
                    aria-label='H'
                    value={params.customRatioH}
                    onChange={(e) =>
                      updateParams({ customRatioH: e.target.value })
                    }
                    className='ws-param-number w-10'
                  />
                </div>
              ) : null}

              {/* Resolution */}
              <StudioSelectPill
                paramKey='resolution'
                label={t('workspace.imageStudio.resolutionLabel')}
                value={params.resolution}
                options={resolutionOptions}
                icon={<Grid2x2 size={12} />}
                selectTestId='image-resolution-select'
                helpTitle={t('workspace.imageStudio.help.resolutionTitle')}
                helpBody={
                  <p>{t('workspace.imageStudio.help.resolutionBody')}</p>
                }
                onChange={(res) => {
                  if (res === 'adaptive') {
                    setUseCustomRatio(false)
                  }
                  updateParams({ resolution: res })
                }}
              />

              {/* Output Format */}
              <StudioSelectPill
                paramKey='format'
                label={t('workspace.imageStudio.formatLabel')}
                value={params.outputFormat}
                options={formatOptions}
                icon={<FileImage size={12} />}
                disabled={formatLocked}
                selectTestId='image-format-select'
                helpTitle={t('workspace.imageStudio.help.formatTitle')}
                helpBody={<p>{t('workspace.imageStudio.help.formatBody')}</p>}
                onChange={(outputFormat) => updateParams({ outputFormat })}
              />

              {/* Transparent */}
              {caps.supportsTransparent ? (
                <StudioTogglePill
                  label={t('workspace.imageStudio.transparentLabel')}
                  checked={params.transparent}
                  icon={<Sparkles size={12} />}
                  testId='image-transparent-toggle'
                  helpTitle={t('workspace.imageStudio.help.transparentTitle')}
                  helpBody={
                    <p>{t('workspace.imageStudio.help.transparentBody')}</p>
                  }
                  onChange={(transparent) => updateParams({ transparent })}
                />
              ) : null}

              {/* Quality (gated by caps.supportsQuality) */}
              {caps.supportsQuality ? (
                <StudioSelectPill
                  paramKey='quality'
                  label={t('workspace.imageStudio.qualityLabel')}
                  value={params.quality}
                  options={qualityOptions}
                  icon={<Sparkles size={12} />}
                  selectTestId='image-quality-select'
                  helpTitle={t('workspace.imageStudio.help.qualityTitle')}
                  helpBody={
                    <p>{t('workspace.imageStudio.help.qualityBody')}</p>
                  }
                  onChange={(quality) => updateParams({ quality })}
                />
              ) : null}

              {/* Complexity (gated by caps.supportsComplexity) */}
              {caps.supportsComplexity ? (
                <StudioSelectPill
                  paramKey='complexity'
                  label={t('workspace.imageStudio.complexityLabel')}
                  value={params.complexity}
                  options={complexityOptions}
                  icon={<SlidersHorizontal size={12} />}
                  selectTestId='image-complexity-select'
                  helpTitle={t('workspace.imageStudio.help.complexityTitle')}
                  helpBody={
                    <p>{t('workspace.imageStudio.help.complexityBody')}</p>
                  }
                  onChange={(complexity) => updateParams({ complexity })}
                />
              ) : null}

              {/* Mode (gated by caps.supportsMode; GIF hidden when caps.supportsGif === false) */}
              {caps.supportsMode ? (
                <StudioSelectPill
                  paramKey='mode'
                  label={t('workspace.imageStudio.modeLabel')}
                  value={params.mode}
                  options={modeOptions}
                  icon={<Palette size={12} />}
                  selectTestId='image-mode-select'
                  helpTitle={t('workspace.imageStudio.help.modeTitle')}
                  helpBody={<p>{t('workspace.imageStudio.help.modeBody')}</p>}
                  onChange={(mode) => updateParams({ mode })}
                />
              ) : null}

              {/* W-39: Conditional GIF Frames (4/6/9/12/16) & Frame Interval (100~1000ms) */}
              {caps.supportsGif && params.mode === 'gif' ? (
                <>
                  <StudioSelectPill
                    paramKey='gif_frames'
                    label={t('workspace.imageStudio.gifFramesLabel', {
                      defaultValue: 'GIF Frames',
                    })}
                    value={String(params.gifFrames)}
                    options={IMAGE_GIF_FRAME_OPTIONS.map((f) => ({
                      value: String(f),
                      label: `${f}`,
                    }))}
                    icon={<Film size={12} />}
                    selectTestId='image-gif-frames-select'
                    onChange={(v) =>
                      updateParams({ gifFrames: Number(v) || 9 })
                    }
                  />
                  <StudioSelectPill
                    paramKey='gif_interval_ms'
                    label={t('workspace.imageStudio.gifIntervalLabel', {
                      defaultValue: 'Frame Interval',
                    })}
                    value={String(params.gifIntervalMs)}
                    options={IMAGE_GIF_INTERVAL_PRESETS.map((ms) => ({
                      value: String(ms),
                      label: `${ms}ms`,
                    }))}
                    icon={<Clock size={12} />}
                    selectTestId='image-gif-interval-select'
                    onChange={(v) => {
                      const n = Number(v)
                      if (Number.isFinite(n)) {
                        updateParams({
                          gifIntervalMs: Math.max(
                            IMAGE_GIF_INTERVAL_MIN_MS,
                            Math.min(IMAGE_GIF_INTERVAL_MAX_MS, Math.trunc(n))
                          ),
                        })
                      }
                    }}
                  />
                </>
              ) : null}

              {/* Version */}
              {caps.versions.length > 0 ? (
                <StudioSelectPill
                  paramKey='version'
                  label={t('workspace.imageStudio.versionLabel')}
                  value={params.version}
                  options={caps.versions.map((v) => ({ value: v, label: v }))}
                  icon={<Tag size={12} />}
                  selectTestId='image-version-select'
                  helpTitle={t('workspace.imageStudio.help.versionTitle')}
                  helpBody={
                    <p>{t('workspace.imageStudio.help.versionBody')}</p>
                  }
                  onChange={(version) => updateParams({ version })}
                />
              ) : null}

              {/* Midjourney Capsules */}
              {caps.isMidjourney ? (
                <>
                  <StudioSelectPill
                    paramKey='mj_style'
                    label={t('workspace.imageStudio.mjStyleLabel')}
                    value={params.mjStyle}
                    options={[
                      {
                        value: 'default',
                        label: t('workspace.imageStudio.mjStyles.default'),
                      },
                      {
                        value: 'raw',
                        label: t('workspace.imageStudio.mjStyles.raw'),
                      },
                    ]}
                    icon={<Palette size={12} />}
                    selectTestId='image-mj-style-select'
                    helpTitle={t('workspace.imageStudio.help.mjStyleTitle')}
                    helpBody={
                      <p>{t('workspace.imageStudio.help.mjStyleBody')}</p>
                    }
                    onChange={(mjStyle) => updateParams({ mjStyle })}
                  />

                  <StudioSelectPill
                    paramKey='mj_quality'
                    label={t('workspace.imageStudio.mjQualityLabel')}
                    value={params.mjQuality}
                    options={[
                      { value: '0.5', label: '0.5x' },
                      { value: '1', label: '1x' },
                      { value: '2', label: '2x' },
                    ]}
                    icon={<Sparkles size={12} />}
                    selectTestId='image-mj-quality-select'
                    helpTitle={t('workspace.imageStudio.help.mjQualityTitle')}
                    helpBody={
                      <p>{t('workspace.imageStudio.help.mjQualityBody')}</p>
                    }
                    onChange={(mjQuality) => updateParams({ mjQuality })}
                  />

                  <label className='param-pill'>
                    <span className='ws-param-label'>
                      {t('workspace.imageStudio.mjStylizeLabel')}
                    </span>
                    <input
                      type='number'
                      data-testid='image-mj-stylize-input'
                      min={0}
                      max={1000}
                      value={params.mjStylize}
                      onChange={(e) => {
                        const n = Number(e.target.value)
                        updateParams({
                          mjStylize: Number.isFinite(n)
                            ? Math.max(0, Math.min(1000, Math.trunc(n)))
                            : 100,
                        })
                      }}
                      className='ws-param-number'
                    />
                  </label>

                  <label className='param-pill'>
                    <span className='ws-param-label'>
                      {t('workspace.imageStudio.mjChaosLabel')}
                    </span>
                    <input
                      type='number'
                      data-testid='image-mj-chaos-input'
                      min={0}
                      max={100}
                      value={params.mjChaos}
                      onChange={(e) => {
                        const n = Number(e.target.value)
                        updateParams({
                          mjChaos: Number.isFinite(n)
                            ? Math.max(0, Math.min(100, Math.trunc(n)))
                            : 0,
                        })
                      }}
                      className='ws-param-number'
                    />
                  </label>
                </>
              ) : null}

              {/* Web Search */}
              {caps.supportsWebSearch ? (
                <StudioTogglePill
                  label={t('workspace.imageStudio.webSearchLabel')}
                  checked={params.webSearch}
                  icon={<Globe size={12} />}
                  testId='image-web-search-toggle'
                  helpTitle={t('workspace.imageStudio.help.webSearchTitle')}
                  helpBody={
                    <p>{t('workspace.imageStudio.help.webSearchBody')}</p>
                  }
                  onChange={(webSearch) => updateParams({ webSearch })}
                />
              ) : null}

              {/* Thinking */}
              {caps.supportsThinking ? (
                <StudioSelectPill
                  paramKey='thinking'
                  label={t('workspace.imageStudio.thinkingLabel')}
                  value={params.thinking}
                  options={[
                    {
                      value: 'off',
                      label: t('workspace.imageStudio.thinkingModes.off'),
                    },
                    {
                      value: 'auto',
                      label: t('workspace.imageStudio.thinkingModes.auto'),
                    },
                    {
                      value: 'high',
                      label: t('workspace.imageStudio.thinkingModes.high'),
                    },
                  ]}
                  icon={<Brain size={12} />}
                  selectTestId='image-thinking-select'
                  helpTitle={t('workspace.imageStudio.help.thinkingTitle')}
                  helpBody={
                    <p>{t('workspace.imageStudio.help.thinkingBody')}</p>
                  }
                  onChange={(thinking) => updateParams({ thinking })}
                />
              ) : null}
            </div>

            <div className='composer-toolbar'>
              {caps.referenceMax > 0 ? (
                <button
                  type='button'
                  className='tool-pill ws-media-tool-pill'
                  data-tool='assets'
                  disabled={refs.length >= caps.referenceMax}
                  onClick={() => setRefPickerOpen(true)}
                >
                  <Paperclip size={13} aria-hidden='true' />{' '}
                  {t('workspace.imageStudio.pickRefBtn')}
                </button>
              ) : null}
              {caps.referenceMax > 0 ? (
                <button
                  type='button'
                  className='tool-pill ws-media-tool-pill'
                  data-tool='qr-upload'
                  disabled={refs.length >= caps.referenceMax}
                  onClick={() => setQrUploadOpen(true)}
                >
                  <QrCode size={13} aria-hidden='true' />{' '}
                  {t('workspace.studios.qrUploadBtn', {
                    defaultValue: 'Phone QR Upload',
                  })}
                </button>
              ) : null}
              <button
                type='button'
                className='tool-pill ws-media-tool-pill'
                data-tool='media-tools'
                onClick={handleOpenImageEdit}
              >
                <Wand2 size={13} aria-hidden='true' />{' '}
                {t('workspace.mediaTools.toolbarBtn')}
              </button>

              <div className='media-composer-actions'>
                <button
                  type='button'
                  data-testid='image-voice-input-btn'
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
                data-testid='image-generate-submit-btn'
                className='composer-send'
                disabled={!canSubmit}
                aria-label={t('workspace.imageStudio.generateBtn')}
                title={t('workspace.imageStudio.generateBtn')}
                onClick={handleSubmitCurrent}
              >
                <ArrowUp size={16} aria-hidden='true' />
              </button>
            </div>
          </div>

          <BillingRuleModal
            triggerClassName='estimated-cost'
            triggerLabel={costBadgeLabel}
            title={t('workspace.imageStudio.billingModalTitle')}
            description={t('workspace.imageStudio.billingModalDesc')}
          >
            <div className='text-muted-foreground space-y-2 text-xs leading-relaxed'>
              <p>{t('workspace.imageStudio.billingModalBody')}</p>
              <p>
                {t('workspace.imageStudio.billingCountSummary', {
                  count: formatNumber(params.count, locale),
                  resolution:
                    params.resolution === 'adaptive'
                      ? t('workspace.imageStudio.adaptive')
                      : params.resolution,
                })}
              </p>
            </div>
          </BillingRuleModal>

          <button
            type='button'
            data-testid='image-open-prompt-expert-btn'
            className='composer-ai media-prompt-ai'
            aria-label={t('workspace.promptExpert.openBtn')}
            title={t('workspace.promptExpert.openBtn')}
            onClick={() => setExpertOpen(true)}
          >
            AI
          </button>
        </div>
      </div>

      <ReferenceAssetPickerDialog
        open={refPickerOpen}
        onOpenChange={setRefPickerOpen}
        allowedKinds={['image']}
        maxSelect={Math.max(1, caps.referenceMax - refs.length)}
        onConfirm={appendImageAssets}
      />

      <QrUploadDialog
        open={qrUploadOpen}
        onOpenChange={setQrUploadOpen}
        allowedKinds={['image']}
        maxCount={Math.max(1, caps.referenceMax - refs.length)}
        onUploaded={(assets) => {
          appendImageAssets(assets)
          toast.success(
            t('workspace.studios.qrUploadedFilledToast', {
              count: formatNumber(assets.length, locale),
              defaultValue: 'Added {{count}} file(s) from phone upload',
            })
          )
        }}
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
        kind='image'
        chatModels={chatModels}
        initialIdea={prompt}
        initialRefs={refs}
        maxRefImages={caps.referenceMax > 0 ? caps.referenceMax : 16}
        routingStrategy={props.prefs.routing_strategy}
        onApplyPrompt={(nextPrompt, _cameras, syncedRefs) => {
          setPrompt(nextPrompt)
          if (syncedRefs) {
            setRefs(syncedRefs.slice(0, caps.referenceMax))
          }
        }}
      />

      <FullscreenPromptDialog
        open={fullscreenOpen}
        onOpenChange={setFullscreenOpen}
        value={prompt}
        placeholder={t('workspace.imageStudio.promptPlaceholder')}
        onApply={setPrompt}
      />
    </div>
  )
}
