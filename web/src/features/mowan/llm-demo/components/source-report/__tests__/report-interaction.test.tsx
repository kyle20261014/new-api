import { Blob as NativeBlob } from 'node:buffer'

import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as assetStore from '../../../lib/asset-store'
import { useDemoStore, type AgentRun } from '../../../store'
import type { AssetRecord } from '../../../types'
import { reportOutline } from '../report-runtime'
import { ReportDocument } from '../ReportResults'
import { SourceReportRuntime } from '../SourceReportRuntime'

const document: AssetRecord = {
  id: 'doc',
  name: 'real-upload.txt',
  mime: 'text/plain',
  size: 12,
  kind: 'text',
  createdAt: 1,
  source: 'upload',
  text: 'Actual uploaded text.',
}
const run: AgentRun = {
  id: 'report-a',
  agentId: 'baogaoyandu',
  input: 'Local report goal',
  stage: 1,
  status: 'pending',
  automatic: false,
  pages: 0,
  createdAt: 1,
  materialIds: ['doc'],
  settings: {
    modelId: 'chat-002',
    outputLanguage: '中文',
    layout: '',
    questions: '',
    metrics: '',
  },
}

function Harness() {
  const current = useDemoStore((state) => state.agentRuns[0])
  if (!current) return null
  return (
    <SourceReportRuntime
      run={current}
      onAdvance={() =>
        useDemoStore
          .getState()
          .updateAgentRun(current.id, { stage: current.stage + 1 })
      }
      onRetry={() =>
        useDemoStore
          .getState()
          .updateAgentRun(current.id, { status: 'pending' })
      }
      onConfigure={vi.fn()}
      onPlanningChange={(changes) => {
        const latest = useDemoStore
          .getState()
          .agentRuns.find((item) => item.id === current.id)
        if (latest?.settings) {
          useDemoStore.getState().updateAgentRun(current.id, {
            settings: { ...latest.settings, ...changes },
          })
        }
      }}
      onSettingsChange={(changes) => {
        const latest = useDemoStore
          .getState()
          .agentRuns.find((item) => item.id === current.id)
        if (latest?.settings) {
          useDemoStore.getState().updateAgentRun(current.id, {
            settings: {
              ...latest.settings,
              ...changes,
              form: { ...latest.settings.form, ...changes.form },
            },
          })
        }
      }}
    />
  )
}

beforeEach(() => {
  localStorage.clear()
  useDemoStore.setState({
    language: 'en',
    agentRuns: [structuredClone(run)],
    assets: [document],
    activeAgentId: 'baogaoyandu',
    activeAgentRunId: run.id,
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Source Report runtime with real store and accessible controls', () => {
  it('does not display deferred source text after its canonical asset is removed', async () => {
    const selected: AssetRecord = {
      id: 'canonical-review-doc',
      name: 'review.txt',
      kind: 'text',
      mime: 'text/plain',
      size: 23,
      source: 'upload',
      createdAt: 1,
    }
    useDemoStore.setState({
      assets: [selected],
      agentRuns: [{ ...run, stage: 0, materialIds: [selected.id] }],
    })
    let release: ((value: Blob) => void) | undefined
    const load = vi.spyOn(assetStore, 'loadAssetBlob').mockReturnValue(
      new Promise<Blob>((resolve) => {
        release = resolve
      })
    )
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(
      screen.getByRole('button', { name: 'View source review.txt' })
    )
    await waitFor(() => expect(load).toHaveBeenCalledWith(selected.id))
    act(() => useDemoStore.getState().removeAsset(selected.id))
    if (!release) throw new Error('Expected the actual document read boundary')
    const resolveRead = release
    await act(async () => {
      resolveRead(
        new NativeBlob(['REMOVED_CANONICAL_CONTENT']) as unknown as Blob
      )
    })
    expect(screen.queryByText('REMOVED_CANONICAL_CONTENT')).toBeNull()
  })

  it('restores an unnamed metric draft and retains its details when another metric is added', async () => {
    const settings = run.settings
    if (!settings) throw new Error('Expected report settings')
    useDemoStore.setState({
      agentRuns: [
        {
          ...run,
          settings: {
            ...settings,
            questions: 'Keep a valid question',
            metrics: 'Revenue',
            form: {
              sentinel: 'keep',
              reportMetricDetails: JSON.stringify([
                {
                  id: 'stable-metric',
                  name: 'Revenue',
                  unit: 'USD',
                  synonyms: 'income',
                  notes: 'annual',
                },
              ]),
            },
          },
        },
      ],
    })
    const user = userEvent.setup()
    const view = render(<Harness />)
    await user.clear(screen.getByRole('textbox', { name: 'Metric 1' }))
    view.unmount()
    await useDemoStore.persist.rehydrate()
    render(<Harness />)
    expect(screen.getByRole('textbox', { name: 'Metric 1' })).toHaveValue('')
    expect(screen.getByRole('textbox', { name: 'Unit 1' })).toHaveValue('USD')
    expect(screen.getByRole('textbox', { name: 'Notes 1' })).toHaveValue(
      'annual'
    )
    await user.click(screen.getByRole('button', { name: /Add metric/ }))
    const saved = useDemoStore.getState().agentRuns[0].settings?.form
    expect(saved?.sentinel).toBe('keep')
    expect(JSON.parse(String(saved?.reportMetricDetails))[0]).toMatchObject({
      id: 'stable-metric',
      name: '',
      unit: 'USD',
      synonyms: 'income',
      notes: 'annual',
    })
  })

  it('adds and edits real planning rows, rejects an empty confirmation and persists outline/language across remount', async () => {
    const user = userEvent.setup()
    const view = render(<Harness />)
    expect(
      screen.getByRole('button', { name: 'Confirm plan and start extraction' })
    ).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /Add question/ }))
    await user.type(
      screen.getByRole('textbox', { name: 'Research questions 1' }),
      'What is in the document?'
    )
    await user.click(screen.getByRole('button', { name: /Add section/ }))
    await user.type(
      screen.getByRole('textbox', { name: 'Report outline 1' }),
      'Local section'
    )
    await user.click(screen.getByRole('button', { name: 'English' }))
    expect(reportOutline(useDemoStore.getState().agentRuns[0])).toEqual([
      expect.objectContaining({ title: 'Local section', notes: '' }),
    ])
    expect(
      screen.getByRole('button', { name: 'Confirm plan and start extraction' })
    ).toBeEnabled()
    view.unmount()
    render(<Harness />)
    expect(
      screen.getByRole('textbox', { name: 'Research questions 1' })
    ).toHaveValue('What is in the document?')
    expect(
      screen.getByRole('textbox', { name: 'Report outline 1' })
    ).toHaveValue('Local section')
    expect(screen.getByRole('button', { name: 'English' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('renders canonical file metadata with unknown measurements rather than claiming extracted pages or evidence', () => {
    useDemoStore.setState({ agentRuns: [{ ...run, stage: 0 }] })
    const view = render(<Harness />)
    expect(screen.getByRole('table')).toHaveTextContent('real-upload.txt')
    expect(screen.getByRole('table')).toHaveTextContent('12 B')
    expect(view.container.querySelector('[data-v-c00442b8]')).not.toBeNull()
    expect(view.container.querySelector('#bgyd-jd-2')).toBeNull()
    expect(screen.getByRole('table')).toHaveTextContent('—')
  })

  it('restores completed report metadata and keeps a local follow-up across remount without any AI request', async () => {
    const user = userEvent.setup()
    useDemoStore.setState({
      agentRuns: [{ ...run, stage: 5, status: 'complete' }],
    })
    const view = render(<Harness />)
    await user.type(
      screen.getByRole('textbox', { name: 'Follow-up questions' }),
      'Which documents are selected?'
    )
    await user.click(screen.getByRole('button', { name: /Send/ }))
    expect(
      useDemoStore.getState().agentRuns[0].settings?.form?.reportFollowups
    ).toContain('Which documents are selected?')
    view.unmount()
    render(<Harness />)
    expect(
      screen.getByText('Which documents are selected?')
    ).toBeInTheDocument()
    expect(
      view.container.querySelector('a[href*="external.invalid"]')
    ).toBeNull()
  })

  it('opens the actual text document, closes only its dialog with Escape and does not reinterpret it as HTML', async () => {
    const user = userEvent.setup()
    const close = vi.fn()
    const textDocument = { ...document, text: '<script>not HTML</script>' }
    useDemoStore.setState({ assets: [textDocument] })
    const view = render(
      <ReportDocument document={textDocument} runId={run.id} onClose={close} />
    )
    await waitFor(() =>
      expect(screen.getByText('<script>not HTML</script>')).toBeVisible()
    )
    expect(view.container.querySelector('script')).toBeNull()
    await user.keyboard('{Escape}')
    expect(close).toHaveBeenCalledOnce()
  })

  it('shows the error card and retries through the real parent callback without advancing the saved stage', async () => {
    const user = userEvent.setup()
    useDemoStore.setState({
      agentRuns: [{ ...run, stage: 2, status: 'error' }],
    })
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Run again' }))
    expect(useDemoStore.getState().agentRuns[0].status).toBe('pending')
    expect(useDemoStore.getState().agentRuns[0].stage).toBe(2)
  })
})
