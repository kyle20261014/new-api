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
import type { WorkspaceModelItem } from '../types'
import type { VideoFlow } from './types'

export const IMAGE_MAX_COUNT = 50
export const IMAGE_MAX_ASPECT_FACTOR = 3.0
export const VIDEO_MAX_SLOT_DURATION_SEC = 300
export const VIDEO_SMART_DURATION_CAP_SEC = 30
export const AUDIO_MAX_COUNT = 10
export const HAILUO_VALID_BITRATES = [64000, 128000, 192000, 256000] as const
export const TTS_PITCH_OPTIONS = [
  'deep',
  'low',
  'standard',
  'high',
  'bright',
] as const
export const TTS_SFX_OPTIONS = [
  'none',
  'echo',
  'hall',
  'phone',
  'robotic',
] as const

export interface ImageParamsState {
  count: number
  ratio: string // 'adaptive' | '1:1' | '16:9' | '9:16' | '4:3' | '3:4' | '3:2' | '2:3' | custom
  customRatioW: string
  customRatioH: string
  resolution: string // 'adaptive' | '1K' | '2K' | '4K'
  quality: string // 'standard' | 'hd'
  complexity: string // 'standard' | 'high'
  transparent: boolean
  outputFormat: string // 'PNG' | 'JPEG' | 'WEBP' | 'SVG' | 'GIF'
  mode: string // 'generate' | 'edit' | 'gif'
  version: string
  webSearch: boolean
  thinking: string // 'off' | 'auto' | 'high'
  mjStyle: string // 'default' | 'raw'
  mjQuality: string // '1' | '2' | '0.5'
  mjStylize: number
  mjChaos: number
}

export const DEFAULT_IMAGE_PARAMS: ImageParamsState = {
  count: 1,
  ratio: '1:1',
  customRatioW: '',
  customRatioH: '',
  resolution: '1K',
  quality: 'standard',
  complexity: 'standard',
  transparent: false,
  outputFormat: 'PNG',
  mode: 'generate',
  version: '',
  webSearch: false,
  thinking: 'off',
  mjStyle: 'default',
  mjQuality: '1',
  mjStylize: 100,
  mjChaos: 0,
}

export interface ImageStudioCapabilities {
  referenceMax: number
  supportsTransparent: boolean
  supportsGif: boolean
  supportsWebSearch: boolean
  supportsThinking: boolean
  isMidjourney: boolean
  versions: string[]
  ratios: string[]
  resolutions: string[]
  defaultResolution: string
  outputFormats: string[]
}

export function resolveImageCapabilities(
  model: WorkspaceModelItem
): ImageStudioCapabilities {
  const lower = model.model_name.toLowerCase()
  const schema =
    model.param_schema && typeof model.param_schema === 'object'
      ? (model.param_schema as Record<string, unknown>)
      : {}

  const isMidjourney = lower.includes('midjourney') || lower.startsWith('mj')
  let refMaxRaw = model.attachment_limits?.max_image_count || 4
  if (typeof schema.reference_max === 'number') {
    refMaxRaw = schema.reference_max
  } else if (typeof schema.max_references === 'number') {
    refMaxRaw = schema.max_references
  }

  let versions: string[] = []
  if (Array.isArray(schema.versions)) {
    versions = schema.versions as string[]
  } else if (isMidjourney) {
    versions = ['v7', 'v6.1', 'niji6']
  }

  let defaultResolutions = ['adaptive', '1K', '2K', '4K']
  let defaultResolution = '1K'
  let defaultSupportsTransparent = !isMidjourney
  if (
    lower.includes('doubao-seedream-5-0-260128') ||
    lower.includes('doubao-seedream-5-0-lite')
  ) {
    defaultResolutions = ['adaptive', '2K', '3K', '4K']
    defaultResolution = '2K'
    defaultSupportsTransparent = false
  } else if (lower.includes('doubao-seedream-4-5')) {
    defaultResolutions = ['adaptive', '2K', '4K']
    defaultResolution = '2K'
    defaultSupportsTransparent = false
  } else if (
    lower.includes('doubao-seedream-5-0-pro') ||
    lower.includes('doubao-seedream-5-0-flash')
  ) {
    defaultResolutions = ['adaptive', '1K', '1.5K', '2K']
    defaultResolution = '1K'
  }
  const resolutions = Array.isArray(schema.resolutions)
    ? (schema.resolutions as string[])
    : defaultResolutions
  if (
    !resolutions.includes(defaultResolution) &&
    resolutions.some((r) => r !== 'adaptive')
  ) {
    defaultResolution =
      resolutions.find((r) => r !== 'adaptive') ?? defaultResolution
  }

  return {
    referenceMax: Math.max(0, Math.min(16, refMaxRaw)),
    supportsTransparent:
      schema.supports_transparent !== undefined
        ? Boolean(schema.supports_transparent) && !isMidjourney
        : defaultSupportsTransparent,
    supportsGif: Boolean(schema.supports_gif) || lower.includes('gif'),
    supportsWebSearch:
      Boolean(schema.supports_web_search) ||
      lower.includes('nano-banana') ||
      lower.includes('gemini'),
    supportsThinking:
      Boolean(schema.supports_thinking) ||
      lower.includes('nano-banana') ||
      lower.includes('gemini'),
    isMidjourney,
    versions,
    ratios: Array.isArray(schema.ratios)
      ? (schema.ratios as string[])
      : ['adaptive', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'],
    resolutions,
    defaultResolution,
    outputFormats: Array.isArray(schema.output_formats)
      ? (schema.output_formats as string[])
      : ['PNG', 'JPEG', 'WEBP', 'SVG', 'GIF'],
  }
}

/**
 * Validates custom aspect ratio `<w>:<h>` enforcing `max(w/h, h/w) <= 3:1` (A13).
 */
export function validateCustomAspectRatio(
  wRaw: string | number,
  hRaw: string | number
): { ok: true; ratio: string } | { ok: false; errorKey: string } {
  const w = Number(wRaw)
  const h = Number(hRaw)
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return { ok: false, errorKey: 'workspace.imageStudio.customRatioInvalid' }
  }
  const factor = Math.max(w / h, h / w)
  if (factor > IMAGE_MAX_ASPECT_FACTOR + 1e-9) {
    return { ok: false, errorKey: 'workspace.imageStudio.customRatioExceeds3' }
  }
  return { ok: true, ratio: `${w}:${h}` }
}

export function validateImageCount(
  count: number
): { ok: true; count: number } | { ok: false; errorKey: string } {
  if (!Number.isInteger(count) || count < 1 || count > IMAGE_MAX_COUNT) {
    return { ok: false, errorKey: 'workspace.imageStudio.countOutOfRange' }
  }
  return { ok: true, count }
}

/**
 * Pure cascade engine for Image Studio (A13):
 * 1. `adaptive` ratio <-> `adaptive` resolution bidirectional sync (leaving adaptive defaults to `1:1` / `1K`)
 * 2. `transparent === true` -> locks `outputFormat = 'PNG'`
 * 3. `mode === 'gif'` -> locks `outputFormat = 'GIF'` & disables `transparent`
 */
export function applyImageParamChange(
  prev: ImageParamsState,
  patch: Partial<ImageParamsState>,
  defaultResolution = '1K'
): ImageParamsState {
  const next: ImageParamsState = { ...prev, ...patch }

  // 1. Adaptive Ratio <-> Adaptive Resolution bidirectional cascade
  if ('ratio' in patch && patch.ratio !== prev.ratio) {
    if (patch.ratio === 'adaptive') {
      next.resolution = 'adaptive'
    } else if (prev.ratio === 'adaptive' && next.resolution === 'adaptive') {
      next.resolution = defaultResolution
    }
  }
  if ('resolution' in patch && patch.resolution !== prev.resolution) {
    if (patch.resolution === 'adaptive') {
      next.ratio = 'adaptive'
    } else if (prev.resolution === 'adaptive' && next.ratio === 'adaptive') {
      next.ratio = '1:1'
    }
  }

  // 2. GIF mode -> locks GIF format
  if ('mode' in patch && patch.mode === 'gif') {
    next.transparent = false
    next.outputFormat = 'GIF'
  } else if (
    'mode' in patch &&
    prev.mode === 'gif' &&
    patch.mode !== 'gif' &&
    next.outputFormat === 'GIF'
  ) {
    next.outputFormat = 'PNG'
  }

  // 3. Transparent background ON -> forces PNG output
  if ('transparent' in patch && patch.transparent) {
    if (next.mode === 'gif') {
      next.mode = 'generate'
    }
    next.outputFormat = 'PNG'
  }
  if (next.transparent) {
    next.outputFormat = 'PNG'
  } else if (next.mode === 'gif') {
    next.outputFormat = 'GIF'
  }

  return next
}

// ============================================================================
// Video Studio 12 Flows & Slot Definitions (A14)
// ============================================================================

export interface VideoSlotSpec {
  slot: string
  labelKey: string
  acceptKinds: Array<'image' | 'video' | 'audio' | 'document'>
  required: boolean
  maxItems: number
  maxDurationSec?: number
}

export interface VideoFlowSpec {
  id: VideoFlow
  labelKey: string
  descKey: string
  slots: VideoSlotSpec[]
}

export const VIDEO_FLOW_SPECS: ReadonlyArray<VideoFlowSpec> = [
  {
    id: 'text',
    labelKey: 'workspace.videoStudio.flows.text',
    descKey: 'workspace.videoStudio.flowDescs.text',
    slots: [],
  },
  {
    id: 'reference',
    labelKey: 'workspace.videoStudio.flows.reference',
    descKey: 'workspace.videoStudio.flowDescs.reference',
    slots: [
      {
        slot: 'referenceImage',
        labelKey: 'workspace.videoStudio.slots.referenceImage',
        acceptKinds: ['image'],
        required: true,
        maxItems: 4,
      },
    ],
  },
  {
    id: 'first-last',
    labelKey: 'workspace.videoStudio.flows.firstLast',
    descKey: 'workspace.videoStudio.flowDescs.firstLast',
    slots: [
      {
        slot: 'firstFrame',
        labelKey: 'workspace.videoStudio.slots.firstFrame',
        acceptKinds: ['image'],
        required: true,
        maxItems: 1,
      },
      {
        slot: 'lastFrame',
        labelKey: 'workspace.videoStudio.slots.lastFrame',
        acceptKinds: ['image'],
        required: true,
        maxItems: 1,
      },
    ],
  },
  {
    id: 'omni',
    labelKey: 'workspace.videoStudio.flows.omni',
    descKey: 'workspace.videoStudio.flowDescs.omni',
    slots: [
      {
        slot: 'referenceImage',
        labelKey: 'workspace.videoStudio.slots.referenceImage',
        acceptKinds: ['image'],
        required: false,
        maxItems: 4,
      },
      {
        slot: 'referenceVideo',
        labelKey: 'workspace.videoStudio.slots.referenceVideo',
        acceptKinds: ['video'],
        required: false,
        maxItems: 1,
        maxDurationSec: VIDEO_MAX_SLOT_DURATION_SEC,
      },
      {
        slot: 'referenceAudio',
        labelKey: 'workspace.videoStudio.slots.referenceAudio',
        acceptKinds: ['audio'],
        required: false,
        maxItems: 1,
        maxDurationSec: VIDEO_MAX_SLOT_DURATION_SEC,
      },
    ],
  },
  {
    id: 'digital-human',
    labelKey: 'workspace.videoStudio.flows.digitalHuman',
    descKey: 'workspace.videoStudio.flowDescs.digitalHuman',
    slots: [
      {
        slot: 'personImage',
        labelKey: 'workspace.videoStudio.slots.personImage',
        acceptKinds: ['image'],
        required: true,
        maxItems: 1,
      },
      {
        slot: 'referenceAudio',
        labelKey: 'workspace.videoStudio.slots.referenceAudio',
        acceptKinds: ['audio'],
        required: true,
        maxItems: 1,
        maxDurationSec: VIDEO_MAX_SLOT_DURATION_SEC,
      },
    ],
  },
  {
    id: 'motion',
    labelKey: 'workspace.videoStudio.flows.motion',
    descKey: 'workspace.videoStudio.flowDescs.motion',
    slots: [
      {
        slot: 'personImage',
        labelKey: 'workspace.videoStudio.slots.personImage',
        acceptKinds: ['image'],
        required: true,
        maxItems: 1,
      },
      {
        slot: 'referenceVideo',
        labelKey: 'workspace.videoStudio.slots.motionVideo',
        acceptKinds: ['video'],
        required: true,
        maxItems: 1,
        maxDurationSec: VIDEO_MAX_SLOT_DURATION_SEC,
      },
    ],
  },
  {
    id: 'replace',
    labelKey: 'workspace.videoStudio.flows.replace',
    descKey: 'workspace.videoStudio.flowDescs.replace',
    slots: [
      {
        slot: 'referenceVideo',
        labelKey: 'workspace.videoStudio.slots.referenceVideo',
        acceptKinds: ['video'],
        required: true,
        maxItems: 1,
        maxDurationSec: VIDEO_MAX_SLOT_DURATION_SEC,
      },
      {
        slot: 'referenceImage',
        labelKey: 'workspace.videoStudio.slots.replaceSubject',
        acceptKinds: ['image'],
        required: true,
        maxItems: 1,
      },
    ],
  },
  {
    id: 'upscale',
    labelKey: 'workspace.videoStudio.flows.upscale',
    descKey: 'workspace.videoStudio.flowDescs.upscale',
    slots: [
      {
        slot: 'referenceVideo',
        labelKey: 'workspace.videoStudio.slots.referenceVideo',
        acceptKinds: ['video'],
        required: true,
        maxItems: 1,
        maxDurationSec: VIDEO_MAX_SLOT_DURATION_SEC,
      },
    ],
  },
  {
    id: 'mv',
    labelKey: 'workspace.videoStudio.flows.mv',
    descKey: 'workspace.videoStudio.flowDescs.mv',
    slots: [
      {
        slot: 'referenceAudio',
        labelKey: 'workspace.videoStudio.slots.referenceAudio',
        acceptKinds: ['audio'],
        required: true,
        maxItems: 1,
        maxDurationSec: VIDEO_MAX_SLOT_DURATION_SEC,
      },
      {
        slot: 'referenceImage',
        labelKey: 'workspace.videoStudio.slots.referenceImage',
        acceptKinds: ['image'],
        required: true,
        maxItems: 4,
      },
    ],
  },
  {
    id: 'drama',
    labelKey: 'workspace.videoStudio.flows.drama',
    descKey: 'workspace.videoStudio.flowDescs.drama',
    slots: [
      {
        slot: 'referenceImage',
        labelKey: 'workspace.videoStudio.slots.characterSheet',
        acceptKinds: ['image'],
        required: false,
        maxItems: 4,
      },
      {
        slot: 'referenceDoc',
        labelKey: 'workspace.videoStudio.slots.scriptDoc',
        acceptKinds: ['document'],
        required: false,
        maxItems: 1,
      },
    ],
  },
  {
    id: 'edit',
    labelKey: 'workspace.videoStudio.flows.edit',
    descKey: 'workspace.videoStudio.flowDescs.edit',
    slots: [
      {
        slot: 'referenceVideo',
        labelKey: 'workspace.videoStudio.slots.referenceVideo',
        acceptKinds: ['video'],
        required: true,
        maxItems: 1,
        maxDurationSec: VIDEO_MAX_SLOT_DURATION_SEC,
      },
    ],
  },
  {
    id: 'extend',
    labelKey: 'workspace.videoStudio.flows.extend',
    descKey: 'workspace.videoStudio.flowDescs.extend',
    slots: [
      {
        slot: 'referenceVideo',
        labelKey: 'workspace.videoStudio.slots.referenceVideo',
        acceptKinds: ['video'],
        required: true,
        maxItems: 1,
        maxDurationSec: VIDEO_MAX_SLOT_DURATION_SEC,
      },
    ],
  },
]

export const VIDEO_FLOW_MAP = new Map<VideoFlow, VideoFlowSpec>(
  VIDEO_FLOW_SPECS.map((f) => [f.id, f])
)

export function resolveSmartDurationMaxSec(modelName: string): number {
  const lower = (modelName || '').trim().toLowerCase()
  switch (lower) {
    case 'doubao-seedance-1-0-pro-250528':
    case 'doubao-seedance-1-0-lite-t2v':
    case 'doubao-seedance-1-0-lite-i2v':
    case 'doubao-seedance-1-5-pro-251215':
      return 12
    case 'doubao-seedance-2-0-260128':
    case 'doubao-seedance-2-0-fast-260128':
    case 'doubao-seedance-2-0-mini-260615':
      return 15
    case 'doubao-seedance-2-5-260628':
      return 30
    default:
      break
  }
  if (
    lower.includes('seedance-1-0') ||
    lower.includes('seedance-1.0') ||
    lower.includes('seedance-1-5') ||
    lower.includes('seedance-1.5')
  ) {
    return 12
  }
  if (
    lower.includes('seedance-2-0') ||
    lower.includes('seedance-2.0') ||
    lower.includes('sora')
  ) {
    return 15
  }
  if (lower.includes('seedance-2-5') || lower.includes('seedance-2.5')) {
    return 30
  }
  return VIDEO_SMART_DURATION_CAP_SEC
}

export function supportsSmartDuration(model: WorkspaceModelItem): boolean {
  const schema =
    model.param_schema && typeof model.param_schema === 'object'
      ? (model.param_schema as Record<string, unknown>)
      : {}
  if (typeof schema.supports_smart_duration === 'boolean') {
    return schema.supports_smart_duration
  }
  const lower = model.model_name.toLowerCase()
  return (
    lower.includes('seedance') ||
    lower.includes('wan') ||
    lower.includes('kling') ||
    lower.includes('vidu') ||
    lower.includes('sora')
  )
}

export function resolveAudioSubMode(
  model: WorkspaceModelItem
): 'music' | 'tts' {
  const schema =
    model.param_schema && typeof model.param_schema === 'object'
      ? (model.param_schema as Record<string, unknown>)
      : {}
  if (schema.audio_mode === 'music' || schema.audio_mode === 'tts') {
    return schema.audio_mode
  }
  const lower = `${model.model_name} ${model.display_name}`.toLowerCase()
  if (
    lower.includes('suno') ||
    lower.includes('music') ||
    lower.includes('udio') ||
    lower.includes('hailuo') ||
    lower.includes('歌曲') ||
    lower.includes('音乐')
  ) {
    return 'music'
  }
  return 'tts'
}

export function resolveMusicVersions(model: WorkspaceModelItem): string[] {
  const schema =
    model.param_schema && typeof model.param_schema === 'object'
      ? (model.param_schema as Record<string, unknown>)
      : {}
  if (Array.isArray(schema.versions) && schema.versions.length > 0) {
    return schema.versions.map(String)
  }
  const lower = `${model.model_name} ${model.display_name}`.toLowerCase()
  if (
    lower.includes('music-2.5') ||
    lower.includes('hailuo') ||
    lower.includes('minimax')
  ) {
    return ['music-2.5+', 'music-2.5']
  }
  return ['chirp-v4', 'chirp-v3-5', 'chirp-v3-0']
}
