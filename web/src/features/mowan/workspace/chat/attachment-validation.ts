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
import type { TFunction } from 'i18next'

import { formatNumber } from '@/lib/format'

import {
  ASSET_LIMIT_BYTES_BY_KIND,
  type AssetKind,
  type MessageAttachmentRef,
} from '../assets/types'
import type { WorkspaceModelItem } from '../types'

export type WorkspaceAttachmentLimits =
  WorkspaceModelItem['attachment_limits'] & {
    max_video_count?: number
  }

export interface AttachmentCandidate {
  kind: AssetKind
  size_bytes: number
}

export function getSupportedAttachmentKinds(
  limits: WorkspaceAttachmentLimits
): AssetKind[] {
  return (limits.supported_types ?? []).filter(
    (kind: string): kind is AssetKind =>
      kind === 'image' ||
      kind === 'document' ||
      kind === 'audio' ||
      kind === 'video' ||
      kind === 'text'
  )
}

export function getAttachmentKindLabel(kind: AssetKind, t: TFunction): string {
  switch (kind) {
    case 'image':
      return t('workspace.assets.tabImage')
    case 'video':
      return t('workspace.assets.tabVideo')
    case 'audio':
      return t('workspace.assets.tabAudio')
    case 'document':
      return t('workspace.assets.tabDocument')
    case 'text':
      return t('workspace.assets.tabText')
  }
}

export function formatSupportedAttachmentTypes(
  kinds: ReadonlyArray<AssetKind>,
  t: TFunction
): string {
  return kinds.map((kind) => getAttachmentKindLabel(kind, t)).join(', ')
}

/**
 * Validates whether `candidate` can be appended to `existing` attachments
 * under the active model's capability limits. Returns a localized error string
 * if invalid, or `null` if valid.
 */
export function validateAttachmentAddition(
  candidate: AttachmentCandidate,
  existing: ReadonlyArray<MessageAttachmentRef>,
  limits: WorkspaceAttachmentLimits,
  t: TFunction,
  locale: string | undefined
): string | null {
  const supportedTypes = getSupportedAttachmentKinds(limits)
  if (supportedTypes.length > 0 && !supportedTypes.includes(candidate.kind)) {
    return t('workspace.chat.attachmentUnsupportedType', {
      type: getAttachmentKindLabel(candidate.kind, t),
      allowed: formatSupportedAttachmentTypes(supportedTypes, t),
    })
  }

  const maxCount = limits.max_count || 10
  if (existing.length >= maxCount) {
    return t('workspace.chat.attachmentMaxCountError', {
      max: formatNumber(maxCount, locale),
    })
  }

  if (candidate.kind === 'image' && limits.max_image_count > 0) {
    const currentImages = existing.filter((a) => a.kind === 'image').length
    if (currentImages >= limits.max_image_count) {
      return t('workspace.chat.attachmentMaxImageError', {
        max: formatNumber(limits.max_image_count, locale),
      })
    }
  }

  if (candidate.kind === 'document' && limits.max_doc_count > 0) {
    const currentDocs = existing.filter((a) => a.kind === 'document').length
    if (currentDocs >= limits.max_doc_count) {
      return t('workspace.chat.attachmentMaxDocError', {
        max: formatNumber(limits.max_doc_count, locale),
      })
    }
  }

  const maxVideoCount = limits.max_video_count ?? 0
  if (candidate.kind === 'video' && maxVideoCount > 0) {
    const currentVideos = existing.filter((a) => a.kind === 'video').length
    if (currentVideos >= maxVideoCount) {
      return t('workspace.chat.attachmentMaxVideoError', {
        max: formatNumber(maxVideoCount, locale),
      })
    }
  }

  const perKindLimit =
    candidate.kind === 'text'
      ? 5000 * 4
      : ASSET_LIMIT_BYTES_BY_KIND[candidate.kind]
  const singleLimitBytes =
    candidate.kind === 'video'
      ? Math.min((limits.max_total_mb || 300) * 1024 * 1024, perKindLimit)
      : Math.min((limits.max_single_mb || 100) * 1024 * 1024, perKindLimit)

  if (candidate.size_bytes > singleLimitBytes) {
    return t('workspace.chat.attachmentSingleTooLarge', {
      limit: formatNumber(Math.round(singleLimitBytes / (1024 * 1024)), locale),
    })
  }

  const currentTotal = existing.reduce((sum, item) => sum + item.size_bytes, 0)
  const totalLimitBytes = (limits.max_total_mb || 300) * 1024 * 1024
  if (currentTotal + candidate.size_bytes > totalLimitBytes) {
    return t('workspace.chat.attachmentTotalTooLarge', {
      limit: formatNumber(limits.max_total_mb || 300, locale),
    })
  }

  return null
}

/**
 * Validates a full replacement list of picked attachments cumulatively,
 * keeping all valid entries and returning the first localized violation error (if any).
 */
export function validateAttachmentBatch(
  candidates: ReadonlyArray<MessageAttachmentRef>,
  limits: WorkspaceAttachmentLimits,
  t: TFunction,
  locale: string | undefined
): { accepted: MessageAttachmentRef[]; firstError: string | null } {
  const accepted: MessageAttachmentRef[] = []
  let firstError: string | null = null
  for (const item of candidates) {
    if (accepted.some((existing) => existing.asset_id === item.asset_id)) {
      continue
    }
    const err = validateAttachmentAddition(item, accepted, limits, t, locale)
    if (err) {
      if (!firstError) {
        firstError = err
      }
      continue
    }
    accepted.push(item)
  }
  return { accepted, firstError }
}
