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
import {
  AlertCircle,
  Check,
  Layers,
  Pencil,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import { resolveExpertExample } from './prompt-expert-meta'
import type { PromptExpertItem } from './types'

export interface ExpertCardReadiness {
  blocked: boolean
  minRequired: number
  maxAllowed: number
  tooManyRefs: boolean
  missingSlots: string[]
}

export interface PromptExpertCardProps {
  expert: PromptExpertItem
  readiness: ExpertCardReadiness
  selected: boolean
  pinned: boolean
  localizedMissingSlots: string[]
  onSelect: (expertId: string) => void
  onTogglePin: (expertId: string) => void
  onUseExampleIdea: (idea: string, expertId: string) => void
  onEdit?: (expert: PromptExpertItem) => void
  onDelete?: (expert: PromptExpertItem) => void
}

function PushpinIcon({
  filled = false,
  className,
}: {
  filled?: boolean
  className?: string
}) {
  if (filled) {
    return (
      <svg
        viewBox='0 0 16 16'
        fill='currentColor'
        className={className}
        aria-hidden='true'
      >
        <path d='M5 2.25a.75.75 0 0 1 .75-.75h4.5a.75.75 0 0 1 0 1.5h-.6v3.1l1.55 1.75c.35.4.07 1.02-.46 1.02H8.75v4.38a.75.75 0 0 1-1.5 0V8.87H5.26c-.53 0-.81-.62-.46-1.02L6.35 6.1V3h-.6A.75.75 0 0 1 5 2.25Z' />
      </svg>
    )
  }
  return (
    <svg
      viewBox='0 0 16 16'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.45'
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
    >
      <path d='M5.5 2.5h5' />
      <path d='M6.5 2.5v3.4L4.7 8.2a.4.4 0 0 0 .32.65h5.96a.4.4 0 0 0 .32-.65L9.5 5.9V2.5' />
      <path d='M8 8.85v4.65' />
    </svg>
  )
}

function isImageUrl(raw?: string): boolean {
  if (!raw) return false
  const trimmed = raw.trim()
  return (
    trimmed.startsWith('/') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://')
  )
}

function buildFallbackCoverGradient(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 360
  }
  const h1 = Math.abs(hash) % 360
  const h2 = (h1 + 38) % 360
  return `linear-gradient(135deg, hsl(${h1}, 46%, 26%), hsl(${h2}, 52%, 16%))`
}

export function PromptExpertCard(props: PromptExpertCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [exampleOpen, setExampleOpen] = useState(false)
  const [failedCoverUrl, setFailedCoverUrl] = useState<string | null>(null)
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null)

  const expert = props.expert
  const readiness = props.readiness
  const coverUrl = expert.cover_url?.trim() || ''
  const avatarUrl = expert.avatar_url?.trim() || ''
  const hasCover = isImageUrl(coverUrl) && failedCoverUrl !== coverUrl
  const hasAvatarImg = isImageUrl(avatarUrl) && failedAvatarUrl !== avatarUrl
  const tags = (expert.tags ?? []).slice(0, 4)

  const requiresRefGuide =
    expert.requires_ref ||
    expert.min_ref_images > 0 ||
    (expert.required_slots?.length ?? 0) > 0 ||
    readiness.tooManyRefs

  const example = resolveExpertExample(
    expert,
    t('workspace.promptExpert.exampleFallbackInput'),
    t('workspace.promptExpert.exampleFallbackOutput')
  )

  const blockedReasonText = readiness.tooManyRefs
    ? t('workspace.promptExpert.disabledTooManyRefs', {
        max: formatNumber(readiness.maxAllowed, locale),
      })
    : `${t('workspace.promptExpert.missingRefGuard', {
        min: formatNumber(readiness.minRequired, locale),
      })}${
        props.localizedMissingSlots.length > 0
          ? ` · ${props.localizedMissingSlots.join('、')}`
          : ''
      }`

  return (
    <div
      data-testid={`expert-card-${expert.id}`}
      data-blocked={readiness.blocked ? 'true' : 'false'}
      data-selected={props.selected && !readiness.blocked ? 'true' : 'false'}
      data-pinned={props.pinned ? 'true' : 'false'}
      data-example-open={exampleOpen ? 'true' : 'false'}
      className='zjkp-card'
    >
      {/* Clean circular pinned indicator when not hovered */}
      {props.pinned ? (
        <span
          data-testid={`expert-pinned-badge-${expert.id}`}
          aria-hidden='true'
          className='zjkp-pin-badge'
        >
          <PushpinIcon filled className='size-3' />
        </span>
      ) : null}

      {/* Hover Action Pills (Example Preview + Favorite Pin) */}
      <div className='zjkp-hover-actions'>
        <Popover open={exampleOpen} onOpenChange={setExampleOpen}>
          <PopoverTrigger
            render={
              <button
                type='button'
                data-testid={`expert-example-btn-${expert.id}`}
                data-active={exampleOpen ? 'true' : 'false'}
                aria-label={t('workspace.promptExpert.exampleBtnAria', {
                  name: expert.name,
                })}
                title={t('workspace.promptExpert.exampleBtn')}
                className='zjkp-action-pill'
                onClick={(e) => e.stopPropagation()}
              />
            }
          >
            <Sparkles className='size-3.5' strokeWidth={2} aria-hidden='true' />
          </PopoverTrigger>
          <PopoverContent
            align='start'
            side='bottom'
            sideOffset={6}
            data-testid={`expert-example-popover-${expert.id}`}
            className='w-72 space-y-2.5 p-3 text-xs'
          >
            <div className='space-y-1'>
              <div className='text-[11px] font-semibold text-orange-500 dark:text-orange-400'>
                {t('workspace.promptExpert.exampleInputLabel')}
              </div>
              <p className='text-foreground/90 leading-relaxed'>
                {example.input}
              </p>
            </div>
            <div className='space-y-1'>
              <div className='text-[11px] font-semibold text-orange-500 dark:text-orange-400'>
                {t('workspace.promptExpert.exampleOutputLabel')}
              </div>
              <p className='text-muted-foreground leading-relaxed'>
                {example.output}
              </p>
            </div>
            <div className='border-border/60 flex justify-end border-t pt-2'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                data-testid={`expert-example-try-${expert.id}`}
                onClick={() => {
                  props.onUseExampleIdea(example.input, expert.id)
                  setExampleOpen(false)
                }}
                className='h-7 text-[11px]'
              >
                {t('workspace.promptExpert.tryExampleBtn')}
              </Button>
            </div>
          </PopoverContent>
        </Popover>

        <button
          type='button'
          data-testid={`expert-pin-btn-${expert.id}`}
          aria-pressed={props.pinned}
          aria-label={
            props.pinned
              ? t('workspace.promptExpert.unpinExpertAria', {
                  name: expert.name,
                })
              : t('workspace.promptExpert.pinExpertAria', { name: expert.name })
          }
          title={
            props.pinned
              ? t('workspace.promptExpert.unpinExpertBtn')
              : t('workspace.promptExpert.pinExpertBtn')
          }
          data-active={props.pinned ? 'true' : 'false'}
          onClick={(e) => {
            e.stopPropagation()
            props.onTogglePin(expert.id)
          }}
          className='zjkp-action-pill'
        >
          <PushpinIcon filled={props.pinned} className='size-3.5' />
        </button>
      </div>

      {/* Main Selectable Area */}
      <button
        type='button'
        disabled={readiness.blocked}
        aria-pressed={props.selected && !readiness.blocked}
        onClick={() => props.onSelect(expert.id)}
        className='zjkp-select-btn'
      >
        <div
          className='zjkp-cover'
          style={
            hasCover
              ? undefined
              : {
                  background: buildFallbackCoverGradient(
                    expert.id || expert.name
                  ),
                }
          }
        >
          {hasCover ? (
            <img
              src={coverUrl}
              alt={expert.name}
              decoding='async'
              onError={() => setFailedCoverUrl(coverUrl)}
              className='zjkp-cover-img'
            />
          ) : null}
          <div className='zjkp-cover-shade' />

          {props.selected && !readiness.blocked ? (
            <span
              data-testid={`expert-selected-badge-${expert.id}`}
              className='zjkp-check-badge'
            >
              <Check className='size-3' strokeWidth={3} aria-hidden='true' />
            </span>
          ) : null}
        </div>

        <div className='zjkp-body'>
          <span className='zjkp-avatar'>
            {hasAvatarImg ? (
              <img
                src={avatarUrl}
                alt=''
                decoding='async'
                onError={() => setFailedAvatarUrl(avatarUrl)}
                className='size-full object-cover'
              />
            ) : (
              <span>
                {!isImageUrl(avatarUrl) && avatarUrl
                  ? avatarUrl
                  : expert.name.slice(0, 1)}
              </span>
            )}
          </span>

          <div className='zjkp-name'>{expert.name}</div>

          {expert.description ? (
            <p className='zjkp-intro'>{expert.description}</p>
          ) : null}

          {tags.length > 0 ? (
            <div className='zjkp-tags'>
              {tags.map((tag) => (
                <span key={tag} className='zjkp-tag'>
                  {tag}
                </span>
              ))}
            </div>
          ) : null}

          {requiresRefGuide ? (
            <div
              data-testid={
                readiness.blocked
                  ? `expert-missing-ref-guard-${expert.id}`
                  : undefined
              }
              className={
                readiness.blocked
                  ? 'zjkp-req zjkp-req--unmet'
                  : 'zjkp-req zjkp-req--met'
              }
            >
              {readiness.blocked ? (
                <div className='flex items-start gap-1 font-medium'>
                  <AlertCircle
                    className='mt-0.5 size-3 shrink-0'
                    aria-hidden='true'
                  />
                  <span>{blockedReasonText}</span>
                </div>
              ) : (
                <div className='flex items-center gap-1'>
                  <Layers className='size-3 shrink-0' aria-hidden='true' />
                  <span>
                    {t('workspace.promptExpert.requiresMinRefsMet', {
                      min: formatNumber(readiness.minRequired, locale),
                    })}
                  </span>
                </div>
              )}
              {expert.ref_note ? (
                <p className='zjkp-req-note'>{expert.ref_note}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      </button>

      {expert.scope === 'user' && props.onEdit && props.onDelete ? (
        <div className='zjkp-user-bar'>
          <button
            type='button'
            data-testid={`expert-edit-${expert.id}`}
            aria-label={t('workspace.promptExpert.editCustomAria')}
            onClick={() => props.onEdit?.(expert)}
            className='text-muted-foreground hover:text-foreground rounded p-1 transition-colors'
          >
            <Pencil className='size-3.5' aria-hidden='true' />
          </button>
          <button
            type='button'
            aria-label={t('workspace.promptExpert.deleteCustomAria')}
            onClick={() => props.onDelete?.(expert)}
            className='text-muted-foreground hover:text-destructive rounded p-1 transition-colors'
          >
            <Trash2 className='size-3.5' aria-hidden='true' />
          </button>
        </div>
      ) : null}
    </div>
  )
}
