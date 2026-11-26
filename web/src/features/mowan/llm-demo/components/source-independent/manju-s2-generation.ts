import { MODELS } from '../../data/catalog'
import { IMAGE_MODEL_CONFIGS } from '../../data/image-models'
import type { SourceIndependentSnapshot } from '../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../data/video-models'
import { allowedParamOptions } from '../../lib/param-display'
import type { startMediaTask } from '../../lib/task-engine'
import {
  manjuS2Ids,
  manjuS2IdsValid,
  manjuS2NodeValid,
  manjuS2SettingsValid,
} from './manju-s2-helpers'

export function manjuS2MediaRequests(state: SourceIndependentSnapshot): Array<{
  nodeId: string
  input: Parameters<typeof startMediaTask>[0]
}> | null {
  const f = state.form,
    kind = f.requestedKind
  if (
    (kind !== 'image' && kind !== 'video') ||
    !manjuS2SettingsValid(f) ||
    !String(f.projectId ?? '').trim() ||
    !String(f.chapterId ?? '').trim()
  ) {
    return null
  }
  if (!manjuS2IdsValid(f.manjuS2BatchIds)) return null
  const batch = manjuS2Ids(f.manjuS2BatchIds)
  if (f.activeStage && batch.length) return null
  const ids = f.activeStage ? [String(f.activeStage)] : batch
  if (!ids.length) return null
  const model = MODELS.find(
    (item) => item.id === f[`model.${kind}`] && item.category === kind
  )
  if (!model) return null
  const fields =
    (kind === 'image'
      ? IMAGE_MODEL_CONFIGS[model.id]
      : VIDEO_MODEL_CONFIGS[model.id]
    )?.fields ?? []
  const plans: Array<{
    nodeId: string
    input: Parameters<typeof startMediaTask>[0]
  }> = []
  for (const id of ids) {
    const node = state.nodes.find((item) => item.id === id)
    if (
      !node ||
      !manjuS2NodeValid(node, state.materials) ||
      !['manju-s2-asset', 'manju-s2-shot'].includes(node.stage ?? '') ||
      (kind === 'video' && node.stage !== 'manju-s2-shot') ||
      (batch.length && node.stage !== 'manju-s2-shot')
    ) {
      return null
    }
    const p = node.params ?? {},
      refIds = manjuS2Ids(p.assetIdsJSON),
      materials = refIds.map((id) =>
        state.materials.find(
          (item) => item.kind === 'image' && item.assetId === id
        )
      )
    if (materials.some((item) => !item)) return null
    const prompt = (
      kind === 'video'
        ? p.videoPrompt || p.visual || node.text
        : p.description || p.visual || node.text
    ).trim()
    if (!prompt) return null
    const params: Record<string, string> = Object.fromEntries(
      fields.map((field) => [
        field.key,
        String(f[`param.${kind}.${field.key}`] ?? field.defaultValue),
      ])
    )
    for (const field of fields) {
      const options = allowedParamOptions(field, params)
      if (options.length && !options.includes(params[field.key])) return null
    }
    params.count = '1'
    params.ratio = String(f.ratio ?? '9:16')
    params.style = String(f.style ?? '')
    params.channelPolicy = String(f.channelPolicy ?? '')
    for (const key of [
      'manjuS2DurationMode',
      'manjuS2Language',
      'manjuS2StyleReference',
      'manjuS2Grid',
      'manjuS2Consistency',
      'manjuS2Quality',
    ]) {
      if (f[key] !== undefined) params[key] = String(f[key])
    }
    if (p.duration) params.duration = p.duration
    plans.push({
      nodeId: id,
      input: {
        category: kind,
        modelId: model.id,
        prompt,
        materials: materials.filter((item) => item !== undefined),
        params,
      },
    })
  }
  return plans
}
