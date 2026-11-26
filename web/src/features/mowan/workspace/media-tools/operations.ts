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
import type {
  ChatMediaTarget,
  ChatTargetSelector,
  MediaCategory,
  MediaKind,
  MediaOperationDefinition,
  MediaOperationId,
  MediaOperationParams,
} from './types'

/**
 * Authoritative frontend catalog of ALL 18 media operations (A10 / A11):
 * - Probe (1): query
 * - Image (6): convert, compress, resize, crop, rotate, flip
 * - Video (10): trim, gif, extract, mute, dub, bgm, speed, join, screenshot, reverse
 * - Audio (1): volume
 */
export const MEDIA_OPERATIONS: readonly MediaOperationDefinition[] = [
  {
    id: 'query',
    category: 'probe',
    inputMedia: 'any',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'info',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.query.label',
    helpTitleKey: 'workspace.mediaTools.op.query.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.query.helpDesc',
  },
  {
    id: 'convert',
    category: 'image',
    inputMedia: 'image',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'image',
    clientCanvas: true,
    labelKey: 'workspace.mediaTools.op.convert.label',
    helpTitleKey: 'workspace.mediaTools.op.convert.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.convert.helpDesc',
  },
  {
    id: 'compress',
    category: 'image',
    inputMedia: 'image',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'image',
    clientCanvas: true,
    labelKey: 'workspace.mediaTools.op.compress.label',
    helpTitleKey: 'workspace.mediaTools.op.compress.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.compress.helpDesc',
  },
  {
    id: 'resize',
    category: 'image',
    inputMedia: 'image',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'image',
    clientCanvas: true,
    labelKey: 'workspace.mediaTools.op.resize.label',
    helpTitleKey: 'workspace.mediaTools.op.resize.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.resize.helpDesc',
  },
  {
    id: 'crop',
    category: 'image',
    inputMedia: 'image',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'image',
    clientCanvas: true,
    labelKey: 'workspace.mediaTools.op.crop.label',
    helpTitleKey: 'workspace.mediaTools.op.crop.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.crop.helpDesc',
  },
  {
    id: 'rotate',
    category: 'image',
    inputMedia: 'image',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'image',
    clientCanvas: true,
    labelKey: 'workspace.mediaTools.op.rotate.label',
    helpTitleKey: 'workspace.mediaTools.op.rotate.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.rotate.helpDesc',
  },
  {
    id: 'flip',
    category: 'image',
    inputMedia: 'image',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'image',
    clientCanvas: true,
    labelKey: 'workspace.mediaTools.op.flip.label',
    helpTitleKey: 'workspace.mediaTools.op.flip.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.flip.helpDesc',
  },
  {
    id: 'trim',
    category: 'video',
    inputMedia: 'video',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'video',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.trim.label',
    helpTitleKey: 'workspace.mediaTools.op.trim.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.trim.helpDesc',
  },
  {
    id: 'gif',
    category: 'video',
    inputMedia: 'video',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'image',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.gif.label',
    helpTitleKey: 'workspace.mediaTools.op.gif.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.gif.helpDesc',
  },
  {
    id: 'extract',
    category: 'video',
    inputMedia: 'video',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'audio',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.extract.label',
    helpTitleKey: 'workspace.mediaTools.op.extract.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.extract.helpDesc',
  },
  {
    id: 'mute',
    category: 'video',
    inputMedia: 'video',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'video',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.mute.label',
    helpTitleKey: 'workspace.mediaTools.op.mute.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.mute.helpDesc',
  },
  {
    id: 'dub',
    category: 'video',
    inputMedia: 'video',
    secondaryType: 'audio',
    minInputs: 2,
    maxInputs: 2,
    outputMedia: 'video',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.dub.label',
    helpTitleKey: 'workspace.mediaTools.op.dub.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.dub.helpDesc',
  },
  {
    id: 'bgm',
    category: 'video',
    inputMedia: 'video',
    secondaryType: 'audio',
    minInputs: 2,
    maxInputs: 2,
    outputMedia: 'video',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.bgm.label',
    helpTitleKey: 'workspace.mediaTools.op.bgm.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.bgm.helpDesc',
  },
  {
    id: 'speed',
    category: 'video',
    inputMedia: 'video',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'video',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.speed.label',
    helpTitleKey: 'workspace.mediaTools.op.speed.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.speed.helpDesc',
  },
  {
    id: 'join',
    category: 'video',
    inputMedia: 'video',
    minInputs: 2,
    maxInputs: 10,
    outputMedia: 'video',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.join.label',
    helpTitleKey: 'workspace.mediaTools.op.join.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.join.helpDesc',
  },
  {
    id: 'screenshot',
    category: 'video',
    inputMedia: 'video',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'image',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.screenshot.label',
    helpTitleKey: 'workspace.mediaTools.op.screenshot.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.screenshot.helpDesc',
  },
  {
    id: 'reverse',
    category: 'video',
    inputMedia: 'video',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'video',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.reverse.label',
    helpTitleKey: 'workspace.mediaTools.op.reverse.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.reverse.helpDesc',
  },
  {
    id: 'volume',
    category: 'audio',
    inputMedia: 'audio',
    minInputs: 1,
    maxInputs: 1,
    outputMedia: 'audio',
    clientCanvas: false,
    labelKey: 'workspace.mediaTools.op.volume.label',
    helpTitleKey: 'workspace.mediaTools.op.volume.helpTitle',
    helpDescKey: 'workspace.mediaTools.op.volume.helpDesc',
  },
] as const

export const MEDIA_OPERATION_MAP: Record<
  MediaOperationId,
  MediaOperationDefinition
> = Object.fromEntries(MEDIA_OPERATIONS.map((op) => [op.id, op])) as Record<
  MediaOperationId,
  MediaOperationDefinition
>

export function getOperationsByCategory(
  category: MediaCategory
): MediaOperationDefinition[] {
  return MEDIA_OPERATIONS.filter((op) => op.category === category)
}

export function getDefaultOperationForMedia(mediaType?: MediaKind): {
  category: MediaCategory
  operation: MediaOperationId
} {
  if (mediaType === 'image') {
    return { category: 'image', operation: 'compress' }
  }
  if (mediaType === 'video') {
    return { category: 'video', operation: 'trim' }
  }
  if (mediaType === 'audio') {
    return { category: 'audio', operation: 'volume' }
  }
  return { category: 'probe', operation: 'query' }
}

export function getDefaultParamsForOperation(
  op: MediaOperationId
): MediaOperationParams {
  switch (op) {
    case 'convert':
      return { format: 'webp', quality: 90 }
    case 'compress':
      return { format: 'jpeg', quality: 75 }
    case 'resize':
      return { width: 1024, keep_aspect: true, format: 'png' }
    case 'crop':
      return { x: 0, y: 0, width: 512, height: 512, format: 'png' }
    case 'rotate':
      return { degrees: 90, format: 'png' }
    case 'flip':
      return { direction: 'horizontal', format: 'png' }
    case 'trim':
      return { start_sec: 0, end_sec: 5 }
    case 'gif':
      return { start_sec: 0, duration_sec: 5, fps: 12, width: 480 }
    case 'extract':
      return { format: 'mp3' }
    case 'dub':
      return { mode: 'replace', dub_volume: 1.0, original_volume: 0.3 }
    case 'bgm':
      return { bgm_volume: 0.3, original_volume: 1.0 }
    case 'speed':
      return { speed: 1.5 }
    case 'screenshot':
      return { timestamp_sec: 0, format: 'png' }
    case 'volume':
      return { volume: 1.2, format: 'mp3' }
    default:
      return {}
  }
}

function matchesMediaType(
  actual: MediaKind,
  required: MediaKind | 'any'
): boolean {
  if (required === 'any') return true
  return actual === required
}

/**
 * Frontend mirror of `mediaworker.ResolveChatMediaTargets` for bidirectional
 * in-chat media binding (A11): seamlessly resolves targets across BOTH user-uploaded
 * `chat_attachment` items AND AI-generated `chat_generated` items in the conversation.
 */
export function resolveBidirectionalChatMediaTargets(
  operation: MediaOperationId,
  candidates: ChatMediaTarget[],
  selector: ChatTargetSelector = {}
): { targets: ChatMediaTarget[]; error?: string } {
  const spec = MEDIA_OPERATION_MAP[operation]
  if (!spec) {
    return { targets: [], error: `Unsupported operation: ${operation}` }
  }
  if (candidates.length === 0) {
    return { targets: [], error: 'No media targets available in conversation' }
  }

  const byId = new Map<string, ChatMediaTarget>()
  for (const item of candidates) {
    byId.set(item.id, item)
  }

  if (selector.target_ids && selector.target_ids.length > 0) {
    const selected: ChatMediaTarget[] = []
    for (const id of selector.target_ids) {
      const found = byId.get(id)
      if (!found) {
        return { targets: [], error: `Target ${id} not found` }
      }
      selected.push(found)
    }
    if (selected.length < spec.minInputs || selected.length > spec.maxInputs) {
      return {
        targets: [],
        error: `Operation ${spec.id} requires ${spec.minInputs}-${spec.maxInputs} inputs`,
      }
    }
    if (!matchesMediaType(selected[0].media_type, spec.inputMedia)) {
      return {
        targets: [],
        error: `Primary input must be ${spec.inputMedia}`,
      }
    }
    if (
      spec.secondaryType &&
      selected[1] &&
      !matchesMediaType(selected[1].media_type, spec.secondaryType)
    ) {
      return {
        targets: [],
        error: `Secondary input must be ${spec.secondaryType}`,
      }
    }
    return { targets: selected }
  }

  const preferred = selector.preferred_origin || ''
  const ranked = [...candidates].sort((a, b) => {
    if (preferred) {
      const aPref = a.source_origin === preferred ? 1 : 0
      const bPref = b.source_origin === preferred ? 1 : 0
      if (aPref !== bPref) return bPref - aPref
    }
    return (b.created_at ?? 0) - (a.created_at ?? 0)
  })

  if (spec.secondaryType) {
    const primary = ranked.find((t) =>
      matchesMediaType(t.media_type, spec.inputMedia)
    )
    const secondary = ranked.find(
      (t) =>
        t.id !== primary?.id &&
        matchesMediaType(t.media_type, spec.secondaryType as MediaKind)
    )
    if (!primary || !secondary) {
      return {
        targets: [],
        error: `Operation ${spec.id} requires both ${spec.inputMedia} and ${spec.secondaryType}`,
      }
    }
    return { targets: [primary, secondary] }
  }

  if (spec.minInputs > 1) {
    const matched = ranked
      .filter((t) => matchesMediaType(t.media_type, spec.inputMedia))
      .slice(0, spec.maxInputs)
    if (matched.length < spec.minInputs) {
      return {
        targets: [],
        error: `Operation ${spec.id} requires at least ${spec.minInputs} ${spec.inputMedia} items`,
      }
    }
    return { targets: matched }
  }

  const single = ranked.find((t) =>
    matchesMediaType(t.media_type, spec.inputMedia)
  )
  if (!single) {
    return {
      targets: [],
      error: `No compatible ${spec.inputMedia} target found`,
    }
  }
  return { targets: [single] }
}
