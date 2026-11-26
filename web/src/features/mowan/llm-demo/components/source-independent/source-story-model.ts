import type { IndependentNode } from '../../data/source-independent-state'
import {
  SOURCE_STORY_MESSAGES,
  type SourceStoryMessageKey,
} from '../../i18n/source-story-messages'
import { useDemoStore } from '../../store'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

export interface StoryWorkspaceProps extends IndependentFamilyProps {
  onOpenUpload?: () => void
  onOpenAssets?: () => void
  onOpenHistory?: () => void
  isUploading?: boolean
  ownerKey?: string
  supportsBatchGeneration?: boolean
}
export function useStoryText() {
  const language = useDemoStore((state) => state.language)
  const index = { en: 0, zhCN: 1, zhTW: 2, fr: 3, ru: 4, ja: 5, vi: 6 }[
    language
  ]
  return (key: SourceStoryMessageKey) => SOURCE_STORY_MESSAGES[key][index]
}
export function storyOwnerMatches(ownerKey?: string): boolean {
  if (!ownerKey) return true
  const state = useDemoStore.getState()
  return (
    ownerKey ===
    JSON.stringify([state.activeAgentId, state.activeAgentRunId, state.epoch])
  )
}
export function storyBusy(props: StoryWorkspaceProps): boolean {
  return (
    props.runStatus === 'pending' ||
    !!props.isUploading ||
    !storyOwnerMatches(props.ownerKey)
  )
}
export function reorderStoryShot(
  nodes: IndependentNode[],
  id: string,
  delta: -1 | 1
): IndependentNode[] {
  const indices = nodes.flatMap((node, index) =>
    node.stage === 'story-shot' ? [index] : []
  )
  const position = indices.findIndex((index) => nodes[index].id === id)
  if (
    position < 0 ||
    position + delta < 0 ||
    position + delta >= indices.length
  ) {
    return nodes
  }
  const result = [...nodes]
  const from = indices[position],
    to = indices[position + delta]
  ;[result[from], result[to]] = [result[to], result[from]]
  return result
}
export function splitStoryShot(
  nodes: IndependentNode[],
  id: string,
  nextId: string
): IndependentNode[] {
  const index = nodes.findIndex(
    (node) => node.id === id && node.stage === 'story-shot'
  )
  if (index < 0) return nodes
  const node = nodes[index],
    points = [...node.text]
  if (points.length < 2) return nodes
  const middle = Math.ceil(points.length / 2)
  return [
    ...nodes.slice(0, index),
    { ...node, text: points.slice(0, middle).join('') },
    {
      ...node,
      id: nextId,
      text: points.slice(middle).join(''),
      params: { ...node.params, assetId: '' },
    },
    ...nodes.slice(index + 1),
  ]
}
export function storySubtitleFile(shots: IndependentNode[]): string {
  const stamp = (value: number) =>
    `${String(Math.floor(value / 3600)).padStart(2, '0')}:${String(Math.floor(value / 60) % 60).padStart(2, '0')}:${String(value % 60).padStart(2, '0')},000`
  return shots
    .map(
      (shot, index) =>
        `${index + 1}\n${stamp(index * 5)} --> ${stamp((index + 1) * 5)}\n${shot.text.replaceAll('-->', '→')}\n`
    )
    .join('\n')
}
