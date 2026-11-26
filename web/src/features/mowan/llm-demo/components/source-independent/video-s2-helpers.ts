import type {
  IndependentNode,
  SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../data/video-models'
import { allowedParamOptions } from '../../lib/param-display'
import type { AttachmentRef, ParamField } from '../../types'

export const VIDEO_S2_STYLES = [
  ['不限', 'buXian'],
  ['简洁干净', 'jianJie'],
  ['高级质感', 'gaoJi'],
  ['生活种草', 'shengHuo'],
  ['促销热卖', 'cuXiao'],
  ['科技酷炫', 'keJi'],
  ['自定义', 'ziDingYi'],
] as const
export const VIDEO_S2_FOCUS = [
  ['不限', 'buXian'],
  ['卖点展示', 'maiDian'],
  ['使用场景', 'changJing'],
  ['开箱体验', 'kaiXiang'],
  ['细节质感', 'xiJie'],
  ['对比测评', 'duiBi'],
  ['自定义', 'ziDingYi'],
] as const
export const VIDEO_S2_LANGUAGES = [
  ['自适应', 'yuYanZiShiYing'],
  ['中文', 'yuYanZhongWen'],
  ['English', 'yuYanYingYu'],
  ['日本語', 'yuYanRiYu'],
  ['한국어', 'yuYanHanYu'],
  ['Español', 'yuYanXiYu'],
  ['Français', 'yuYanFaYu'],
  ['Deutsch', 'yuYanDeYu'],
  ['Português', 'yuYanPuYu'],
  ['Русский', 'yuYanEYu'],
  ['العربية', 'yuYanALaYu'],
] as const
export const VIDEO_S2_STRATEGIES = [
  ['综合最优', 'zongHeZuiYou'],
  ['价格优先', 'jiaGeYouXian'],
  ['速度优先', 'suDuYouXian'],
  ['成功率优先', 'chengGongLvYouXian'],
] as const
export const VIDEO_S2_GATES = [
  'questions',
  'count',
  'reference-plan',
  'reference-confirm',
  'shots',
  'delivery',
] as const
export type VideoS2Gate = (typeof VIDEO_S2_GATES)[number]
export type VideoS2Form = SourceIndependentSnapshot['form']

export function videoS2Count(
  value: unknown,
  fallback = 10,
  maximum = 20
): number {
  const number = Math.floor(Number(value))
  return Number.isFinite(number) && number >= 1
    ? Math.min(number, maximum)
    : fallback
}
export function videoS2ImageId(material: AttachmentRef): string {
  return material.assetId || material.id
}
export function videoS2Images(materials: AttachmentRef[]): AttachmentRef[] {
  const seen = new Set<string>()
  return materials.filter((item) => {
    const id = videoS2ImageId(item)
    if (
      item.kind !== 'image' ||
      !item.mime.startsWith('image/') ||
      !id ||
      seen.has(id)
    ) {
      return false
    }
    seen.add(id)
    return true
  })
}
export function videoS2StringIds(
  value: unknown,
  available?: string[]
): string[] {
  if (typeof value !== 'string') return []
  try {
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) return []
    return [
      ...new Set(
        parsed.filter(
          (id): id is string =>
            typeof id === 'string' && (!available || available.includes(id))
        )
      ),
    ]
  } catch {
    return []
  }
}
export function videoS2Answers(value: unknown): Record<string, string> {
  if (typeof value !== 'string') return {}
  try {
    const parsed: unknown = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] =>
          ['audience', 'sellingPoint', 'tone'].includes(entry[0]) &&
          typeof entry[1] === 'string'
      )
    )
  } catch {
    return {}
  }
}
export function videoS2Style(form: VideoS2Form): string {
  const parts: string[] = []
  for (const [field, custom, label] of [
    ['videoS2Style', 'videoS2StyleCustom', '画面风格'],
    ['videoS2Focus', 'videoS2FocusCustom', '内容侧重'],
  ]) {
    const value = String(form[field] ?? '不限')
    const text =
      value === '自定义'
        ? String(form[custom] ?? '')
            .trim()
            .slice(0, 30)
        : value
    if (text && text !== '不限') parts.push(`${label}：${text}`)
  }
  return parts.join('；').slice(0, 99)
}
export function videoS2Gate(value: unknown): VideoS2Gate {
  return VIDEO_S2_GATES.find((gate) => gate === value) ?? 'questions'
}
export function videoS2OwnerCurrent(
  owner: string,
  active: string,
  mounted: boolean
): boolean {
  return mounted && !!owner && owner === active
}
export function videoS2Defaults(
  form: VideoS2Form,
  models: { chat: string; image: string; video: string }
): VideoS2Form {
  return {
    videoS2Direction: '竖屏',
    videoS2Style: '不限',
    videoS2Focus: '不限',
    videoS2StyleCustom: '',
    videoS2FocusCustom: '',
    videoS2PromptLanguage: '自适应',
    videoS2Resolution: '',
    videoS2Duration: 0,
    videoS2Strategy: '综合最优',
    videoS2Search: true,
    videoS2Scrape: true,
    videoS2ChatChannel: '',
    videoS2ChatModel: models.chat,
    videoS2ImageModel: models.image,
    videoS2VideoModel: models.video,
    ...form,
    videoS2Count: videoS2Count(form.videoS2Count),
  }
}
export function videoS2Options(
  modelId: string,
  key: string,
  values: Record<string, string>
): string[] {
  const field = VIDEO_MODEL_CONFIGS[modelId]?.fields.find(
    (item: ParamField) => item.key === key
  )
  return field ? allowedParamOptions(field, values) : []
}
export function videoS2VideoParams(
  modelId: string,
  form: VideoS2Form,
  current: Record<string, string> = {}
): Record<string, string> {
  const fields = VIDEO_MODEL_CONFIGS[modelId]?.fields ?? []
  const values: Record<string, string> = {
    ...Object.fromEntries(
      fields.map((field) => [field.key, field.defaultValue])
    ),
    ...current,
  }
  for (const field of fields) {
    const options = allowedParamOptions(field, values)
    let requested = String(
      form[
        field.key === 'resolution' ? 'videoS2Resolution' : 'videoS2Duration'
      ] ?? ''
    )
    if (field.key === 'aspect') {
      requested = form.videoS2Direction === '横屏' ? '16:9' : '9:16'
    }
    if (
      !current[field.key] &&
      ['aspect', 'resolution', 'duration'].includes(field.key) &&
      options.includes(requested)
    ) {
      values[field.key] = requested
    }
    if (options.length && !options.includes(values[field.key] ?? '')) {
      values[field.key] = options.includes(field.defaultValue)
        ? field.defaultValue
        : (options[0] ?? '')
    }
  }
  delete values.prompt
  values.count = '1'
  return values
}
export function videoS2Plans(
  kind: 'reference' | 'shot',
  count: number,
  text: string,
  form: VideoS2Form,
  materialIds: string[]
): IndependentNode[] {
  const total =
    kind === 'reference'
      ? Math.max(1, Math.min(materialIds.length, 9))
      : videoS2Count(count)
  return Array.from({ length: total }, (_, index) => ({
    id: crypto.randomUUID(),
    kind: kind === 'shot' ? 'video' : 'image',
    text,
    x: 120 + (index % 4) * 240,
    y: 100 + Math.floor(index / 4) * 180,
    stage: kind === 'shot' ? 's2-shot' : 's2-reference',
    status: 'waiting',
    params: {
      ...(kind === 'shot'
        ? videoS2VideoParams(String(form.videoS2VideoModel ?? ''), form)
        : {}),
      prompt: text,
      model: String(
        form[kind === 'shot' ? 'videoS2VideoModel' : 'videoS2ImageModel'] ?? ''
      ),
      count: '1',
      ...(kind === 'reference'
        ? {
            aspect: form.videoS2Direction === '横屏' ? '16:9' : '9:16',
            resolution: String(form.videoS2Resolution ?? ''),
          }
        : {}),
      materialIds: JSON.stringify(
        kind === 'reference' ? materialIds.slice(index, index + 1) : materialIds
      ),
      style: videoS2Style(form),
    },
  }))
}
