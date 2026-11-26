import type { ReactNode } from 'react'

import type { MessageKey } from '../../i18n/messages'
import type { AgentRun } from '../../store'
import type { AssetRecord } from '../../types'

export type ReportSettings = NonNullable<AgentRun['settings']>
export type ReportTranslate = (
  key: MessageKey,
  values?: Record<string, string | number>
) => string

export interface SourceReportRuntimeProps {
  run: AgentRun
  onAdvance: () => void
  onRetry: () => void
  onPlanningChange: (changes: { questions?: string; metrics?: string }) => void
  onConfigure: () => void
  onRollback?: (index: number) => void
  onSettingsChange?: (changes: Partial<ReportSettings>) => void
  onOpenMenu?: () => void
  scene?: ReactNode
}

export const REPORT_STAGES = [
  { key: 'jieXi', code: 'PARSE', scope: 'c00442b8' },
  { key: 'guiHua', code: 'PLAN', scope: '0978c329' },
  { key: 'chouQu', code: 'EXTRACT', scope: '552ba155' },
  { key: 'heYan', code: 'VERIFY', scope: 'edc8708e' },
  { key: 'zhuanXie', code: 'COMPOSE', scope: 'a5899a7b' },
] as const

export interface ReportOutlineRow {
  id: string
  title: string
  notes: string
}
export interface ReportMetricRow {
  id: string
  name: string
  unit: string
  synonyms: string
  notes: string
}
export interface ReportFollowup {
  id: string
  question: string
  answer: string
}

export function reportLines(value: string | undefined): string[] {
  return value ? value.split(/\r?\n/) : []
}

function jsonRows(
  value: string | string[] | undefined,
  limit: number
): unknown[] {
  if (typeof value !== 'string' || value.length > 100_000) return []
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) && parsed.length <= limit ? parsed : []
  } catch {
    return []
  }
}

function textField(
  value: unknown,
  key: string,
  maxLength: number
): string | undefined {
  if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) {
    return undefined
  }
  const text: unknown = Reflect.get(value, key)
  return typeof text === 'string' && text.length <= maxLength ? text : undefined
}

export function reportOutline(run: AgentRun): ReportOutlineRow[] {
  return jsonRows(run.settings?.form?.reportOutline, 14).flatMap(
    (row, index) => {
      const title = textField(row, 'title', 60)
      const notes = textField(row, 'notes', 300)
      return title !== undefined && notes !== undefined
        ? [
            {
              id: textField(row, 'id', 120) ?? `section-${index}`,
              title,
              notes,
            },
          ]
        : []
    }
  )
}

export function reportMetrics(run: AgentRun): ReportMetricRow[] {
  const names = reportLines(run.settings?.metrics)
  const details = jsonRows(run.settings?.form?.reportMetricDetails, 40)
  const draftRows = details.flatMap((row, index): ReportMetricRow[] => {
    const name = textField(row, 'name', 40)
    return name === undefined
      ? []
      : [
          {
            id: textField(row, 'id', 120) ?? `metric-${index}`,
            name,
            unit: textField(row, 'unit', 20) ?? '',
            synonyms: textField(row, 'synonyms', 200) ?? '',
            notes: textField(row, 'notes', 120) ?? '',
          },
        ]
  })
  if (
    draftRows.length &&
    draftRows.map((row) => row.name).join('\n') ===
      (run.settings?.metrics ?? '')
  ) {
    return draftRows
  }
  return names.map((name, index) => ({
    id: textField(details[index], 'id', 120) ?? `metric-${index}`,
    name,
    unit: textField(details[index], 'unit', 20) ?? '',
    synonyms: textField(details[index], 'synonyms', 200) ?? '',
    notes: textField(details[index], 'notes', 120) ?? '',
  }))
}

export function reportFollowups(run: AgentRun): ReportFollowup[] {
  // ponytail: keep 20 local exchanges; add paged history if this demo needs longer sessions.
  return jsonRows(run.settings?.form?.reportFollowups, 20).flatMap(
    (row, index) => {
      const question = textField(row, 'question', 2000)
      const answer = textField(row, 'answer', 4000)
      return question !== undefined && answer !== undefined
        ? [
            {
              id: textField(row, 'id', 120) ?? `followup-${index}`,
              question,
              answer,
            },
          ]
        : []
    }
  )
}

export function reportDocuments(
  run: AgentRun,
  assets: AssetRecord[]
): AssetRecord[] {
  const byId = new Map(assets.map((asset) => [asset.id, asset]))
  return [...new Set(run.materialIds ?? [])].flatMap((id) => {
    const asset = byId.get(id)
    return asset && (asset.kind === 'text' || asset.kind === 'document')
      ? [asset]
      : []
  })
}

export function reportStepState(
  run: AgentRun,
  index: number
): 'complete' | 'review' | 'error' | 'queued' {
  if (run.status === 'complete' || index < run.stage) return 'complete'
  if (index > run.stage) return 'queued'
  return run.status === 'error' ? 'error' : 'review'
}

function markdownText(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll(/[\\`*_[\]{}()#+.!|]/g, '\\$&')
}

export function localReportMarkdown(
  run: AgentRun,
  documents: AssetRecord[],
  t: ReportTranslate
): string {
  const section = (key: MessageKey, values: string[]) =>
    `## ${t(key)}\n\n${values.map((value) => `- ${markdownText(value)}`).join('\n') || '—'}`
  return [
    `# ${markdownText(run.reportMeta?.title || run.input.split(/\r?\n/)[0] || t('agent.baoGaoYanDu.zhuanXie.yueDu'))}`,
    `> ${t('agents.local')}`,
    markdownText(run.input),
    section(
      'agent.baoGaoYanDu.guiHua.wenTi',
      reportLines(run.settings?.questions).filter((item) => item.trim())
    ),
    section(
      'agent.baoGaoYanDu.guiHua.daGang',
      reportOutline(run).map((row) =>
        [row.title, row.notes].filter(Boolean).join(' — ')
      )
    ),
    section(
      'agent.baoGaoYanDu.guiHua.zhiBiao',
      reportMetrics(run).map((row) =>
        [row.name, row.unit, row.synonyms, row.notes]
          .filter(Boolean)
          .join(' · ')
      )
    ),
    section(
      'agent.baoGaoYanDu.baoGao.zhuShi',
      documents.map((document) => document.name)
    ),
  ].join('\n\n')
}

export function reportMetadataCsv(
  documents: AssetRecord[],
  t: ReportTranslate
): string {
  const cell = (value: string) =>
    `"${(/^(?:\s*[-=+@]|[\t\r\n])/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`
  return [
    [
      t('agent.baoGaoYanDu.jieXi.wenJian'),
      'MIME',
      t('agent.baoGaoYanDu.jieXi.guiMo'),
    ],
    ...documents.map((document) => [
      document.name,
      document.mime,
      `${document.size} B`,
    ]),
  ]
    .map((row) => row.map(cell).join(','))
    .join('\r\n')
}
