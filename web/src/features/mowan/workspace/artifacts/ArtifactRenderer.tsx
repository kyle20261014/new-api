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
import { Download, Film, Sparkles, Wrench } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

import {
  type ChatMessageArtifactContext,
  hasMediaToolsHandler,
  openMediaTools,
} from '../chat/extensions'
import { ChatMediaResultCard } from '../media-tools/ChatMediaResultCard'
import type { ChatMediaExecutionResult } from '../media-tools/types'
import { DocumentArtifactCard } from './DocumentArtifactCard'
import { MarkmapCard } from './MarkmapCard'
import { extractMessageArtifacts } from './parser'
import { VChartCard } from './VChartCard'
import { WebSandboxCard } from './WebSandboxCard'

interface GeneratedMediaItemView {
  url?: string
  asset_id?: string
  studio_task_id?: string
  mime_type?: string
  filename?: string
  task_id?: string
  status?: string
  model_name?: string
}

/**
 * Renders all Wave-3 rich artifacts (Markmap, 12-type VChart, stoppable HTML sandbox,
 * downloadable office documents, inline processed media, and in-chat generated media cards)
 * plus compact tool execution badges for assistant messages (A16, A19).
 */
export function MessageArtifactRenderer(props: ChatMessageArtifactContext) {
  const { t } = useTranslation()
  const artifacts = useMemo(
    () => extractMessageArtifacts(props.message),
    [props.message]
  )

  const toolEvents = useMemo(() => {
    const raw = props.message.meta?.tool_events
    if (!Array.isArray(raw)) return []
    return raw.filter(
      (item): item is { id?: string; name?: string; error?: string } =>
        Boolean(item && typeof item === 'object')
    )
  }, [props.message.meta?.tool_events])

  const budgetWrapUp = Boolean(props.message.meta?.budget_wrapup)
  const mediaReady = hasMediaToolsHandler()

  if (artifacts.length === 0 && toolEvents.length === 0 && !budgetWrapUp) {
    return null
  }

  return (
    <div data-testid='message-artifacts-container' className='space-y-2.5'>
      {toolEvents.length > 0 ? (
        <div
          data-testid='message-tool-events'
          className='flex flex-wrap items-center gap-1.5 text-[11px]'
        >
          <span className='text-muted-foreground inline-flex items-center gap-1'>
            <Wrench className='size-3' aria-hidden='true' />
          </span>
          {toolEvents.map((ev, idx) => (
            <Badge
              key={ev.id || `${ev.name}-${idx}`}
              variant={ev.error ? 'destructive' : 'secondary'}
              className='px-1.5 py-0 text-[10px]'
            >
              {ev.name || 'tool'}
            </Badge>
          ))}
        </div>
      ) : null}

      {budgetWrapUp ? (
        <div
          data-testid='message-budget-wrapup-badge'
          className='rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300'
        >
          {t('workspace.artifacts.budgetWrapUpNotice')}
        </div>
      ) : null}

      {artifacts.map((art) => {
        if (art.kind === 'markmap' && art.markdown) {
          return (
            <MarkmapCard
              key={art.id}
              title={art.title}
              markdown={art.markdown}
            />
          )
        }
        if (art.kind === 'vchart' && art.spec) {
          return (
            <VChartCard
              key={art.id}
              title={art.title}
              chartType={art.chart_type || 'bar'}
              spec={art.spec}
            />
          )
        }
        if (art.kind === 'html_sandbox' && art.html) {
          return (
            <WebSandboxCard key={art.id} title={art.title} html={art.html} />
          )
        }
        if (art.kind === 'document' && art.file) {
          return (
            <DocumentArtifactCard
              key={art.id}
              title={art.title}
              file={art.file}
            />
          )
        }
        if (art.kind === 'media' && art.media) {
          const mediaRes = art.media as unknown as ChatMediaExecutionResult
          if (mediaRes.job) {
            return <ChatMediaResultCard key={art.id} result={mediaRes} />
          }
        }
        if (art.kind === 'generated_media' && art.media) {
          const kind = String(art.media.kind || 'image') as
            | 'image'
            | 'video'
            | 'audio'
          const items = Array.isArray(art.media.items)
            ? (art.media.items as GeneratedMediaItemView[])
            : []
          const parentStudioTaskId =
            typeof art.media.studio_task_id === 'string'
              ? art.media.studio_task_id
              : undefined
          return (
            <section
              key={art.id}
              data-testid='generated-media-artifact-card'
              className='border-border bg-card space-y-2 rounded-2xl border p-3.5 text-xs shadow-sm'
            >
              <div className='flex items-center justify-between gap-2'>
                <span className='inline-flex items-center gap-1.5 font-semibold'>
                  <Sparkles
                    className='size-3.5 text-purple-500'
                    aria-hidden='true'
                  />
                  <span>{art.title}</span>
                </span>
                <Badge variant='secondary' className='px-1.5 py-0 text-[10px]'>
                  {String(art.media.status || 'succeeded')}
                </Badge>
              </div>
              <div className='grid grid-cols-1 gap-2 sm:grid-cols-2'>
                {items.map((item, idx) => {
                  const studioTaskId = item.studio_task_id || parentStudioTaskId
                  return (
                    <div
                      key={item.asset_id || studioTaskId || item.url || idx}
                      className='border-border/60 space-y-1.5 rounded-xl border p-2'
                    >
                      {kind === 'image' && item.url ? (
                        <img
                          src={item.url}
                          alt={item.filename || art.title}
                          className='max-h-56 w-full rounded-lg object-contain'
                        />
                      ) : null}
                      {kind === 'video' && item.url ? (
                        <video
                          controls
                          src={item.url}
                          className='max-h-56 w-full rounded-lg bg-black'
                        />
                      ) : null}
                      {kind === 'audio' && item.url ? (
                        <audio controls src={item.url} className='w-full' />
                      ) : null}
                      <div className='flex flex-wrap items-center gap-1.5'>
                        {item.url ? (
                          <a
                            href={item.url}
                            download={item.filename || undefined}
                            className='border-border hover:bg-accent inline-flex h-6 items-center gap-1 rounded-md border px-2 text-[11px]'
                          >
                            <Download className='size-3' aria-hidden='true' />
                            <span>
                              {t('workspace.artifacts.downloadDocBtn')}
                            </span>
                          </a>
                        ) : null}
                        {mediaReady &&
                        (item.url || item.asset_id || studioTaskId) ? (
                          <Button
                            type='button'
                            size='sm'
                            variant='ghost'
                            data-testid={`artifact-media-process-${idx}`}
                            className='h-6 gap-1 px-2 text-[11px]'
                            onClick={() =>
                              openMediaTools({
                                assetId: item.asset_id,
                                studioTaskId,
                                outputIndex: idx,
                                kind,
                                url: item.url || '',
                                name: item.filename || art.title,
                                conversationId: props.message.conversation_id,
                                messageId: props.message.id,
                                sourceOrigin: 'chat_generated',
                              })
                            }
                          >
                            <Film className='size-3' aria-hidden='true' />
                            <span>{t('workspace.assets.openMediaTools')}</span>
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )
        }
        return null
      })}
    </div>
  )
}
