import { MODELS } from '../../data/catalog'
import type { SourceIndependentSnapshot } from '../../data/source-independent-state'
import type { startMediaTask } from '../../lib/task-engine'
import type { AttachmentRef } from '../../types'

export function frameMediaRequests(
  id: 'gushizhuanshipin' | 'zhineng-duozhen',
  state: SourceIndependentSnapshot
): Array<{
  nodeId: string
  input: Parameters<typeof startMediaTask>[0]
}> | null {
  const story = id === 'gushizhuanshipin',
    form = state.form,
    kind = form.requestedKind
  if (kind !== 'image' && kind !== 'video' && kind !== 'audio') return null
  const stage = story ? 'story-shot' : 'multiframe-shot',
    batchKey = story ? 'storyBatchIds' : 'multiframeBatchIds'
  let selected: string[] = []
  try {
    const value: unknown = JSON.parse(String(form[batchKey] ?? '[]'))
    if (
      !Array.isArray(value) ||
      !value.every(
        (item): item is string => typeof item === 'string' && !!item
      ) ||
      new Set(value).size !== value.length
    ) {
      return null
    }
    selected = value
  } catch {
    return null
  }
  if (form.activeStage) {
    if (selected.length) return null
    selected = [String(form.activeStage)]
  }
  const nodes = selected.length
    ? selected.map((nodeId) => state.nodes.find((node) => node.id === nodeId))
    : state.nodes.filter((node) => node.stage === stage)
  if (!nodes.length || nodes.some((node) => !node)) return null
  const plans: Array<{
    nodeId: string
    input: Parameters<typeof startMediaTask>[0]
  }> = []
  for (const node of nodes) {
    if (!node || node.kind === 'text') return null
    if (selected.length > 1 && node.stage !== stage) return null
    const params = node.params ?? {},
      modelId =
        params[`model.${kind}`] ??
        form[`model.${kind}`] ??
        state.models.find((candidate) =>
          MODELS.some(
            (model) => model.category === kind && model.id === candidate
          )
        )
    const model = MODELS.find(
      (item) => item.id === modelId && item.category === kind
    )
    if (!model) return null
    const materials: AttachmentRef[] = []
    const resolve = (value: unknown): AttachmentRef | undefined => {
      if (typeof value !== 'string' || !value) return undefined
      const material = state.materials.find(
        (item) => (item.assetId ?? item.id) === value
      )
      if (material) return material
      const output = state.outputs.find(
        (item) => item.kind === 'image' && (item.assetId ?? item.id) === value
      )
      return output?.url && output.mime?.startsWith('image/')
        ? {
            id: output.id,
            assetId: output.assetId,
            name: output.id,
            url: output.url,
            mime: output.mime,
            kind: 'image',
            size: 0,
          }
        : undefined
    }
    const add = (value: unknown) => {
      if (!value) return true
      const material = resolve(value)
      if (!material || material.kind !== 'image') return false
      if (
        !materials.some(
          (item) =>
            (item.assetId ?? item.id) === (material.assetId ?? material.id)
        )
      ) {
        materials.push(material)
      }
      return true
    }
    let ids: unknown = []
    try {
      ids = JSON.parse(params.assetIds ?? '[]')
    } catch {
      return null
    }
    if (
      !Array.isArray(ids) ||
      !ids.every((value) => typeof value === 'string') ||
      !ids.every(add)
    ) {
      return null
    }
    if (!add(params.assetId)) return null
    if (kind === 'video' && !params.assetId) {
      const image = state.outputs.find(
        (output) => output.nodeId === node.id && output.kind === 'image'
      )
      if (image && !add(image.assetId ?? image.id)) return null
    }
    const characterNotes: string[] = []
    if (story && params.characters) {
      let characters: unknown
      try {
        characters = JSON.parse(params.characters)
      } catch {
        return null
      }
      if (
        !Array.isArray(characters) ||
        characters.length > 2 ||
        !characters.every((value) => typeof value === 'string') ||
        new Set(characters).size !== characters.length
      ) {
        return null
      }
      for (const id of characters) {
        const character = state.nodes.find(
          (item) => item.id === id && item.stage === 'story-character'
        )
        if (!character) return null
        characterNotes.push(
          `${character.text}: ${character.params?.visual ?? ''}`
        )
        const image = state.outputs.find(
          (output) => output.nodeId === id && output.kind === 'image'
        )
        if (image && !add(image.assetId ?? image.id)) return null
      }
    }
    const first = story
        ? form['story.firstFrame']
        : (params.firstFrame ?? form.firstFrame),
      last = story
        ? form['story.lastFrame']
        : (params.lastFrame ?? form.lastFrame)
    if (kind === 'video' && (!add(first) || !add(last))) return null
    let input = params.visual ?? node.text
    if (kind === 'video') {
      input = params.videoPrompt ?? form.storyVideoPrompt ?? input
    }
    if (kind === 'audio') input = node.text
    const prompt = String(input).trim()
    if (!prompt) return null
    const duration = Number(form.duration ?? 60)
    if (
      !story &&
      (!Number.isInteger(duration) ||
        duration < 10 ||
        duration > 180 ||
        materials.length > 9)
    ) {
      return null
    }
    const ratio = String(form.storyRatio ?? form.ratio ?? '9:16')
    const outputParams: Record<string, string> = {
      count: '1',
      ratio,
      aspect: ratio,
      resolution: String(form.storyResolution ?? form.resolution ?? '1080P'),
      camera: params.camera ?? '',
      angle: params.angle ?? '',
      movement: params.movement ?? '',
    }
    if (!story) outputParams.duration = String(duration)
    if (first) outputParams.firstFrame = String(first)
    if (last) outputParams.lastFrame = String(last)
    plans.push({
      nodeId: node.id,
      input: {
        category: kind,
        modelId: model.id,
        prompt: [prompt, ...characterNotes].join('\n'),
        materials,
        params: outputParams,
      },
    })
  }
  return plans
}
