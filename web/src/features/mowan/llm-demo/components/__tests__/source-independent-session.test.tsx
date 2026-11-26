import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { independentInitial } from '../../data/source-independent-state'
import { SOURCE_INDEPENDENT_MESSAGES } from '../../i18n/source-independent-messages'
import { mediaEditText } from '../../i18n/source-media-edit-messages'
import * as assetStore from '../../lib/asset-store'
import { useDemoStore } from '../../store'
import { SourceIndependentWorkspace } from '../source-independent/SourceIndependentWorkspace'

const initial = useDemoStore.getState()
const text = (key: keyof typeof SOURCE_INDEPENDENT_MESSAGES) =>
  SOURCE_INDEPENDENT_MESSAGES[key][0]
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})

it.each([
  'reset-during-encode',
  'reset-during-save',
  'normal-save',
  'switch-selection',
] as const)(
  '%s respects the actual native-image publication owner',
  async (mode) => {
    localStorage.clear()
    const snapshot = independentInitial('imageedit')
    snapshot.form = {
      ...snapshot.form,
      operation: 'upscale',
      count: 1,
      upscale: 2,
      prompt: 'old request',
    }
    snapshot.materials = [
      {
        id: 'input',
        assetId: 'input',
        name: 'original.png',
        kind: 'image',
        mime: 'image/png',
        size: 10,
        url: '/llm-demo/fixtures/result-landscape.png',
      },
    ]
    useDemoStore.setState({
      language: 'en',
      activeAgentId: 'imageedit',
      activeAgentRunId: 'seed',
      agentRuns: [
        {
          id: 'seed',
          agentId: 'imageedit',
          input: 'old request',
          stage: 0,
          status: 'complete',
          automatic: false,
          createdAt: 1,
          pages: 1,
          independent: snapshot,
        },
      ],
      assets: [],
      tasks: [],
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        blob: async () => new Blob(['source'], { type: 'image/png' }),
      }))
    )
    const closed = vi.fn()
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 64, height: 64, close: closed }))
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () =>
        ({
          drawImage() {},
          save() {},
          restore() {},
        }) as unknown as CanvasRenderingContext2D
    )
    let release: BlobCallback | undefined
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      (callback) => {
        release = callback
      }
    )
    let finishSave: (() => void) | undefined
    const blobs = new Map<string, Blob>()
    const save = vi
      .spyOn(assetStore, 'saveAssetBlob')
      .mockImplementation(async (id, blob) => {
        if (mode === 'reset-during-save') {
          await new Promise<void>((resolve) => {
            finishSave = resolve
          })
        }
        blobs.set(id, blob)
      })
    const remove = async (id: string) => {
      blobs.delete(id)
    }
    vi.spyOn(assetStore, 'deleteAssetBlob').mockImplementation(remove)
    vi.spyOn(assetStore, 'removeAssetBlob').mockImplementation(remove)
    const Original = URL
    vi.stubGlobal(
      'URL',
      class extends Original {
        static createObjectURL() {
          return 'blob:local-owner-check'
        }
        static revokeObjectURL() {}
      }
    )
    render(
      <SourceIndependentWorkspace
        agentId='imageedit'
        onOpenAssets={() => undefined}
      />
    )
    fireEvent.click(
      screen.getByRole('button', { name: mediaEditText('generate', 'en') })
    )
    fireEvent.click(
      await screen.findByRole('button', {
        name: text('ind.confirmGenerate'),
      })
    )
    await waitFor(() => expect(release).toBeTypeOf('function'))
    const owner = useDemoStore.getState().activeAgentRunId
    if (mode === 'reset-during-save') {
      await act(async () => {
        release?.(new Blob(['encoded PNG'], { type: 'image/png' }))
      })
      await waitFor(() => expect(finishSave).toBeTypeOf('function'))
    }
    if (mode.startsWith('reset-')) {
      act(() => useDemoStore.getState().resetDemo())
    }
    if (mode === 'switch-selection') {
      act(() => useDemoStore.setState({ activeAgentRunId: null }))
    }
    const baseline = useDemoStore.getState().assets
    await act(async () => {
      if (mode === 'reset-during-save') finishSave?.()
      else release?.(new Blob(['encoded PNG'], { type: 'image/png' }))
    })
    await waitFor(() => expect(closed).toHaveBeenCalledOnce())
    const after = useDemoStore.getState()
    if (mode.startsWith('reset-')) {
      expect(after.agentRuns).toEqual([])
      expect(after.assets).toEqual(baseline)
      expect([...blobs.keys()]).toEqual([])
      if (mode === 'reset-during-encode') expect(save).not.toHaveBeenCalled()
    } else {
      const generated = after.assets.filter(
        (asset) => asset.source === 'generated'
      )
      expect(generated).toHaveLength(1)
      expect(blobs.has(generated[0].id)).toBe(true)
      const completed = after.agentRuns.find((run) => run.id === owner)
      expect(completed?.status).toBe('complete')
      expect(
        completed?.independent?.outputs.find(
          (output) => output.kind === 'image'
        )?.assetId
      ).toBe(generated[0].id)
      if (mode === 'switch-selection') expect(after.activeAgentRunId).toBeNull()
    }
  }
)
