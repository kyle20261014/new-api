import { CHANNEL_STRATEGIES, getDemoChannels } from '../../data/channels'
import type { IndependentNode } from '../../data/source-independent-state'
import { allowedParamOptions } from '../../lib/param-display'
import type { startMediaTask } from '../../lib/task-engine'
import type { AttachmentRef } from '../../types'
import {
  CANVAS_NODE_LIMITS,
  canvasNodeCanGenerate,
  canvasNodeFieldValues,
  canvasNodeMaterialLimit,
  canvasNodeMaterialPlans,
  canvasNodeModel,
  canvasNodeStoryboardSegments,
  canvasNodeVisibleFields,
} from './canvas-node-helpers'

/** Core inputs only; the owning Main freezes Run/agent/node identity afterwards. */
export function canvasNodeMediaRequests(
  node: IndependentNode,
  materials: AttachmentRef[]
): Array<Parameters<typeof startMediaTask>[0]> | null {
  const model = canvasNodeModel(node)
  if (!model || node.kind === 'text' || model.category === 'chat') return null
  const mode = node.params?.storyboardMode ?? 'off'
  if (!['off', 'ai', 'newline', 'byimage'].includes(mode)) return null
  if (node.kind === 'audio' && mode !== 'off') return null
  if (mode === 'byimage' && node.kind !== 'video') return null
  const count = mode === 'off' ? Number(node.params?.genCount ?? 1) : 1
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > CANVAS_NODE_LIMITS.genCount
  ) {
    return null
  }
  const values = canvasNodeFieldValues(node)
  const params: Record<string, string> = {}
  for (const field of canvasNodeVisibleFields(node)) {
    const value = values[field.key]
    const allowed = allowedParamOptions(field, values)
    if (allowed.length && !allowed.includes(value)) return null
    if (field.kind === 'number') {
      const numeric = Number(value)
      if (
        !Number.isFinite(numeric) ||
        (field.min !== undefined && numeric < field.min) ||
        (field.max !== undefined && numeric > field.max)
      ) {
        return null
      }
      if (
        field.step &&
        Math.abs(
          (numeric - (field.min ?? 0)) / field.step -
            Math.round((numeric - (field.min ?? 0)) / field.step)
        ) > 1e-7
      ) {
        return null
      }
    }
    if (typeof value !== 'string' || value.length > CANVAS_NODE_LIMITS.text) {
      return null
    }
    params[field.key] = value
  }
  const channel = getDemoChannels(model.id).find(
    (item) => item.id === node.params?.channelId
  )
  if (channel) params.channelId = channel.id
  const strategy = CHANNEL_STRATEGIES.find(
    (item) => item.id === node.params?.channelStrategy
  )
  if (strategy) params.channelStrategy = strategy.id
  if (node.params?.voiceId && node.params.voiceId.length <= 200) {
    params.voiceId = node.params.voiceId
    params.voice = node.params.voiceId
    params.voiceName = (node.params.voiceName ?? '').slice(0, 200)
  }
  const segments = canvasNodeStoryboardSegments(node, materials)
  const plans = canvasNodeMaterialPlans(node, materials)
  if (!segments.length && mode === 'off' && plans[0]?.length) {
    segments.push(plans[0].map((item) => item.name).join('\n'))
  }
  if (!segments.length) return null
  const requests: Array<Parameters<typeof startMediaTask>[0]> = []
  for (const [index, prompt] of segments.entries()) {
    const refs = plans[mode === 'byimage' ? index : 0]
    if (!refs) return null
    if (!canvasNodeCanGenerate(node, refs)) return null
    for (const kind of ['image', 'video', 'audio', 'document'] as const) {
      if (
        refs.filter((item) => item.kind === kind).length >
        canvasNodeMaterialLimit(node, kind)
      ) {
        return null
      }
    }
    const max = node.kind === 'video' ? 4 : count
    for (let offset = 0; offset < count; offset += max) {
      requests.push({
        category: node.kind,
        modelId: model.id,
        prompt,
        materials: refs,
        params: {
          ...params,
          aspect:
            (params.aspect ?? params.ratio ?? '').match(
              /\d+(?:\.\d+)?:\d+(?:\.\d+)?/
            )?.[0] ??
            params.aspect ??
            params.ratio ??
            '',
          count: String(Math.min(max, count - offset)),
          sourceSegmentIndex: String(index),
          sourceSegmentCount: String(segments.length),
        },
      })
    }
  }
  return requests
}
