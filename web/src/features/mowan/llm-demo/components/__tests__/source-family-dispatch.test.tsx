import {
  cleanup,
  fireEvent,
  render,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DemoApp } from '../../DemoApp'
import { translate } from '../../i18n/messages'
import * as assetUse from '../../lib/asset-use'
import { useDemoStore } from '../../store'

const initial = useDemoStore.getState()

beforeEach(() => {
  localStorage.clear()
  useDemoStore.setState({
    workspaceView: 'agents',
    language: 'en',
    activeAgentRunId: null,
    agentRuns: [],
    assets: [],
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})

describe('Source family dispatch through the actual application', () => {
  it.each(['imageedit', 'videoerase'])(
    'routes %s to its Source editor while retaining the parent upload input',
    (activeAgentId) => {
      useDemoStore.setState({ activeAgentId })
      const view = render(<DemoApp />)
      const editor = view.container.querySelector('.source-media-edit-root')
      expect(editor).toBeTruthy()
      expect(editor?.classList.contains('ve-root')).toBe(
        activeAgentId === 'videoerase'
      )
      const parent = editor?.closest('.source-independent')
      expect(parent?.querySelector('input[type="file"]')).toBeTruthy()
      expect(
        parent
          ?.querySelector('section.independent-materials')
          ?.getAttribute('style')
      ).toContain('display: none')
      expect(useDemoStore.getState().agentRuns).toHaveLength(0)
    }
  )

  it('applies the report document contract to reused assets as well as uploads', () => {
    useDemoStore.setState({ activeAgentId: 'baogaoyandu' })
    const view = render(<DemoApp />)
    const submit =
      view.container.querySelector<HTMLButtonElement>('button.kaishi')
    if (!submit) throw new Error('Expected report submission')
    fireEvent(
      window,
      new CustomEvent(assetUse.REUSE_ASSET_EVENT, {
        detail: {
          id: 'not-a-document',
          kind: 'image',
          name: 'cover.png',
          mime: 'image/png',
          size: 5,
          url: 'blob:cover',
        },
      })
    )
    expect(submit.disabled).toBe(true)
    for (let index = 0; index < 11; index++) {
      fireEvent(
        window,
        new CustomEvent(assetUse.REUSE_ASSET_EVENT, {
          detail: {
            id: `doc-${index}`,
            kind: 'text',
            name: `notes-${index}.txt`,
            mime: 'text/plain',
            size: 5,
            url: `blob:notes-${index}`,
          },
        })
      )
    }
    fireEvent.click(submit)
    expect(useDemoStore.getState().agentRuns[0].materialIds).toEqual(
      Array.from({ length: 10 }, (_, index) => `doc-${index}`)
    )
  })

  it('routes report research to its own Source start page and document uploader', async () => {
    useDemoStore.setState({ activeAgentId: 'baogaoyandu' })
    const makeAttachment = vi
      .spyOn(assetUse, 'makeAttachment')
      .mockResolvedValue({
        id: 'report-document',
        assetId: 'report-asset',
        name: 'research.txt',
        mime: 'text/plain',
        size: 5,
        kind: 'text',
        url: 'blob:report-document',
      })
    const view = render(<DemoApp />)
    const workspace = view.container.querySelector('.qsy[data-v-0b4ce2ce]')
    expect(workspace).toBeTruthy()
    expect(workspace?.querySelector('.hero-ti[data-v-0b4ce2ce]')).toBeTruthy()
    expect(
      workspace?.querySelector('input.scq-input[data-v-59ff40ad]')
    ).toBeTruthy()
    expect(view.container.querySelector('.ppt-qishiye')).toBeNull()
    expect(
      view.container.querySelector(
        '.bgyd[data-v-fa8234c7] > .bgyd-ce[data-v-fa8234c7] > .xmcl[data-v-1a0ff92c]'
      )
    ).toBeTruthy()
    const files = workspace?.querySelector('input.scq-input')
    const submit = workspace?.querySelector<HTMLButtonElement>('button.kaishi')
    if (!files || !submit) {
      throw new Error('Expected the Source report controls')
    }
    expect(submit.disabled).toBe(true)
    const document = new File(['notes'], 'research.txt', { type: 'text/plain' })
    fireEvent.change(files, { target: { files: [document, document] } })
    await waitFor(() => expect(submit.disabled).toBe(false))
    expect(makeAttachment).toHaveBeenCalledTimes(1)
    expect(workspace?.querySelector('textarea')?.value).toBe('')
    fireEvent.click(submit)
    expect(useDemoStore.getState().agentRuns[0]).toMatchObject({
      agentId: 'baogaoyandu',
      pages: 0,
      stage: 0,
      materialIds: ['report-asset'],
      settings: { template: '财报分析' },
    })
  })

  it('routes an image starter to its Source form and stores image fixtures rather than PPT pages', () => {
    useDemoStore.setState({ activeAgentId: 'haibaos2' })
    const view = render(<DemoApp />)
    const workspace = view.container.querySelector(
      '.source-image-workspace[data-agent-id="haibaos2"]'
    )
    expect(workspace).toBeTruthy()
    const input = workspace?.querySelector('textarea.shurukuang-textarea')
    const send = workspace?.querySelector('button.send-button')
    if (!input || !send) {
      throw new Error('Expected the routed Source image composer')
    }
    fireEvent.change(input, {
      target: { value: 'A local poster for the spring launch' },
    })
    fireEvent.click(send)
    const run = useDemoStore.getState().agentRuns[0]
    expect(run).toMatchObject({
      agentId: 'haibaos2',
      pages: 0,
      input: 'A local poster for the spring launch',
    })
    expect(run?.settings?.form).toBeTruthy()
    expect(view.container.querySelector('.sts2-gongzuo')).toBeTruthy()
  })

  it('routes multiple models to their own local answer columns and versioned snapshot', async () => {
    useDemoStore.setState({ activeAgentId: 'duomoxing' })
    const view = render(<DemoApp />)
    const workspace = view.container.querySelector<HTMLElement>(
      '.source-independent.independent-duomoxing'
    )
    expect(workspace).toBeTruthy()
    if (!workspace) {
      throw new Error('Expected the routed multi-model form')
    }
    const input = within(workspace).getByRole('textbox', {
      name: translate('ind.question', 'en'),
    })
    const submit = within(workspace).getByRole('button', {
      name: translate('chat.send', 'en'),
    })
    fireEvent.change(input, { target: { value: 'Compare two launch plans' } })
    fireEvent.click(submit)
    const confirm = document.querySelector('[data-slot="dialog-footer"] button')
    if (!confirm) throw new Error('Expected local generation confirmation')
    fireEvent.click(confirm)
    await waitFor(() =>
      expect(useDemoStore.getState().agentRuns[0]?.status).toBe('complete')
    )
    const run = useDemoStore.getState().agentRuns[0]
    expect(run?.independent?.version).toBe(1)
    expect(run?.independent?.outputs).toHaveLength(3)
    expect(
      view.container.querySelectorAll('.models-answer-row article')
    ).toHaveLength(3)
    expect(
      run?.independent?.outputs.every(
        (output) =>
          output.kind === 'text' &&
          output.text?.includes('Compare two launch plans')
      )
    ).toBe(true)
  })
})
