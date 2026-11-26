import { CHANNEL_STRATEGIES, getDemoChannels } from '../../data/channels'
import type { IndependentNode } from '../../data/source-independent-state'
import { allowedParamOptions } from '../../lib/param-display'
import {
  CANVAS_NODE_LIMITS,
  canvasNodeFields,
  canvasNodeFieldValues,
  canvasNodeMaterialLimit,
  canvasNodeModel,
  canvasNodeReferenceSlots,
} from './canvas-node-helpers'

type Material = { id: string; assetId?: string; kind: string }
const keys = new Set([
  'title',
  'assetId',
  'assetIdsJSON',
  'assetSlotsJSON',
  'modelId',
  'sourceNodeType',
  'genCount',
  'referenceMode',
  'splitCount',
  'outputLang',
  'storyboard',
  'storyboardMode',
  'delimiter',
  'voiceId',
  'voiceName',
  'channelId',
  'channelStrategy',
])
const plain = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const safeId = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= 200 &&
  !/^(?:https?:|blob:|data:)/i.test(value) &&
  !['__proto__', 'constructor', 'prototype'].includes(value)
const fail = (field: string): never => {
  throw new Error(`canvas-local-json: node params ${field}`)
}

/** The local v1 format has a deliberate whitelist; generated outputs/URLs never cross it. */
export function canvasNodeJSONParams(
  node: IndependentNode,
  value: unknown,
  materials?: readonly Material[]
): Record<string, string> {
  if (!plain(value)) return fail('object')
  const params: Record<string, string> = {}
  for (const [key, content] of Object.entries(value)) {
    if (
      (!keys.has(key) && !key.startsWith('modelParam.')) ||
      typeof content !== 'string'
    ) {
      return fail(key)
    }
    if (content.length > CANVAS_NODE_LIMITS.text) return fail(key)
    params[key] = content
  }
  const configured = { ...node, params }
  if (params.title && params.title.length > 100) return fail('title')
  if (params.modelId && !canvasNodeModel(configured)) return fail('modelId')
  if (
    params.sourceNodeType &&
    (params.sourceNodeType !== 'fantui' ||
      node.kind !== 'text' ||
      node.stage !== 'generate')
  ) {
    return fail('sourceNodeType')
  }
  if (
    params.genCount !== undefined &&
    (node.kind === 'text' ||
      node.stage !== 'generate' ||
      !/^\d+$/.test(params.genCount) ||
      Number(params.genCount) < 1 ||
      Number(params.genCount) > CANVAS_NODE_LIMITS.genCount)
  ) {
    return fail('genCount')
  }
  if (
    params.splitCount !== undefined &&
    (node.kind !== 'text' ||
      params.sourceNodeType === 'fantui' ||
      !/^\d+$/.test(params.splitCount) ||
      Number(params.splitCount) > CANVAS_NODE_LIMITS.splitCount)
  ) {
    return fail('splitCount')
  }
  if (
    params.referenceMode !== undefined &&
    (node.kind !== 'text' ||
      params.sourceNodeType === 'fantui' ||
      !['smart', 'plain'].includes(params.referenceMode))
  ) {
    return fail('referenceMode')
  }
  if (
    params.outputLang !== undefined &&
    (params.sourceNodeType !== 'fantui' ||
      !['zh', 'en'].includes(params.outputLang))
  ) {
    return fail('outputLang')
  }
  const mode = params.storyboardMode ?? 'off'
  if (
    !['off', 'ai', 'newline', 'byimage'].includes(mode) ||
    (mode !== 'off' && !['image', 'video'].includes(node.kind)) ||
    (mode === 'byimage' && node.kind !== 'video')
  ) {
    return fail('storyboardMode')
  }
  if (
    mode !== 'off' &&
    params.genCount !== undefined &&
    params.genCount !== '1'
  ) {
    return fail('storyboard count')
  }
  if (
    params.storyboard !== undefined &&
    !['true', 'false'].includes(params.storyboard)
  ) {
    return fail('storyboard')
  }
  if (
    params.storyboard !== undefined &&
    (params.storyboard === 'true') !== (mode !== 'off')
  ) {
    return fail('storyboard mode')
  }
  for (const name of ['voiceId', 'voiceName']) {
    if (params[name] && params[name].length > 200) return fail(name)
  }
  if (params.voiceId && !safeId(params.voiceId)) return fail('voiceId')
  if (
    params.channelId &&
    !getDemoChannels(params.modelId ?? '').some(
      (item) => item.id === params.channelId
    )
  ) {
    return fail('channelId')
  }
  if (
    params.channelStrategy &&
    !CHANNEL_STRATEGIES.some((item) => item.id === params.channelStrategy)
  ) {
    return fail('channelStrategy')
  }
  if (params.channelId && params.channelStrategy) {
    return fail('channel selection')
  }
  const fields = canvasNodeFields(configured)
  const values = canvasNodeFieldValues(configured)
  for (const key of Object.keys(params).filter((key) =>
    key.startsWith('modelParam.')
  )) {
    const field = fields.find((field) => `modelParam.${field.key}` === key)
    if (!field) return fail(key)
    const options = allowedParamOptions(field, values)
    if (options.length && !options.includes(params[key])) return fail(key)
    if (field.kind === 'number') {
      const number = Number(params[key])
      if (
        !Number.isFinite(number) ||
        (field.min !== undefined && number < field.min) ||
        (field.max !== undefined && number > field.max)
      ) {
        return fail(key)
      }
      if (
        field.step &&
        Math.abs(
          (number - (field.min ?? 0)) / field.step -
            Math.round((number - (field.min ?? 0)) / field.step)
        ) > 1e-7
      ) {
        return fail(key)
      }
    }
  }
  let ids: string[] = []
  if (params.assetIdsJSON !== undefined) {
    let decoded: unknown
    try {
      decoded = JSON.parse(params.assetIdsJSON)
    } catch {
      return fail('assetIdsJSON')
    }
    if (
      !Array.isArray(decoded) ||
      !decoded.every(safeId) ||
      new Set(decoded).size !== decoded.length
    ) {
      return fail('assetIdsJSON')
    }
    ids = decoded
  } else if (params.assetId) ids = [params.assetId]
  if (
    params.assetId &&
    (!safeId(params.assetId) || !ids.includes(params.assetId))
  ) {
    return fail('assetId')
  }
  const selected = ids.map((id) =>
    materials?.find((material) => (material.assetId || material.id) === id)
  )
  if (materials && selected.some((material) => !material)) {
    return fail('unknown material')
  }
  if (
    params.assetId &&
    Object.keys(params).every((key) => key === 'title' || key === 'assetId')
  ) {
    if (materials && selected[0]?.kind !== node.kind) {
      return fail('legacy material kind')
    }
    return params
  }
  if (materials) {
    for (const kind of ['image', 'video', 'audio', 'document'] as const) {
      if (mode === 'byimage' && kind === 'image') continue
      if (
        selected.filter((material) => material?.kind === kind).length >
        canvasNodeMaterialLimit(configured, kind)
      ) {
        return fail('material count')
      }
    }
  }
  if (params.assetSlotsJSON !== undefined) {
    let slots: unknown
    try {
      slots = JSON.parse(params.assetSlotsJSON)
    } catch {
      return fail('assetSlotsJSON')
    }
    if (!plain(slots)) return fail('assetSlotsJSON')
    const definitions = canvasNodeReferenceSlots(configured)
    for (const [id, slot] of Object.entries(slots)) {
      const definition = definitions.find((item) => item.key === slot)
      if (
        !safeId(id) ||
        !ids.includes(id) ||
        typeof slot !== 'string' ||
        !definition ||
        (materials &&
          selected.find(
            (material) => (material?.assetId || material?.id) === id
          )?.kind !== definition.accept)
      ) {
        return fail('assetSlotsJSON')
      }
    }
  }
  return params
}
