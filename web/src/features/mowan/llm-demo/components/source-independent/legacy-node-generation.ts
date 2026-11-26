import { MODELS } from '../../data/catalog'
import { IMAGE_MODEL_CONFIGS } from '../../data/image-models'
import type {
  IndependentNode,
  SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../data/video-models'
import { allowedParamOptions } from '../../lib/param-display'
import type { startMediaTask } from '../../lib/task-engine'
import { missingVideoRequirement } from '../../lib/video-validation'
import type { AttachmentRef, ParamField } from '../../types'
import { legacyStages } from './legacy-node-model'

function ids(raw: unknown): string[] | null {
  if (raw === undefined) return []
  if (typeof raw !== 'string') return null
  try {
    const value: unknown = JSON.parse(raw)
    if (
      !Array.isArray(value) ||
      !value.every((id): id is string => typeof id === 'string' && !!id)
    ) {
      return null
    }
    if (new Set(value).size !== value.length) return null
    return value
  } catch {
    return null
  }
}

function parameters(raw: unknown): Record<string, string> | null {
  if (raw === undefined) return {}
  if (typeof raw !== 'string') return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null
    const result: Record<string, string> = {}
    for (const [key, item] of Object.entries(value)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return null
      }
      if (
        typeof item !== 'string' &&
        typeof item !== 'boolean' &&
        !(typeof item === 'number' && Number.isFinite(item))
      ) {
        return null
      }
      result[key] = String(item)
    }
    return result
  } catch {
    return null
  }
}

function fieldValid(
  field: ParamField,
  value: string,
  values: Record<string, string>
): boolean {
  const options = allowedParamOptions(field, values)
  if (options.length && !options.includes(value)) return false
  if (field.kind !== 'number') return true
  const numeric = Number(value)
  if (
    !value.trim() ||
    !Number.isFinite(numeric) ||
    (field.min !== undefined && numeric < field.min) ||
    (field.max !== undefined && numeric > field.max)
  ) {
    return false
  }
  if (
    field.step &&
    Math.abs(
      (numeric - (field.min ?? 0)) / field.step -
        Math.round((numeric - (field.min ?? 0)) / field.step)
    ) > 1e-7
  ) {
    return false
  }
  return true
}

function nodeParameters(
  node: IndependentNode,
  state: SourceIndependentSnapshot,
  modelId: string,
  fields: ParamField[]
): Record<string, string> | null {
  const overrides = parameters(state.form[`legacy.params.${modelId}`])
  if (!overrides) return null
  for (const [key, value] of Object.entries(node.params ?? {})) {
    if (key.startsWith('param.')) overrides[key.slice(6)] = value
  }
  if (
    Object.keys(overrides).some(
      (key) => !fields.some((field) => field.key === key)
    )
  ) {
    return null
  }
  const values = Object.fromEntries(
    fields.map((field) => [
      field.key,
      overrides[field.key] ?? field.defaultValue,
    ])
  )
  const result: Record<string, string> = {}
  for (const field of fields) {
    const value = values[field.key]
    if (typeof value !== 'string' || !fieldValid(field, value, values)) {
      return null
    }
    if (field.when && !field.when.values.includes(values[field.when.key])) {
      continue
    }
    if (field.disabledWhen?.values.includes(values[field.disabledWhen.key])) {
      continue
    }
    result[field.key] = value
  }
  if (!/^\d+(?:条)?$/.test(result.count ?? '1')) return null
  const count = Number(/^(\d+)/.exec(result.count ?? '1')?.[1])
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > (node.kind === 'video' ? 4 : 50)
  ) {
    return null
  }
  const ratio = result.aspect ?? result.ratio
  if (ratio === '自定义比例') {
    if (!(Number(result.ratioWidth) > 0 && Number(result.ratioHeight) > 0)) {
      return null
    }
    result.aspect = `${result.ratioWidth}:${result.ratioHeight}`
  } else if (ratio) {
    result.aspect = ratio.match(/\d+(?:\.\d+)?:\d+(?:\.\d+)?/)?.[0] ?? ratio
  }
  return result
}

function nodeMaterials(
  node: IndependentNode,
  state: SourceIndependentSnapshot,
  pool: readonly AttachmentRef[],
  modelId: string,
  values: Record<string, string>
): AttachmentRef[] | null {
  const chosen = ids(node.params?.assetIds)
  if (
    !chosen ||
    chosen.length > 9 ||
    (node.kind === 'video' && chosen.length === 0)
  ) {
    return null
  }
  const refs: AttachmentRef[] = []
  for (const id of chosen) {
    if (
      state.materials.filter((item) => (item.assetId ?? item.id) === id)
        .length !== 1
    ) {
      return null
    }
    const matches = pool.filter((item) => (item.assetId ?? item.id) === id)
    const item = matches[0]
    if (
      matches.length !== 1 ||
      !item ||
      item.kind !== 'image' ||
      !item.mime.startsWith('image/') ||
      !Number.isFinite(item.size) ||
      item.size < 0
    ) {
      return null
    }
    refs.push({ ...item })
  }
  if (node.kind === 'image') {
    return refs.length <= IMAGE_MODEL_CONFIGS[modelId].referenceMax
      ? refs
      : null
  }
  const config = VIDEO_MODEL_CONFIGS[modelId]
  for (const item of refs) {
    let slot = config.materials.find(
      (candidate) =>
        candidate.key === item.slot && candidate.accept === item.kind
    )
    if (item.slot && !slot) return null
    if (!slot) {
      slot = config.materials.find(
        (candidate) =>
          candidate.accept === item.kind &&
          (candidate.required ||
            (candidate.requiredWhen &&
              candidate.requiredWhen.value ===
                values[candidate.requiredWhen.key])) &&
          !refs.some((ref) => ref.slot === candidate.key)
      )
      slot ??= config.materials.find(
        (candidate) =>
          candidate.accept === item.kind &&
          refs.filter((ref) => ref.slot === candidate.key).length <
            candidate.max
      )
      if (!slot) return null
      item.slot = slot.key
    }
  }
  if (
    config.materials.some(
      (slot) => refs.filter((ref) => ref.slot === slot.key).length > slot.max
    )
  ) {
    return null
  }
  return missingVideoRequirement(config, values, refs) ? null : refs
}

/** Pure Core inputs; Main appends trusted agent/Run/node provenance after these params. */
export function legacyNodeGenerationPlans(
  agentId: string,
  state: SourceIndependentSnapshot,
  materials: readonly AttachmentRef[] = state.materials
): Array<{
  nodeId: string
  input: Parameters<typeof startMediaTask>[0]
}> | null {
  if (
    !['dianshang', 'dianshangshipin', 'tongyongyijianshengtu'].includes(agentId)
  ) {
    return null
  }
  const chats = ids(state.form['legacy.chatModels'])
  if (
    !chats ||
    chats.some(
      (id) =>
        !MODELS.some((model) => model.id === id && model.category === 'chat')
    )
  ) {
    return null
  }
  for (const kind of ['chat', 'image', 'video'] as const) {
    const selected = state.form[`model.${kind}`]
    if (
      selected !== undefined &&
      selected !== '' &&
      !MODELS.some((model) => model.id === selected && model.category === kind)
    ) {
      return null
    }
  }
  const batch = ids(state.form.legacyBatchIds)
  if (!batch) return null
  const targets = batch.length ? batch : [state.form.activeStage]
  const plans: Array<{
    nodeId: string
    input: Parameters<typeof startMediaTask>[0]
  }> = []
  for (const id of targets) {
    const matches = state.nodes.filter((node) => node.id === id)
    const node = matches[0]
    if (
      matches.length !== 1 ||
      !node ||
      !legacyStages(agentId).some(
        (stage) => stage[0] === node.stage && stage[2] === node.kind
      )
    ) {
      return null
    }
    const category = node.kind === 'text' ? 'chat' : node.kind
    const modelId = node.params?.modelId ?? state.form[`model.${category}`]
    const model = MODELS.find(
      (item) => item.id === modelId && item.category === category
    )
    if (!model) return null
    if (node.kind === 'text') continue
    if (node.kind !== 'image' && node.kind !== 'video') return null
    const config =
      IMAGE_MODEL_CONFIGS[model.id] ?? VIDEO_MODEL_CONFIGS[model.id]
    if (!config) return null
    const params = nodeParameters(node, state, model.id, config.fields)
    if (!params) return null
    const refs = nodeMaterials(node, state, materials, model.id, params)
    if (!refs) return null
    const prompt = node.params?.visual ?? node.text
    if (typeof prompt !== 'string' || (!prompt.trim() && !refs.length)) {
      return null
    }
    const routing =
      node.params?.routing ?? state.form.legacyRouting ?? '综合最优'
    const strategy = (
      {
        综合最优: 'auto',
        价格优先: 'price',
        速度优先: 'speed',
        成功率优先: 'success',
      } as Record<string, string>
    )[String(routing)]
    const language =
      node.params?.promptLanguage ?? state.form.legacyPromptLanguage ?? '中文'
    if (
      typeof strategy !== 'string' ||
      !strategy ||
      typeof language !== 'string' ||
      !language.trim() ||
      language.length > 30
    ) {
      return null
    }
    if (
      node.kind === 'video' &&
      prompt.length > (VIDEO_MODEL_CONFIGS[model.id].promptLimit ?? 5000)
    ) {
      return null
    }
    plans.push({
      nodeId: node.id,
      input: {
        category: node.kind,
        modelId: model.id,
        prompt,
        materials: refs,
        params: {
          ...params,
          routing: String(routing),
          channelStrategy: strategy,
          promptLanguage: language,
        },
      },
    })
  }
  return plans
}
