import {
  independentInitial,
  isSourceIndependentSnapshot,
  type IndependentNode,
  type SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { attachmentFromAsset } from '../../lib/asset-use'
import { newId } from '../../lib/format'
import { deleteAgentRunWithTasks } from '../../lib/task-engine'
import { useDemoStore, type AgentRun } from '../../store'
import type { CanvasDirectoryEntry } from './canvas-workspace'

type CanvasRun = AgentRun & { independent: SourceIndependentSnapshot }
export function canvasGroupId(run: AgentRun): string | undefined {
  const value: unknown = run.independent
  if (
    value &&
    typeof value === 'object' &&
    'version' in value &&
    value.version === 1 &&
    'form' in value &&
    value.form &&
    typeof value.form === 'object' &&
    'canvasId' in value.form &&
    typeof value.form.canvasId === 'string' &&
    value.form.canvasId.trim()
  ) {
    return value.form.canvasId
  }
  if (isSourceIndependentSnapshot(value)) return `legacy-canvas:${run.id}`
  return undefined
}
export function ownedCanvasRuns(
  agentId: string,
  runs = useDemoStore.getState().agentRuns
): CanvasRun[] {
  return runs
    .filter(
      (run): run is CanvasRun =>
        !!run &&
        run.agentId === agentId &&
        typeof run.id === 'string' &&
        Number.isFinite(run.createdAt) &&
        isSourceIndependentSnapshot(run.independent)
    )
    .sort((a, b) => b.createdAt - a.createdAt)
}
export function canvasDirectory(
  agentId: string,
  runs: AgentRun[],
  untitled: string
): CanvasDirectoryEntry[] {
  const groups = new Map<string, CanvasDirectoryEntry>()
  for (const run of ownedCanvasRuns(agentId, runs)) {
    const id = canvasGroupId(run)
    if (!id || groups.has(id)) continue
    groups.set(id, {
      id,
      name: String(run.independent.form.title || untitled),
      createdAt: run.createdAt,
      folder: String(run.independent.form.canvasFolder || ''),
    })
  }
  return [...groups.values()]
}
function activeAgent(agentId: string): boolean {
  return (
    (agentId === 'wuxianhuabu' || agentId === 'wuxianhuabu1') &&
    useDemoStore.getState().activeAgentId === agentId
  )
}
export function createCanvasRun(
  agentId: string,
  name: string,
  graph: { nodes: IndependentNode[]; edges: SourceIndependentSnapshot['edges'] }
): void {
  if (!activeAgent(agentId) || !name.trim() || name.trim().length > 100) return
  const independent = {
    ...independentInitial(agentId),
    ...structuredClone(graph),
  }
  if (!isSourceIndependentSnapshot(independent)) {
    throw new Error(`Invalid local canvas graph for agent ${agentId}`)
  }
  const referenced = new Set(
    graph.nodes.flatMap((node) =>
      node.params?.assetId ? [node.params.assetId] : []
    )
  )
  independent.materials = useDemoStore
    .getState()
    .assets.filter(
      (asset) =>
        referenced.has(asset.id) &&
        ['image', 'video', 'audio'].includes(asset.kind)
    )
    .map(attachmentFromAsset)
  independent.form = {
    ...independent.form,
    canvasId: newId('canvas'),
    title: name.trim(),
  }
  const id = newId('independent')
  useDemoStore.getState().addAgentRun({
    id,
    agentId,
    input: name.trim(),
    stage: 0,
    status: 'complete',
    automatic: false,
    createdAt: Date.now(),
    pages: 1,
    independent,
  })
  useDemoStore.setState({ activeAgentRunId: id })
}
export function selectCanvasRun(agentId: string, canvasId: string): void {
  if (!activeAgent(agentId)) return
  const run = ownedCanvasRuns(agentId).find(
    (item) => canvasGroupId(item) === canvasId
  )
  if (run) useDemoStore.setState({ activeAgentRunId: run.id })
}
export function selectCanvasHistory(
  agentId: string,
  canvasId: string | undefined,
  runId: string
): void {
  if (!activeAgent(agentId) || !canvasId) return
  const own = ownedCanvasRuns(agentId)
  const active = own.find(
    (item) => item.id === useDemoStore.getState().activeAgentRunId
  )
  if (!active || canvasGroupId(active) !== canvasId) return
  const run = own.find(
    (item) => item.id === runId && canvasGroupId(item) === canvasId
  )
  if (run) useDemoStore.setState({ activeAgentRunId: run.id })
}
export function updateCanvasMetadata(
  agentId: string,
  canvasId: string,
  value: { title?: string; canvasFolder?: string }
): void {
  if (!activeAgent(agentId)) return
  if (
    value.title !== undefined &&
    (!value.title.trim() || value.title.trim().length > 100)
  ) {
    return
  }
  if (
    value.canvasFolder !== undefined &&
    value.canvasFolder.trim().length > 50
  ) {
    return
  }
  const run = ownedCanvasRuns(agentId).find(
    (item) => canvasGroupId(item) === canvasId
  )
  if (!run || run.status === 'pending') return
  const form: SourceIndependentSnapshot['form'] = {
    ...run.independent.form,
    canvasId,
  }
  if (value.title !== undefined) form.title = value.title.trim()
  if (value.canvasFolder !== undefined) {
    form.canvasFolder = value.canvasFolder.trim()
  }
  useDemoStore
    .getState()
    .updateAgentRun(run.id, { independent: { ...run.independent, form } })
}
export function deleteCanvasRuns(agentId: string, canvasId: string): void {
  if (!activeAgent(agentId)) return
  const store = useDemoStore.getState()
  const group = store.agentRuns.filter(
    (run) => run.agentId === agentId && canvasGroupId(run) === canvasId
  )
  for (const run of group) {
    deleteAgentRunWithTasks(run.id)
  }
  if (group.some((run) => run.id === store.activeAgentRunId)) {
    useDemoStore.setState({ activeAgentRunId: null })
  }
}
