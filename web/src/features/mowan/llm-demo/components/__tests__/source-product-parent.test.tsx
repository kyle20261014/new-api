import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { renderIndependentImage } from '../../components/source-independent/local-results'
import { SourceIndependentWorkspace } from '../../components/source-independent/SourceIndependentWorkspace'
import { independentInitial } from '../../data/source-independent-state'
import { translate } from '../../i18n/messages'
import { SOURCE_INDEPENDENT_MESSAGES } from '../../i18n/source-independent-messages'
import * as assetStore from '../../lib/asset-store'
import { useDemoStore } from '../../store'

const initial = useDemoStore.getState()
beforeEach(() =>
  useDemoStore.setState({ ...initial, assets: [], agentRuns: [], tasks: [] })
)
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
function snapshot(batch = true) {
  const state = independentInitial('shangpintugongfang')
  state.tab = batch ? 'batch' : 'workspace'
  state.materials = [0, 1, 2].map((id) => ({
    id: `ref-${id}`,
    assetId: `asset-${id}`,
    name: `${id}.png`,
    kind: 'image' as const,
    mime: 'image/png',
    size: 100,
    url: `/source-${id}.png`,
    duration: 0,
  }))
  state.form = {
    ...state.form,
    tool: 'scene',
    count: 1,
    batchCount: 4,
    productRatio: '9:16',
    productSourceId: 'product-2',
    productBatchIds: '["product-1","product-2"]',
    productItemsJSON: JSON.stringify(
      [0, 1, 2].map((id) => ({
        id: `product-${id}`,
        name: `Product ${id}`,
        category: 'other',
        sellingPoints: `Feature ${id}`,
        assetIds: [`asset-${id}`],
      }))
    ),
    productTemplate: 'template-a',
    productTemplatesJSON: JSON.stringify([
      {
        id: 'template-a',
        name: 'A',
        prompt: 'Snowy mountain',
        tools: ['scene'],
      },
    ]),
  }
  return state
}
function boundaries(hold = false) {
  const fills: string[] = [],
    sizes: number[][] = [],
    callbacks: BlobCallback[] = [],
    blobs = new Map<string, Blob>(),
    closed = vi.fn()
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(new Blob(['native boundary'], { type: 'image/png' }))
    )
  )
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 128, height: 128, close: closed }))
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () =>
      ({
        fillStyle: '',
        fillRect(this: { fillStyle: string }) {
          fills.push(this.fillStyle)
        },
        drawImage() {},
        save() {},
        restore() {},
      }) as unknown as CanvasRenderingContext2D
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    callback
  ) {
    sizes.push([this.width, this.height])
    if (hold) callbacks.push(callback)
    else callback(new Blob(['PNG boundary'], { type: 'image/png' }))
  })
  vi.spyOn(assetStore, 'saveAssetBlob').mockImplementation(async (id, blob) => {
    blobs.set(id, blob)
  })
  vi.spyOn(assetStore, 'deleteAssetBlob').mockImplementation(async (id) => {
    blobs.delete(id)
  })
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL() {
        return `blob:${Math.random()}`
      }
      static revokeObjectURL() {}
    }
  )
  return { fills, sizes, callbacks, blobs, closed }
}
it('real native batch uses two selected PRODUCT records × four images, excludes unselected gallery material and keeps source snapshot', async () => {
  const state = snapshot(),
    before = structuredClone(state),
    native = boundaries()
  const outputs = await renderIndependentImage(
    'shangpintugongfang',
    state,
    () => true
  )
  expect(outputs).toHaveLength(8)
  expect(native.blobs.size).toBe(8)
  expect(native.sizes).toEqual(Array.from({ length: 8 }, () => [72, 128]))
  expect(vi.mocked(fetch).mock.calls.map((call) => call[0])).toEqual([
    '/source-1.png',
    '/source-2.png',
  ])
  expect(
    outputs.every(
      (output) => output.mime === 'image/png' && output.assetId && output.url
    )
  ).toBe(true)
  expect(state).toEqual(before)
})
it('real native workspace uses selected record, template changes actual draw commands, preserves model metadata', async () => {
  const state = snapshot(false),
    native = boundaries()
  state.models = ['image-001']
  const a = await renderIndependentImage(
    'shangpintugongfang',
    state,
    () => true
  )
  const fill = native.fills.at(-1)
  state.form.productTemplatesJSON = JSON.stringify([
    { id: 'template-a', name: 'A', prompt: 'Red studio', tools: ['scene'] },
  ])
  await renderIndependentImage('shangpintugongfang', state, () => true)
  expect(
    vi.mocked(fetch).mock.calls.every((call) => call[0] === '/source-2.png')
  ).toBe(true)
  expect(native.fills.at(-1)).not.toBe(fill)
  expect(a[0]?.text).toBe('Product 2')
  expect(a[0]?.modelId).toBe('image-001')
})
it('second pending encode after reset rolls back earlier product images and never saves the late image', async () => {
  const state = snapshot(),
    native = boundaries(true)
  state.form.batchCount = 1
  const epoch = useDemoStore.getState().epoch
  const result = renderIndependentImage(
    'shangpintugongfang',
    state,
    () => useDemoStore.getState().epoch === epoch
  )
  await waitFor(() => expect(native.callbacks).toHaveLength(1))
  native.callbacks[0](new Blob(['first PNG'], { type: 'image/png' }))
  await waitFor(() => expect(native.callbacks).toHaveLength(2))
  expect(native.blobs.size).toBe(1)
  useDemoStore.getState().resetDemo()
  const baseline = useDemoStore.getState().assets
  native.callbacks[1](new Blob(['late PNG'], { type: 'image/png' }))
  expect(await result).toEqual([])
  expect(native.blobs.size).toBe(0)
  expect(useDemoStore.getState().assets).toEqual(baseline)
  expect(native.closed).toHaveBeenCalledTimes(2)
})
function mountedProduct(
  batch = true,
  status: 'complete' | 'pending' = 'complete'
) {
  const state = snapshot(batch)
  useDemoStore.setState({
    language: 'en',
    activeAgentId: 'shangpintugongfang',
    activeAgentRunId: 'product-seed',
    agentRuns: [
      {
        id: 'product-seed',
        agentId: 'shangpintugongfang',
        input: 'Product source snapshot',
        stage: 0,
        status,
        automatic: false,
        createdAt: Date.now(),
        pages: 1,
        independent: state,
      },
    ],
  })
  const view = render(
    <SourceIndependentWorkspace
      agentId='shangpintugongfang'
      onOpenAssets={() => undefined}
    />
  )
  return { view, state }
}
it('actual Main + actual Source batch UI creates eight native typed assets, preserves pool/records and original Run after language/selection change', async () => {
  const native = boundaries(true),
    { view, state } = mountedProduct()
  expect(view.container.querySelector('[data-v-e9890cef]')).not.toBeNull()
  expect(
    view.container.querySelector<HTMLElement>('.independent-submit')?.style
      .display
  ).toBe('none')
  fireEvent.click(
    screen.getByRole('button', {
      name: translate('agent.shangPinTuGongFang.piLiang.kaiShi', 'en'),
    })
  )
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: SOURCE_INDEPENDENT_MESSAGES['ind.confirmGenerate'][0],
    })
  )
  const id = useDemoStore.getState().activeAgentRunId
  act(() => useDemoStore.setState({ activeAgentRunId: null, language: 'ja' }))
  for (let index = 0; index < 8; index++) {
    await waitFor(() => expect(native.callbacks.length).toBeGreaterThan(index))
    await act(async () => {
      native.callbacks[index](
        new Blob(['native PNG boundary'], { type: 'image/png' })
      )
      await Promise.resolve()
    })
  }
  await waitFor(() =>
    expect(
      useDemoStore.getState().agentRuns.find((run) => run.id === id)?.status
    ).toBe('complete')
  )
  const result = useDemoStore
    .getState()
    .agentRuns.find((run) => run.id === id)?.independent
  expect(
    result?.outputs.filter((output) => output.kind === 'image')
  ).toHaveLength(8)
  expect(
    result?.outputs
      .filter((output) => output.kind === 'image')
      .every(
        (output) => output.language === 'en' && output.mime === 'image/png'
      )
  ).toBe(true)
  expect(result?.materials).toEqual(state.materials)
  expect(result?.form.productItemsJSON).toBe(state.form.productItemsJSON)
  expect(useDemoStore.getState().assets).toHaveLength(8)
  expect(useDemoStore.getState().tasks).toHaveLength(0)
  await useDemoStore.persist.rehydrate()
  expect(
    useDemoStore.getState().agentRuns.find((run) => run.id === id)?.independent
      ?.materials
  ).toEqual(state.materials)
})
it('actual pending Source product form is read-only while History/New task remain available without inert', () => {
  const { view } = mountedProduct(false, 'pending'),
    before = structuredClone(useDemoStore.getState().agentRuns[0].independent)
  expect(
    screen.getByRole('button', {
      name: translate('agent.shangPinTuGongFang.gongZuoTai.tiJiaoZhong', 'en'),
    })
  ).toBeDisabled()
  expect(
    screen.getByRole('button', {
      name: SOURCE_INDEPENDENT_MESSAGES['ind.new'][0],
    })
  ).not.toBeDisabled()
  expect(
    screen
      .getAllByRole('button', {
        name: SOURCE_INDEPENDENT_MESSAGES['ind.history'][0],
      })
      .every((button) => !button.hasAttribute('disabled'))
  ).toBe(true)
  expect(view.container.querySelector('[inert]')).toBeNull()
  expect(useDemoStore.getState().agentRuns[0].independent).toEqual(before)
})
