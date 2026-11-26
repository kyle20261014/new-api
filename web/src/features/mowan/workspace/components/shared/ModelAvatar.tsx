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

import { cn } from '@/lib/utils'

export interface ModelAvatarProps {
  iconUrl?: string | null
  displayName: string
  className?: string
  badgeNew?: boolean
}

/**
 * Shared model icon avatar with graceful initial-letter fallback when `icon_url`
 * is empty or fails to load (A3/A4).
 */
export function ModelAvatar(props: ModelAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const trimmedUrl = props.iconUrl?.trim() ?? ''
  const showImage = Boolean(trimmedUrl) && failedUrl !== trimmedUrl
  const initial = props.displayName.trim().slice(0, 1).toUpperCase() || '?'

  return (
    <div
      data-slot='workspace-model-avatar'
      className={cn(
        'relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-xs font-bold text-sky-500',
        props.className
      )}
    >
      {showImage ? (
        <img
          src={trimmedUrl}
          alt={props.displayName}
          onError={() => setFailedUrl(trimmedUrl)}
          className='size-full rounded-[inherit] object-cover'
        />
      ) : (
        <span aria-hidden='true'>{initial}</span>
      )}
      {props.badgeNew ? (
        <span className='absolute -top-1 -right-1 rounded bg-amber-500 px-1 text-[9px] leading-tight font-bold text-slate-950'>
          NEW
        </span>
      ) : null}
    </div>
  )
}
