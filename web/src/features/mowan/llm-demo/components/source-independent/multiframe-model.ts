import type { IndependentNode } from '../../data/source-independent-state'
import {
  MULTIFRAME_MESSAGE_KEYS,
  SOURCE_MULTIFRAME_MESSAGES,
} from '../../i18n/source-multiframe-messages'
import { useDemoStore } from '../../store'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

export interface MultiframeProps extends IndependentFamilyProps {
  onOpenUpload?: () => void
  onOpenAssets?: () => void
  onOpenHistory?: () => void
  onStartTask?: () => void
  isUploading?: boolean
  ownerKey?: string
  supportsBatchGeneration?: boolean
}
export const MULTIFRAME_STAGES = [
  ['plan', '创意方向', 'f35c12d5', 'chuangyi-fangxiang'],
  ['outline', '创意大纲', '454788cd', 'chuangyi-dagang'],
  ['segments', '分段规划', 'e4076ad6', 'fenduan-guihua'],
  ['style', '画面风格', 'e18df49b', 'huamian-fengge'],
  ['subjects', '主体识别', '962c9951', 'zhuti-shibie'],
  ['framePrompt', '生图提示词', '828f505d', 'guanjian-zhen'],
  ['images', '图片生成', '828f505d', 'guanjian-zhen'],
  ['videoPrompt', '视频提示词', '8bb53fc3', 'shipin-pianduan'],
  ['video', '视频生成', '8bb53fc3', 'shipin-pianduan'],
  ['merge', '视频合成', '48c4a0e1', 'renwu-jindu'],
] as const
export type MultiframeStage = (typeof MULTIFRAME_STAGES)[number][0]
export function useMultiframeText() {
  const language = useDemoStore((s) => s.language)
  const index = { en: 0, zhCN: 1, zhTW: 2, fr: 3, ru: 4, ja: 5, vi: 6 }[
    language
  ]
  return (
    alias: keyof typeof MULTIFRAME_MESSAGE_KEYS,
    params: Record<string, string | number> = {}
  ) =>
    SOURCE_MULTIFRAME_MESSAGES[MULTIFRAME_MESSAGE_KEYS[alias]][
      index
    ].replaceAll(/\{(\w+)\}/g, (match, key: string) =>
      params[key] === undefined ? match : String(params[key])
    )
}
export function multiframeOwns(ownerKey?: string): boolean {
  if (!ownerKey) return true
  const s = useDemoStore.getState()
  return (
    ownerKey === JSON.stringify([s.activeAgentId, s.activeAgentRunId, s.epoch])
  )
}
export function multiframeBusy(props: MultiframeProps): boolean {
  return (
    props.runStatus === 'pending' ||
    !!props.isUploading ||
    !multiframeOwns(props.ownerKey)
  )
}
export function validMultiframeDuration(value: number): boolean {
  return Number.isInteger(value) && value >= 10 && value <= 180
}
export function multiframeShots(nodes: IndependentNode[]): IndependentNode[] {
  return nodes.filter((n) => n.stage === 'multiframe-shot')
}
export function multiframeNote(
  nodes: IndependentNode[],
  stage: MultiframeStage
): IndependentNode | undefined {
  return nodes.find(
    (n) => n.stage === 'multiframe-note' && n.params?.type === stage
  )
}
export function multiframeScope(scope: string): Record<string, string> {
  return { [`data-v-${scope}`]: '' }
}
