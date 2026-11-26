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
  ImagePlus,
  Lightbulb,
  Loader2,
  Maximize2,
  SlidersHorizontal,
  Sparkles,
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
import { generateStudioImage } from './api'
import { FullscreenPromptDialog } from './FullscreenPromptDialog'
import { PromptExpertStudioDialog } from './PromptExpertStudioDialog'
import {
  applyImageParamChange,
  DEFAULT_IMAGE_PARAMS,
  IMAGE_MAX_COUNT,
  resolveImageCapabilities,
  validateCustomAspectRatio,
  validateImageCount,
  type ImageParamsState,
} from './studio-schemas'
import { TaskPanel } from './TaskPanel'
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

  const generateMutation = useMutation({
    mutationFn: (payload: ImageGeneratePayload) => generateStudioImage(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'tasks'],
      })
      toast.success(t('workspace.imageStudio.submittedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const handleSubmitCurrent = () => {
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
    generateMutation.mutate({
      model_name: model.model_name,
      prompt: prompt.trim(),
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
      reference_assets: refs,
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
    const payload = buildImagePayloadFromTask(task)
    handleReEdit(task)
    generateMutation.mutate(payload)
  }

  const formatLocked = params.transparent || params.mode === 'gif'

  return (
    <div
      data-testid='image-studio-stage'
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
        {/* Reference Image Bar */}
        {caps.referenceMax > 0 ? (
          <div className='space-y-2'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='flex items-center gap-1.5 text-xs font-medium'>
                <span>
                  {t('workspace.imageStudio.referenceLabel', {
                    current: formatNumber(refs.length, locale),
                    max: formatNumber(caps.referenceMax, locale),
                  })}
                </span>
                <HelpPopover
                  ariaLabel={t('workspace.imageStudio.help.referenceTitle')}
                  title={t('workspace.imageStudio.help.referenceTitle')}
                >
                  <p>{t('workspace.imageStudio.help.referenceBody')}</p>
                </HelpPopover>
              </div>
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={refs.length >= caps.referenceMax}
                onClick={() => setRefPickerOpen(true)}
                className='h-7 gap-1 rounded-full px-2.5 text-xs'
              >
                <ImagePlus className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.imageStudio.pickRefBtn')}</span>
              </Button>
            </div>
            {refs.length > 0 ? (
              <div className='flex flex-wrap gap-2'>
                {refs.map((ref, idx) => (
                  <div
                    key={`${ref.asset_id || ref.url || idx}`}
                    className='border-border bg-muted/30 relative size-16 overflow-hidden rounded-xl border'
                  >
                    {ref.url ? (
                      <img
                        src={ref.url}
                        alt={ref.name || `ref-${idx + 1}`}
                        className='size-full object-cover'
                      />
                    ) : null}
                    <button
                      type='button'
                      aria-label={t('workspace.imageStudio.removeRefAria')}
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
            ) : null}
          </div>
        ) : null}

        {/* Prompt Area + Expert Studio + Fullscreen */}
        <div className='space-y-2'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <Button
              type='button'
              size='sm'
              variant='outline'
              data-testid='image-open-prompt-expert-btn'
              onClick={() => setExpertOpen(true)}
              className='h-7 gap-1.5 rounded-full border-sky-500/40 bg-sky-500/10 px-3 text-xs text-sky-600 hover:bg-sky-500/20 dark:text-sky-300'
            >
              <Wand2 className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.promptExpert.openBtn')}</span>
            </Button>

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

          <Textarea
            data-testid='image-prompt-textarea'
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={t('workspace.imageStudio.promptPlaceholder')}
            className='min-h-[104px] resize-y text-sm'
          />
        </div>

        {/* Dynamic Parameter Capsules with `?` Help Popovers */}
        <div className='grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3'>
          {/* Count (1 - 50) */}
          <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
            <div className='flex items-center gap-1'>
              <span className='font-medium'>
                {t('workspace.imageStudio.countLabel')}
              </span>
              <HelpPopover
                ariaLabel={t('workspace.imageStudio.help.countTitle')}
                title={t('workspace.imageStudio.help.countTitle')}
              >
                <p>{t('workspace.imageStudio.help.countBody')}</p>
              </HelpPopover>
            </div>
            <Input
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
              className='h-7 w-20 text-right text-xs'
            />
          </div>

          {/* Aspect Ratio + Custom Ratio (<= 3:1) */}
          <div className='border-border/70 bg-muted/20 space-y-1.5 rounded-xl border px-3 py-2'>
            <div className='flex items-center justify-between gap-2'>
              <div className='flex items-center gap-1'>
                <span className='font-medium'>
                  {t('workspace.imageStudio.ratioLabel')}
                </span>
                <HelpPopover
                  ariaLabel={t('workspace.imageStudio.help.ratioTitle')}
                  title={t('workspace.imageStudio.help.ratioTitle')}
                >
                  <p>{t('workspace.imageStudio.help.ratioBody')}</p>
                </HelpPopover>
              </div>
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
                className='border-input bg-background h-7 rounded-md border px-2 text-xs'
              >
                {caps.ratios.map((r) => (
                  <option key={r} value={r}>
                    {r === 'adaptive' ? t('workspace.imageStudio.adaptive') : r}
                  </option>
                ))}
                <option value='__custom__'>
                  {t('workspace.imageStudio.customRatioOption')}
                </option>
              </select>
            </div>
            {useCustomRatio ? (
              <div className='space-y-1'>
                <div className='flex items-center gap-1.5'>
                  <Input
                    type='number'
                    data-testid='image-custom-ratio-w'
                    min={1}
                    placeholder='W'
                    value={params.customRatioW}
                    onChange={(e) =>
                      updateParams({ customRatioW: e.target.value })
                    }
                    className='h-7 text-xs'
                  />
                  <span>:</span>
                  <Input
                    type='number'
                    data-testid='image-custom-ratio-h'
                    min={1}
                    placeholder='H'
                    value={params.customRatioH}
                    onChange={(e) =>
                      updateParams({ customRatioH: e.target.value })
                    }
                    className='h-7 text-xs'
                  />
                </div>
                {customRatioValidation && !customRatioValidation.ok ? (
                  <p
                    data-testid='image-custom-ratio-error'
                    className='text-destructive text-[11px]'
                  >
                    {t(customRatioValidation.errorKey)}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Resolution (Bidirectional Adaptive Sync) */}
          <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
            <div className='flex items-center gap-1'>
              <span className='font-medium'>
                {t('workspace.imageStudio.resolutionLabel')}
              </span>
              <HelpPopover
                ariaLabel={t('workspace.imageStudio.help.resolutionTitle')}
                title={t('workspace.imageStudio.help.resolutionTitle')}
              >
                <p>{t('workspace.imageStudio.help.resolutionBody')}</p>
              </HelpPopover>
            </div>
            <select
              data-testid='image-resolution-select'
              value={params.resolution}
              onChange={(e) => {
                if (e.target.value === 'adaptive') {
                  setUseCustomRatio(false)
                }
                updateParams({ resolution: e.target.value })
              }}
              className='border-input bg-background h-7 rounded-md border px-2 text-xs'
            >
              {caps.resolutions.map((res) => (
                <option key={res} value={res}>
                  {res === 'adaptive'
                    ? t('workspace.imageStudio.adaptive')
                    : res}
                </option>
              ))}
            </select>
          </div>

          {/* Output Format (Locked to PNG when transparent, GIF when gif mode) */}
          <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
            <div className='flex items-center gap-1'>
              <span className='font-medium'>
                {t('workspace.imageStudio.formatLabel')}
              </span>
              <HelpPopover
                ariaLabel={t('workspace.imageStudio.help.formatTitle')}
                title={t('workspace.imageStudio.help.formatTitle')}
              >
                <p>{t('workspace.imageStudio.help.formatBody')}</p>
              </HelpPopover>
            </div>
            <select
              data-testid='image-format-select'
              disabled={formatLocked}
              value={params.outputFormat}
              onChange={(e) => updateParams({ outputFormat: e.target.value })}
              className='border-input bg-background h-7 rounded-md border px-2 text-xs disabled:opacity-60'
            >
              {caps.outputFormats.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {fmt}
                </option>
              ))}
            </select>
          </div>

          {/* Transparent Background Switch -> locks PNG */}
          {caps.supportsTransparent ? (
            <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
              <div className='flex items-center gap-1'>
                <span className='font-medium'>
                  {t('workspace.imageStudio.transparentLabel')}
                </span>
                <HelpPopover
                  ariaLabel={t('workspace.imageStudio.help.transparentTitle')}
                  title={t('workspace.imageStudio.help.transparentTitle')}
                >
                  <p>{t('workspace.imageStudio.help.transparentBody')}</p>
                </HelpPopover>
              </div>
              <input
                type='checkbox'
                data-testid='image-transparent-toggle'
                checked={params.transparent}
                onChange={(e) =>
                  updateParams({ transparent: e.target.checked })
                }
              />
            </div>
          ) : null}

          {/* Quality */}
          <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
            <div className='flex items-center gap-1'>
              <span className='font-medium'>
                {t('workspace.imageStudio.qualityLabel')}
              </span>
              <HelpPopover
                ariaLabel={t('workspace.imageStudio.help.qualityTitle')}
                title={t('workspace.imageStudio.help.qualityTitle')}
              >
                <p>{t('workspace.imageStudio.help.qualityBody')}</p>
              </HelpPopover>
            </div>
            <select
              data-testid='image-quality-select'
              value={params.quality}
              onChange={(e) => updateParams({ quality: e.target.value })}
              className='border-input bg-background h-7 rounded-md border px-2 text-xs'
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
          <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
            <div className='flex items-center gap-1'>
              <span className='font-medium'>
                {t('workspace.imageStudio.complexityLabel')}
              </span>
              <HelpPopover
                ariaLabel={t('workspace.imageStudio.help.complexityTitle')}
                title={t('workspace.imageStudio.help.complexityTitle')}
              >
                <p>{t('workspace.imageStudio.help.complexityBody')}</p>
              </HelpPopover>
            </div>
            <select
              data-testid='image-complexity-select'
              value={params.complexity}
              onChange={(e) => updateParams({ complexity: e.target.value })}
              className='border-input bg-background h-7 rounded-md border px-2 text-xs'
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
          <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
            <div className='flex items-center gap-1'>
              <span className='font-medium'>
                {t('workspace.imageStudio.modeLabel')}
              </span>
              <HelpPopover
                ariaLabel={t('workspace.imageStudio.help.modeTitle')}
                title={t('workspace.imageStudio.help.modeTitle')}
              >
                <p>{t('workspace.imageStudio.help.modeBody')}</p>
              </HelpPopover>
            </div>
            <select
              data-testid='image-mode-select'
              value={params.mode}
              onChange={(e) => updateParams({ mode: e.target.value })}
              className='border-input bg-background h-7 rounded-md border px-2 text-xs'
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

          {/* Model Version */}
          {caps.versions.length > 0 ? (
            <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
              <div className='flex items-center gap-1'>
                <span className='font-medium'>
                  {t('workspace.imageStudio.versionLabel')}
                </span>
                <HelpPopover
                  ariaLabel={t('workspace.imageStudio.help.versionTitle')}
                  title={t('workspace.imageStudio.help.versionTitle')}
                >
                  <p>{t('workspace.imageStudio.help.versionBody')}</p>
                </HelpPopover>
              </div>
              <select
                data-testid='image-version-select'
                value={params.version}
                onChange={(e) => updateParams({ version: e.target.value })}
                className='border-input bg-background h-7 rounded-md border px-2 text-xs'
              >
                {caps.versions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {/* Midjourney Capsules: Style / Quality / Stylize / Chaos */}
          {caps.isMidjourney ? (
            <>
              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <div className='flex items-center gap-1'>
                  <span className='font-medium'>
                    {t('workspace.imageStudio.mjStyleLabel')}
                  </span>
                  <HelpPopover
                    ariaLabel={t('workspace.imageStudio.help.mjStyleTitle')}
                    title={t('workspace.imageStudio.help.mjStyleTitle')}
                  >
                    <p>{t('workspace.imageStudio.help.mjStyleBody')}</p>
                  </HelpPopover>
                </div>
                <select
                  data-testid='image-mj-style-select'
                  value={params.mjStyle}
                  onChange={(e) => updateParams({ mjStyle: e.target.value })}
                  className='border-input bg-background h-7 rounded-md border px-2 text-xs'
                >
                  <option value='default'>
                    {t('workspace.imageStudio.mjStyles.default')}
                  </option>
                  <option value='raw'>
                    {t('workspace.imageStudio.mjStyles.raw')}
                  </option>
                </select>
              </div>

              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <div className='flex items-center gap-1'>
                  <span className='font-medium'>
                    {t('workspace.imageStudio.mjQualityLabel')}
                  </span>
                  <HelpPopover
                    ariaLabel={t('workspace.imageStudio.help.mjQualityTitle')}
                    title={t('workspace.imageStudio.help.mjQualityTitle')}
                  >
                    <p>{t('workspace.imageStudio.help.mjQualityBody')}</p>
                  </HelpPopover>
                </div>
                <select
                  data-testid='image-mj-quality-select'
                  value={params.mjQuality}
                  onChange={(e) => updateParams({ mjQuality: e.target.value })}
                  className='border-input bg-background h-7 rounded-md border px-2 text-xs'
                >
                  <option value='0.5'>0.5x</option>
                  <option value='1'>1x</option>
                  <option value='2'>2x</option>
                </select>
              </div>

              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <div className='flex items-center gap-1'>
                  <span className='font-medium'>
                    {t('workspace.imageStudio.mjStylizeLabel')}
                  </span>
                  <HelpPopover
                    ariaLabel={t('workspace.imageStudio.help.mjStylizeTitle')}
                    title={t('workspace.imageStudio.help.mjStylizeTitle')}
                  >
                    <p>{t('workspace.imageStudio.help.mjStylizeBody')}</p>
                  </HelpPopover>
                </div>
                <Input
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
                  className='h-7 w-20 text-right text-xs'
                />
              </div>

              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <div className='flex items-center gap-1'>
                  <span className='font-medium'>
                    {t('workspace.imageStudio.mjChaosLabel')}
                  </span>
                  <HelpPopover
                    ariaLabel={t('workspace.imageStudio.help.mjChaosTitle')}
                    title={t('workspace.imageStudio.help.mjChaosTitle')}
                  >
                    <p>{t('workspace.imageStudio.help.mjChaosBody')}</p>
                  </HelpPopover>
                </div>
                <Input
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
                  className='h-7 w-20 text-right text-xs'
                />
              </div>
            </>
          ) : null}

          {caps.supportsWebSearch ? (
            <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
              <div className='flex items-center gap-1'>
                <span className='font-medium'>
                  {t('workspace.imageStudio.webSearchLabel')}
                </span>
                <HelpPopover
                  ariaLabel={t('workspace.imageStudio.help.webSearchTitle')}
                  title={t('workspace.imageStudio.help.webSearchTitle')}
                >
                  <p>{t('workspace.imageStudio.help.webSearchBody')}</p>
                </HelpPopover>
              </div>
              <input
                type='checkbox'
                data-testid='image-web-search-toggle'
                checked={params.webSearch}
                onChange={(e) => updateParams({ webSearch: e.target.checked })}
              />
            </div>
          ) : null}

          {/* Thinking Mode Toggle / Selector */}
          {caps.supportsThinking ? (
            <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
              <div className='flex items-center gap-1'>
                <span className='font-medium'>
                  {t('workspace.imageStudio.thinkingLabel')}
                </span>
                <HelpPopover
                  ariaLabel={t('workspace.imageStudio.help.thinkingTitle')}
                  title={t('workspace.imageStudio.help.thinkingTitle')}
                >
                  <p>{t('workspace.imageStudio.help.thinkingBody')}</p>
                </HelpPopover>
              </div>
              <select
                data-testid='image-thinking-select'
                value={params.thinking}
                onChange={(e) => updateParams({ thinking: e.target.value })}
                className='border-input bg-background h-7 rounded-md border px-2 text-xs'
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

        {/* Footer: Live Estimated Billing Pill + Submit */}
        <div className='border-border/60 flex flex-wrap items-center justify-between gap-2 border-t pt-3'>
          <BillingRuleModal
            triggerLabel={
              totalEstimate > 0
                ? t('workspace.imageStudio.estimatedCostPill', {
                    amount: formatNumber(totalEstimate, locale),
                    currency: model.quote.currency || 'USD',
                  })
                : t('workspace.imageStudio.billingRuleBtn')
            }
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

          <Button
            type='button'
            size='sm'
            data-testid='image-generate-submit-btn'
            disabled={
              !prompt.trim() ||
              generateMutation.isPending ||
              Boolean(customRatioValidation && !customRatioValidation.ok)
            }
            onClick={handleSubmitCurrent}
            className='h-9 gap-1.5 rounded-full px-5 text-xs'
          >
            {generateMutation.isPending ? (
              <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
            ) : (
              <Sparkles className='size-3.5' aria-hidden='true' />
            )}
            <span>{t('workspace.imageStudio.generateBtn')}</span>
          </Button>
        </div>
      </section>

      {/* Unified Async Task Center */}
      <TaskPanel
        category='image'
        activeModelName={model.model_name}
        onReEdit={handleReEdit}
        onRegenerate={handleRegenerate}
      />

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
