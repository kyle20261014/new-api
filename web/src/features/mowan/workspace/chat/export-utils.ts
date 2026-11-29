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
import type {
  ConversationExportFormat,
  SpeedTierOption,
  WorkspaceConversationItem,
  WorkspaceMessageItem,
} from './types'

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export interface ExportLocalizationLabels {
  modelLabel?: string
  exportedLabel?: string
  turnLabel?: string
  reasoningLabel?: string
  roleUser?: string
  roleAssistant?: string
  roleSystem?: string
}

/**
 * Formats conversation messages into Markdown, JSON, Plain Text, or sanitized HTML (A8).
 * Matches backend FormatConversationExport for both full conversations and selected turns.
 */
export function buildConversationExportContent(
  conv: Pick<WorkspaceConversationItem, 'id' | 'title' | 'model_name'>,
  messages: WorkspaceMessageItem[],
  format: ConversationExportFormat,
  labels?: ExportLocalizationLabels
): { mimeType: string; ext: string; content: string } {
  const title = conv.title?.trim() || conv.model_name || conv.id
  const modelLabel = labels?.modelLabel ?? 'Model'
  const exportedLabel = labels?.exportedLabel ?? 'Exported'
  const turnLabel = labels?.turnLabel ?? 'Turn'
  const reasoningLabel = labels?.reasoningLabel ?? 'Reasoning'
  const roleUser = labels?.roleUser ?? 'User'
  const roleAssistant = labels?.roleAssistant ?? 'Assistant'
  const roleSystem = labels?.roleSystem ?? 'System'

  if (format === 'json') {
    return {
      mimeType: 'application/json;charset=utf-8',
      ext: '.json',
      content: JSON.stringify(
        {
          conversation: conv,
          messages,
          exported_at: new Date().toISOString(),
        },
        null,
        2
      ),
    }
  }

  if (format === 'txt') {
    const lines = [title, `${modelLabel}: ${conv.model_name}`, '='.repeat(48), '']
    for (const m of messages) {
      lines.push(`[${turnLabel} ${m.turn_index} - ${m.role.toUpperCase()}]`)
      if (m.reasoning_content?.trim()) {
        lines.push(`[${reasoningLabel}]`, m.reasoning_content, `[/${reasoningLabel}]`)
      }
      lines.push(m.content, '')
    }
    return {
      mimeType: 'text/plain;charset=utf-8',
      ext: '.txt',
      content: lines.join('\n'),
    }
  }

  if (format === 'html') {
    const blocks = messages
      .map((m) => {
        const reasoningHtml = m.reasoning_content?.trim()
          ? `<details><summary>${escapeHtml(reasoningLabel)}</summary><pre>${escapeHtml(m.reasoning_content)}</pre></details>`
          : ''
        return `<article><header>${escapeHtml(turnLabel)} ${m.turn_index} · ${escapeHtml(m.role)}</header>${reasoningHtml}<pre>${escapeHtml(m.content)}</pre></article>`
      })
      .join('')
    return {
      mimeType: 'text/html;charset=utf-8',
      ext: '.html',
      content: `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font-family:system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;line-height:1.6}article{border:1px solid #e2e8f0;border-radius:12px;padding:1rem;margin:1rem 0}pre{white-space:pre-wrap;word-break:break-word;font-family:inherit;margin:0}</style></head><body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(modelLabel)}: <code>${escapeHtml(conv.model_name)}</code></p>${blocks}</body></html>`,
    }
  }

  const mdLines = [
    `# ${title}`,
    '',
    `- ${modelLabel}: \`${conv.model_name}\``,
    `- ${exportedLabel}: ${new Date().toISOString()}`,
    '',
    '---',
    '',
  ]
  for (const m of messages) {
    let roleLabel = roleAssistant
    if (m.role === 'user') {
      roleLabel = roleUser
    } else if (m.role === 'system') {
      roleLabel = roleSystem
    }
    mdLines.push(`## ${turnLabel} ${m.turn_index} · ${roleLabel}`, '')
    if (m.reasoning_content?.trim()) {
      mdLines.push(
        '<details>',
        `<summary>${reasoningLabel}</summary>`,
        '',
        m.reasoning_content,
        '',
        '</details>',
        ''
      )
    }
    mdLines.push(m.content, '')
  }
  return {
    mimeType: 'text/markdown;charset=utf-8',
    ext: '.md',
    content: mdLines.join('\n'),
  }
}

export function triggerTextDownload(
  filename: string,
  mimeType: string,
  content: string
): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Lightweight client-side token estimator aligned with tokenkit heuristics for live draft feedback.
 */
export function estimateDraftTokens(text: string): number {
  if (!text) return 0
  let cjkCount = 0
  let nonCjkLen = 0
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0xac00 && code <= 0xd7a3)
    ) {
      cjkCount++
    } else {
      nonCjkLen++
    }
  }
  return Math.ceil(cjkCount * 1.1 + nonCjkLen / 3.6)
}

/**
 * Extracts speed tier options from a model's `param_schema` when configured.
 */
export function parseModelSpeedTiers(paramSchema: unknown): SpeedTierOption[] {
  if (!paramSchema || typeof paramSchema !== 'object') return []
  const record = paramSchema as Record<string, unknown>
  const rawList = record.speed_tiers ?? record.speedTiers
  if (!Array.isArray(rawList) || rawList.length < 2) return []
  const out: SpeedTierOption[] = []
  for (const entry of rawList) {
    if (typeof entry === 'string' && entry.trim()) {
      out.push({ id: entry.trim(), label: entry.trim() })
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>
      const id = typeof obj.id === 'string' ? obj.id.trim() : ''
      const label =
        typeof obj.label === 'string' && obj.label.trim()
          ? obj.label.trim()
          : id
      const description =
        typeof obj.description === 'string' ? obj.description : undefined
      if (id) {
        out.push({ id, label, description })
      }
    }
  }
  return out.length >= 2 ? out : []
}
