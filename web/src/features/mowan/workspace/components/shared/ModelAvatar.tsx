/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useState } from 'react'

import { getLobeIcon } from '@/lib/lobe-icon'
import { cn } from '@/lib/utils'

import {
  resolveLobeIconKey,
  resolveModelBrandIcon,
} from './model-icon-resolver'

function vendorHue(seed: string): number {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 360
  }
  return hash
}

export interface ModelAvatarProps {
  iconUrl?: string | null
  displayName: string
  modelName?: string
  vendor?: string
  size?: 'tiny' | 'small' | 'normal' | 'hero'
  className?: string
  badgeNew?: boolean
}

function resolveAvatarSizeClass(size: ModelAvatarProps['size']): string {
  switch (size) {
    case 'tiny':
      return 'size-5 rounded-[6px] text-[10px]'
    case 'small':
      return 'size-6 rounded-[7px] text-[10px]'
    case 'hero':
      return 'size-28 rounded-[24px] text-2xl'
    default:
      return ''
  }
}

/**
 * Shared prototype-styled model icon avatar with admin `icon_url` priority,
 * built-in brand SVG matching, and graceful initial-letter fallback (A3/A4).
 */
export function ModelAvatar(props: ModelAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const explicitUrl = props.iconUrl?.trim() ?? ''
  const inferredUrl =
    explicitUrl ||
    resolveModelBrandIcon(props.displayName, props.modelName, props.vendor) ||
    ''
  const showImage = Boolean(inferredUrl) && failedUrl !== inferredUrl
  const lobeKey = showImage
    ? null
    : resolveLobeIconKey(props.displayName, props.modelName, props.vendor)
  const initial = props.displayName.trim().slice(0, 1).toUpperCase() || '?'
  const hue = vendorHue(props.vendor || props.displayName)
  const sizeClass = resolveAvatarSizeClass(props.size)
  let lobePx = 20
  if (props.size === 'tiny') lobePx = 14
  else if (props.size === 'small') lobePx = 16
  else if (props.size === 'hero') lobePx = 104
  let dataSize: string | undefined
  if (props.size === 'small' || props.size === 'tiny') {
    dataSize = props.size
  }

  let iconContent = <span aria-hidden='true'>{initial}</span>
  if (showImage) {
    iconContent = (
      <img
        src={inferredUrl}
        alt={props.displayName}
        onError={() => setFailedUrl(inferredUrl)}
        className='model-icon-img size-full object-cover'
      />
    )
  } else if (lobeKey) {
    iconContent = <>{getLobeIcon(lobeKey, lobePx)}</>
  }

  return (
    <span
      data-slot='workspace-model-avatar'
      data-size={dataSize}
      style={
        showImage || lobeKey
          ? undefined
          : {
              background: `linear-gradient(145deg, hsl(${hue}, 58%, 34%), hsl(${(hue + 28) % 360}, 62%, 22%))`,
              color: '#f8fafc',
            }
      }
      className={cn(
        'model-icon relative inline-flex shrink-0 items-center justify-center overflow-visible font-bold',
        showImage && 'model-icon-image',
        sizeClass,
        props.className
      )}
    >
      <span className='inline-flex size-full items-center justify-center overflow-hidden rounded-[inherit]'>
        {iconContent}
      </span>
      {props.badgeNew ? (
        <span className='model-new-badge'>NEW</span>
      ) : null}
    </span>
  )
}
