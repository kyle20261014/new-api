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
import { SlidersHorizontal, Trash2 } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  AUDIO_SAMPLE_RATES,
  HAILUO_VALID_BITRATES,
  VIDEO_FLOW_SPECS,
} from '@/features/mowan/workspace/studios/studio-schemas'
import type { WorkspaceModelCategory } from '@/features/mowan/workspace/types'
import { cn } from '@/lib/utils'

import {
  AdminMultiSelectChips,
  AdminPresetPills,
  type AdminMultiSelectOption,
} from './AdminShared'

const CHAT_SPEED_TIERS = ['standard', 'fast', 'turbo'] as const
const IMAGE_RESOLUTIONS = ['adaptive', '1K', '1.5K', '2K', '3K', '4K'] as const
const IMAGE_RATIOS = [
  'adaptive',
  '1:1',
  '16:9',
  '9:16',
  '4:3',
  '3:4',
  '3:2',
  '2:3',
  '21:9',
] as const
const IMAGE_OUTPUT_FORMATS = ['PNG', 'JPEG', 'WEBP', 'SVG', 'GIF'] as const
const IMAGE_REF_MAX_VALUES = [0, 1, 4, 8, 16] as const

const VIDEO_DURATIONS = [4, 5, 8, 10, 15, 20, 30] as const
const VIDEO_RATIOS = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'] as const
const VIDEO_RESOLUTIONS = ['720p', '1080p', '4K'] as const
const VIDEO_MAX_COUNTS = [1, 2, 3, 4] as const

const AUDIO_VERSIONS = [
  'chirp-v4',
  'chirp-v3-5',
  'chirp-v3-0',
  'music-2.5+',
  'music-2.5',
] as const

type TriState = 'auto' | 'on' | 'off'

function readStringArray(
  obj: Record<string, unknown> | null,
  key: string
): string[] {
  if (!obj || !Array.isArray(obj[key])) return []
  return obj[key].map((v) => String(v))
}

function readTriState(
  obj: Record<string, unknown> | null,
  key: string
): TriState {
  if (!obj || obj[key] === undefined) return 'auto'
  return obj[key] ? 'on' : 'off'
}

function TriStateCapabilityRow(props: {
  label: string
  value: TriState
  onChange: (next: TriState) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const options: ReadonlyArray<{ value: TriState; label: string }> = [
    { value: 'auto', label: t('workspace.admin.schemaTriAuto') },
    { value: 'on', label: t('workspace.admin.schemaTriOn') },
    { value: 'off', label: t('workspace.admin.schemaTriOff') },
  ]

  return (
    <div className='border-border/60 bg-background flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5'>
      <span className='text-foreground truncate text-xs'>{props.label}</span>
      <div
        role='group'
        aria-label={props.label}
        className='bg-muted/60 inline-flex shrink-0 items-center rounded-md p-0.5'
      >
        {options.map((opt) => {
          const active = props.value === opt.value
          return (
            <button
              key={opt.value}
              type='button'
              disabled={props.disabled}
              aria-pressed={active}
              onClick={() => props.onChange(opt.value)}
              className={cn(
                'cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                active
                  ? 'bg-background text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function ModelParamSchemaEditor(props: {
  category: WorkspaceModelCategory
  value: string
  onChange: (nextJson: string) => void
  validationError: string | null
  inputId: string
  onFormatJson: () => void
}) {
  const { t } = useTranslation()

  const parsedObject = useMemo<Record<string, unknown> | null>(() => {
    const trimmed = props.value.trim()
    if (!trimmed) return {}
    try {
      const parsed = JSON.parse(trimmed) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
      return null
    } catch {
      return null
    }
  }, [props.value])

  const patchSchema = (mutator: (draft: Record<string, unknown>) => void) => {
    if (!parsedObject) return
    const next: Record<string, unknown> = { ...parsedObject }
    mutator(next)
    if (Object.keys(next).length === 0) {
      props.onChange('')
    } else {
      props.onChange(JSON.stringify(next, null, 2))
    }
  }

  const updateStringArray = (key: string, nextValues: string[]) => {
    patchSchema((draft) => {
      if (nextValues.length === 0) {
        delete draft[key]
      } else {
        draft[key] = nextValues
      }
    })
  }

  const updateNumberArray = (key: string, nextValues: string[]) => {
    patchSchema((draft) => {
      const nums = nextValues
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n))
      if (nums.length === 0) {
        delete draft[key]
      } else {
        draft[key] = nums
      }
    })
  }

  const updateTriState = (key: string, nextState: TriState) => {
    patchSchema((draft) => {
      if (nextState === 'auto') {
        delete draft[key]
      } else {
        draft[key] = nextState === 'on'
      }
    })
  }

  const chatSpeedOptions = useMemo<AdminMultiSelectOption[]>(
    () =>
      CHAT_SPEED_TIERS.map((tier) => ({
        value: tier,
        label: t(`workspace.admin.schemaSpeedTier_${tier}`),
        code: tier,
      })),
    [t]
  )

  const imageResolutionOptions = useMemo<AdminMultiSelectOption[]>(
    () =>
      IMAGE_RESOLUTIONS.map((res) => ({
        value: res,
        label:
          res === 'adaptive' ? t('workspace.admin.schemaAdaptiveOption') : res,
      })),
    [t]
  )

  const imageRatioOptions = useMemo<AdminMultiSelectOption[]>(
    () =>
      IMAGE_RATIOS.map((ratio) => ({
        value: ratio,
        label:
          ratio === 'adaptive'
            ? t('workspace.admin.schemaAdaptiveOption')
            : ratio,
      })),
    [t]
  )

  const imageFormatOptions = useMemo<AdminMultiSelectOption[]>(
    () => IMAGE_OUTPUT_FORMATS.map((fmt) => ({ value: fmt, label: fmt })),
    []
  )

  const videoFlowOptions = useMemo<AdminMultiSelectOption[]>(
    () =>
      VIDEO_FLOW_SPECS.map((spec) => ({
        value: spec.id,
        label: t(spec.labelKey),
      })),
    [t]
  )

  const videoDurationOptions = useMemo<AdminMultiSelectOption[]>(
    () =>
      VIDEO_DURATIONS.map((sec) => ({
        value: String(sec),
        label: `${sec}s`,
      })),
    []
  )

  const videoRatioOptions = useMemo<AdminMultiSelectOption[]>(
    () => VIDEO_RATIOS.map((r) => ({ value: r, label: r })),
    []
  )

  const videoResolutionOptions = useMemo<AdminMultiSelectOption[]>(
    () => VIDEO_RESOLUTIONS.map((r) => ({ value: r, label: r })),
    []
  )

  const audioVersionOptions = useMemo<AdminMultiSelectOption[]>(
    () => AUDIO_VERSIONS.map((v) => ({ value: v, label: v })),
    []
  )

  const audioSampleRateOptions = useMemo<AdminMultiSelectOption[]>(
    () =>
      AUDIO_SAMPLE_RATES.map((sr) => ({
        value: String(sr),
        label: `${sr / 1000} kHz`,
      })),
    []
  )

  const audioBitrateOptions = useMemo<AdminMultiSelectOption[]>(
    () =>
      HAILUO_VALID_BITRATES.map((br) => ({
        value: String(br),
        label: `${br / 1000} kbps`,
      })),
    []
  )

  let schemaStatusIndicator: ReactNode = null
  if (props.value.trim()) {
    if (props.validationError) {
      schemaStatusIndicator = (
        <span className='text-destructive text-xs font-medium'>
          {t('workspace.admin.invalidJson')}
        </span>
      )
    } else {
      schemaStatusIndicator = (
        <span className='text-success text-xs font-medium'>
          {t('workspace.admin.validJson')}
        </span>
      )
    }
  }

  let visualControls: ReactNode = null
  if (!parsedObject) {
    visualControls = (
      <p className='text-muted-foreground text-xs'>
        {t('workspace.admin.schemaVisualDisabledHint')}
      </p>
    )
  } else if (props.category === 'chat') {
    const placeholderValue =
      typeof parsedObject.placeholder === 'string'
        ? parsedObject.placeholder
        : ''
    visualControls = (
      <div className='space-y-3'>
        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaSpeedTiersLabel')}
          </p>
          <AdminMultiSelectChips
            selected={readStringArray(parsedObject, 'speed_tiers')}
            onChange={(next) => updateStringArray('speed_tiers', next)}
            options={chatSpeedOptions}
            ariaLabel={t('workspace.admin.schemaSpeedTiersLabel')}
          />
        </div>
        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaPlaceholderLabel')}
          </p>
          <Input
            value={placeholderValue}
            onChange={(e) => {
              const nextVal = e.target.value
              patchSchema((draft) => {
                if (nextVal.trim()) {
                  draft.placeholder = nextVal
                } else {
                  delete draft.placeholder
                }
              })
            }}
            placeholder={t('workspace.admin.schemaPlaceholderHint')}
            className='h-8 text-xs'
          />
        </div>
      </div>
    )
  } else if (props.category === 'image') {
    const refMaxValue =
      typeof parsedObject.reference_max === 'number'
        ? String(parsedObject.reference_max)
        : 'auto'
    visualControls = (
      <div className='space-y-3'>
        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaResolutionsLabel')}
          </p>
          <AdminMultiSelectChips
            selected={readStringArray(parsedObject, 'resolutions')}
            onChange={(next) => updateStringArray('resolutions', next)}
            options={imageResolutionOptions}
            ariaLabel={t('workspace.admin.schemaResolutionsLabel')}
          />
        </div>

        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaRatiosLabel')}
          </p>
          <AdminMultiSelectChips
            selected={readStringArray(parsedObject, 'ratios')}
            onChange={(next) => updateStringArray('ratios', next)}
            options={imageRatioOptions}
            ariaLabel={t('workspace.admin.schemaRatiosLabel')}
          />
        </div>

        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaOutputFormatsLabel')}
          </p>
          <AdminMultiSelectChips
            selected={readStringArray(parsedObject, 'output_formats')}
            onChange={(next) => updateStringArray('output_formats', next)}
            options={imageFormatOptions}
            ariaLabel={t('workspace.admin.schemaOutputFormatsLabel')}
          />
        </div>

        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaRefMaxLabel')}
          </p>
          <AdminPresetPills
            value={refMaxValue}
            onSelect={(val) =>
              patchSchema((draft) => {
                if (val === 'auto') {
                  delete draft.reference_max
                } else {
                  draft.reference_max = Number(val)
                }
              })
            }
            options={[
              { value: 'auto', label: t('workspace.admin.schemaTriAuto') },
              ...IMAGE_REF_MAX_VALUES.map((n) => ({
                value: String(n),
                label: String(n),
              })),
            ]}
            ariaLabel={t('workspace.admin.schemaRefMaxLabel')}
          />
        </div>

        <div className='grid gap-1.5 sm:grid-cols-2'>
          <TriStateCapabilityRow
            label={t('workspace.admin.schemaCapTransparent')}
            value={readTriState(parsedObject, 'supports_transparent')}
            onChange={(next) => updateTriState('supports_transparent', next)}
          />
          <TriStateCapabilityRow
            label={t('workspace.admin.schemaCapQuality')}
            value={readTriState(parsedObject, 'supports_quality')}
            onChange={(next) => updateTriState('supports_quality', next)}
          />
          <TriStateCapabilityRow
            label={t('workspace.admin.schemaCapWebSearch')}
            value={readTriState(parsedObject, 'supports_web_search')}
            onChange={(next) => updateTriState('supports_web_search', next)}
          />
          <TriStateCapabilityRow
            label={t('workspace.admin.schemaCapThinking')}
            value={readTriState(parsedObject, 'supports_thinking')}
            onChange={(next) => updateTriState('supports_thinking', next)}
          />
          <TriStateCapabilityRow
            label={t('workspace.admin.schemaCapGif')}
            value={readTriState(parsedObject, 'supports_gif')}
            onChange={(next) => updateTriState('supports_gif', next)}
          />
        </div>
      </div>
    )
  } else if (props.category === 'video') {
    const maxCountValue =
      typeof parsedObject.max_count === 'number'
        ? String(parsedObject.max_count)
        : 'auto'
    visualControls = (
      <div className='space-y-3'>
        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaVideoFlowsLabel')}
          </p>
          <AdminMultiSelectChips
            selected={readStringArray(parsedObject, 'flows')}
            onChange={(next) => updateStringArray('flows', next)}
            options={videoFlowOptions}
            ariaLabel={t('workspace.admin.schemaVideoFlowsLabel')}
          />
        </div>

        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaDurationsLabel')}
          </p>
          <AdminMultiSelectChips
            selected={readStringArray(parsedObject, 'durations')}
            onChange={(next) => updateNumberArray('durations', next)}
            options={videoDurationOptions}
            ariaLabel={t('workspace.admin.schemaDurationsLabel')}
          />
        </div>

        <div className='grid gap-3 sm:grid-cols-2'>
          <div className='space-y-1.5'>
            <p className='text-muted-foreground text-xs font-medium'>
              {t('workspace.admin.schemaRatiosLabel')}
            </p>
            <AdminMultiSelectChips
              selected={readStringArray(parsedObject, 'ratios')}
              onChange={(next) => updateStringArray('ratios', next)}
              options={videoRatioOptions}
              ariaLabel={t('workspace.admin.schemaRatiosLabel')}
            />
          </div>
          <div className='space-y-1.5'>
            <p className='text-muted-foreground text-xs font-medium'>
              {t('workspace.admin.schemaResolutionsLabel')}
            </p>
            <AdminMultiSelectChips
              selected={readStringArray(parsedObject, 'resolutions')}
              onChange={(next) => updateStringArray('resolutions', next)}
              options={videoResolutionOptions}
              ariaLabel={t('workspace.admin.schemaResolutionsLabel')}
            />
          </div>
        </div>

        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaMaxCountLabel')}
          </p>
          <AdminPresetPills
            value={maxCountValue}
            onSelect={(val) =>
              patchSchema((draft) => {
                if (val === 'auto') {
                  delete draft.max_count
                } else {
                  draft.max_count = Number(val)
                }
              })
            }
            options={[
              { value: 'auto', label: t('workspace.admin.schemaTriAuto') },
              ...VIDEO_MAX_COUNTS.map((n) => ({
                value: String(n),
                label: String(n),
              })),
            ]}
            ariaLabel={t('workspace.admin.schemaMaxCountLabel')}
          />
        </div>

        <div className='grid gap-1.5 sm:grid-cols-2'>
          <TriStateCapabilityRow
            label={t('workspace.admin.schemaCapSmartDuration')}
            value={readTriState(parsedObject, 'supports_smart_duration')}
            onChange={(next) => updateTriState('supports_smart_duration', next)}
          />
          <TriStateCapabilityRow
            label={t('workspace.admin.schemaCapCamera')}
            value={readTriState(parsedObject, 'supports_camera')}
            onChange={(next) => updateTriState('supports_camera', next)}
          />
          <TriStateCapabilityRow
            label={t('workspace.admin.schemaCapRefLink')}
            value={readTriState(parsedObject, 'supports_reference_link')}
            onChange={(next) => updateTriState('supports_reference_link', next)}
          />
          <TriStateCapabilityRow
            label={t('workspace.admin.schemaCapRefDoc')}
            value={readTriState(parsedObject, 'supports_reference_doc')}
            onChange={(next) => updateTriState('supports_reference_doc', next)}
          />
        </div>
      </div>
    )
  } else {
    const audioModeValue =
      parsedObject.audio_mode === 'music' || parsedObject.audio_mode === 'tts'
        ? parsedObject.audio_mode
        : 'auto'
    visualControls = (
      <div className='space-y-3'>
        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaAudioModeLabel')}
          </p>
          <AdminPresetPills
            value={audioModeValue}
            onSelect={(val) =>
              patchSchema((draft) => {
                if (val === 'auto') {
                  delete draft.audio_mode
                } else {
                  draft.audio_mode = val
                }
              })
            }
            options={[
              { value: 'auto', label: t('workspace.admin.schemaTriAuto') },
              {
                value: 'music',
                label: t('workspace.admin.schemaAudioModeMusic'),
              },
              { value: 'tts', label: t('workspace.admin.schemaAudioModeTts') },
            ]}
            ariaLabel={t('workspace.admin.schemaAudioModeLabel')}
          />
        </div>

        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaVersionsLabel')}
          </p>
          <AdminMultiSelectChips
            selected={readStringArray(parsedObject, 'versions')}
            onChange={(next) => updateStringArray('versions', next)}
            options={audioVersionOptions}
            ariaLabel={t('workspace.admin.schemaVersionsLabel')}
          />
        </div>

        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaSampleRatesLabel')}
          </p>
          <AdminMultiSelectChips
            selected={readStringArray(parsedObject, 'sample_rates')}
            onChange={(next) => updateNumberArray('sample_rates', next)}
            options={audioSampleRateOptions}
            ariaLabel={t('workspace.admin.schemaSampleRatesLabel')}
          />
        </div>

        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs font-medium'>
            {t('workspace.admin.schemaBitratesLabel')}
          </p>
          <AdminMultiSelectChips
            selected={readStringArray(parsedObject, 'bitrates')}
            onChange={(next) => updateNumberArray('bitrates', next)}
            options={audioBitrateOptions}
            ariaLabel={t('workspace.admin.schemaBitratesLabel')}
          />
        </div>

        <div className='grid gap-1.5 sm:grid-cols-2'>
          <TriStateCapabilityRow
            label={t('workspace.admin.schemaCapBothAudioModes')}
            value={readTriState(parsedObject, 'supports_both_modes')}
            onChange={(next) => updateTriState('supports_both_modes', next)}
          />
          <TriStateCapabilityRow
            label={t('workspace.admin.schemaCapVocalGender')}
            value={readTriState(parsedObject, 'supports_vocal_gender')}
            onChange={(next) => updateTriState('supports_vocal_gender', next)}
          />
        </div>
      </div>
    )
  }

  return (
    <div className='space-y-3'>
      <div className='border-border/70 bg-muted/20 space-y-3 rounded-xl border p-3.5'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-1.5'>
            <SlidersHorizontal
              className='text-primary size-3.5'
              aria-hidden='true'
            />
            <span className='text-foreground text-xs font-semibold'>
              {t('workspace.admin.schemaVisualTitle')}
            </span>
          </div>
          {props.value.trim() ? (
            <Button
              type='button'
              size='xs'
              variant='ghost'
              onClick={() => props.onChange('')}
              className='text-muted-foreground hover:text-destructive h-6 gap-1 px-1.5 text-[11px]'
            >
              <Trash2 className='size-3' aria-hidden='true' />
              <span>{t('workspace.common.clear')}</span>
            </Button>
          ) : null}
        </div>
        <p className='text-muted-foreground -mt-1.5 text-[11px] leading-relaxed'>
          {t('workspace.admin.schemaVisualHint')}
        </p>
        {visualControls}
      </div>

      <div className='space-y-1.5'>
        <div className='flex items-center justify-between gap-2'>
          <Label htmlFor={props.inputId}>
            {t('workspace.admin.fieldParamSchema')}
          </Label>
          <div className='flex items-center gap-2'>
            {schemaStatusIndicator}
            {props.value.trim() && !props.validationError ? (
              <Button
                type='button'
                size='xs'
                variant='ghost'
                onClick={props.onFormatJson}
              >
                {t('workspace.admin.formatJsonBtn')}
              </Button>
            ) : null}
          </div>
        </div>
        <Textarea
          id={props.inputId}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          placeholder='{}'
          aria-invalid={Boolean(props.validationError)}
          aria-describedby={
            props.validationError ? `${props.inputId}-error` : undefined
          }
          spellCheck={false}
          className='min-h-[84px] font-mono text-xs'
        />
        {props.validationError ? (
          <p
            id={`${props.inputId}-error`}
            role='alert'
            className='text-destructive text-xs'
          >
            {props.validationError}
          </p>
        ) : null}
      </div>
    </div>
  )
}
