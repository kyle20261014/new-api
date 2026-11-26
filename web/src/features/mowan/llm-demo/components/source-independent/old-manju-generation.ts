import { MODELS } from '../../data/catalog'
import type { SourceIndependentSnapshot } from '../../data/source-independent-state'
import type { startMediaTask } from '../../lib/task-engine'
import {
  oldAssetIds,
  oldChapterValid,
  oldDuration,
  oldProjectValid,
  oldShots,
} from './old-manju-helper'

export function oldManjuVideoRequests(state: SourceIndependentSnapshot): Array<{
  nodeId: string
  input: Parameters<typeof startMediaTask>[0]
}> | null {
  const f = state.form
  if (
    !oldProjectValid(f) ||
    !oldChapterValid(Number(f.chapter), String(f.title ?? '')) ||
    !f.projectId ||
    !f.chapterId
  ) {
    return null
  }
  const model = MODELS.find(
    (item) => item.category === 'video' && item.id === f['model.video']
  )
  if (!model) return null
  const count = Number(f.oldManjuVideoCount)
  const nodes = oldShots(state).filter(
    (node) => f.oldManjuGenerateAll === true || node.id === f.activeStage
  )
  if (!nodes.length) return null
  const requests: Array<{
    nodeId: string
    input: Parameters<typeof startMediaTask>[0]
  }> = []
  for (const node of nodes) {
    const ids = oldAssetIds(node)
    const materials = ids.map((id) =>
      state.materials.find((ref) => (ref.assetId || ref.id) === id)
    )
    if (materials.some((ref) => !ref)) return null
    const known = materials.flatMap((ref) => (ref ? [ref] : []))
    const duration = oldDuration(node)
    const params: Record<string, string> = {
      ratio: String(f.ratio),
      channelPolicy: String(f.channelPolicy),
      style: String(f.style),
      narration: node.params?.narration ?? '',
    }
    if (duration !== undefined) params.duration = String(duration)
    // ponytail: keep Core's four-video request ceiling; no separate queue or owner state.
    for (let remaining = count; remaining > 0; remaining -= 4) {
      requests.push({
        nodeId: node.id,
        input: {
          category: 'video',
          modelId: model.id,
          prompt: node.params?.visual || node.text,
          params: { ...params, count: String(Math.min(remaining, 4)) },
          materials: known,
        },
      })
    }
  }
  return requests
}
