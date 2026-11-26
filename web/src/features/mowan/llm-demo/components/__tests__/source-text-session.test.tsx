import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as assetStore from '../../lib/asset-store'
import * as assetUse from '../../lib/asset-use'
import { useDemoStore } from '../../store'
import type { AttachmentRef, AssetRecord } from '../../types'
import { AgentsWorkspace } from '../SourceWorkspaces'

function deferred<T>() {
  let resolve: (value: T) => void = () => {
    throw new Error('Deferred work is not initialized')
  }
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function requirements(): HTMLTextAreaElement {
  const input = document.querySelector<HTMLTextAreaElement>(
    '#source-text-requirements'
  )
  if (!input) throw new Error('The real Source text input is not mounted')
  return input
}

beforeEach(() => {
  localStorage.clear()
  useDemoStore.getState().resetDemo()
  useDemoStore.setState({
    language: 'zhCN',
    workspaceView: 'agents',
    activeAgentId: 'beikes2',
    activeAgentRunId: null,
    agentRuns: [],
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Source text workspace session boundaries', () => {
  it('reads only a bounded document prefix before storing the first 20k characters', async () => {
    const excerpt = `bounded excerpt\n${'x'.repeat(20000)}`
    const prefix = new Blob([], { type: 'text/plain' })
    const prefixText = vi.fn().mockResolvedValue(excerpt)
    Object.defineProperty(prefix, 'text', { value: prefixText })
    const whole = new Blob(['x'.repeat(100000)], { type: 'text/plain' })
    const wholeText = vi.fn(() => {
      throw new Error('Unbounded document reads are forbidden')
    })
    const slice = vi.fn().mockReturnValue(prefix)
    Object.defineProperty(whole, 'text', { value: wholeText })
    Object.defineProperty(whole, 'slice', { value: slice })
    vi.spyOn(assetStore, 'loadAssetBlob').mockResolvedValueOnce(whole)
    render(<AgentsWorkspace onOpenAssets={() => {}} />)
    act(() =>
      assetUse.dispatchReuseAsset({
        id: 'bounded',
        name: 'bounded.txt',
        mime: 'text/plain',
        kind: 'text',
        size: whole.size,
        createdAt: 1,
        source: 'upload',
      })
    )
    fireEvent.change(requirements(), {
      target: { value: 'read a bounded prefix' },
    })
    fireEvent.click(screen.getByRole('button', { name: '开始本地样例' }))
    await waitFor(() => expect(slice).toHaveBeenCalledWith(0, 80000))
    expect(wholeText).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(useDemoStore.getState().agentRuns).toHaveLength(1)
    )
    expect(
      useDemoStore.getState().agentRuns[0].settings?.form?._materialText
    ).toBe(`bounded.txt\n${excerpt.slice(0, 20000)}`)
  })

  it('does not attach an upload from an old draft to a new task or a remounted agent', async () => {
    const pending = deferred<AttachmentRef>()
    vi.spyOn(assetUse, 'makeAttachment').mockReturnValueOnce(pending.promise)
    const view = render(<AgentsWorkspace onOpenAssets={() => {}} />)
    const picker = document.querySelector<HTMLInputElement>(
      '.source-text-workspace input[type="file"]'
    )
    expect(picker).not.toBeNull()
    if (!picker) throw new Error('Source text upload input is absent')
    fireEvent.change(picker, {
      target: {
        files: [new File(['old'], 'old-brief.txt', { type: 'text/plain' })],
      },
    })
    expect(assetUse.makeAttachment).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: '新任务' }))
    act(() => useDemoStore.setState({ activeAgentId: 'gongwens2' }))
    await act(async () =>
      pending.resolve({
        id: 'old-attachment',
        assetId: 'old-asset',
        name: 'old-brief.txt',
        mime: 'text/plain',
        kind: 'text',
        size: 3,
        url: '',
      })
    )
    expect(
      view.container.querySelector('.source-text-materials')?.textContent
    ).not.toContain('old-brief.txt')
    fireEvent.change(requirements(), { target: { value: '新的公文任务资料' } })
    fireEvent.click(screen.getByRole('button', { name: '开始本地样例' }))
    await waitFor(() =>
      expect(useDemoStore.getState().agentRuns).toHaveLength(1)
    )
    const run = useDemoStore.getState().agentRuns[0]
    expect(run.agentId).toBe('gongwens2')
    expect(run.input).toBe('新的公文任务资料')
    expect(run.materialIds).toEqual([])
    expect(run.settings?.form?._materialNames).toEqual([])
  })

  it('ignores a late document read after new task and restores the actual saved Run', async () => {
    const pending = deferred<Blob | null>()
    vi.spyOn(assetStore, 'loadAssetBlob').mockReturnValueOnce(pending.promise)
    const view = render(<AgentsWorkspace onOpenAssets={() => {}} />)
    const asset: AssetRecord = {
      id: 'old-document',
      name: 'old.txt',
      mime: 'text/plain',
      kind: 'text',
      size: 9,
      createdAt: 1,
      source: 'upload',
    }
    act(() => assetUse.dispatchReuseAsset(asset))
    fireEvent.change(requirements(), { target: { value: 'old request' } })
    fireEvent.click(screen.getByRole('button', { name: '开始本地样例' }))
    expect(assetStore.loadAssetBlob).toHaveBeenCalledWith('old-document')
    fireEvent.click(screen.getByRole('button', { name: '新任务' }))
    fireEvent.change(requirements(), { target: { value: 'fresh request' } })
    fireEvent.click(screen.getByRole('button', { name: '开始本地样例' }))
    await waitFor(() =>
      expect(useDemoStore.getState().agentRuns).toHaveLength(1)
    )
    await act(async () =>
      pending.resolve(new Blob(['old secret excerpt'], { type: 'text/plain' }))
    )
    expect(useDemoStore.getState().agentRuns).toHaveLength(1)
    expect(useDemoStore.getState().agentRuns[0].input).toBe('fresh request')
    expect(
      useDemoStore.getState().agentRuns[0].settings?.form?._materialText
    ).toBe('')
    const savedId = useDemoStore.getState().activeAgentRunId
    const persisted = localStorage.getItem('mowan-llm-demo-v1')
    expect(persisted).toBeTruthy()
    view.unmount()
    useDemoStore.setState({ agentRuns: [], activeAgentRunId: null })
    if (!persisted) throw new Error('A real persisted Run was not written')
    localStorage.setItem('mowan-llm-demo-v1', persisted)
    await act(async () => {
      await useDemoStore.persist.rehydrate()
    })
    render(<AgentsWorkspace onOpenAssets={() => {}} />)
    expect(useDemoStore.getState().activeAgentRunId).toBe(savedId)
    expect(
      document.querySelector('.source-text-snapshot')?.textContent
    ).toContain('fresh request')
    for (let index = 0; index < 3; index++) {
      fireEvent.click(screen.getByRole('button', { name: '确认并继续' }))
    }
    const run = useDemoStore.getState().agentRuns[0]
    expect(run.status).toBe('complete')
    expect(run.settings?.form?._output).toContain('fresh request')
    expect(run.settings?.form?._output).not.toContain('old secret excerpt')
    expect(screen.getByRole('button', { name: '下载 TXT 样例' })).toBeTruthy()
  })
})
