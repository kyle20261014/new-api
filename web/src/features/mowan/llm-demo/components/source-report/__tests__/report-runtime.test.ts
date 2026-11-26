import { describe, expect, it } from 'vitest'

import type { AgentRun } from '../../../store'
import type { AssetRecord } from '../../../types'
import {
  localReportMarkdown,
  reportDocuments,
  reportFollowups,
  reportMetadataCsv,
  reportOutline,
  reportStepState,
} from '../report-runtime'

const run: AgentRun = {
  id: 'report-one',
  agentId: 'baogaoyandu',
  input: 'Local goal',
  stage: 1,
  status: 'pending',
  automatic: false,
  pages: 0,
  createdAt: 1,
}

describe('Report local metadata and persisted runtime boundaries', () => {
  it('uses only canonical unique document references and does not invent pages or extracted evidence', () => {
    const assets: AssetRecord[] = [
      {
        id: 'doc',
        name: 'source.pdf',
        kind: 'document',
        mime: 'application/pdf',
        size: 12,
        createdAt: 1,
        source: 'upload',
      },
      {
        id: 'image',
        name: 'image.png',
        kind: 'image',
        mime: 'image/png',
        size: 1,
        createdAt: 1,
        source: 'upload',
      },
    ]
    expect(
      reportDocuments(
        { ...run, materialIds: ['doc', 'doc', 'missing', 'image'] },
        assets
      )
    ).toEqual([assets[0]])
    expect(reportStepState(run, 0)).toBe('complete')
    expect(reportStepState(run, 1)).toBe('review')
    expect(reportStepState(run, 2)).toBe('queued')
    expect(reportStepState({ ...run, status: 'error' }, 1)).toBe('error')
  })

  it('drops malformed or excessive persisted rows without modifying the saved run', () => {
    const invalid = {
      ...run,
      settings: {
        modelId: 'chat-002',
        outputLanguage: '中文',
        layout: '',
        form: {
          reportOutline: '{bad',
          reportFollowups: JSON.stringify(
            Array.from({ length: 21 }, () => ({ question: 'q', answer: 'a' }))
          ),
        },
      },
    }
    expect(reportOutline(invalid)).toEqual([])
    expect(reportFollowups(invalid)).toEqual([])
    expect(invalid.settings.form.reportOutline).toBe('{bad')
  })

  it('keeps local report output tied to actual metadata and escapes active Markdown supplied by the user', () => {
    const hostile = {
      ...run,
      input:
        '![remote](https://external.invalid/image)\n<script>alert(1)</script>',
    }
    const output = localReportMarkdown(hostile, [], (key) => key)
    expect(output).toContain('agents.local')
    expect(output).not.toContain('![remote](')
    expect(output).not.toContain('<script>')
    expect(output).not.toContain('page 1')
    expect(output).toContain('&lt;script&gt;')
  })

  it('neutralizes spreadsheet formulas and preserves quoted document names in metadata exports', () => {
    const document: AssetRecord = {
      id: 'd',
      name: '=SUM(1,2)".csv',
      mime: 'text/csv',
      kind: 'text',
      size: 3,
      source: 'upload',
      createdAt: 1,
    }
    expect(reportMetadataCsv([document], (key) => key)).toContain(
      '"\'=SUM(1,2)"".csv"'
    )
    for (const name of [' \t=SUM(1,2)', '\n=1']) {
      expect(
        reportMetadataCsv([{ ...document, name }], (key) => key)
      ).toContain(`"'${name}"`)
    }
  })
})
