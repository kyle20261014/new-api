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
import type { StructuredArtifact } from '../agent/types'
import type { WorkspaceMessageItem } from '../chat/types'
import { normalizeVChartType } from './vchart-spec'

export interface ArtifactExtractionOptions {
  mindmap?: boolean
  chart?: boolean
  webpage?: boolean
}

// Supports 3+ backticks or 3+ tildes, plus optional info-string attributes after the language tag.
const FENCED_ARTIFACT_REGEX =
  /(^|\r?\n)[ \t]*(`{3,}|~{3,})[ \t]*(markmap|mindmap|vchart|chart|html-preview|webpage)(?:[ \t]+[^\r\n]*)?\r?\n([\s\S]*?)(?:\r?\n)?[ \t]*\2[ \t]*(?=\r?\n|$)/gi

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`
  }
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).sort()
  const pairs = keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
  return `{${pairs.join(',')}}`
}

function hashString(input: string): string {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function normalizeChartSpecForFingerprint(
  spec: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!spec) return {}
  const copy = { ...spec }
  delete copy.chart_type
  delete copy.title
  return copy
}

function buildArtifactDedupKey(art: StructuredArtifact): string {
  if (art.kind === 'markmap') {
    const body = (art.markdown ?? '').replaceAll('\r\n', '\n').trim()
    return `markmap:${hashString(body)}`
  }
  if (art.kind === 'vchart') {
    let rawType = 'bar'
    if (art.chart_type) {
      rawType = art.chart_type
    } else if (typeof art.spec?.chart_type === 'string') {
      rawType = art.spec.chart_type
    } else if (typeof art.spec?.type === 'string') {
      rawType = art.spec.type
    }
    const chartType = normalizeVChartType(rawType)
    const specFp = hashString(
      stableStringify(normalizeChartSpecForFingerprint(art.spec))
    )
    return `vchart:${chartType}:${specFp}`
  }
  if (art.kind === 'html_sandbox') {
    const html = (art.html ?? '').replaceAll('\r\n', '\n').trim()
    return `html_sandbox:${hashString(html)}`
  }
  if (art.kind === 'document') {
    const file = art.file
    const fileSig = [
      file?.asset_id ?? '',
      file?.filename ?? art.title,
      file?.format ?? '',
      String(file?.size_bytes ?? 0),
      file?.url ?? '',
      file?.data_base64 ? hashString(file.data_base64.slice(0, 256)) : '',
    ].join('|')
    return `document:${fileSig}`
  }
  const mediaSig = art.media ? hashString(stableStringify(art.media)) : art.id
  return `${art.kind}:${art.title}:${mediaSig}`
}

function isKindEnabled(
  kind: StructuredArtifact['kind'],
  options?: ArtifactExtractionOptions
): boolean {
  if (!options) return true
  if (kind === 'markmap' && options.mindmap === false) return false
  if (kind === 'vchart' && options.chart === false) return false
  if (kind === 'html_sandbox' && options.webpage === false) return false
  return true
}

function parseVChartFenceBody(
  body: string
): {
  title: string
  chartType: string
  spec: Record<string, unknown>
} | null {
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }
    let chartType = 'bar'
    if (typeof parsed.chart_type === 'string') {
      chartType = parsed.chart_type
    } else if (typeof parsed.type === 'string') {
      chartType = parsed.type
    }
    let title = 'Chart'
    if (typeof parsed.title === 'string') {
      title = parsed.title
    } else if (
      parsed.title &&
      typeof parsed.title === 'object' &&
      typeof (parsed.title as { text?: unknown }).text === 'string'
    ) {
      title = String((parsed.title as { text: string }).text)
    }
    const spec =
      parsed.spec && typeof parsed.spec === 'object'
        ? (parsed.spec as Record<string, unknown>)
        : parsed
    return { title, chartType, spec }
  } catch {
    return null
  }
}

/**
 * Extracts structured rich artifacts from BOTH:
 * 1) Persisted / SSE-emitted `message.meta.artifacts`
 * 2) Assistant fenced blocks (`markmap`, `mindmap`, `vchart`, `chart`, `html-preview`, `webpage`)
 * Respects Advanced Settings toggles (`mindmap` / `chart` / `webpage`) and deduplicates by
 * canonical content fingerprint so same-title artifacts never collide while tool + fenced duplicates collapse (W-29).
 */
export function extractMessageArtifacts(
  message: WorkspaceMessageItem,
  options?: ArtifactExtractionOptions
): StructuredArtifact[] {
  const out: StructuredArtifact[] = []
  const seenKeys = new Set<string>()

  const metaArts = message.meta?.artifacts
  if (Array.isArray(metaArts)) {
    for (let i = 0; i < metaArts.length; i += 1) {
      const raw = metaArts[i]
      if (!raw || typeof raw !== 'object') continue
      const obj = raw as Record<string, unknown>
      const kind = typeof obj.kind === 'string' ? obj.kind : ''
      if (
        kind !== 'markmap' &&
        kind !== 'vchart' &&
        kind !== 'html_sandbox' &&
        kind !== 'document' &&
        kind !== 'media' &&
        kind !== 'generated_media'
      ) {
        continue
      }
      if (!isKindEnabled(kind, options)) continue

      const id =
        typeof obj.id === 'string' && obj.id
          ? obj.id
          : `meta_${message.id}_${i}`
      const art: StructuredArtifact = {
        id,
        kind,
        title: typeof obj.title === 'string' ? obj.title : '',
        chart_type:
          typeof obj.chart_type === 'string' ? obj.chart_type : undefined,
        markdown: typeof obj.markdown === 'string' ? obj.markdown : undefined,
        html: typeof obj.html === 'string' ? obj.html : undefined,
        spec:
          obj.spec && typeof obj.spec === 'object'
            ? (obj.spec as Record<string, unknown>)
            : undefined,
        file:
          obj.file && typeof obj.file === 'object'
            ? (obj.file as StructuredArtifact['file'])
            : undefined,
        media:
          obj.media && typeof obj.media === 'object'
            ? (obj.media as Record<string, unknown>)
            : undefined,
      }
      const dedupKey = buildArtifactDedupKey(art)
      if (!seenKeys.has(dedupKey)) {
        seenKeys.add(dedupKey)
        out.push(art)
      }
    }
  }

  const content = message.content || ''
  if (!content) return out

  FENCED_ARTIFACT_REGEX.lastIndex = 0
  let match: RegExpExecArray | null
  let blockIdx = 0
  while ((match = FENCED_ARTIFACT_REGEX.exec(content)) !== null) {
    const lang = match[3].toLowerCase()
    const body = match[4].trim()
    if (!body) continue
    blockIdx += 1

    if (lang === 'markmap' || lang === 'mindmap') {
      if (!isKindEnabled('markmap', options)) continue
      const firstHeading =
        body
          .split('\n')
          .find((l) => l.trim().startsWith('#'))
          ?.replace(/^#+\s*/, '')
          .trim() || 'Mind Map'
      const art: StructuredArtifact = {
        id: `fence_mm_${message.id}_${blockIdx}`,
        kind: 'markmap',
        title: firstHeading,
        markdown: body,
      }
      const dedupKey = buildArtifactDedupKey(art)
      if (!seenKeys.has(dedupKey)) {
        seenKeys.add(dedupKey)
        out.push(art)
      }
      continue
    }

    if (lang === 'vchart' || lang === 'chart') {
      if (!isKindEnabled('vchart', options)) continue
      const parsedChart = parseVChartFenceBody(body)
      if (!parsedChart) continue
      const art: StructuredArtifact = {
        id: `fence_vc_${message.id}_${blockIdx}`,
        kind: 'vchart',
        title: parsedChart.title,
        chart_type: parsedChart.chartType,
        spec: parsedChart.spec,
      }
      const dedupKey = buildArtifactDedupKey(art)
      if (!seenKeys.has(dedupKey)) {
        seenKeys.add(dedupKey)
        out.push(art)
      }
      continue
    }

    if (lang === 'html-preview' || lang === 'webpage') {
      if (!isKindEnabled('html_sandbox', options)) continue
      const titleMatch = body.match(/<title>([^<]+)<\/title>/i)
      const title = titleMatch?.[1]?.trim() || 'Interactive Webpage'
      const art: StructuredArtifact = {
        id: `fence_web_${message.id}_${blockIdx}`,
        kind: 'html_sandbox',
        title,
        html: body,
      }
      const dedupKey = buildArtifactDedupKey(art)
      if (!seenKeys.has(dedupKey)) {
        seenKeys.add(dedupKey)
        out.push(art)
      }
    }
  }

  return out
}

/**
 * Removes fenced rich-artifact blocks from Markdown prose once they are enabled and
 * successfully parsed into interactive cards, preventing duplicate raw-code flooding (W-29).
 * Incomplete or disabled blocks are preserved untouched in the Markdown stream.
 */
export function stripRenderedArtifactFences(
  content: string,
  options?: ArtifactExtractionOptions
): { cleanedContent: string; strippedCount: number } {
  if (!content) {
    return { cleanedContent: '', strippedCount: 0 }
  }
  let strippedCount = 0
  FENCED_ARTIFACT_REGEX.lastIndex = 0
  const cleaned = content.replace(
    FENCED_ARTIFACT_REGEX,
    (fullMatch, leadingNewline: string, _fence: string, rawLang: string, rawBody: string) => {
      const lang = rawLang.toLowerCase()
      const body = rawBody.trim()
      if (!body) return fullMatch

      if (lang === 'markmap' || lang === 'mindmap') {
        if (!isKindEnabled('markmap', options)) return fullMatch
        strippedCount += 1
        return leadingNewline || ''
      }
      if (lang === 'vchart' || lang === 'chart') {
        if (!isKindEnabled('vchart', options)) return fullMatch
        if (!parseVChartFenceBody(body)) return fullMatch
        strippedCount += 1
        return leadingNewline || ''
      }
      if (lang === 'html-preview' || lang === 'webpage') {
        if (!isKindEnabled('html_sandbox', options)) return fullMatch
        strippedCount += 1
        return leadingNewline || ''
      }
      return fullMatch
    }
  )

  return {
    cleanedContent: strippedCount > 0 ? cleaned.replaceAll(/\n{3,}/g, '\n\n').trim() : content,
    strippedCount,
  }
}
