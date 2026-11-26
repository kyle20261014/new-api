import { useTranslation } from 'react-i18next'

import {
  validRegion,
  type IndependentRegion,
} from '../../data/source-independent-state'
import {
  mediaEditText,
  type MediaEditMessageKey,
} from '../../i18n/source-media-edit-messages'
import { useT } from '../common'
import { independentScope } from './source-scope'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

export interface MediaEditProps extends IndependentFamilyProps {
  readOnly?: boolean
  onUpload?: () => void
  onOpenAssets?: () => void
}
export function useMediaEditText() {
  useTranslation()
  const { language } = useT()
  return (key: MediaEditMessageKey, params?: Record<string, string | number>) =>
    mediaEditText(key, language, params)
}
export function mediaScope(props: MediaEditProps, name: string) {
  return independentScope(props.id, name)
}
export interface MediaPoint {
  x: number
  y: number
}
export function boundedPoint(
  clientX: number,
  clientY: number,
  bounds: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>
): MediaPoint | null {
  if (!(bounds.width > 0 && bounds.height > 0)) return null
  const x = (clientX - bounds.left) / bounds.width,
    y = (clientY - bounds.top) / bounds.height
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }
}
export function selectionRegion(
  points: MediaPoint[]
): IndependentRegion | null {
  if (!points.length) return null
  const xs = points.map((point) => point.x),
    ys = points.map((point) => point.y)
  const x = Math.min(...xs),
    y = Math.min(...ys)
  const region = {
    x,
    y,
    width: Math.max(...xs) - x,
    height: Math.max(...ys) - y,
    start: 0,
    end: 0,
  }
  return validRegion(region, 0, true) &&
    region.width >= 0.01 &&
    region.height >= 0.01
    ? region
    : null
}
export function regionStyle(region: IndependentRegion) {
  return {
    left: `${region.x * 100}%`,
    top: `${region.y * 100}%`,
    width: `${region.width * 100}%`,
    height: `${region.height * 100}%`,
  }
}
export function mediaClock(seconds: number) {
  const n = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  return `${Math.floor(n / 60)
    .toString()
    .padStart(2, '0')}:${Math.floor(n % 60)
    .toString()
    .padStart(2, '0')}`
}
