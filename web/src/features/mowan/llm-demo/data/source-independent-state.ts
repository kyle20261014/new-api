import type { AttachmentRef, MediaTask } from '../types'

export const SOURCE_INDEPENDENT_IDS = [
  'duomoxing',
  'dianshangshipin',
  'wuxianhuabu',
  'wuxianhuabu1',
  'gushizhuanshipin',
  'yinyuemv',
  'baokuanfuke',
  'shuziren',
  'dianshangshipins2',
  'shangpintugongfang',
  'imageedit',
  'videoerase',
  'dianshang',
  'tongyongyijianshengtu',
  'manju-s2',
  'zhineng-duozhen',
  'manju',
  'manju-jieshuo',
] as const
export type SourceIndependentAgentId = (typeof SOURCE_INDEPENDENT_IDS)[number]
export function isSourceIndependentAgentId(
  id: string
): id is SourceIndependentAgentId {
  return SOURCE_INDEPENDENT_IDS.some((value) => value === id)
}
export type IndependentMediaKind = 'text' | 'image' | 'video' | 'audio'
export interface IndependentNode {
  id: string
  kind: IndependentMediaKind
  text: string
  x: number
  y: number
  stage?: string
  status?: 'waiting' | 'confirmed'
  params?: Record<string, string>
}
export interface IndependentRegion {
  id?: string
  x: number
  y: number
  width: number
  height: number
  start: number
  end: number
}
export interface IndependentOutput {
  id: string
  kind: IndependentMediaKind
  text?: string
  url?: string
  mime?: string
  assetId?: string
  modelId?: string
  fixtureId?: string
  language?: string
  nodeId?: string
}
export interface SourceIndependentSnapshot {
  version: 1
  form: Record<string, string | number | boolean>
  models: string[]
  materials: AttachmentRef[]
  nodes: IndependentNode[]
  edges: Array<{ from: string; to: string }>
  outputs: IndependentOutput[]
  regions: IndependentRegion[]
  tab: string
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
function mediaKind(value: unknown): value is IndependentMediaKind {
  return (
    value === 'text' ||
    value === 'image' ||
    value === 'video' ||
    value === 'audio'
  )
}
function optionalStrings(
  value: Record<string, unknown>,
  keys: string[]
): boolean {
  return keys.every(
    (key) => value[key] === undefined || typeof value[key] === 'string'
  )
}
export function isSourceIndependentSnapshot(
  value: unknown
): value is SourceIndependentSnapshot {
  if (
    !record(value) ||
    value.version !== 1 ||
    !record(value.form) ||
    typeof value.tab !== 'string'
  ) {
    return false
  }
  if (
    !Object.values(value.form).every(
      (field) =>
        typeof field === 'string' ||
        typeof field === 'boolean' ||
        (typeof field === 'number' && Number.isFinite(field))
    )
  ) {
    return false
  }
  if (
    !Array.isArray(value.models) ||
    !value.models.every((model) => typeof model === 'string')
  ) {
    return false
  }
  if (
    !Array.isArray(value.materials) ||
    !value.materials.every(
      (item) =>
        record(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.mime === 'string' &&
        typeof item.url === 'string' &&
        mediaKind(item.kind) &&
        item.kind !== 'text' &&
        typeof item.size === 'number' &&
        Number.isFinite(item.size) &&
        item.size >= 0 &&
        optionalStrings(item, ['assetId']) &&
        (item.duration === undefined ||
          (typeof item.duration === 'number' &&
            Number.isFinite(item.duration) &&
            (item.kind === 'image' ? item.duration >= 0 : item.duration > 0)))
    )
  ) {
    return false
  }
  if (
    !Array.isArray(value.nodes) ||
    !value.nodes.every(
      (node) =>
        record(node) &&
        typeof node.id === 'string' &&
        typeof node.text === 'string' &&
        mediaKind(node.kind) &&
        typeof node.x === 'number' &&
        Number.isFinite(node.x) &&
        typeof node.y === 'number' &&
        Number.isFinite(node.y) &&
        optionalStrings(node, ['stage']) &&
        (node.status === undefined ||
          node.status === 'waiting' ||
          node.status === 'confirmed') &&
        (node.params === undefined ||
          (record(node.params) &&
            Object.values(node.params).every(
              (field) => typeof field === 'string'
            )))
    )
  ) {
    return false
  }
  if (
    !Array.isArray(value.edges) ||
    !value.edges.every(
      (edge) =>
        record(edge) &&
        typeof edge.from === 'string' &&
        typeof edge.to === 'string'
    )
  ) {
    return false
  }
  if (
    !Array.isArray(value.outputs) ||
    !value.outputs.every(
      (output) =>
        record(output) &&
        typeof output.id === 'string' &&
        mediaKind(output.kind) &&
        optionalStrings(output, [
          'text',
          'url',
          'mime',
          'assetId',
          'modelId',
          'fixtureId',
          'language',
          'nodeId',
        ])
    )
  ) {
    return false
  }
  return (
    Array.isArray(value.regions) &&
    value.regions.every(
      (region) =>
        record(region) &&
        optionalStrings(region, ['id']) &&
        ['x', 'y', 'width', 'height', 'start', 'end'].every(
          (key) =>
            typeof region[key] === 'number' && Number.isFinite(region[key])
        )
    )
  )
}
export function independentInitial(id: string): SourceIndependentSnapshot {
  return {
    version: 1,
    form: {
      title: '',
      prompt: '',
      ratio: id === 'shuziren' || id === 'dianshangshipins2' ? '9:16' : '16:9',
      style: 'none',
      focus: 'none',
      tool: 'scene',
      operation: 'edit',
      selection: 'rect',
      duration: id === 'zhineng-duozhen' ? 60 : 30,
      start: 0,
      end: 0,
      audioMode: 'original',
      consent: false,
      mode: 'watermark',
      lyrics: '',
      summary: false,
      project: '',
      chapter: 1,
      speed: 1,
      count: id === 'imageedit' ? 2 : 1,
      rhythm: 'medium',
      scriptMode: 'ai',
      avatar: 'virtual',
      type: 'speech',
      zoom: 100,
      selectedNode: '',
      linkFrom: '',
      showOriginal: true,
      regionIndex: 0,
      feather: 0,
      brushSize: 48,
      upscale: 2,
      expand: 0,
      replacement: '',
      voice: '',
      styleCustom: '',
      focusCustom: '',
    },
    models: ['chat-001', 'chat-002', 'chat-003'],
    materials: [],
    nodes: [],
    edges: [],
    outputs: [],
    regions: [],
    tab: 'workspace',
  }
}
export function validRegion(
  region: IndependentRegion,
  duration = 0,
  wholeVideo = false
): boolean {
  const values = [
    region.x,
    region.y,
    region.width,
    region.height,
    region.start,
    region.end,
  ]
  if (
    !values.every(Number.isFinite) ||
    region.x < 0 ||
    region.y < 0 ||
    region.width <= 0 ||
    region.height <= 0 ||
    region.x + region.width > 1 ||
    region.y + region.height > 1
  ) {
    return false
  }
  if (wholeVideo && region.start === 0 && region.end === 0) return true
  return (
    region.start >= 0 &&
    region.end > region.start &&
    duration > 0 &&
    region.end <= duration
  )
}
export function validModelCount(models: string[]): boolean {
  return (
    new Set(models).size === models.length &&
    models.length >= 2 &&
    models.length <= 5
  )
}
export function independentImageSize(
  width: number,
  height: number,
  operation: string,
  form: SourceIndependentSnapshot['form']
): { width: number; height: number } | null {
  const scale = operation === 'upscale' ? Number(form.upscale) : 1,
    margin = operation === 'expand' ? Number(form.expand) : 0
  const w = Math.round(
    operation === 'resize'
      ? Number(form.outputWidth ?? 1024)
      : (width + margin * 2) * scale
  )
  const h = Math.round(
    operation === 'resize'
      ? Number(form.outputHeight ?? 1024)
      : (height + margin * 2) * scale
  )
  return [w, h].every(Number.isFinite) &&
    w > 0 &&
    h > 0 &&
    w <= 8192 &&
    h <= 8192 &&
    w * h <= 36000000
    ? { width: w, height: h }
    : null
}
export function validStoryMusic(file: {
  name: string
  type: string
  size: number
}): boolean {
  return (
    file.size > 0 &&
    file.size <= 20971520 &&
    (/\.(mp3|m4a|wav)$/i.test(file.name) ||
      ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-wav'].includes(
        file.type
      ))
  )
}
export function roundTime(value: number): number {
  return Math.round((Number(value) || 0) * 10) / 10
}
export function maskPoints(value: unknown): Array<{ x: number; y: number }> {
  if (typeof value !== 'string') return []
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    return []
  }
  if (!Array.isArray(parsed) || parsed.length > 5000) return []
  return parsed.filter(
    (point): point is { x: number; y: number } =>
      !!point &&
      typeof point === 'object' &&
      'x' in point &&
      'y' in point &&
      typeof point.x === 'number' &&
      typeof point.y === 'number' &&
      Number.isFinite(point.x) &&
      Number.isFinite(point.y) &&
      point.x >= 0 &&
      point.x <= 1 &&
      point.y >= 0 &&
      point.y <= 1
  )
}
export function clampZoomStep(value: unknown): number {
  const n = Number(value)
  return Number.isFinite(n) ? Math.min(50, Math.max(1, Math.round(n))) : 5
}
export function parseLrc(text: string): Array<{ time: number; text: string }> {
  return text
    .split(/\r?\n/)
    .flatMap((line) => {
      const match = /^\[(\d{1,3}):(\d{2}(?:\.\d{1,3})?)\](.*)$/.exec(line)
      if (!match || Number(match[2]) >= 60) return []
      return [
        {
          time: roundTime(Number(match[1]) * 60 + Number(match[2])),
          text: match[3].trim(),
        },
      ]
    })
    .sort((a, b) => a.time - b.time)
}
export function independentError(
  id: string,
  state: SourceIndependentSnapshot
): string | null {
  const f = state.form
  const sourceDuration =
    state.materials.find((material) => material.kind === 'video')?.duration ?? 0
  const prompt = String(f.prompt ?? '').trim()
  if (
    Object.values(f).some(
      (value) => typeof value === 'number' && !Number.isFinite(value)
    )
  ) {
    return 'ind.inputLimit'
  }
  if (id === 'duomoxing' && !validModelCount(state.models)) {
    return 'ind.modelsLimit'
  }
  if (id === 'duomoxing' && !prompt) return 'ind.inputRequired'
  if (
    [
      'dianshangshipin',
      'dianshangshipins2',
      'zhineng-duozhen',
      'imageedit',
      'shangpintugongfang',
    ].includes(id) &&
    !state.materials.some((m) => m.kind === 'image')
  ) {
    return 'ind.imageRequired'
  }
  if (
    ['baokuanfuke', 'videoerase'].includes(id) &&
    !state.materials.some((m) => m.kind === 'video')
  ) {
    return 'ind.videoRequired'
  }
  if (id === 'yinyuemv' && !state.materials.some((m) => m.kind === 'audio')) {
    return 'ind.audioRequired'
  }
  if (
    id === 'videoerase' &&
    (!(sourceDuration > 0) ||
      !f.consent ||
      !state.regions.length ||
      state.regions.length > 10 ||
      !state.regions.every((r) => validRegion(r, sourceDuration, true)))
  ) {
    return 'ind.regionConsent'
  }
  if (
    id === 'baokuanfuke' &&
    !(
      Number(f.start) >= 0 &&
      Number(f.end) > Number(f.start) &&
      Number(f.end) <= sourceDuration
    )
  ) {
    return 'ind.rangeInvalid'
  }
  if (id === 'shuziren' && !f.consent) return 'ind.declarationRequired'
  if (
    id === 'shuziren' &&
    (prompt.length > (f.scriptMode === 'manual' ? 6000 : 2000) ||
      state.nodes.length > 20 ||
      state.nodes.some((n) => n.text.length > 300))
  ) {
    return 'ind.inputLimit'
  }
  if (
    id === 'imageedit' &&
    ['edit', 'remove'].includes(String(f.operation)) &&
    !state.regions.some((r) => validRegion(r, 0, true))
  ) {
    return 'ind.selectionRequired'
  }
  if (id === 'gushizhuanshipin' && (!prompt || [...prompt].length > 20000)) {
    return 'ind.inputLimit'
  }
  if (id === 'gushizhuanshipin') {
    if (
      f.subtitleOutlineWidth !== undefined &&
      (!Number.isInteger(Number(f.subtitleOutlineWidth)) ||
        Number(f.subtitleOutlineWidth) < 0 ||
        Number(f.subtitleOutlineWidth) > 6)
    ) {
      return 'ind.inputLimit'
    }
    if (
      f.musicVolume !== undefined &&
      !(Number(f.musicVolume) >= 0 && Number(f.musicVolume) <= 100)
    ) {
      return 'ind.inputLimit'
    }
    if (!f.activeStage && (!f.requestedKind || f.requestedKind === 'video')) {
      const shots = state.nodes.filter((node) => node.stage === 'story-shot')
      if (
        !shots.length ||
        shots.some(
          (node) =>
            !state.outputs.some(
              (output) =>
                output.nodeId === node.id &&
                output.kind === 'image' &&
                output.url
            ) &&
            !state.materials.some(
              (material) =>
                material.kind === 'image' &&
                (material.assetId ?? material.id) === node.params?.assetId
            )
        )
      ) {
        return 'ind.storyImagesRequired'
      }
    }
  }
  if (
    ['imageedit', 'shangpintugongfang'].includes(id) &&
    (!Number.isInteger(Number(f.count)) ||
      Number(f.count) < 1 ||
      Number(f.count) > 4)
  ) {
    return 'ind.inputLimit'
  }
  if (
    id === 'imageedit' &&
    (Number(f.brushSize) < 4 ||
      Number(f.brushSize) > 400 ||
      Number(f.expand) < 0 ||
      Number(f.expand) > 1024)
  ) {
    return 'ind.inputLimit'
  }
  if (id === 'shuziren' && (Number(f.speed) < 0.5 || Number(f.speed) > 2)) {
    return 'ind.inputLimit'
  }
  if (
    id === 'shuziren' &&
    (![15, 30, 60, 90, 120].includes(Number(f.duration)) ||
      String(f.title ?? '').length > 50 ||
      String(f.avatarName ?? '').length > 30)
  ) {
    return 'ind.inputLimit'
  }
  if (id === 'baokuanfuke' && prompt.length > 1000) return 'ind.inputLimit'
  if (
    id === 'yinyuemv' &&
    (String(f.lyrics).length > 6000 || prompt.length > 3000)
  ) {
    return 'ind.inputLimit'
  }
  if (
    id === 'zhineng-duozhen' &&
    !(Number(f.duration) >= 10 && Number(f.duration) <= 180)
  ) {
    return 'ind.inputLimit'
  }
  if (
    id === 'dianshangshipins2' &&
    (String(f.styleCustom).length > 30 || String(f.focusCustom).length > 30)
  ) {
    return 'ind.inputLimit'
  }
  if (
    ['dianshangshipin', 'dianshang', 'tongyongyijianshengtu'].includes(id) &&
    prompt.length > 5000
  ) {
    return 'ind.inputLimit'
  }
  if (
    state.materials.filter((m) => m.kind === 'image').length > 9 &&
    !['imageedit', 'shangpintugongfang'].includes(id)
  ) {
    return 'ind.inputLimit'
  }
  if (
    ['dianshang', 'tongyongyijianshengtu'].includes(id) &&
    !prompt &&
    !state.materials.length
  ) {
    return 'ind.inputRequired'
  }
  let referenceIntent = false
  if (
    id === 'manju-s2' &&
    typeof f.projectId === 'string' &&
    f.projectId.trim() &&
    typeof f.chapterId === 'string' &&
    f.chapterId.trim()
  ) {
    const intent = state.nodes.find(
      (node) =>
        node.id === f.activeStage &&
        node.kind === 'text' &&
        node.stage === 'manju-s2-script' &&
        node.params?.nodeType === '意图分析'
    )
    try {
      const ids: unknown = JSON.parse(intent?.params?.assetIdsJSON ?? '[]')
      referenceIntent =
        Array.isArray(ids) &&
        ids.length >= 1 &&
        ids.length <= 9 &&
        new Set(ids).size === ids.length &&
        ids.every(
          (ref) =>
            typeof ref === 'string' &&
            state.materials.some(
              (material) =>
                material.kind === 'image' &&
                material.assetId === ref &&
                material.mime.startsWith('image/') &&
                !!material.url
            )
        )
    } catch {
      referenceIntent = false
    }
  }
  if (
    id.startsWith('manju') &&
    (typeof f.project !== 'string' ||
      !f.project.trim() ||
      (!prompt &&
        !referenceIntent &&
        !state.nodes.some(
          (node) => node.text.trim() || node.params?.visual?.trim()
        )))
  ) {
    return 'ind.inputRequired'
  }
  return null
}
export function runStillOwned(
  run: { id: string; agentId: string } | undefined,
  id: string,
  agentId: string
): boolean {
  return !!run && run.id === id && run.agentId === agentId
}
export function rollbackIndependentStage(
  nodes: IndependentNode[],
  id: string
): IndependentNode[] {
  const index = nodes.findIndex((node) => node.id === id)
  return index < 0
    ? nodes
    : nodes.map((node, i) =>
        i >= index ? { ...node, status: 'waiting' } : node
      )
}
export function storyDraft(
  text: string
): Array<{ subtitle: string; visual: string }> {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .flatMap((line) => {
      const points = [...line.trim()],
        result: Array<{ subtitle: string; visual: string }> = []
      for (let index = 0; index < points.length; index += 500) {
        const chunk = points.slice(index, index + 500)
        result.push({
          subtitle: chunk.slice(0, 100).join(''),
          visual: chunk.join(''),
        })
      }
      return result
    })
}
export function stringList(value: string | undefined, max: number): string[] {
  let decoded: unknown
  try {
    decoded = JSON.parse(value ?? '[]')
  } catch {
    return []
  }
  return Array.isArray(decoded)
    ? decoded
        .filter((item): item is string => typeof item === 'string')
        .slice(0, max)
    : []
}

export function independentTaskResult(
  snapshot: SourceIndependentSnapshot,
  tasks: Array<
    Pick<MediaTask, 'id' | 'status' | 'artifact' | 'category'> &
      Partial<Pick<MediaTask, 'artifacts' | 'params' | 'modelId'>>
  >,
  fixtures: Array<{ id: string; url: string }> = [],
  owner?: { id: string; agentId: string }
): { status: 'complete' | 'error'; outputs: IndependentOutput[] } | null {
  const encoded = snapshot.form.mediaTaskIds
  if (typeof encoded !== 'string') return null
  let ids: unknown
  try {
    ids = JSON.parse(encoded)
  } catch {
    return null
  }
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    !ids.every((id): id is string => typeof id === 'string')
  ) {
    return null
  }
  const owned = [...new Set(ids)].map((id) =>
    tasks.find(
      (task) =>
        task.id === id &&
        (!owner ||
          (task.params?.sourceAgent === owner.agentId &&
            task.params?.sourceRunId === owner.id))
    )
  )
  const nodeId = (task: NonNullable<(typeof owned)[number]>) => {
    const target = task.params?.sourceNodeId ?? snapshot.form.activeStage ?? ''
    if (typeof target !== 'string') return null
    return target && !snapshot.nodes.some((node) => node.id === target)
      ? null
      : target
  }
  const artifacts = (task: NonNullable<(typeof owned)[number]>) => {
    if (task.artifacts?.length) return task.artifacts
    return task.artifact ? [task.artifact] : []
  }
  if (
    owned.some(
      (task) =>
        task &&
        nodeId(task) !== null &&
        (task.status === 'queued' || task.status === 'running')
    )
  ) {
    return null
  }
  const outputs = snapshot.outputs.filter(
    (output) =>
      output.kind === 'text' ||
      !owned.some(
        (task) =>
          task &&
          nodeId(task) !== null &&
          (output.nodeId ?? '') === nodeId(task) &&
          output.kind === task.category
      )
  )
  const seen = new Set(outputs.map((output) => output.id))
  for (const task of owned) {
    if (!task || task.status !== 'succeeded' || nodeId(task) === null) continue
    for (const artifact of artifacts(task)) {
      if (!artifact?.id || !artifact.url || seen.has(artifact.id)) continue
      seen.add(artifact.id)
      outputs.push({
        id: artifact.id,
        kind: task.category,
        url: artifact.url,
        mime: artifact.mime,
        assetId: artifact.assetId,
        fixtureId: fixtures.find((fixture) => fixture.url === artifact.url)?.id,
        modelId: task.modelId,
        language: String(snapshot.form.outputLanguage ?? ''),
        nodeId: nodeId(task) || undefined,
      })
    }
  }
  return {
    status: owned.every(
      (task) =>
        task?.status === 'succeeded' &&
        nodeId(task) !== null &&
        artifacts(task).length > 0 &&
        artifacts(task).every((artifact) => artifact?.id && artifact.url)
    )
      ? 'complete'
      : 'error',
    outputs,
  }
}
