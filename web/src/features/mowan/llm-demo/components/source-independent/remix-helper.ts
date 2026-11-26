import {
  independentError,
  isSourceIndependentSnapshot,
  roundTime,
  type IndependentNode,
  type SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { newId } from '../../lib/format'
import { deleteAgentRunWithTasks } from '../../lib/task-engine'
import { useDemoStore, type AgentRun } from '../../store'
import type { AttachmentRef } from '../../types'

export const REMIX_RATIOS = ['', '9:16', '16:9', '1:1', '3:4', '4:3'] as const
export const REMIX_RESOLUTIONS = ['480p', '720p', '1080p'] as const
export const remixScope = (id: string) => ({ [`data-v-${id}`]: '' })
export const remixMaterialId = (m: AttachmentRef) => m.assetId ?? m.id
export function remixReference(state: SourceIndependentSnapshot) {
  return (
    state.materials.find(
      (m) =>
        m.kind === 'video' && remixMaterialId(m) === state.form.remixReferenceId
    ) ?? state.materials.find((m) => m.kind === 'video')
  )
}
export function remixDuration(state: SourceIndependentSnapshot) {
  const value = remixReference(state)?.duration
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0
}
export function remixShots(state: SourceIndependentSnapshot) {
  return state.nodes.filter((n) => n.stage === 'remix-shot')
}
export function remixReplacements(state: SourceIndependentSnapshot) {
  return state.nodes.filter((n) => n.stage === 'remix-replacement')
}
export function remixRegionValid(raw: string, duration: number) {
  if (raw.length > 512) return false
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return false
    }
    const r = value as Record<string, unknown>
    return (
      ['x', 'y', 'width', 'height', 'time'].every(
        (k) => typeof r[k] === 'number' && Number.isFinite(r[k])
      ) &&
      Number(r.x) >= 0 &&
      Number(r.y) >= 0 &&
      Number(r.width) >= 0.01 &&
      Number(r.height) >= 0.01 &&
      Number(r.x) + Number(r.width) <= 1.000001 &&
      Number(r.y) + Number(r.height) <= 1.000001 &&
      Number(r.time) >= 0 &&
      Number(r.time) <= duration
    )
  } catch {
    return false
  }
}
export function remixError(state: SourceIndependentSnapshot): string | null {
  const duration = remixDuration(state)
  if (
    !duration ||
    !(
      Number(state.form.start) >= 0 &&
      Number(state.form.end) > Number(state.form.start) &&
      Number(state.form.end) <= duration
    )
  ) {
    return 'local.range'
  }
  if (
    [...String(state.form.prompt ?? '')].length > 1000 ||
    !REMIX_RATIOS.some((r) => r === String(state.form.ratio ?? '')) ||
    !REMIX_RESOLUTIONS.some(
      (r) => r === String(state.form.resolution ?? '720p')
    )
  ) {
    return 'local.invalid'
  }
  const replacements = remixReplacements(state)
  if (
    replacements.some(
      (r) => r.params?.region && !remixRegionValid(r.params.region, duration)
    )
  ) {
    return 'local.replacement'
  }
  if (
    [...String(state.form.title ?? '')].length > 50 ||
    remixShots(state).some(
      (n) =>
        !Number.isFinite(Number(n.params?.start)) ||
        !Number.isFinite(Number(n.params?.end)) ||
        Number(n.params?.start) < 0 ||
        Number(n.params?.end) > duration ||
        Number(n.params?.end) <= Number(n.params?.start) ||
        [...n.text].length > 1000 ||
        [...(n.params?.recognition ?? '')].length > 600 ||
        [...(n.params?.dialogue ?? '')].length > 1000 ||
        !['reference', 'original'].includes(n.params?.method ?? 'reference')
    )
  ) {
    return 'local.invalid'
  }
  if (
    replacements.length > 6 ||
    replacements.some(
      (r) =>
        !(
          (r.params?.target?.trim() || r.params?.region) &&
          (r.params?.description?.trim() ||
            state.materials.some(
              (m) =>
                m.kind === 'image' && remixMaterialId(m) === r.params?.assetId
            ))
        ) ||
        [...(r.params?.target ?? '')].length > 60 ||
        [...(r.params?.description ?? '')].length > 200
    )
  ) {
    return 'local.replacement'
  }
  if (state.form.remixAudioMode === 'clone') return 'local.clone'
  if (
    !['original', 'replace', 'mute'].includes(
      String(state.form.remixAudioMode ?? 'original')
    )
  ) {
    return 'local.invalid'
  }
  if (
    state.form.remixAudioMode === 'replace' &&
    !state.materials.some(
      (m) =>
        m.kind === 'audio' && remixMaterialId(m) === state.form.remixAudioId
    )
  ) {
    return 'local.audio'
  }
  const audio = state.materials.find(
    (m) => remixMaterialId(m) === state.form.remixAudioId && m.kind === 'audio'
  )
  if (
    state.form.remixAudioMode === 'replace' &&
    (!Number.isFinite(Number(state.form.remixAudioStart ?? 0)) ||
      Number(state.form.remixAudioStart ?? 0) < 0 ||
      (audio?.duration &&
        Number(state.form.remixAudioStart ?? 0) >= audio.duration))
  ) {
    return 'local.audio'
  }
  // Validate the chosen reference first; Parent's existing native validator reads the first video.
  const reference = remixReference(state)
  const native = {
    ...state,
    materials: reference
      ? [reference, ...state.materials.filter((m) => m !== reference)]
      : state.materials,
  }
  return independentError('baokuanfuke', native) ? 'local.invalid' : null
}
export function remixNode(
  stage: 'remix-shot' | 'remix-replacement',
  params: Record<string, string> = {}
): IndependentNode {
  return {
    id: newId(stage),
    kind: stage === 'remix-shot' ? 'video' : 'image',
    stage,
    text: '',
    x: 0,
    y: 0,
    status: 'waiting',
    params,
  }
}
export function remixSplit(state: SourceIndependentSnapshot, id: string) {
  const node = state.nodes.find((n) => n.id === id && n.stage === 'remix-shot')
  if (!node) return state.nodes
  const start = Number(node.params?.start),
    end = Number(node.params?.end)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end - start < 2) {
    return state.nodes
  }
  const middle = roundTime((start + end) / 2)
  return state.nodes.flatMap((n) =>
    n.id === id
      ? [
          { ...n, params: { ...n.params, end: String(middle) } },
          remixNode('remix-shot', {
            ...n.params,
            start: String(middle),
            end: String(end),
          }),
        ]
      : [n]
  )
}
export function remixMerge(state: SourceIndependentSnapshot, id: string) {
  const shots = remixShots(state),
    index = shots.findIndex((n) => n.id === id),
    first = shots[index],
    next = shots[index + 1]
  if (
    !first ||
    !next ||
    Number(first.params?.end) !== Number(next.params?.start)
  ) {
    return state.nodes
  }
  return state.nodes
    .filter((n) => n.id !== next.id)
    .map((n) =>
      n.id === id
        ? {
            ...n,
            text: [first.text, next.text]
              .filter(Boolean)
              .join('\n')
              .slice(0, 1000),
            params: {
              ...n.params,
              end: next.params?.end ?? '',
              dialogue: [first.params?.dialogue, next.params?.dialogue]
                .filter(Boolean)
                .join('\n')
                .slice(0, 1000),
            },
          }
        : n
    )
}
export function remixRuns(runs: AgentRun[]) {
  return runs
    .filter(
      (r) =>
        r.agentId === 'baokuanfuke' &&
        isSourceIndependentSnapshot(r.independent)
    )
    .sort((a, b) => b.createdAt - a.createdAt)
}
export function saveRemix(state: SourceIndependentSnapshot) {
  const store = useDemoStore.getState()
  if (
    store.activeAgentId !== 'baokuanfuke' ||
    !isSourceIndependentSnapshot(state) ||
    remixError(state)
  ) {
    return null
  }
  const id = newId('remix-run')
  store.addAgentRun({
    id,
    agentId: 'baokuanfuke',
    createdAt: Date.now(),
    status: 'complete',
    stage: 0,
    automatic: false,
    pages: remixShots(state).length,
    input: String(state.form.prompt ?? ''),
    materialIds: state.materials.flatMap((m) => (m.assetId ? [m.assetId] : [])),
    independent: structuredClone(state),
  })
  useDemoStore.setState({ activeAgentRunId: id })
  return id
}
export function selectRemix(id: string) {
  const store = useDemoStore.getState()
  if (
    store.activeAgentId === 'baokuanfuke' &&
    remixRuns(store.agentRuns).some((r) => r.id === id)
  ) {
    useDemoStore.setState({ activeAgentRunId: id })
  }
}
export function deleteRemix(id: string) {
  const store = useDemoStore.getState()
  if (
    store.activeAgentId !== 'baokuanfuke' ||
    !remixRuns(store.agentRuns).some((r) => r.id === id)
  ) {
    return
  }
  deleteAgentRunWithTasks(id)
  if (store.activeAgentRunId === id) {
    useDemoStore.setState({ activeAgentRunId: null })
  }
}
export function remixOwner() {
  const s = useDemoStore.getState()
  return JSON.stringify([s.activeAgentId, s.activeAgentRunId, s.epoch])
}
export function remixOwnerLive(owner: string) {
  return owner === remixOwner()
}
