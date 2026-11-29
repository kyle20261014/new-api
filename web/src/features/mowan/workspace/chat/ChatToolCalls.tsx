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
  BarChart3,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  Code2,
  FileAudio,
  FileText,
  FileVideo,
  Film,
  Globe,
  History,
  Image as ImageIcon,
  Loader2,
  Network,
  Search,
  Sparkles,
  Wrench,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { formatAssetBytes } from '../assets/api'

export interface ToolCallSourceMeta {
  title?: string
  url?: string
  snippet?: string
  domain?: string
}

export interface ToolEventMeta {
  id?: string
  name?: string
  args_json?: string
  summary?: string
  display_args?: string
  item_count?: number
  sources?: ToolCallSourceMeta[]
  error?: string
}

export interface ActiveToolMeta {
  id?: string
  name?: string
  bytes?: number
  display_args?: string
  status?: string
}

interface MessageArtifactMetaLike {
  kind?: string
  title?: string
  file?: { filename?: string }
}

const SOURCE_BADGE_COLORS = ['#3b82f6', '#06b6d4', '#f59e0b', '#8b5cf6']

const TOOL_ARTIFACT_KIND_MAP: Record<string, string> = {
  render_webpage: 'html_sandbox',
  render_chart: 'vchart',
  render_mindmap: 'markmap',
  generate_document: 'document',
  generate_image: 'generated_media',
  generate_video: 'generated_media',
  generate_audio: 'generated_media',
  process_media: 'media',
}

function tryParseJsonObject(raw?: string): Record<string, unknown> | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed.startsWith('{')) return null
  try {
    const parsed = JSON.parse(trimmed) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // ignore malformed/truncated JSON
  }
  return null
}

function looksLikeRawJson(text: string): boolean {
  const trimmed = text.trim()
  return (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    trimmed.startsWith('{"') ||
    trimmed.startsWith('[{"')
  )
}

function extractDomain(rawUrl?: string): string {
  if (!rawUrl) return ''
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

function isSafeHttpUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false
  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function pickFirstString(
  rec: Record<string, unknown>,
  keys: readonly string[]
): string {
  for (const key of keys) {
    const val = rec[key]
    if (typeof val === 'string' && val.trim()) {
      return val.trim()
    }
  }
  return ''
}

function parseSourcesFromLegacySummary(
  summary?: string
): ToolCallSourceMeta[] {
  const obj = tryParseJsonObject(summary)
  if (!obj) return []
  const candidates = [
    obj.results,
    obj.items,
    obj.organic,
    obj.data,
    (obj.webPages as Record<string, unknown> | undefined)?.value,
  ]
  const list = candidates.find((item) => Array.isArray(item)) as
    | unknown[]
    | undefined
  if (!list) return []
  const out: ToolCallSourceMeta[] = []
  for (const row of list.slice(0, 10)) {
    if (!row || typeof row !== 'object') continue
    const rec = row as Record<string, unknown>
    const url = pickFirstString(rec, ['url', 'link'])
    const title = pickFirstString(rec, ['title', 'name'])
    const snippet = pickFirstString(rec, ['snippet', 'description', 'content'])
    const domain = pickFirstString(rec, ['domain']) || extractDomain(url)
    if (!title && !url) continue
    out.push({ title: title || domain, url, snippet, domain })
  }
  return out
}

function extractLegacyDisplayArgs(
  te: ToolEventMeta,
  artifacts: MessageArtifactMetaLike[]
): string {
  if (te.display_args?.trim()) return te.display_args.trim()

  const argsObj = tryParseJsonObject(te.args_json)
  if (argsObj) {
    for (const key of [
      'title',
      'query',
      'url',
      'filename',
      'prompt',
      'content',
      'operation',
      'name',
    ]) {
      const val = argsObj[key]
      if (typeof val === 'string' && val.trim()) {
        return val.trim().slice(0, 60)
      }
    }
  }

  const summaryObj = tryParseJsonObject(te.summary)
  if (summaryObj) {
    for (const key of ['filename', 'title', 'name']) {
      const val = summaryObj[key]
      if (typeof val === 'string' && val.trim()) {
        return val.trim().slice(0, 60)
      }
    }
  }

  const expectedKind = te.name ? TOOL_ARTIFACT_KIND_MAP[te.name] : undefined
  if (expectedKind) {
    const matched = artifacts.find((art) => art.kind === expectedKind)
    if (matched?.file?.filename) return matched.file.filename
    if (matched?.title) return matched.title
  }

  if (te.summary && !looksLikeRawJson(te.summary)) {
    const cleaned = te.summary
      .replace(/^Title:\s*/i, '')
      .split('\n')[0]
      ?.trim()
    if (cleaned) return cleaned.slice(0, 60)
  }

  return ''
}

function formatQuotedDetail(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  if (trimmed.startsWith('「') && trimmed.endsWith('」')) return trimmed
  return `「${trimmed}」`
}

function renderToolIcon(name: string, tone: string) {
  const cls = `ws-tool-icon ws-tool-icon--${tone}`
  switch (name) {
    case 'web_search':
      return <Search size={13} className='sousuo-icon' aria-hidden='true' />
    case 'web_fetch':
      return <Globe size={13} className='wangye-icon' aria-hidden='true' />
    case 'render_webpage':
      return <Code2 size={13} className={cls} aria-hidden='true' />
    case 'render_chart':
      return <BarChart3 size={13} className={cls} aria-hidden='true' />
    case 'render_mindmap':
      return <Network size={13} className={cls} aria-hidden='true' />
    case 'generate_document':
      return <FileText size={13} className={cls} aria-hidden='true' />
    case 'generate_image':
      return <ImageIcon size={13} className={cls} aria-hidden='true' />
    case 'generate_video':
      return <FileVideo size={13} className={cls} aria-hidden='true' />
    case 'generate_audio':
      return <FileAudio size={13} className={cls} aria-hidden='true' />
    case 'process_media':
      return <Film size={13} className={cls} aria-hidden='true' />
    case 'search_long_term_memory':
    case 'save_long_term_memory':
      return <Brain size={13} className={cls} aria-hidden='true' />
    case 'search_conversation_history':
    case 'search_cross_conversation_history':
      return <History size={13} className={cls} aria-hidden='true' />
    case 'fetch_memory_chunk':
      return <BookOpen size={13} className={cls} aria-hidden='true' />
    case 'load_skill':
      return <Sparkles size={13} className={cls} aria-hidden='true' />
    default:
      return <Wrench size={13} className={cls} aria-hidden='true' />
  }
}

function resolveToolTone(name: string): string {
  switch (name) {
    case 'web_search':
      return 'amber'
    case 'web_fetch':
      return 'emerald'
    case 'render_webpage':
    case 'render_chart':
    case 'render_mindmap':
      return 'sky'
    case 'generate_document':
      return 'amber'
    case 'generate_image':
    case 'generate_video':
    case 'generate_audio':
    case 'process_media':
    case 'search_long_term_memory':
    case 'save_long_term_memory':
    case 'load_skill':
      return 'purple'
    default:
      return 'slate'
  }
}

function resolveActiveToolLabel(
  name: string,
  t: (key: string) => string
): string {
  switch (name) {
    case 'render_webpage':
      return t('workspace.chat.toolLabelWebpage')
    case 'render_chart':
      return t('workspace.chat.toolLabelChart')
    case 'render_mindmap':
      return t('workspace.chat.toolLabelMindmap')
    case 'generate_document':
      return t('workspace.chat.toolLabelDocument')
    case 'web_search':
      return t('workspace.chat.toolLabelWebSearch')
    case 'web_fetch':
      return t('workspace.chat.toolLabelWebFetch')
    case 'generate_image':
      return t('workspace.chat.toolLabelImageGen')
    case 'generate_video':
      return t('workspace.chat.toolLabelVideoGen')
    case 'generate_audio':
      return t('workspace.chat.toolLabelAudioGen')
    case 'process_media':
      return t('workspace.chat.toolLabelMediaProcess')
    case 'search_long_term_memory':
      return t('workspace.chat.toolLabelMemorySearch')
    case 'save_long_term_memory':
      return t('workspace.chat.toolLabelMemorySave')
    case 'search_conversation_history':
    case 'search_cross_conversation_history':
      return t('workspace.chat.toolLabelHistorySearch')
    case 'fetch_memory_chunk':
      return t('workspace.chat.toolLabelChunkFetch')
    case 'load_skill':
      return t('workspace.chat.toolLabelSkillLoad')
    default:
      return t('workspace.chat.toolLabelGeneric')
  }
}

function resolveCompletedToolTitle(
  name: string,
  itemCount: number,
  t: (key: string, opts?: Record<string, unknown>) => string
): string {
  switch (name) {
    case 'web_search':
      return itemCount > 0
        ? t('workspace.chat.toolDoneWebSearchCount', { count: itemCount })
        : t('workspace.chat.toolDoneWebSearch')
    case 'web_fetch':
      return t('workspace.chat.toolDoneWebFetch')
    case 'render_webpage':
      return t('workspace.chat.toolDoneWebpage')
    case 'render_chart':
      return t('workspace.chat.toolDoneChart')
    case 'render_mindmap':
      return t('workspace.chat.toolDoneMindmap')
    case 'generate_document':
      return itemCount > 0
        ? t('workspace.chat.toolDoneDocumentSlides', { count: itemCount })
        : t('workspace.chat.toolDoneDocument')
    case 'generate_image':
      return itemCount > 1
        ? t('workspace.chat.toolDoneImageGenCount', { count: itemCount })
        : t('workspace.chat.toolDoneImageGen')
    case 'generate_video':
      return itemCount > 1
        ? t('workspace.chat.toolDoneVideoGenCount', { count: itemCount })
        : t('workspace.chat.toolDoneVideoGen')
    case 'generate_audio':
      return itemCount > 1
        ? t('workspace.chat.toolDoneAudioGenCount', { count: itemCount })
        : t('workspace.chat.toolDoneAudioGen')
    case 'process_media':
      return t('workspace.chat.toolDoneMediaProcess')
    case 'search_long_term_memory':
      return itemCount > 0
        ? t('workspace.chat.toolDoneMemorySearchCount', { count: itemCount })
        : t('workspace.chat.toolDoneMemorySearch')
    case 'save_long_term_memory':
      return t('workspace.chat.toolDoneMemorySave')
    case 'search_conversation_history':
      return itemCount > 0
        ? t('workspace.chat.toolDoneHistorySearchCount', { count: itemCount })
        : t('workspace.chat.toolDoneHistorySearch')
    case 'search_cross_conversation_history':
      return itemCount > 0
        ? t('workspace.chat.toolDoneCrossHistoryCount', { count: itemCount })
        : t('workspace.chat.toolDoneCrossHistory')
    case 'fetch_memory_chunk':
      return t('workspace.chat.toolDoneChunkFetch')
    case 'load_skill':
      return t('workspace.chat.toolDoneSkillLoad')
    default:
      return t('workspace.chat.toolDoneGeneric')
  }
}

export function ChatActiveToolPill(props: {
  messageId: string
  activeTool: ActiveToolMeta
  locale?: string
}) {
  const { t } = useTranslation()
  const { activeTool } = props
  const toolName = activeTool.name || 'tool'
  const label = resolveActiveToolLabel(toolName, t)

  let detail = t('workspace.chat.generatingPlaceholder')
  if (activeTool.status === 'running') {
    detail = activeTool.display_args
      ? formatQuotedDetail(activeTool.display_args)
      : t('workspace.chat.toolExecutingStatus')
  } else if (typeof activeTool.bytes === 'number' && activeTool.bytes > 0) {
    detail = t('workspace.chat.toolStreamingStatus', {
      size: formatAssetBytes(activeTool.bytes, props.locale),
    })
  }

  return (
    <div
      data-testid={`active-tool-progress-${props.messageId}`}
      className='sousuo-ka'
    >
      <div className='sousuo-header'>
        <Loader2
          size={13}
          className='sousuo-icon animate-spin'
          aria-hidden='true'
        />
        <span className='sousuo-title'>{label}</span>
        <span className='sousuo-query'>{detail}</span>
      </div>
    </div>
  )
}

function formatToolErrorDetail(
  rawError: string | undefined,
  t: (key: string, opts?: Record<string, unknown>) => string
): string {
  let cleaned = (rawError ?? '').trim()
  if (!cleaned) return ''
  cleaned = cleaned.replace(/;\s*(?:answer directly|do not retry)[\s\S]*$/i, '').trim()
  const unavailableMatch = cleaned.match(
    /no enabled channel provides\s+([^\s;]+)/i
  )
  if (unavailableMatch?.[1]) {
    return t('workspace.chat.toolChannelUnavailable', {
      model: unavailableMatch[1],
    })
  }
  return cleaned
}

export function ChatToolCalls(props: {
  toolEvents: ToolEventMeta[]
  artifacts?: unknown[]
}) {
  const { t } = useTranslation()
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({})

  if (props.toolEvents.length === 0) return null

  const artifacts: MessageArtifactMetaLike[] = Array.isArray(props.artifacts)
    ? props.artifacts.filter(
        (item): item is MessageArtifactMetaLike =>
          Boolean(item && typeof item === 'object')
      )
    : []

  return (
    <div className='ws-tool-calls-stack'>
      {props.toolEvents.map((te, idx) => {
        const name = te.name ?? 'tool'
        const key = te.id || `${name}-${idx}`
        const hasError = Boolean(te.error && te.error.trim())
        let sources: ToolCallSourceMeta[] = []
        if (Array.isArray(te.sources) && te.sources.length > 0) {
          sources = te.sources
        } else if (name === 'web_search') {
          sources = parseSourcesFromLegacySummary(te.summary)
        }
        const itemCount =
          typeof te.item_count === 'number' && te.item_count > 0
            ? te.item_count
            : sources.length
        const detailRaw = extractLegacyDisplayArgs(te, artifacts)

        if (hasError) {
          const baseLabel = resolveActiveToolLabel(name, t)
          return (
            <div
              key={key}
              data-testid={`tool-event-${name}`}
              className='wangye-ka ws-tool-pill ws-tool-pill--error'
            >
              <AlertCircle
                size={13}
                className='ws-tool-icon ws-tool-icon--rose'
                aria-hidden='true'
              />
              <span className='wangye-title'>
                {t('workspace.chat.toolFailedTitle', { tool: baseLabel })}
              </span>
              <span className='wangye-detail'>
                {formatToolErrorDetail(te.error, t)}
              </span>
            </div>
          )
        }

        // Prototype-exact collapsible web search card (`.sousuo-ka` + `.sousuo-body`)
        if (name === 'web_search') {
          const expandable = sources.length > 0
          const isOpen = expandable && Boolean(openMap[key])
          const title = resolveCompletedToolTitle(name, itemCount, t)
          return (
            <div
              key={key}
              data-testid={`tool-event-${name}`}
              className={`sousuo-ka sousuo-searched${isOpen ? ' expanded' : ''}`}
            >
              {expandable ? (
                <button
                  type='button'
                  className='sousuo-header'
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpenMap((prev) => ({ ...prev, [key]: !prev[key] }))
                  }
                >
                  <Search size={13} className='sousuo-icon' aria-hidden='true' />
                  <span className='sousuo-title'>{title}</span>
                  {detailRaw ? (
                    <span className='sousuo-query'>
                      {formatQuotedDetail(detailRaw)}
                    </span>
                  ) : null}
                  <span className='sousuo-sites' aria-hidden='true'>
                    {sources.slice(0, 3).map((src, sIdx) => {
                      const domain = src.domain || extractDomain(src.url)
                      const letter = (domain || src.title || 'W')
                        .charAt(0)
                        .toUpperCase()
                      const siteKey = `${key}-site-${src.url || src.title || domain || letter}`
                      return (
                        <span
                          key={siteKey}
                          className='sousuo-site-wrap'
                          style={{
                            background:
                              SOURCE_BADGE_COLORS[
                                sIdx % SOURCE_BADGE_COLORS.length
                              ],
                          }}
                        >
                          <span className='sousuo-site-fallback'>{letter}</span>
                        </span>
                      )
                    })}
                  </span>
                  <ChevronDown
                    size={12}
                    className={`sousuo-chevron${isOpen ? ' rotated' : ''}`}
                    aria-hidden='true'
                  />
                </button>
              ) : (
                <div className='sousuo-header !cursor-default'>
                  <Search size={13} className='sousuo-icon' aria-hidden='true' />
                  <span className='sousuo-title'>{title}</span>
                  {detailRaw ? (
                    <span className='sousuo-query'>
                      {formatQuotedDetail(detailRaw)}
                    </span>
                  ) : null}
                </div>
              )}

              {isOpen ? (
                <div className='sousuo-body transition-all duration-200'>
                  {sources.map((src, sIdx) => {
                    const domain = src.domain || extractDomain(src.url)
                    const letter = (domain || src.title || 'W')
                      .charAt(0)
                      .toUpperCase()
                    const color =
                      SOURCE_BADGE_COLORS[sIdx % SOURCE_BADGE_COLORS.length]
                    const srcKey = `${key}-src-${src.url || src.title || domain || letter}`
                    const inner = (
                      <>
                        <span
                          className='sousuo-result-badge'
                          style={{ background: color }}
                          aria-hidden='true'
                        >
                          {letter}
                        </span>
                        <span className='sousuo-result-main'>
                          <span className='sousuo-result-title'>
                            {src.title || domain || src.url}
                          </span>
                          {src.snippet ? (
                            <span className='sousuo-result-snippet'>
                              {src.snippet}
                            </span>
                          ) : null}
                        </span>
                        {domain ? (
                          <span className='sousuo-result-domain'>{domain}</span>
                        ) : null}
                      </>
                    )
                    if (isSafeHttpUrl(src.url)) {
                      return (
                        <a
                          key={srcKey}
                          href={src.url}
                          target='_blank'
                          rel='noreferrer'
                          className='sousuo-result no-underline'
                        >
                          {inner}
                        </a>
                      )
                    }
                    return (
                      <div key={srcKey} className='sousuo-result'>
                        {inner}
                      </div>
                    )
                  })}
                </div>
              ) : null}
            </div>
          )
        }

        // Stage-1 progressive disclosure pill (`已获取文档格式说明`, 1:1 with 雪狼AI)
        const isDocSpecLoaded =
          name === 'generate_document' && te.summary === 'spec_loaded'
        if (isDocSpecLoaded) {
          return (
            <div
              key={key}
              data-testid='tool-event-generate_document-spec'
              className='wangye-ka ws-tool-pill ws-tool-pill--done'
            >
              <Check
                size={13}
                className='ws-tool-icon ws-tool-icon--emerald'
                aria-hidden='true'
              />
              <FileText
                size={13}
                className='ws-tool-icon ws-tool-icon--slate'
                aria-hidden='true'
              />
              <span className='wangye-title'>
                {t('workspace.chat.toolDoneDocSpec')}
              </span>
            </div>
          )
        }

        // Skill activation pill (`已按技能「...」执行`, 1:1 with 雪狼AI)
        if (name === 'load_skill') {
          const skillTitle = detailRaw
            ? t('workspace.chat.toolDoneSkillRun', { name: detailRaw })
            : t('workspace.chat.toolDoneSkillLoad')
          return (
            <div
              key={key}
              data-testid={`tool-event-${name}`}
              className='wangye-ka ws-tool-pill ws-tool-pill--done'
            >
              <Check
                size={13}
                className='ws-tool-icon ws-tool-icon--emerald'
                aria-hidden='true'
              />
              <Sparkles
                size={13}
                className='ws-tool-icon ws-tool-icon--slate'
                aria-hidden='true'
              />
              <span className='wangye-title'>{skillTitle}</span>
            </div>
          )
        }

        // Prototype-exact web fetch & human-readable tool pills (`.wangye-ka`)
        const title = resolveCompletedToolTitle(name, itemCount, t)
        const tone = resolveToolTone(name)
        const fetchUrl =
          name === 'web_fetch'
            ? sources[0]?.url || (isSafeHttpUrl(detailRaw) ? detailRaw : '')
            : ''
        let displayDetail = ''
        if (name === 'web_fetch') {
          displayDetail = detailRaw || extractDomain(fetchUrl)
        } else if (detailRaw) {
          displayDetail = formatQuotedDetail(detailRaw)
        }
        const canLinkDetail = Boolean(
          displayDetail && fetchUrl && isSafeHttpUrl(fetchUrl)
        )

        return (
          <div
            key={key}
            data-testid={`tool-event-${name}`}
            className='wangye-ka ws-tool-pill'
          >
            {renderToolIcon(name, tone)}
            <span className='wangye-title'>{title}</span>
            {canLinkDetail ? (
              <a
                href={fetchUrl}
                target='_blank'
                rel='noreferrer'
                className='wangye-detail ws-tool-link'
              >
                {displayDetail}
              </a>
            ) : null}
            {displayDetail && !canLinkDetail ? (
              <span className='wangye-detail'>{displayDetail}</span>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}
