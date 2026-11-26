import { MODELS } from '../../data/catalog'
import type { SourceIndependentSnapshot } from '../../data/source-independent-state'
import type { startMediaTask } from '../../lib/task-engine'
import type { AttachmentRef } from '../../types'
import {
  remixDuration,
  remixError,
  remixMaterialId,
  remixReference,
  remixReplacements,
  remixShots,
} from './remix-helper'

export type RemixImportSlot =
  | 'remix-reference'
  | 'remix-audio'
  | 'remix-screenshot'
export function withRemixMaterial(
  state: SourceIndependentSnapshot,
  material: AttachmentRef,
  slot?: RemixImportSlot
): Pick<SourceIndependentSnapshot, 'materials' | 'form'> {
  let kind = material.kind
  if (slot === 'remix-reference') kind = 'video'
  if (slot === 'remix-audio') kind = 'audio'
  if (slot === 'remix-screenshot') kind = 'image'
  if (material.kind !== kind || !['video', 'audio', 'image'].includes(kind)) {
    throw new Error('ind.fileType')
  }
  const id = remixMaterialId(material)
  const materials = state.materials.filter(
    (item) =>
      remixMaterialId(item) !== id && (kind === 'image' || item.kind !== kind)
  )
  const form = { ...state.form }
  if (kind === 'video') {
    if (
      !material.duration ||
      !Number.isFinite(material.duration) ||
      material.duration <= 0
    ) {
      throw new Error('ind.metadataFailed')
    }
    form.remixReferenceId = id
    form.duration = material.duration
    form.start = 0
    form.end = material.duration
  }
  if (kind === 'audio') {
    if (
      !material.duration ||
      !Number.isFinite(material.duration) ||
      material.duration <= 0
    ) {
      throw new Error('ind.metadataFailed')
    }
    form.remixAudioId = id
    form.remixAudioStart = 0
  }
  return { materials: [...materials, material], form }
}
function ids(value: unknown): string[] | null {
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
export function remixMediaRequests(state: SourceIndependentSnapshot): Array<{
  nodeId: string
  input: Parameters<typeof startMediaTask>[0]
}> | null {
  if (remixError(state)) return null
  const reference = remixReference(state),
    f = state.form,
    action = f.remixAction
  if (
    !reference ||
    (f.remixReferenceId && f.remixReferenceId !== remixMaterialId(reference))
  ) {
    return null
  }
  const category = action === 'narration' ? 'audio' : 'video'
  const model = MODELS.find(
    (item) => item.category === category && item.id === f[`model.${category}`]
  )
  if (!model) return null
  let nodes = remixShots(state)
  if (action === 'shots') {
    const selected = ids(f.remixSelectedShotIds)
    if (!selected?.length) return null
    nodes = selected
      .map((id) => nodes.find((node) => node.id === id))
      .flatMap((node) => (node ? [node] : []))
    if (nodes.length !== selected.length) return null
  } else if (action === 'shot' || action === 'narration') {
    nodes = nodes.filter((node) => node.id === f.activeStage)
  } else if (action !== 'finished') return null
  if (
    action !== 'finished' &&
    (!nodes.length || nodes.some((node) => node.params?.method === 'original'))
  ) {
    return null
  }
  const replacements = remixReplacements(state)
  const targets = action === 'finished' ? [undefined] : nodes
  const plans: Array<{
    nodeId: string
    input: Parameters<typeof startMediaTask>[0]
  }> = []
  for (const node of targets) {
    const start = node ? Number(node.params?.start) : Number(f.start),
      end = node ? Number(node.params?.end) : Number(f.end)
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < Number(f.start) ||
      end > Number(f.end) ||
      start < 0 ||
      end <= start ||
      end > remixDuration(state)
    ) {
      return null
    }
    const selected = node
      ? ids(node.params?.replacementIds)
      : replacements.map((item) => item.id)
    if (!selected) return null
    const chosen = selected.map((id) =>
      replacements.find((item) => item.id === id)
    )
    if (chosen.some((item) => !item)) return null
    const materials = [reference]
    for (const replacement of chosen) {
      if (!replacement) continue
      const id = replacement.params?.assetId
      if (!id) continue
      const material = state.materials.find(
        (item) => item.kind === 'image' && remixMaterialId(item) === id
      )
      if (!material) return null
      if (!materials.some((item) => remixMaterialId(item) === id)) {
        materials.push(material)
      }
    }
    if (f.remixAudioMode === 'replace') {
      const audio = state.materials.find(
        (item) =>
          item.kind === 'audio' && remixMaterialId(item) === f.remixAudioId
      )
      if (!audio) return null
      materials.push(audio)
    }
    const prompt =
      category === 'audio'
        ? node?.params?.dialogue || node?.text || String(f.prompt ?? '')
        : [String(f.prompt ?? ''), node?.text, node?.params?.recognition]
            .filter(Boolean)
            .join('\n')
    plans.push({
      nodeId: node?.id ?? '',
      input: {
        category,
        modelId: model.id,
        prompt,
        materials,
        params: {
          count: '1',
          start: String(start),
          end: String(end),
          duration: String(end - start),
          ratio: String(f.ratio ?? ''),
          aspect: String(f.ratio ?? ''),
          resolution: String(f.resolution ?? '720p'),
          audioMode: String(f.remixAudioMode ?? 'original'),
          audioStart: String(f.remixAudioStart ?? 0),
          unfinished: String(f.remixUnfinished ?? 'skip'),
          originalHasSubtitles: String(f.originalHasSubtitles === true),
          dialogue: node?.params?.dialogue ?? '',
          replacements: JSON.stringify(
            chosen.map((item) => ({ id: item?.id, ...item?.params }))
          ),
        },
      },
    })
  }
  return plans
}
