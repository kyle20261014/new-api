import { MODELS } from '../../data/catalog'
import type {
  IndependentNode,
  SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { newId } from '../../lib/format'
import type { AttachmentRef } from '../../types'

export const MANJU_S2_NODE_TYPES = [
  '意图分析',
  '创意方向',
  '微调方向',
  '提炼方向',
  '创意大纲',
  '小说创作',
  '剧本转换',
  '资产提取',
  '分镜脚本',
  '视频制作',
] as const
export const MANJU_S2_ASSET_TYPES = [
  '角色',
  '场景',
  '道具',
  '服装',
  '技能',
  '特效',
  '表情',
  '宠物',
  '坐骑',
] as const
export const MANJU_S2_SETTINGS = {
  manjuS2DurationMode: '常规',
  manjuS2Language: '自适应',
  manjuS2StyleReference: true,
  manjuS2Grid: '9',
  manjuS2ShotLimit: 0,
  manjuS2Retry: 3,
  manjuS2Consistency: 80,
  manjuS2Quality: 60,
  manjuS2UseStoryboard: true,
} as const
export function manjuS2Scope(scope: string): Record<string, string> {
  return { [`data-v-${scope}`]: '' }
}
export function manjuS2Ids(value: unknown): string[] {
  if (typeof value !== 'string' || value.length > 65536) return []
  try {
    const parsed: unknown = JSON.parse(value)
    if (
      !Array.isArray(parsed) ||
      !parsed.every(
        (id) => typeof id === 'string' && id.length > 0 && id.length <= 256
      )
    ) {
      return []
    }
    return [...new Set(parsed)]
  } catch {
    return []
  }
}
export function manjuS2IdsValid(value: unknown): boolean {
  if (value === undefined) {
    return true
  }
  if (typeof value !== 'string' || value.length > 65536) {
    return false
  }
  try {
    const ids: unknown = JSON.parse(value)
    return (
      Array.isArray(ids) &&
      ids.every(
        (id) => typeof id === 'string' && id.length > 0 && id.length <= 256
      )
    )
  } catch {
    return false
  }
}
export function manjuS2Canonical(materials: AttachmentRef[]): AttachmentRef[] {
  const ids = new Set<string>()
  return materials.filter((m) => {
    if (m.kind !== 'image' || !m.assetId || ids.has(m.assetId) || !m.url) {
      return false
    }
    ids.add(m.assetId)
    return true
  })
}
export function manjuS2References(
  snapshot: SourceIndependentSnapshot,
  materials: AttachmentRef[]
): AttachmentRef[] {
  const ids = manjuS2Ids(snapshot.form.manjuS2ReferenceIds)
  return manjuS2Canonical(materials).filter((m) =>
    ids.includes(m.assetId ?? '')
  )
}
export function manjuS2InputError(
  snapshot: SourceIndependentSnapshot,
  materials: AttachmentRef[]
): 'selectChapter' | 'invalid' | 'refLimit' | null {
  if (
    !String(snapshot.form.projectId ?? '').trim() ||
    !String(snapshot.form.chapterId ?? '').trim()
  ) {
    return 'selectChapter'
  }
  if (!manjuS2IdsValid(snapshot.form.manjuS2ReferenceIds)) {
    return 'invalid'
  }
  const prompt = String(snapshot.form.prompt ?? ''),
    ids = manjuS2Ids(snapshot.form.manjuS2ReferenceIds)
  if (ids.length > 9) return 'refLimit'
  const refs = manjuS2References(snapshot, materials)
  if (
    prompt.length > 5000 ||
    (!prompt.trim() && !refs.length) ||
    refs.length !== ids.length ||
    !MODELS.some(
      (m) => m.id === snapshot.form['model.video'] && m.category === 'video'
    )
  ) {
    return 'invalid'
  }
  return null
}
export function manjuS2SettingsValid(
  form: SourceIndependentSnapshot['form']
): boolean {
  const value = (key: keyof typeof MANJU_S2_SETTINGS) =>
    form[key] ?? MANJU_S2_SETTINGS[key]
  const integer = (
    key: keyof typeof MANJU_S2_SETTINGS,
    min: number,
    max: number,
    step = 1
  ) =>
    typeof value(key) === 'number' &&
    Number.isInteger(value(key)) &&
    Number(value(key)) >= min &&
    Number(value(key)) <= max &&
    Number(value(key)) % step === 0
  const limit = value('manjuS2ShotLimit')
  return (
    ['紧凑', '常规', '最长'].includes(String(value('manjuS2DurationMode'))) &&
    String(value('manjuS2Language')).trim().length > 0 &&
    String(value('manjuS2Language')).length <= 50 &&
    typeof value('manjuS2StyleReference') === 'boolean' &&
    typeof value('manjuS2UseStoryboard') === 'boolean' &&
    ['4', '6', '9'].includes(String(value('manjuS2Grid'))) &&
    integer('manjuS2ShotLimit', 0, 50) &&
    (limit === 0 || Number(limit) >= 3) &&
    integer('manjuS2Retry', 0, 10) &&
    integer('manjuS2Consistency', 0, 100, 5) &&
    integer('manjuS2Quality', 0, 100, 5)
  )
}
export function manjuS2Node(type: string): IndependentNode {
  let stage = 'manju-s2-script'
  if (type === '资产提取') {
    stage = 'manju-s2-asset'
  }
  if (type === '分镜脚本' || type === '视频制作') {
    stage = 'manju-s2-shot'
  }
  return {
    id: newId('manju-s2-node'),
    kind: stage === 'manju-s2-script' ? 'text' : 'image',
    text: '',
    x: 0,
    y: 0,
    stage,
    status: 'waiting',
    params: {
      nodeType: type,
      assetIdsJSON: '[]',
      ...(stage === 'manju-s2-asset'
        ? { name: '', type: '角色', description: '' }
        : {}),
    },
  }
}
export function manjuS2NodeValid(
  node: IndependentNode,
  materials: AttachmentRef[]
): boolean {
  if (!MANJU_S2_NODE_TYPES.some((type) => type === node.params?.nodeType)) {
    return false
  }
  if (!manjuS2IdsValid(node.params?.assetIdsJSON)) {
    return false
  }
  const ids = manjuS2Ids(node.params?.assetIdsJSON),
    canonical = manjuS2Canonical(materials)
  if (
    ids.some((id) => !canonical.some((material) => material.assetId === id))
  ) {
    return false
  }
  if (node.stage === 'manju-s2-asset') {
    const p = node.params ?? {},
      type = p.type ?? ''
    return (
      !!p.name?.trim() &&
      p.name.length <= 20 &&
      !!p.description?.trim() &&
      p.description.length <= 100 &&
      !!type.trim() &&
      (MANJU_S2_ASSET_TYPES.some((value) => value === type) || type.length <= 5)
    )
  }
  if (node.stage === 'manju-s2-shot') {
    const p = node.params ?? {},
      duration = p.duration
    return (
      !!(p.visual ?? node.text).trim() &&
      (!duration || (Number.isFinite(Number(duration)) && Number(duration) > 0))
    )
  }
  return (
    (!!node.text.trim() ||
      (node.params?.nodeType === '意图分析' &&
        ids.length > 0 &&
        ids.length <= 9)) &&
    node.text.length <= 5000
  )
}
export function manjuS2PutNode(
  snapshot: SourceIndependentSnapshot,
  node: IndependentNode
): Partial<SourceIndependentSnapshot> {
  return {
    nodes: snapshot.nodes.some((item) => item.id === node.id)
      ? snapshot.nodes.map((item) => (item.id === node.id ? node : item))
      : [...snapshot.nodes, node],
  }
}
export function manjuS2RemoveNode(
  snapshot: SourceIndependentSnapshot,
  id: string
): Partial<SourceIndependentSnapshot> {
  return {
    nodes: snapshot.nodes.filter((node) => node.id !== id),
    edges: snapshot.edges.filter((edge) => edge.from !== id && edge.to !== id),
    outputs: snapshot.outputs.filter((output) => output.nodeId !== id),
  }
}
export function manjuS2BatchIds(
  snapshot: SourceIndependentSnapshot,
  ids: string[]
): string[] {
  const wanted = new Set(ids)
  return snapshot.nodes
    .filter((node) => node.stage === 'manju-s2-shot' && wanted.has(node.id))
    .map((node) => node.id)
    .filter((id, index, array) => array.indexOf(id) === index)
}
