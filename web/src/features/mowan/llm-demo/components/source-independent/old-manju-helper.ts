import {
  independentInitial,
  isSourceIndependentSnapshot,
  type IndependentNode,
  type SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { newId } from '../../lib/format'
import { deleteAgentRunWithTasks } from '../../lib/task-engine'
import { useDemoStore, type AgentRun } from '../../store'

export type OldManjuId = 'manju' | 'manju-jieshuo'
export type OldManjuRun = AgentRun & { independent: SourceIndependentSnapshot }
export interface OldManjuProject {
  id: string
  snapshot: SourceIndependentSnapshot
  runId: string
  chapters: OldManjuRun[]
}
export const OLD_MANJU_SCOPES = {
  root: '2117e274',
  directory: 'b637662e',
  welcome: 'f13a99fc',
  workspace: '26ea580c',
  chat: '0e92abd2',
  input: '52fcbb62',
  shots: '3ed462f1',
  detail: 'b3a03a66',
  project: '0521d207',
  chapter: 'c925f71b',
  audio: 'b845a62c',
} as const
export function oldScope(scope: string): Record<string, string> {
  return { [`data-v-${scope}`]: '' }
}
export function oldRuns(
  id: string,
  runs = useDemoStore.getState().agentRuns
): OldManjuRun[] {
  if (id !== 'manju' && id !== 'manju-jieshuo') return []
  return runs
    .filter(
      (run): run is OldManjuRun =>
        run.agentId === id &&
        Number.isFinite(run.createdAt) &&
        isSourceIndependentSnapshot(run.independent)
    )
    .sort((a, b) => b.createdAt - a.createdAt)
}
export function oldProjects(id: string, runs: AgentRun[]): OldManjuProject[] {
  const projects = new Map<string, OldManjuProject>()
  const records = oldRuns(id, runs)
  for (const run of records) {
    const projectId = run.independent.form.projectId
    if (typeof projectId !== 'string' || !projectId.trim()) continue
    let project = projects.get(projectId)
    if (!project) {
      project = {
        id: projectId,
        snapshot: run.independent,
        runId: run.id,
        chapters: [],
      }
      projects.set(projectId, project)
    }
    const chapterId = run.independent.form.chapterId
    if (
      typeof chapterId === 'string' &&
      chapterId.trim() &&
      !project.chapters.some(
        (item) => item.independent.form.chapterId === chapterId
      )
    ) {
      project.chapters.push(run)
    }
  }
  for (const project of projects.values()) {
    // ponytail: per-project history scan; index directory records if local history grows large.
    const directory = records.find(
      (run) =>
        run.independent.form.projectId === project.id &&
        !run.independent.form.chapterId
    )
    if (directory) {
      project.snapshot = directory.independent
      project.runId = directory.id
    }
    project.chapters.sort(
      (a, b) =>
        Number(a.independent.form.chapter) - Number(b.independent.form.chapter)
    )
  }
  return [...projects.values()]
}
export function oldProjectValid(
  form: SourceIndependentSnapshot['form']
): boolean {
  return (
    typeof form.project === 'string' &&
    !!form.project.trim() &&
    form.project.length <= 100 &&
    typeof form.projectDescription === 'string' &&
    form.projectDescription.length <= 500 &&
    typeof form.style === 'string' &&
    !!form.style &&
    form.style !== 'none' &&
    typeof form['model.video'] === 'string' &&
    !!form['model.video'] &&
    ['16:9', '9:16'].includes(String(form.ratio)) &&
    ['smart_best', 'success_first', 'speed_first', 'price_first'].includes(
      String(form.channelPolicy)
    ) &&
    Number.isInteger(form.oldManjuVideoCount) &&
    Number(form.oldManjuVideoCount) >= 1 &&
    Number(form.oldManjuVideoCount) <= 10
  )
}
export function oldChapterValid(number: number, title: string): boolean {
  return (
    Number.isInteger(number) &&
    number >= 1 &&
    !!title.trim() &&
    title.trim().length <= 100
  )
}
function active(id: string): boolean {
  return (
    (id === 'manju' || id === 'manju-jieshuo') &&
    useDemoStore.getState().activeAgentId === id
  )
}
export function saveOldRun(
  id: string,
  snapshot: SourceIndependentSnapshot
): string | undefined {
  if (
    !active(id) ||
    !isSourceIndependentSnapshot(snapshot) ||
    !oldProjectValid(snapshot.form)
  ) {
    return
  }
  if (
    snapshot.form.chapterId &&
    !oldChapterValid(
      Number(snapshot.form.chapter),
      String(snapshot.form.title ?? '')
    )
  ) {
    return
  }
  const runId = newId('old-manju')
  useDemoStore.getState().addAgentRun({
    id: runId,
    agentId: id,
    input: String(snapshot.form.prompt ?? ''),
    stage: 0,
    status: 'complete',
    automatic: false,
    createdAt: Date.now(),
    pages: Number(snapshot.form.oldManjuVideoCount),
    materialIds: snapshot.materials.flatMap((item) =>
      item.assetId ? [item.assetId] : []
    ),
    independent: structuredClone(snapshot),
  })
  useDemoStore.setState({ activeAgentRunId: runId })
  return runId
}
export function selectOldRun(id: string, runId: string): void {
  if (active(id) && oldRuns(id).some((run) => run.id === runId)) {
    useDemoStore.setState({ activeAgentRunId: runId })
  }
}
export function deleteOldGroup(
  id: string,
  projectId: string,
  chapterId?: string
): void {
  if (!active(id) || !projectId) return
  const store = useDemoStore.getState()
  const group = oldRuns(id).filter(
    (run) =>
      run.independent.form.projectId === projectId &&
      (chapterId === undefined || run.independent.form.chapterId === chapterId)
  )
  for (const run of group) {
    deleteAgentRunWithTasks(run.id)
  }
  if (group.some((run) => run.id === store.activeAgentRunId)) {
    useDemoStore.setState({ activeAgentRunId: null })
  }
}
export function newOldProject(id: string): SourceIndependentSnapshot {
  const snapshot = independentInitial(id)
  snapshot.form = {
    ...snapshot.form,
    projectId: newId('project'),
    project: '',
    projectDescription: '',
    chapterId: '',
    title: '',
    ratio: '16:9',
    style: '',
    channelPolicy: 'smart_best',
    oldManjuVideoCount: 1,
    'model.video': '',
  }
  return snapshot
}
export function newOldChapter(
  project: OldManjuProject,
  number: number,
  title: string
): SourceIndependentSnapshot {
  return {
    ...project.snapshot,
    form: {
      ...project.snapshot.form,
      chapterId: newId('chapter'),
      chapter: number,
      title: title.trim(),
      prompt: '',
      activeStage: '',
      requestedKind: '',
      mediaTaskIds: '',
      oldManjuGenerateAll: false,
    },
    nodes: [],
    edges: [],
    outputs: [],
    regions: [],
  }
}
export function oldShots(
  snapshot: SourceIndependentSnapshot
): IndependentNode[] {
  return snapshot.nodes.filter((node) => node.stage === 'old-manju-shot')
}
export function oldAssetIds(node: IndependentNode): string[] {
  try {
    const value: unknown = JSON.parse(node.params?.assetIdsJSON ?? '[]')
    if (
      Array.isArray(value) &&
      value.every((item) => typeof item === 'string')
    ) {
      return [...new Set(value)]
    }
  } catch {
    /* Invalid legacy references are preserved in the snapshot but not selected. */
  }
  return node.params?.assetId ? [node.params.assetId] : []
}
export function newOldShot(prompt: string, narration = ''): IndependentNode {
  return {
    id: newId('shot'),
    kind: 'video',
    stage: 'old-manju-shot',
    text: prompt,
    x: 0,
    y: 0,
    params: { visual: prompt, narration, duration: '8', assetIdsJSON: '[]' },
  }
}
export function oldDuration(node: IndependentNode): number | undefined {
  const value = Number(node.params?.duration)
  return Number.isFinite(value) && value > 0 ? value : undefined
}
