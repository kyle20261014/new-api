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
import { ExternalLink, Route } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { IconBadge } from '@/components/ui/icon-badge'
import { useResolvedApiAddresses } from '@/features/keys/lib/use-resolved-api-addresses'
import { useStatus } from '@/hooks/use-status'
import { cn } from '@/lib/utils'

import { PanelWrapper } from '../ui/panel-wrapper'

interface ProtocolRow {
  id: string
  dotClass: string
  nameKey: string
  path: string
  noteKey: string
}

const PROTOCOL_ROWS: ProtocolRow[] = [
  {
    id: 'openai',
    dotClass: 'bg-emerald-500',
    nameKey: 'OpenAI Compatible',
    path: '/v1/chat/completions',
    noteKey: 'Also supports /v1/responses, /v1/models, and /v1/embeddings',
  },
  {
    id: 'anthropic',
    dotClass: 'bg-amber-500',
    nameKey: 'Anthropic Compatible',
    path: '/v1/messages',
    noteKey:
      'For Claude Code and similar clients, enter the Base URL without /v1',
  },
  {
    id: 'gemini',
    dotClass: 'bg-purple-500',
    nameKey: 'Gemini Compatible',
    path: '/v1beta/models/{model}:generateContent',
    noteKey: 'Both /v1beta/models/... and /v1/models/... paths are supported',
  },
  {
    id: 'media',
    dotClass: 'bg-pink-500',
    nameKey: 'Image & Media Generation',
    path: '/v1/images/generations',
    noteKey: 'Also supports /v1/images/edits, /v1/videos, and /v1/audio/*',
  },
]

function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '')
  if (trimmed.endsWith('/v1/chat/completions')) {
    return trimmed.slice(0, -'/v1/chat/completions'.length)
  }
  if (trimmed.endsWith('/v1')) {
    return trimmed.slice(0, -'/v1'.length)
  }
  return trimmed
}

export function ApiInfoPanel() {
  const { t } = useTranslation()
  const { status } = useStatus()
  const { addresses, loading } = useResolvedApiAddresses()
  const [selectedIndex, setSelectedIndex] = useState(0)

  const docsLink = useMemo(() => {
    const raw =
      typeof status?.docs_link === 'string' ? status.docs_link.trim() : ''
    return raw || undefined
  }, [status?.docs_link])

  const normalizedAddresses = useMemo(
    () =>
      addresses.map((address, index) => ({
        ...address,
        baseUrl: normalizeBaseUrl(address.url),
        badgeLabel: index === 0 ? t('Primary') : t('Backup'),
      })),
    [addresses, t]
  )

  const safeSelectedIndex =
    selectedIndex < normalizedAddresses.length ? selectedIndex : 0
  const activeBaseUrl =
    normalizedAddresses[safeSelectedIndex]?.baseUrl ??
    (typeof window !== 'undefined' ? window.location.origin : '')

  const hasMultipleAddresses = normalizedAddresses.length > 1

  return (
    <PanelWrapper
      title={
        <span className='flex items-center gap-2'>
          <IconBadge tone='info' size='sm'>
            <Route />
          </IconBadge>
          {t('API Info')}
        </span>
      }
      description={
        hasMultipleAddresses
          ? t('Protocol endpoints sharing the same Base URL (primary + backup)')
          : t('Protocol endpoints sharing the same Base URL')
      }
      loading={loading}
      className='flex h-full flex-col'
      contentClassName='flex flex-1 flex-col gap-4 p-4 sm:p-5'
    >
      <div className='bg-muted/35 space-y-2.5 rounded-xl border p-3.5'>
        <div className='flex items-center justify-between gap-2'>
          <span className='text-xs font-semibold'>{t('API Addresses')}</span>
          {docsLink && (
            <a
              href={docsLink}
              target='_blank'
              rel='noopener noreferrer'
              className='text-primary inline-flex items-center gap-1 text-xs font-medium hover:underline'
            >
              {t('View docs')}
              <ExternalLink className='size-3' aria-hidden='true' />
            </a>
          )}
        </div>

        <div className='flex flex-wrap gap-2'>
          {normalizedAddresses.map((address, index) => {
            const isSelected = index === safeSelectedIndex
            return (
              <div
                key={address.url}
                className={cn(
                  'bg-background flex max-w-full items-center gap-1.5 rounded-full border py-1 pr-1 pl-2 transition-colors',
                  isSelected
                    ? 'border-primary/40 ring-primary/15 ring-1'
                    : 'hover:border-border'
                )}
              >
                <button
                  type='button'
                  onClick={() => setSelectedIndex(index)}
                  className='flex min-w-0 items-center gap-1.5 text-left outline-none'
                  title={address.description || address.route}
                >
                  <span
                    className={cn(
                      'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                      index === 0
                        ? 'bg-primary/15 text-primary'
                        : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {address.badgeLabel}
                  </span>
                  <code className='truncate font-mono text-xs'>
                    {address.baseUrl}
                  </code>
                </button>
                <CopyButton
                  value={address.baseUrl}
                  variant='ghost'
                  size='sm'
                  className='size-6 rounded-full p-0'
                  iconClassName='size-3'
                  tooltip={t('Copy URL')}
                  aria-label={`${t('Copy URL')}: ${address.baseUrl}`}
                />
              </div>
            )
          })}
        </div>

        <p className='text-muted-foreground text-xs leading-relaxed'>
          {hasMultipleAddresses
            ? t(
                'Shared across all protocols. Switch to a backup address if the primary endpoint is unreachable.'
              )
            : t(
                'Shared across all protocols. Append any protocol path below to send requests.'
              )}
        </p>
      </div>

      <div className='divide-border/60 divide-y'>
        {PROTOCOL_ROWS.map((protocol) => {
          const fullUrl = `${activeBaseUrl}${protocol.path}`
          return (
            <div
              key={protocol.id}
              className='flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0'
            >
              <div className='flex min-w-0 flex-1 items-start gap-2.5'>
                <span
                  className={cn(
                    'mt-1.5 size-2 shrink-0 rounded-full',
                    protocol.dotClass
                  )}
                  aria-hidden='true'
                />
                <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
                  <span className='text-sm font-medium'>
                    {t(protocol.nameKey)}
                  </span>
                  <code className='text-foreground/80 font-mono text-xs break-all'>
                    {fullUrl}
                  </code>
                  <p className='text-muted-foreground text-xs leading-relaxed'>
                    {t(protocol.noteKey)}
                  </p>
                </div>
              </div>

              <div className='flex shrink-0 items-center gap-1'>
                <CopyButton
                  value={fullUrl}
                  variant='ghost'
                  size='sm'
                  className='size-7 rounded-full p-0'
                  iconClassName='size-3.5'
                  tooltip={t('Copy URL')}
                  aria-label={`${t('Copy URL')}: ${fullUrl}`}
                />
                {docsLink && (
                  <a
                    href={docsLink}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='text-muted-foreground hover:text-foreground hidden items-center gap-1 rounded-full px-2 py-1 text-xs transition-colors sm:inline-flex'
                  >
                    {t('View docs')}
                    <ExternalLink className='size-3' aria-hidden='true' />
                  </a>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </PanelWrapper>
  )
}
