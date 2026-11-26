import { IMAGE_MODEL_CONFIGS } from '../../data/image-models'
import type { IndependentNode } from '../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../data/video-models'
import {
  LEGACY_NODE_MESSAGE_KEYS,
  SOURCE_LEGACY_NODE_MESSAGES,
} from '../../i18n/source-legacy-node-messages'
import { useDemoStore } from '../../store'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

export interface LegacyNodeProps extends IndependentFamilyProps {
  onOpenUpload?: () => void
  onOpenAssets?: () => void
  onOpenHistory?: () => void
  onNewTask?: () => void
  isUploading?: boolean
  ownerKey?: string
  supportsBatchGeneration?: boolean
}
export const LEGACY_STAGES = [
  ['platform', 'JieDian_XiaoShouPingTaiFenXi', 'text'],
  ['product', 'JieDian_ShangPinFenXi', 'text'],
  ['supplement', 'JieDian_BuChongZiLiao', 'text'],
  ['imageAnalysis', 'JieDian_TuPianFenXi', 'text'],
  ['imagePlan', 'JieDian_ChuTuFangAn', 'text'],
  ['models', 'JieDian_MoXingXuanZe', 'text'],
  ['batchImage', 'JieDian_TuPianPiChuLi', 'image'],
  ['videoPlan', 'JieDian_ShiPinFangAn', 'text'],
  ['firstFrame', 'JieDian_ShouZhenTu', 'image'],
  ['video', 'JieDian_ShiPinShengCheng', 'video'],
  ['referencePlan', 'JieDian_CanKaoGuiHua', 'text'],
  ['referenceImage', 'JieDian_CanKaoShengCheng', 'image'],
  ['referenceAnalysis', 'JieDian_CanKaoFenXi', 'text'],
  ['referenceVideo', 'JieDian_CanKaoShiPin', 'video'],
] as const
export function legacyStages(id: string) {
  return LEGACY_STAGES.filter(([stage]) => {
    if (id === 'dianshangshipin') {
      return stage !== 'imagePlan' && stage !== 'batchImage'
    }
    return (
      ![
        'videoPlan',
        'firstFrame',
        'video',
        'referencePlan',
        'referenceImage',
        'referenceAnalysis',
        'referenceVideo',
      ].includes(stage) &&
      !(id === 'tongyongyijianshengtu' && stage === 'platform')
    )
  })
}
export function legacyOwnerMatches(ownerKey?: string) {
  const store = useDemoStore.getState()
  return (
    !ownerKey ||
    ownerKey ===
      JSON.stringify([store.activeAgentId, store.activeAgentRunId, store.epoch])
  )
}
export function legacyInputValid(
  id: string,
  prompt: string,
  imageCount: number
) {
  return (
    prompt.length <= 5000 &&
    imageCount <= 9 &&
    (id === 'dianshangshipin'
      ? imageCount > 0
      : !!prompt.trim() || imageCount > 0)
  )
}
export function legacyIds(value: unknown): string[] {
  if (typeof value !== 'string') return []
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed)
      ? [
          ...new Set(
            parsed.filter((id): id is string => typeof id === 'string')
          ),
        ]
      : []
  } catch {
    return []
  }
}
export function legacyParameterValues(raw: unknown): Record<string, string> {
  if (typeof raw !== 'string') return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    return Object.fromEntries(
      Object.entries(parsed)
        .filter(
          ([, value]) =>
            typeof value === 'string' ||
            typeof value === 'boolean' ||
            (typeof value === 'number' && Number.isFinite(value))
        )
        .map(([key, value]) => [key, String(value)])
    )
  } catch {
    return {}
  }
}
export function legacyFields(node: IndependentNode) {
  const config =
    IMAGE_MODEL_CONFIGS[node.params?.modelId ?? ''] ??
    VIDEO_MODEL_CONFIGS[node.params?.modelId ?? '']
  const values = Object.fromEntries(
    (config?.fields ?? []).map((field) => [
      field.key,
      node.params?.[`param.${field.key}`] ?? field.defaultValue,
    ])
  )
  return (config?.fields ?? []).filter(
    (field) =>
      (!field.when ||
        field.when.values.includes(String(values[field.when.key]))) &&
      (!field.disabledWhen ||
        !field.disabledWhen.values.includes(
          String(values[field.disabledWhen.key])
        ))
  )
}
export function useLegacyText() {
  const language = useDemoStore((store) => store.language)
  const index = { en: 0, zhCN: 1, zhTW: 2, fr: 3, ru: 4, ja: 5, vi: 6 }[
    language
  ]
  return (
    key: keyof typeof LEGACY_NODE_MESSAGE_KEYS,
    params: Record<string, string | number> = {}
  ) =>
    SOURCE_LEGACY_NODE_MESSAGES[LEGACY_NODE_MESSAGE_KEYS[key]][
      index
    ].replaceAll(/\{(\w+)\}/g, (match, name: string) =>
      String(params[name] ?? match)
    )
}
