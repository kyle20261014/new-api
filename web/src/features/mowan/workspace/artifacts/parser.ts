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

const FENCED_ARTIFACT_REGEX =
  /```(markmap|mindmap|vchart|chart|html-preview|webpage)\s*\r?\n([\s\S]*?)```/gi

/**
 * Extracts structured rich artifacts from BOTH:
 * 1) Persisted / SSE-emitted `message.meta.artifacts`
 * 2) Assistant fenced blocks (`markmap`, `mindmap`, `vchart`, `chart`, `html-preview`, `webpage`)
 */
export function extractMessageArtifacts(
  message: WorkspaceMessageItem
): StructuredArtifact[] {
  const out: StructuredArtifact[] = []
  const seenKeys = new Set<string>()

  const metaArts = message.meta?.artifacts
  if (Array.isArray(metaArts)) {
    for (let i = 0; i < metaArts.length; i++) {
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
      const dedupKey = `${art.kind}:${art.title}:${art.markdown ?? art.html ?? ''}`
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
    const lang = match[1].toLowerCase()
    const body = match[2].trim()
    if (!body) continue
    blockIdx++

    if (lang === 'markmap' || lang === 'mindmap') {
      const firstHeading =
        body
          .split('\n')
          .find((l) => l.trim().startsWith('#'))
          ?.replace(/^#+\s*/, '')
          .trim() || 'Mind Map'
      const dedupKey = `markmap:${firstHeading}:${body}`
      if (!seenKeys.has(dedupKey)) {
        seenKeys.add(dedupKey)
        out.push({
          id: `fence_mm_${message.id}_${blockIdx}`,
          kind: 'markmap',
          title: firstHeading,
          markdown: body,
        })
      }
      continue
    }

    if (lang === 'vchart' || lang === 'chart') {
      try {
        const parsed = JSON.parse(body) as Record<string, unknown>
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
        const dedupKey = `vchart:${title}:${body}`
        if (!seenKeys.has(dedupKey)) {
          seenKeys.add(dedupKey)
          out.push({
            id: `fence_vc_${message.id}_${blockIdx}`,
            kind: 'vchart',
            title,
            chart_type: chartType,
            spec,
          })
        }
      } catch {
        // Ignore incomplete JSON while streaming
      }
      continue
    }

    if (lang === 'html-preview' || lang === 'webpage') {
      const titleMatch = body.match(/<title>([^<]+)<\/title>/i)
      const title = titleMatch?.[1]?.trim() || 'Interactive Webpage'
      const dedupKey = `html_sandbox:${title}:${body}`
      if (!seenKeys.has(dedupKey)) {
        seenKeys.add(dedupKey)
        out.push({
          id: `fence_web_${message.id}_${blockIdx}`,
          kind: 'html_sandbox',
          title,
          html: body,
        })
      }
    }
  }

  return out
}
