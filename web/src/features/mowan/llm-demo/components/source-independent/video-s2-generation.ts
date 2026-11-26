import { MODELS } from '../../data/catalog'
import { IMAGE_MODEL_CONFIGS } from '../../data/image-models'
import type { SourceIndependentSnapshot } from '../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../data/video-models'
import { allowedParamOptions } from '../../lib/param-display'
import type { startMediaTask } from '../../lib/task-engine'
import type { AttachmentRef } from '../../types'
import {
  videoS2Images,
  videoS2Style,
  videoS2VideoParams,
} from './video-s2-helpers'

function selectedIds(value: unknown): string[] | null {
  if (value === undefined || value === '') return []
  if (typeof value !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) &&
      parsed.every((id): id is string => typeof id === 'string' && !!id) &&
      new Set(parsed).size === parsed.length
      ? parsed
      : null
  } catch {
    return null
  }
}

export function videoS2MediaRequests(state: SourceIndependentSnapshot): Array<{
  nodeId: string
  input: Parameters<typeof startMediaTask>[0]
}> | null {
  const f = state.form
  const uploaded = videoS2Images(state.materials)
  if (
    uploaded.length < 1 ||
    uploaded.length > 9 ||
    String(f.videoS2StyleCustom ?? '').length > 30 ||
    String(f.videoS2FocusCustom ?? '').length > 30 ||
    String(f.videoS2PromptLanguage ?? '').length > 50
  ) {
    return null
  }
  const target = f.videoS2GenerateTarget
  if (target !== 'reference' && target !== 'costume' && target !== 'video') {
    return null
  }
  const selected = selectedIds(f.videoS2SelectedPlansJSON)
  if (!selected?.length || selected.length > 20) return null
  const category = target === 'video' ? 'video' : 'image'
  const stage = `s2-${target === 'video' ? 'shot' : target}`
  const nodes = selected.map((id) =>
    state.nodes.find(
      (node) => node.id === id && node.stage === stage && node.kind === category
    )
  )
  if (nodes.some((node) => !node)) return null
  const plans: Array<{
    nodeId: string
    input: Parameters<typeof startMediaTask>[0]
  }> = []
  for (const node of nodes) {
    if (!node) return null
    const p = node.params ?? {}
    const prompt = (p.prompt || node.text).trim()
    const model = MODELS.find(
      (item) =>
        item.category === category &&
        item.id ===
          (p.model ||
            f[category === 'video' ? 'videoS2VideoModel' : 'videoS2ImageModel'])
    )
    const count = Number(p.count ?? 1)
    if (
      !prompt ||
      !model ||
      !Number.isInteger(count) ||
      count < 1 ||
      count > (target === 'reference' ? 6 : 1)
    ) {
      return null
    }
    const originalIds = selectedIds(p.materialIds)
    const referenceIds = selectedIds(p.referenceIds)
    if (
      !originalIds ||
      !referenceIds ||
      (target !== 'reference' && !referenceIds.length)
    ) {
      return null
    }
    const materials: AttachmentRef[] = []
    for (const id of originalIds) {
      const material = uploaded.find((ref) => (ref.assetId || ref.id) === id)
      if (!material) return null
      materials.push(material)
    }
    const outputIds = [
      ...referenceIds.map((id) => ({ id, stage: 's2-reference' })),
      ...(p.costumeId ? [{ id: p.costumeId, stage: 's2-costume' }] : []),
    ]
    for (const { id, stage: originStage } of outputIds) {
      const output = state.outputs.find(
        (item) =>
          item.kind === 'image' &&
          item.mime?.startsWith('image/') &&
          !!item.url &&
          (item.assetId || item.id) === id &&
          state.nodes.some(
            (origin) =>
              origin.id === item.nodeId && origin.stage === originStage
          )
      )
      if (!output?.mime || !output.url) return null
      if (!materials.some((ref) => (ref.assetId || ref.id) === id)) {
        materials.push({
          id: `s2-${output.id}`,
          assetId: output.assetId,
          name: output.id,
          mime: output.mime,
          kind: 'image',
          url: output.url,
          size: 0,
        })
      }
    }
    if (!materials.length) return null
    const fields =
      (category === 'video'
        ? VIDEO_MODEL_CONFIGS[model.id]
        : IMAGE_MODEL_CONFIGS[model.id]
      )?.fields ?? []
    const current = Object.fromEntries(
      fields.flatMap((field) =>
        typeof p[field.key] === 'string' ? [[field.key, p[field.key]]] : []
      )
    )
    const params: Record<string, string> =
      category === 'video'
        ? videoS2VideoParams(model.id, f, current)
        : Object.fromEntries(
            fields.map((field) => [
              field.key,
              current[field.key] ?? field.defaultValue,
            ])
          )
    if (category === 'image') {
      for (const field of fields) {
        const options = allowedParamOptions(field, params)
        let requested = p[field.key] || String(f.videoS2Resolution ?? '')
        if (field.key === 'aspect') {
          requested =
            p[field.key] || (f.videoS2Direction === '横屏' ? '16:9' : '9:16')
        }
        if (options.includes(requested)) params[field.key] = requested
        else if (options.length && !options.includes(params[field.key])) {
          params[field.key] = options.includes(field.defaultValue)
            ? field.defaultValue
            : options[0]
        }
      }
    }
    params.count = String(count)
    params.style = videoS2Style(f)
    params.promptLanguage = String(f.videoS2PromptLanguage ?? '')
    params.strategy = String(f.videoS2Strategy ?? '')
    params.search = String(f.videoS2Search === true)
    params.scrape = String(f.videoS2Scrape === true)
    params.chatModel = String(f.videoS2ChatModel ?? '')
    params.chatChannel = String(f.videoS2ChatChannel ?? '')
    // ponytail: one Source shot row is one native request; only a reference plan has count1..6.
    plans.push({
      nodeId: node.id,
      input: { category, modelId: model.id, prompt, params, materials },
    })
  }
  return plans
}
