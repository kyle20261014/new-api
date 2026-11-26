import { AUDIO_MODEL_CONFIGS } from '../../data/audio-models'
import { MODELS } from '../../data/catalog'
import { IMAGE_MODEL_CONFIGS } from '../../data/image-models'
import type { IndependentNode } from '../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../data/video-models'
import { allowedParamOptions } from '../../lib/param-display'
import {
  missingVideoMaterialSlots,
  missingVideoRequirement,
} from '../../lib/video-validation'
import type {
  AttachmentRef,
  ModelInfo,
  ParamField,
  VideoMaterialSlot,
} from '../../types'

// Literal Source NodeBody constants, not the normal composer count limit.
export const CANVAS_NODE_LIMITS = {
  genCount: 10,
  splitCount: 99,
  inputImages: 9,
  inputAudio: 5,
  text: 20000,
} as const
export const CANVAS_NODE_SCOPES = {
  old: {
    input: {
      text: 'dcb5cb28',
      image: '3a3d3f20',
      video: 'f7fa2f48',
      audio: '2de0e1d3',
    },
    generate: {
      text: '29660a96',
      image: 'ad6d35a3',
      video: '7b3fbe5a',
      audio: '3ac38ba1',
    },
    body: '7f2f76b3',
    shared: '1a16ba41',
  },
  new: {
    input: {
      text: 'c88326f6',
      image: 'e664ef6e',
      video: 'da484526',
      audio: '514e4fbd',
    },
    generate: {
      text: 'd184443f',
      image: '1b39368d',
      video: 'cf9d6496',
      audio: 'b3228d74',
    },
    body: '32100518',
    shared: '1ff0e6d2',
  },
} as const
export type CanvasStoryboardMode = 'off' | 'newline' | 'byimage' | 'ai'
export function canvasNodeCategory(
  node: IndependentNode
): ModelInfo['category'] {
  return node.kind === 'text' ? 'chat' : node.kind
}
export function canvasNodeModel(node: IndependentNode): ModelInfo | undefined {
  return MODELS.find(
    (model) =>
      model.id === node.params?.modelId &&
      model.category === canvasNodeCategory(node)
  )
}
export function canvasNodeFields(node: IndependentNode): ParamField[] {
  const id = canvasNodeModel(node)?.id ?? ''
  const config =
    IMAGE_MODEL_CONFIGS[id] ??
    VIDEO_MODEL_CONFIGS[id] ??
    AUDIO_MODEL_CONFIGS[id]
  return (config?.fields ?? []).filter(
    (field) => !['count', 'prompt', 'lyrics'].includes(field.key)
  )
}
export function canvasNodeFieldValues(
  node: IndependentNode
): Record<string, string> {
  return Object.fromEntries(
    canvasNodeFields(node).map((field) => [
      field.key,
      node.params?.[`modelParam.${field.key}`] ?? field.defaultValue,
    ])
  )
}
export function canvasNodeVisibleFields(node: IndependentNode): ParamField[] {
  const values = canvasNodeFieldValues(node)
  return canvasNodeFields(node).filter(
    (field) =>
      (!field.when ||
        field.when.values.includes(values[field.when.key] ?? '')) &&
      (!field.disabledWhen ||
        !field.disabledWhen.values.includes(
          values[field.disabledWhen.key] ?? ''
        ))
  )
}
export function canvasNodeModelParams(
  node: IndependentNode,
  modelId: string
): Record<string, string> {
  const model = MODELS.find(
    (item) => item.id === modelId && item.category === canvasNodeCategory(node)
  )
  if (!model) return { ...node.params }
  const params: Record<string, string> = { ...node.params, modelId }
  for (const key of Object.keys(params)) {
    if (
      key.startsWith('modelParam.') ||
      ['voiceId', 'voiceName', 'channelId'].includes(key)
    ) {
      delete params[key]
    }
  }
  for (const field of canvasNodeFields({ ...node, params })) {
    params[`modelParam.${field.key}`] = field.defaultValue
  }
  return params
}
export function canvasNodeFieldParams(
  node: IndependentNode,
  key: string,
  value: string
): Record<string, string> {
  const fields = canvasNodeFields(node)
  const field = fields.find((item) => item.key === key)
  const params = { ...node.params }
  if (
    !field ||
    !canvasNodeVisibleFields(node).some((item) => item.key === key)
  ) {
    return params
  }
  const values = { ...canvasNodeFieldValues(node), [key]: value }
  const options = allowedParamOptions(field, values)
  if (options.length && !options.includes(value)) return params
  if (field.kind === 'number') {
    const number = Number(value)
    if (
      !value.trim() ||
      !Number.isFinite(number) ||
      (field.min !== undefined && number < field.min) ||
      (field.max !== undefined && number > field.max)
    ) {
      return params
    }
  }
  if (value.length > CANVAS_NODE_LIMITS.text) return params
  params[`modelParam.${key}`] = value
  const ratio = fields.find((item) => item.key === 'ratio')
  const resolution = fields.find((item) => item.key === 'resolution')
  if (key === 'ratio' && resolution) {
    if (value === '自适应' && resolution.options.includes('自适应')) {
      params['modelParam.resolution'] = '自适应'
    } else if (value === '自定义比例' || values.resolution === '自适应') {
      params['modelParam.resolution'] =
        resolution.options.find((option) =>
          option.toLowerCase().includes('1k')
        ) ?? resolution.defaultValue
    }
  }
  if (key === 'resolution' && ratio?.options.includes('自适应')) {
    if (value === '自适应') params['modelParam.ratio'] = '自适应'
    else if (values.ratio === '自适应') {
      params['modelParam.ratio'] =
        ratio.options.find(
          (option) => !['自适应', '自动', '自定义比例'].includes(option)
        ) ?? ratio.defaultValue
    }
  }
  const nextValues = {
    ...values,
    ...Object.fromEntries(
      Object.entries(params)
        .filter(([name]) => name.startsWith('modelParam.'))
        .map(([name, content]) => [name.slice(11), content])
    ),
  }
  for (const item of fields) {
    const allowed = allowedParamOptions(item, nextValues)
    if (allowed.length && !allowed.includes(nextValues[item.key])) {
      params[`modelParam.${item.key}`] = allowed[0]
    }
    if (
      (item.when &&
        !item.when.values.includes(nextValues[item.when.key] ?? '')) ||
      (item.disabledWhen &&
        item.disabledWhen.values.includes(
          nextValues[item.disabledWhen.key] ?? ''
        ))
    ) {
      delete params[`modelParam.${item.key}`]
    }
  }
  return params
}
export function canonicalCanvasMaterialId(material: AttachmentRef): string {
  return material.assetId || material.id
}
function parseIds(value: string | undefined): string[] {
  if (!value || value.length > 32768) return []
  try {
    const result: unknown = JSON.parse(value)
    return Array.isArray(result) &&
      result.every(
        (id) =>
          typeof id === 'string' &&
          id.length > 0 &&
          id.length <= 200 &&
          !/^(?:https?:|blob:|data:)/i.test(id)
      )
      ? [...new Set(result)]
      : []
  } catch {
    return []
  }
}
function parseSlots(value: string | undefined): Record<string, string> {
  if (!value || value.length > 32768) return {}
  try {
    const slots: unknown = JSON.parse(value)
    if (!slots || typeof slots !== 'object' || Array.isArray(slots)) return {}
    return Object.fromEntries(
      Object.entries(slots).filter(
        ([key, slot]) =>
          !['__proto__', 'prototype', 'constructor'].includes(key) &&
          typeof slot === 'string' &&
          slot.length <= 100
      )
    )
  } catch {
    return {}
  }
}
export function canvasNodeSelectedMaterials(
  node: IndependentNode,
  materials: readonly AttachmentRef[]
): AttachmentRef[] {
  const ids = parseIds(node.params?.assetIdsJSON)
  if (!node.params?.assetIdsJSON && node.params?.assetId) {
    ids.push(node.params.assetId)
  }
  const slots = parseSlots(node.params?.assetSlotsJSON)
  return ids.flatMap((id) => {
    const material = materials.find(
      (item) =>
        canonicalCanvasMaterialId(item) === id ||
        (!item.assetId && item.id === id)
    )
    if (!material) return []
    return [
      {
        ...material,
        slot: slots[canonicalCanvasMaterialId(material)] ?? material.slot,
      },
    ]
  })
}
export function canvasNodeReferenceSlots(
  node: IndependentNode
): VideoMaterialSlot[] {
  return VIDEO_MODEL_CONFIGS[canvasNodeModel(node)?.id ?? '']?.materials ?? []
}
export function canvasNodeMaterialLimit(
  node: IndependentNode,
  kind: AttachmentRef['kind']
): number {
  if (node.stage === 'input') {
    if (kind !== node.kind) return 0
    if (kind === 'image') return CANVAS_NODE_LIMITS.inputImages
    if (kind === 'audio') return CANVAS_NODE_LIMITS.inputAudio
    return Number.POSITIVE_INFINITY // Source video input has no observed fixed count cap.
  }
  const id = canvasNodeModel(node)?.id ?? ''
  if (node.kind === 'image') {
    return kind === 'image' ? (IMAGE_MODEL_CONFIGS[id]?.referenceMax ?? 0) : 0
  }
  if (node.kind === 'video') {
    return canvasNodeReferenceSlots(node)
      .filter((slot) => slot.accept === kind)
      .reduce((sum, slot) => sum + slot.max, 0)
  }
  if (node.kind === 'audio') {
    return kind === 'audio' ? CANVAS_NODE_LIMITS.inputAudio : 0
  }
  return kind === 'image' && node.params?.sourceNodeType === 'fantui'
    ? CANVAS_NODE_LIMITS.inputImages
    : 0
}
export function canvasNodeMaterialParams(
  node: IndependentNode,
  chosen: readonly AttachmentRef[],
  slot?: string
): Record<string, string> {
  const params = { ...node.params }
  const allSlots = parseSlots(params.assetSlotsJSON)
  const counts = new Map<string, number>()
  const filtered = chosen.filter((material, index) => {
    const id = canonicalCanvasMaterialId(material)
    if (
      !id ||
      /^(?:https?:|blob:|data:)/i.test(id) ||
      chosen.findIndex((item) => canonicalCanvasMaterialId(item) === id) !==
        index
    ) {
      return false
    }
    const count = (counts.get(material.kind) ?? 0) + 1
    counts.set(material.kind, count)
    // By-image collections come from the parent's finite material pool, not one request's slots.
    return (
      (node.kind === 'video' &&
        node.params?.storyboardMode === 'byimage' &&
        material.kind === 'image') ||
      count <= canvasNodeMaterialLimit(node, material.kind)
    )
  })
  if (slot && filtered.length) {
    const definition = canvasNodeReferenceSlots(node).find(
      (item) => item.key === slot
    )
    const last = filtered.at(-1)
    if (definition && last && definition.accept === last.kind) {
      allSlots[canonicalCanvasMaterialId(last)] = slot
    }
  }
  const ids = filtered.map(canonicalCanvasMaterialId)
  params.assetIdsJSON = JSON.stringify(ids)
  params.assetId = ids[0] ?? ''
  params.assetSlotsJSON = JSON.stringify(
    Object.fromEntries(
      ids.flatMap((id) => (allSlots[id] ? [[id, allSlots[id]]] : []))
    )
  )
  return params
}
export function canvasNodeMissingMaterials(
  node: IndependentNode,
  materials: readonly AttachmentRef[]
): VideoMaterialSlot[] {
  const config = VIDEO_MODEL_CONFIGS[canvasNodeModel(node)?.id ?? '']
  return config
    ? missingVideoMaterialSlots(config, canvasNodeFieldValues(node), [
        ...materials,
      ])
    : []
}
export function canvasNodeMaterialPlans(
  node: IndependentNode,
  materials: readonly AttachmentRef[]
): AttachmentRef[][] {
  if (node.kind !== 'video' || node.params?.storyboardMode !== 'byimage') {
    return [[...materials]]
  }
  const seen = new Set<string>()
  const unique = materials.filter((item) => {
    const id = canonicalCanvasMaterialId(item)
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
  const slot = canvasNodeReferenceSlots(node).find(
    (item) => item.accept === 'image'
  )
  const others = unique.filter((item) => item.kind !== 'image')
  return unique
    .filter((item) => item.kind === 'image')
    .map((image) => [{ ...image, slot: slot?.key }, ...others])
}
export function canvasNodeCanGenerate(
  node: IndependentNode,
  materials: readonly AttachmentRef[]
): boolean {
  const plans = canvasNodeMaterialPlans(node, materials)
  return (
    plans.length > 0 &&
    plans.every((plan) => canvasNodeCanGeneratePlan(node, plan))
  )
}
function canvasNodeCanGeneratePlan(
  node: IndependentNode,
  materials: readonly AttachmentRef[]
): boolean {
  if (
    node.stage === 'input' ||
    !canvasNodeModel(node) ||
    (!node.text.trim() && !materials.length)
  ) {
    return false
  }
  const config = VIDEO_MODEL_CONFIGS[node.params?.modelId ?? '']
  if (
    config &&
    (['image', 'video', 'audio'] as const).some(
      (kind) =>
        materials.filter((item) => item.kind === kind).length >
        canvasNodeMaterialLimit(node, kind)
    )
  ) {
    return false
  }
  if (
    config?.materials.some(
      (slot) =>
        materials.filter((item) => item.slot === slot.key).length > slot.max
    )
  ) {
    return false
  }
  if (
    config &&
    missingVideoRequirement(config, canvasNodeFieldValues(node), [...materials])
  ) {
    return false
  }
  if (
    node.params?.sourceNodeType === 'fantui' &&
    !materials.some((item) => item.kind === 'image')
  ) {
    return false
  }
  return true
}
export function canvasNodeStoryboardParams(
  node: IndependentNode,
  mode: CanvasStoryboardMode
): Record<string, string> {
  const params: Record<string, string> = {
    ...node.params,
    storyboardMode: mode,
    storyboard: String(mode !== 'off'),
  }
  if (mode !== 'off') params.genCount = '1'
  if (mode === 'newline' && !params.delimiter) params.delimiter = '\n'
  return params
}
export function canvasNodeStoryboardSegments(
  node: IndependentNode,
  images: readonly AttachmentRef[] = []
): string[] {
  const mode = node.params?.storyboardMode ?? 'off'
  if (mode === 'byimage') {
    return canvasNodeMaterialPlans(node, images).map(
      (_, index) => `${index + 1}. ${node.text.trim()}`
    )
  }
  if (mode === 'newline') {
    return node.text
      .split(node.params?.delimiter || '\n')
      .map((text) => text.trim())
      .filter(Boolean)
  }
  if (mode === 'ai') {
    return node.text
      .split(/(?<=[。！？.!?])\s*|\r?\n+/)
      .map((text) => text.trim())
      .filter(Boolean)
  } // ponytail: local sentence split, use the parent AI engine only when explicitly enabled.
  return node.text.trim() ? [node.text.trim()] : []
}
export function canvasNodeSafeMediaUrl(
  url: string | undefined
): string | undefined {
  return url &&
    (/^blob:/i.test(url) || /^\/llm-demo\/(?:fixtures|source)\//.test(url))
    ? url
    : undefined
}
