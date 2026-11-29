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
  CornerDownLeft,
  Eraser,
  HelpCircle,
  Layers,
  Maximize2,
  Paperclip,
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
import { generateStudioImage } from './api'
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
  applyImageParamChange,
  DEFAULT_IMAGE_PARAMS,
  IMAGE_MAX_COUNT,
  resolveImageCapabilities,
  validateCustomAspectRatio,
  validateImageCount,
  type ImageParamsState,
} from './studio-schemas'
import type {
  ImageGeneratePayload,
  StudioRefAsset,
  StudioTaskItem,
} from './types'

function normalizeRestoredImageMode(
  raw: unknown,
  outputFormat: string
): string {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
  if (s === 'gif' || outputFormat === 'GIF') return 'gif'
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
  }))
  const [useCustomRatio, setUseCustomRatio] = useState(false)
  const [refs, setRefs] = useState<StudioRefAsset[]>([])

  const [refPickerOpen, setRefPickerOpen] = useState(false)
  const [textPickerOpen, setTextPickerOpen] = useState(false)
  const [expertOpen, setExpertOpen] = useState(false)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)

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

  const unitEstimate = model.quote?.estimated_total ?? 0
  const totalEstimate = unitEstimate > 0 ? unitEstimate * params.count : 0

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
    const payload: ImageGeneratePayload = {
      model_name: model.model_name,
      prompt: trimmedPrompt,
      count: params.count,
      aspect_ratio: useCustomRatio ? 'custom' : effectiveRatio || params.ratio,
      custom_ratio_w: useCustomRatio ? Number(params.customRatioW) : undefined,
      custom_ratio_h: useCustomRatio ? Number(params.customRatioH) : undefined,
      resolution: params.resolution,
      quality: params.quality,
      complexity: params.complexity,
      transparent: params.transparent,
      output_format: params.outputFormat,
      mode: params.mode,
      version: params.version || undefined,
      web_search: params.webSearch,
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
    const restoredMode = normalizeRestoredImageMode(p.mode, rawFormat)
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
      resolution: String(p.resolution || '1K'),
      quality: String(p.quality || 'standard'),
      complexity: String(p.complexity || 'standard'),
      transparent: Boolean(p.transparent),
      output_format: rawFormat,
      mode: restoredMode,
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
    const restoredMode = normalizeRestoredImageMode(p.mode, rawFormat)
    setParams((prev) =>
      applyImageParamChange(prev, {
        count: Number(p.count) || 1,
        ratio: isPresetRatio ? ratio : prev.ratio,
        customRatioW: cw,
        customRatioH: ch,
        resolution: String(p.resolution || '1K'),
        quality: String(p.quality || 'standard'),
        complexity: String(p.complexity || 'standard'),
        transparent: Boolean(p.transparent),
        outputFormat: rawFormat,
        mode: restoredMode,
        version: String(p.version || prev.version),
        webSearch: Boolean(p.web_search),
        thinking: String(p.thinking || 'off'),
        mjStyle: String(p.mj_style || prev.mjStyle),
        mjQuality: String(p.mj_quality || prev.mjQuality),
        mjStylize:
          p.mj_stylize !== undefined ? Number(p.mj_stylize) : prev.mjStylize,
        mjChaos: p.mj_chaos !== undefined ? Number(p.mj_chaos) : prev.mjChaos,
      })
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

  const formatLocked = params.transparent || params.mode === 'gif'
  const canSubmit =
    Boolean(prompt.trim()) &&
    !(customRatioValidation && !customRatioValidation.ok)

  const costBadgeLabel =
    totalEstimate > 0
      ? `⚡ ${t('workspace.imageStudio.estimatedCostPill', {
          amount: formatNumber(totalEstimate, locale),
          currency: model.quote.currency || 'USD',
        })}`
      : `⚡ ${t('workspace.imageStudio.billingRuleBtn')}`

  return (
    <div data-testid='image-studio-stage' className='media-layout'>
      <MediaTaskFeed
        category='image'
        model={model}
        onReEdit={handleReEdit}
        onRegenerate={handleRegenerate}
      />

      <div className='composer-wrap'>
        <div className='composer-rail'>
          {caps.referenceMax > 0 ? (
            <button
              type='button'
              className='rail-button'
              disabled={refs.length >= caps.referenceMax}
              aria-label={t('workspace.imageStudio.pickRefBtn')}
              title={t('workspace.imageStudio.pickRefBtn')}
              onClick={() => setRefPickerOpen(true)}
            >
              <Layers size={15} aria-hidden='true' />
            </button>
          ) : null}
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

          <div className='composer-top'>
            {caps.referenceMax > 0 ? (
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

              {/* Count */}
              <div className='param-pill ws-param-capsule'>
                <span className='ws-param-label'>
                  {t('workspace.imageStudio.countLabel')}
                </span>
                <input
                  type='number'
                  data-testid='image-count-input'
                  min={1}
                  max={IMAGE_MAX_COUNT}
                  value={params.count}
                  onChange={(e) => {
                    const n = Number(e.target.value)
                    updateParams({
                      count: Number.isFinite(n)
                        ? Math.max(1, Math.min(IMAGE_MAX_COUNT, Math.trunc(n)))
                        : 1,
                    })
                  }}
                  className='ws-param-number'
                />
                <HelpPopover
                  ariaLabel={t('workspace.imageStudio.help.countTitle')}
                  title={t('workspace.imageStudio.help.countTitle')}
                >
                  <p>{t('workspace.imageStudio.help.countBody')}</p>
                </HelpPopover>
              </div>

              {/* Aspect Ratio + Custom Ratio */}
              <div className='param-pill ws-param-capsule'>
                <span className='ws-param-label'>
                  {t('workspace.imageStudio.ratioLabel')}
                </span>
                <select
                  data-testid='image-ratio-select'
                  value={useCustomRatio ? '__custom__' : params.ratio}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setUseCustomRatio(true)
                      if (params.resolution === 'adaptive') {
                        updateParams({ resolution: '1K' })
                      }
                    } else {
                      setUseCustomRatio(false)
                      updateParams({ ratio: e.target.value })
                    }
                  }}
                  className='ws-param-select'
                >
                  {caps.ratios.map((r) => (
                    <option key={r} value={r}>
                      {r === 'adaptive'
                        ? t('workspace.imageStudio.adaptive')
                        : r}
                    </option>
                  ))}
                  <option value='__custom__'>
                    {t('workspace.imageStudio.customRatioOption')}
                  </option>
                </select>
                {useCustomRatio ? (
                  <>
                    <input
                      type='number'
                      data-testid='image-custom-ratio-w'
                      min={1}
                      placeholder='W'
                      value={params.customRatioW}
                      onChange={(e) =>
                        updateParams({ customRatioW: e.target.value })
                      }
                      className='ws-param-number'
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
                      className='ws-param-number'
                    />
                  </>
                ) : null}
                <HelpPopover
                  ariaLabel={t('workspace.imageStudio.help.ratioTitle')}
                  title={t('workspace.imageStudio.help.ratioTitle')}
                >
                  <p>{t('workspace.imageStudio.help.ratioBody')}</p>
                </HelpPopover>
              </div>

              {/* Resolution */}
              <div className='param-pill ws-param-capsule'>
                <span className='ws-param-label'>
                  {t('workspace.imageStudio.resolutionLabel')}
                </span>
                <select
                  data-testid='image-resolution-select'
                  value={params.resolution}
                  onChange={(e) => {
                    if (e.target.value === 'adaptive') {
                      setUseCustomRatio(false)
                    }
                    updateParams({ resolution: e.target.value })
                  }}
                  className='ws-param-select'
                >
                  {caps.resolutions.map((res) => (
                    <option key={res} value={res}>
                      {res === 'adaptive'
                        ? t('workspace.imageStudio.adaptive')
                        : res}
                    </option>
                  ))}
                </select>
                <HelpPopover
                  ariaLabel={t('workspace.imageStudio.help.resolutionTitle')}
                  title={t('workspace.imageStudio.help.resolutionTitle')}
                >
                  <p>{t('workspace.imageStudio.help.resolutionBody')}</p>
                </HelpPopover>
              </div>

              {/* Output Format */}
              <div className='param-pill ws-param-capsule'>
                <span className='ws-param-label'>
                  {t('workspace.imageStudio.formatLabel')}
                </span>
                <select
                  data-testid='image-format-select'
                  disabled={formatLocked}
                  value={params.outputFormat}
                  onChange={(e) =>
                    updateParams({ outputFormat: e.target.value })
                  }
                  className='ws-param-select disabled:opacity-60'
                >
                  {caps.outputFormats.map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {fmt}
                    </option>
                  ))}
                </select>
                <HelpPopover
                  ariaLabel={t('workspace.imageStudio.help.formatTitle')}
                  title={t('workspace.imageStudio.help.formatTitle')}
                >
                  <p>{t('workspace.imageStudio.help.formatBody')}</p>
                </HelpPopover>
              </div>

              {/* Transparent */}
              {caps.supportsTransparent ? (
                <label className='param-pill ws-param-capsule cursor-pointer'>
                  <span className='ws-param-label'>
                    {t('workspace.imageStudio.transparentLabel')}
                  </span>
                  <input
                    type='checkbox'
                    data-testid='image-transparent-toggle'
                    checked={params.transparent}
                    onChange={(e) =>
                      updateParams({ transparent: e.target.checked })
                    }
                    className='ws-param-checkbox'
                  />
                </label>
              ) : null}

              {/* Quality */}
              <div className='param-pill ws-param-capsule'>
                <span className='ws-param-label'>
                  {t('workspace.imageStudio.qualityLabel')}
                </span>
                <select
                  data-testid='image-quality-select'
                  value={params.quality}
                  onChange={(e) => updateParams({ quality: e.target.value })}
                  className='ws-param-select'
                >
                  <option value='standard'>
                    {t('workspace.imageStudio.qualities.standard')}
                  </option>
                  <option value='hd'>
                    {t('workspace.imageStudio.qualities.hd')}
                  </option>
                </select>
              </div>

              {/* Complexity */}
              <div className='param-pill ws-param-capsule'>
                <span className='ws-param-label'>
                  {t('workspace.imageStudio.complexityLabel')}
                </span>
                <select
                  data-testid='image-complexity-select'
                  value={params.complexity}
                  onChange={(e) => updateParams({ complexity: e.target.value })}
                  className='ws-param-select'
                >
                  <option value='standard'>
                    {t('workspace.imageStudio.complexities.standard')}
                  </option>
                  <option value='high'>
                    {t('workspace.imageStudio.complexities.high')}
                  </option>
                </select>
              </div>

              {/* Mode */}
              <div className='param-pill ws-param-capsule'>
                <span className='ws-param-label'>
                  {t('workspace.imageStudio.modeLabel')}
                </span>
                <select
                  data-testid='image-mode-select'
                  value={params.mode}
                  onChange={(e) => updateParams({ mode: e.target.value })}
                  className='ws-param-select'
                >
                  <option value='generate'>
                    {t('workspace.imageStudio.modes.generate')}
                  </option>
                  <option value='edit'>
                    {t('workspace.imageStudio.modes.edit')}
                  </option>
                  <option value='gif'>
                    {t('workspace.imageStudio.modes.gif')}
                  </option>
                </select>
              </div>

              {/* Version */}
              {caps.versions.length > 0 ? (
                <div className='param-pill ws-param-capsule'>
                  <span className='ws-param-label'>
                    {t('workspace.imageStudio.versionLabel')}
                  </span>
                  <select
                    data-testid='image-version-select'
                    value={params.version}
                    onChange={(e) => updateParams({ version: e.target.value })}
                    className='ws-param-select'
                  >
                    {caps.versions.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {/* Midjourney Capsules */}
              {caps.isMidjourney ? (
                <>
                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.imageStudio.mjStyleLabel')}
                    </span>
                    <select
                      data-testid='image-mj-style-select'
                      value={params.mjStyle}
                      onChange={(e) =>
                        updateParams({ mjStyle: e.target.value })
                      }
                      className='ws-param-select'
                    >
                      <option value='default'>
                        {t('workspace.imageStudio.mjStyles.default')}
                      </option>
                      <option value='raw'>
                        {t('workspace.imageStudio.mjStyles.raw')}
                      </option>
                    </select>
                  </div>

                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.imageStudio.mjQualityLabel')}
                    </span>
                    <select
                      data-testid='image-mj-quality-select'
                      value={params.mjQuality}
                      onChange={(e) =>
                        updateParams({ mjQuality: e.target.value })
                      }
                      className='ws-param-select'
                    >
                      <option value='0.5'>0.5x</option>
                      <option value='1'>1x</option>
                      <option value='2'>2x</option>
                    </select>
                  </div>

                  <div className='param-pill ws-param-capsule'>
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
                  </div>

                  <div className='param-pill ws-param-capsule'>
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
                  </div>
                </>
              ) : null}

              {/* Web Search */}
              {caps.supportsWebSearch ? (
                <label className='param-pill ws-param-capsule cursor-pointer'>
                  <span className='ws-param-label'>
                    {t('workspace.imageStudio.webSearchLabel')}
                  </span>
                  <input
                    type='checkbox'
                    data-testid='image-web-search-toggle'
                    checked={params.webSearch}
                    onChange={(e) =>
                      updateParams({ webSearch: e.target.checked })
                    }
                    className='ws-param-checkbox'
                  />
                </label>
              ) : null}

              {/* Thinking */}
              {caps.supportsThinking ? (
                <div className='param-pill ws-param-capsule'>
                  <span className='ws-param-label'>
                    {t('workspace.imageStudio.thinkingLabel')}
                  </span>
                  <select
                    data-testid='image-thinking-select'
                    value={params.thinking}
                    onChange={(e) => updateParams({ thinking: e.target.value })}
                    className='ws-param-select'
                  >
                    <option value='off'>
                      {t('workspace.imageStudio.thinkingModes.off')}
                    </option>
                    <option value='auto'>
                      {t('workspace.imageStudio.thinkingModes.auto')}
                    </option>
                    <option value='high'>
                      {t('workspace.imageStudio.thinkingModes.high')}
                    </option>
                  </select>
                </div>
              ) : null}
            </div>

            <div className='composer-toolbar'>
              {caps.referenceMax > 0 ? (
                <button
                  type='button'
                  className='tool-pill'
                  disabled={refs.length >= caps.referenceMax}
                  onClick={() => setRefPickerOpen(true)}
                >
                  <Paperclip size={13} aria-hidden='true' />{' '}
                  {t('workspace.imageStudio.pickRefBtn')}
                </button>
              ) : null}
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
        onConfirm={(picked) => {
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
