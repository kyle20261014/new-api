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
export const IMAGE_GIF_FRAME_OPTIONS = [4, 6, 9, 12, 16] as const
export const IMAGE_GIF_INTERVAL_MIN_MS = 100
export const IMAGE_GIF_INTERVAL_MAX_MS = 1000
export const IMAGE_GIF_INTERVAL_PRESETS = [
  100, 150, 200, 300, 500, 800, 1000,
] as const
export const VIDEO_MAX_SLOT_DURATION_SEC = 300
export const VIDEO_SMART_DURATION_CAP_SEC = 30
export const AUDIO_MAX_COUNT = 10
export const AUDIO_TTS_MAX_COUNT = 50
export const AUDIO_SAMPLE_RATES = [16000, 24000, 32000, 44100, 48000] as const
export const HAILUO_VALID_BITRATES = [64000, 128000, 192000, 256000] as const
export const TTS_EMOTION_OPTIONS = [
  'auto',
  'happy',
  'sad',
  'angry',
  'fear',
  'surprised',
  'calm',
] as const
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
  gifFrames: number // 4 | 6 | 9 | 12 | 16
  gifIntervalMs: number // 100..1000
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
  gifFrames: 9,
  gifIntervalMs: 200,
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
  supportsQuality: boolean
  supportsComplexity: boolean
  supportsMode: boolean
  supportsWebSearch: boolean
  supportsThinking: boolean
  isMidjourney: boolean
  qualities: string[]
  complexities: string[]
  modes: string[]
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
  const isSeedream = lower.includes('seedream') || lower.includes('doubao')
  let refMaxRaw = model.attachment_limits?.max_image_count || 4
  if (typeof schema.reference_max === 'number') {
    refMaxRaw = schema.reference_max
  } else if (typeof schema.max_references === 'number') {
    refMaxRaw = schema.max_references
  }
  const referenceMax = Math.max(0, Math.min(16, refMaxRaw))

  let versions: string[] = []
  if (Array.isArray(schema.versions)) {
    versions = schema.versions.map(String)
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
    ? schema.resolutions.map(String)
    : defaultResolutions
  if (
    !resolutions.includes(defaultResolution) &&
    resolutions.some((r) => r !== 'adaptive')
  ) {
    defaultResolution =
      resolutions.find((r) => r !== 'adaptive') ?? defaultResolution
  }

  const supportsGif =
    schema.supports_gif !== undefined
      ? Boolean(schema.supports_gif)
      : lower.includes('gif')

  const qualities = Array.isArray(schema.qualities)
    ? schema.qualities.map(String)
    : ['standard', 'hd']
  let supportsQuality = !isSeedream
  if (schema.supports_quality !== undefined) {
    supportsQuality = Boolean(schema.supports_quality)
  } else if (Array.isArray(schema.qualities)) {
    supportsQuality = schema.qualities.length > 0
  }

  const complexities = Array.isArray(schema.complexities)
    ? schema.complexities.map(String)
    : ['standard', 'high']
  let supportsComplexity = !isSeedream
  if (schema.supports_complexity !== undefined) {
    supportsComplexity = Boolean(schema.supports_complexity)
  } else if (Array.isArray(schema.complexities)) {
    supportsComplexity = schema.complexities.length > 0
  }

  const rawModes = Array.isArray(schema.modes)
    ? schema.modes.map(String)
    : [
        'generate',
        ...(referenceMax > 0 ? ['edit'] : []),
        ...(supportsGif ? ['gif'] : []),
      ]
  const modes = rawModes.filter((m) => (m === 'gif' ? supportsGif : true))
  const supportsMode =
    schema.supports_mode !== undefined
      ? Boolean(schema.supports_mode) && modes.length > 0
      : modes.length > 1

  const rawFormats = Array.isArray(schema.output_formats)
    ? schema.output_formats.map((f) => String(f).toUpperCase())
    : ['PNG', 'JPEG', 'WEBP', 'SVG', ...(supportsGif ? ['GIF'] : [])]
  const outputFormats = rawFormats.filter((fmt) =>
    fmt === 'GIF' ? supportsGif : true
  )

  return {
    referenceMax,
    supportsTransparent:
      schema.supports_transparent !== undefined
        ? Boolean(schema.supports_transparent) && !isMidjourney
        : defaultSupportsTransparent,
    supportsGif,
    supportsQuality,
    supportsComplexity,
    supportsMode,
    supportsWebSearch:
      schema.supports_web_search !== undefined
        ? Boolean(schema.supports_web_search)
        : lower.includes('nano-banana') || lower.includes('gemini'),
    supportsThinking:
      schema.supports_thinking !== undefined
        ? Boolean(schema.supports_thinking)
        : lower.includes('nano-banana') || lower.includes('gemini'),
    isMidjourney,
    qualities,
    complexities,
    modes,
    versions,
    ratios: Array.isArray(schema.ratios)
      ? schema.ratios.map(String)
      : ['adaptive', '1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9'],
    resolutions,
    defaultResolution,
    outputFormats: outputFormats.length > 0 ? outputFormats : ['PNG'],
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

export interface VideoStudioCapabilities {
  flows: VideoFlow[]
  durations: number[]
  ratios: string[]
  resolutions: string[]
  maxCount: number
  supportsSmartDuration: boolean
  supportsCamera: boolean
  supportsReferenceLink: boolean
  supportsReferenceDoc: boolean
  docFlows: VideoFlow[]
}

const DEFAULT_VIDEO_DOC_FLOWS: VideoFlow[] = [
  'reference',
  'omni',
  'digital-human',
  'mv',
  'drama',
  'edit',
]

export function resolveVideoCapabilities(
  model: WorkspaceModelItem
): VideoStudioCapabilities {
  const schema =
    model.param_schema && typeof model.param_schema === 'object'
      ? (model.param_schema as Record<string, unknown>)
      : {}
  const lower = model.model_name.toLowerCase()

  let rawFlows: unknown[] | null = null
  if (Array.isArray(schema.flows)) {
    rawFlows = schema.flows
  } else if (Array.isArray(schema.modes)) {
    rawFlows = schema.modes
  }
  const flows: VideoFlow[] = rawFlows
    ? (rawFlows
        .map((v) => String(v).trim().toLowerCase() as VideoFlow)
        .filter((f) => VIDEO_FLOW_MAP.has(f)) as VideoFlow[])
    : VIDEO_FLOW_SPECS.map((s) => s.id)

  const rawDurations = Array.isArray(schema.durations)
    ? schema.durations
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n) && n > 0)
    : [4, 5, 8, 10, 15, 20, 30]

  let rawRatios = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9']
  if (Array.isArray(schema.ratios)) {
    rawRatios = schema.ratios.map(String)
  } else if (Array.isArray(schema.aspect_ratios)) {
    rawRatios = schema.aspect_ratios.map(String)
  }

  const rawResolutions = Array.isArray(schema.resolutions)
    ? schema.resolutions.map(String)
    : ['720p', '1080p', '4K']

  const maxCount =
    typeof schema.max_count === 'number' && Number.isFinite(schema.max_count)
      ? Math.max(1, Math.min(4, Math.trunc(schema.max_count)))
      : 4

  let supportsCamera = !lower.includes('upscale')
  if (schema.supports_camera !== undefined) {
    supportsCamera = Boolean(schema.supports_camera)
  } else if (schema.supports_camera_plaza !== undefined) {
    supportsCamera = Boolean(schema.supports_camera_plaza)
  }

  const supportsReferenceLink =
    schema.supports_reference_link !== undefined
      ? Boolean(schema.supports_reference_link)
      : true

  const supportsReferenceDoc =
    schema.supports_reference_doc !== undefined
      ? Boolean(schema.supports_reference_doc)
      : true

  const docFlows: VideoFlow[] = Array.isArray(schema.doc_flows)
    ? (schema.doc_flows
        .map((v) => String(v).trim().toLowerCase() as VideoFlow)
        .filter((f) => VIDEO_FLOW_MAP.has(f)) as VideoFlow[])
    : DEFAULT_VIDEO_DOC_FLOWS

  return {
    flows: flows.length > 0 ? flows : VIDEO_FLOW_SPECS.map((s) => s.id),
    durations: rawDurations.length > 0 ? rawDurations : [5, 10],
    ratios: rawRatios.length > 0 ? rawRatios : ['16:9'],
    resolutions: rawResolutions.length > 0 ? rawResolutions : ['1080p'],
    maxCount,
    supportsSmartDuration: supportsSmartDuration(model),
    supportsCamera,
    supportsReferenceLink,
    supportsReferenceDoc,
    docFlows,
  }
}

export function resolveVideoFlowSlots(
  flow: VideoFlow,
  caps: VideoStudioCapabilities
): VideoSlotSpec[] {
  const base = VIDEO_FLOW_MAP.get(flow)?.slots ?? []
  if (
    !caps.supportsReferenceDoc ||
    !caps.docFlows.includes(flow) ||
    base.some((s) => s.slot === 'referenceDoc')
  ) {
    return base
  }
  return [
    ...base,
    {
      slot: 'referenceDoc',
      labelKey: 'workspace.videoStudio.slots.scriptDoc',
      acceptKinds: ['document'],
      required: false,
      maxItems: 1,
    },
  ]
}

export interface AudioStudioCapabilities {
  defaultSubMode: 'music' | 'tts'
  supportsSubModeSwitch: boolean
  musicVersions: string[]
  sampleRates: number[]
  bitrates: number[]
  supportsSampleRate: boolean
  supportsBitrate: boolean
  supportsVocalGender: boolean
  musicMaxCount: number
  ttsMaxCount: number
}

export function resolveAudioCapabilities(
  model: WorkspaceModelItem
): AudioStudioCapabilities {
  const schema =
    model.param_schema && typeof model.param_schema === 'object'
      ? (model.param_schema as Record<string, unknown>)
      : {}

  const defaultSubMode = resolveAudioSubMode(model)
  const supportsSubModeSwitch =
    Boolean(schema.supports_both_modes) ||
    (Array.isArray(schema.audio_modes) && schema.audio_modes.length > 1)

  const sampleRates = Array.isArray(schema.sample_rates)
    ? schema.sample_rates
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n) && n > 0)
    : [...AUDIO_SAMPLE_RATES]

  const bitrates = Array.isArray(schema.bitrates)
    ? schema.bitrates
        .map((v) => Number(v))
        .filter((n) => Number.isFinite(n) && n > 0)
    : [...HAILUO_VALID_BITRATES]

  const supportsSampleRate =
    schema.supports_sample_rate !== undefined
      ? Boolean(schema.supports_sample_rate)
      : sampleRates.length > 0

  const supportsBitrate =
    schema.supports_bitrate !== undefined
      ? Boolean(schema.supports_bitrate)
      : bitrates.length > 0

  const supportsVocalGender =
    schema.supports_vocal_gender !== undefined
      ? Boolean(schema.supports_vocal_gender)
      : true

  const musicMaxCount =
    typeof schema.music_max_count === 'number'
      ? Math.max(1, Math.min(AUDIO_MAX_COUNT, Math.trunc(schema.music_max_count)))
      : AUDIO_MAX_COUNT

  const ttsMaxCount =
    typeof schema.tts_max_count === 'number'
      ? Math.max(1, Math.min(AUDIO_TTS_MAX_COUNT, Math.trunc(schema.tts_max_count)))
      : AUDIO_TTS_MAX_COUNT

  return {
    defaultSubMode,
    supportsSubModeSwitch,
    musicVersions: resolveMusicVersions(model),
    sampleRates: sampleRates.length > 0 ? sampleRates : [...AUDIO_SAMPLE_RATES],
    bitrates: bitrates.length > 0 ? bitrates : [...HAILUO_VALID_BITRATES],
    supportsSampleRate,
    supportsBitrate,
    supportsVocalGender,
    musicMaxCount,
    ttsMaxCount,
  }
}
