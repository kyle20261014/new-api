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

import { canvasNodeModelParams } from '../../components/source-independent/canvas-node-helpers'
import { SourceIndependentWorkspace } from '../../components/source-independent/SourceIndependentWorkspace'
import { MODELS } from '../../data/catalog'
import {
  independentInitial,
  type IndependentNode,
} from '../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../data/video-models'
import { translate } from '../../i18n/messages'
import { CANVAS_KEYS } from '../../i18n/source-canvas-messages'
import { CANVAS_NODE_KEYS } from '../../i18n/source-canvas-node-messages'
import { SOURCE_INDEPENDENT_MESSAGES } from '../../i18n/source-independent-messages'
import { REUSE_ASSET_EVENT } from '../../lib/asset-use'
import { cancelMediaTask } from '../../lib/task-engine'
import { useDemoStore } from '../../store'
import type { AttachmentRef, AssetRecord } from '../../types'

const initial = useDemoStore.getState()
beforeEach(() => {
  localStorage.clear()
  useDemoStore.setState({
    ...initial,
    tasks: [],
    agentRuns: [],
    assets: [],
    language: 'en',
    activeAgentId: 'wuxianhuabu1',
    activeAgentRunId: null,
  })
})
afterEach(() => {
  cleanup()
  for (const task of useDemoStore.getState().tasks) {
    if (task.status === 'queued' || task.status === 'running') {
      cancelMediaTask(task.id)
    }
  }
  useDemoStore.setState(initial, true)
  localStorage.clear()
  vi.unstubAllGlobals()
})
function node(kind: 'image' | 'video' | 'audio', count = 10): IndependentNode {
  const model = MODELS.find((model) => model.category === kind)
  if (!model) throw new Error('actual model missing')
  const value: IndependentNode = {
    id: 'node-a',
    kind,
    stage: 'generate',
    text: 'Actual Main node prompt',
    x: 0,
    y: 0,
    params: { title: `Owned ${kind}`, genCount: String(count) },
  }
  return { ...value, params: canvasNodeModelParams(value, model.id) }
}
function seed(
  value: IndependentNode,
  materials: AttachmentRef[] = [],
  status: 'pending' | 'complete' = 'complete'
) {
  const state = independentInitial('wuxianhuabu1')
  state.nodes = [value]
  state.materials = materials
  state.form = {
    ...state.form,
    canvasId: 'canvas-a',
    title: 'Owned canvas',
    sourceAgent: 'forged',
    sourceRunId: 'forged',
    sourceNodeId: 'forged',
  }
  state.outputs = [
    {
      id: 'sibling',
      nodeId: 'other-node',
      kind: 'audio',
      url: '/sibling.mp3',
      language: 'fr',
    },
  ]
  useDemoStore.getState().addAgentRun({
    id: 'initial',
    agentId: 'wuxianhuabu1',
    input: 'Initial owned canvas',
    stage: 0,
    status,
    automatic: false,
    createdAt: Date.now(),
    pages: 1,
    independent: state,
  })
  useDemoStore.setState({ activeAgentRunId: 'initial' })
  return render(
    <SourceIndependentWorkspace
      agentId='wuxianhuabu1'
      onOpenAssets={() => undefined}
    />
  )
}
function host(view: ReturnType<typeof render>) {
  const value = view.container.querySelector<HTMLElement>(
    '[data-node-id="node-a"]'
  )
  if (!value) throw new Error('actual Canvas node missing')
  return value
}
function generate(view: ReturnType<typeof render>) {
  const scope = within(host(view))
  fireEvent.click(
    scope.queryByRole('button', { name: translate('canvasNode.run', 'en') }) ??
      scope.getByRole('button', { name: translate(CANVAS_KEYS.graphRun, 'en') })
  )
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: SOURCE_INDEPENDENT_MESSAGES['ind.confirmGenerate'][0],
    })
  )
  const run = useDemoStore
    .getState()
    .agentRuns.find(
      (run) => run.id === useDemoStore.getState().activeAgentRunId
    )
  if (!run?.independent) throw new Error('actual submitted Run missing')
  return { ...run, independent: run.independent }
}
it.each(['image', 'video', 'audio'] as const)(
  'actual Main/Source %s node count10 reaches original Core and keeps all ten typed artifacts after selection/language change',
  async (kind) => {
    const view = seed(node(kind))
    const count = within(host(view)).queryByRole('button', {
      name: translate(CANVAS_NODE_KEYS.count, 'en'),
    })
    if (count) {
      fireEvent.click(count)
      fireEvent.click(await screen.findByRole('menuitemradio', { name: '2' }))
      fireEvent.click(
        within(host(view)).getByRole('button', {
          name: translate(CANVAS_NODE_KEYS.count, 'en'),
        })
      )
      fireEvent.click(await screen.findByRole('menuitemradio', { name: '10' }))
      expect(
        useDemoStore.getState().agentRuns.find((item) => item.id === 'initial')
          ?.independent?.nodes[0].params?.genCount
      ).toBe('10')
    }
    const run = generate(view),
      ids = JSON.parse(String(run.independent.form.mediaTaskIds)) as string[]
    const tasks = ids.map((id) =>
      useDemoStore.getState().tasks.find((task) => task.id === id)
    )
    expect(tasks.map((task) => task?.params.count)).toEqual(
      kind === 'video' ? ['4', '4', '2'] : ['10']
    )
    expect(
      tasks.every(
        (task) =>
          task?.params.sourceRunId === run.id &&
          task.params.sourceAgent === 'wuxianhuabu1' &&
          task.params.sourceNodeId === 'node-a'
      )
    ).toBe(true)
    act(() => useDemoStore.setState({ activeAgentRunId: null, language: 'ja' }))
    await waitFor(
      () =>
        expect(
          useDemoStore.getState().agentRuns.find((item) => item.id === run.id)
            ?.status
        ).toBe('complete'),
      { timeout: 12000 }
    )
    const result = useDemoStore
      .getState()
      .agentRuns.find((item) => item.id === run.id)?.independent
    const outputs = result?.outputs.filter(
      (output) => output.kind === kind && output.nodeId === 'node-a'
    )
    expect(outputs).toHaveLength(10)
    expect(new Set(outputs?.map((output) => output.assetId)).size).toBe(10)
    expect(
      outputs?.every(
        (output) =>
          output.mime?.startsWith(`${kind}/`) &&
          output.fixtureId &&
          output.language === 'en'
      )
    ).toBe(true)
    expect(
      result?.outputs.find((output) => output.id === 'sibling')?.language
    ).toBe('fr')
  }
)
it('actual Main byimage uses separate real tasks with one canonical image each and retains every node-owned result', async () => {
  const model = MODELS.find(
    (item) =>
      item.category === 'video' &&
      VIDEO_MODEL_CONFIGS[item.id]?.materials.some(
        (slot) => slot.accept === 'image' && slot.max === 1
      )
  )
  if (!model) throw new Error('actual Source image-slot model missing')
  const slot = VIDEO_MODEL_CONFIGS[model.id].materials.find(
    (slot) => slot.accept === 'image' && slot.max === 1
  )
  if (!slot) throw new Error('actual slot missing')
  const refs: AttachmentRef[] = [1, 2].map((id) => ({
    id: `ref-${id}`,
    assetId: `asset-${id}`,
    kind: 'image',
    name: `${id}.png`,
    mime: 'image/png',
    size: 100,
    url: `/sample-${id}.png`,
    duration: 0,
  }))
  let value = node('video', 1)
  value = {
    ...value,
    params: {
      ...canvasNodeModelParams(value, model.id),
      storyboard: 'true',
      storyboardMode: 'byimage',
      genCount: '1',
      assetId: 'asset-1',
      assetIdsJSON: '["asset-1","asset-2"]',
      assetSlotsJSON: JSON.stringify(
        Object.fromEntries(refs.map((ref) => [ref.assetId, slot.key]))
      ),
    },
  }
  const run = generate(seed(value, refs)),
    ids = JSON.parse(String(run.independent.form.mediaTaskIds)) as string[]
  expect(ids).toHaveLength(2)
  expect(
    ids.map((id) =>
      useDemoStore
        .getState()
        .tasks.find((task) => task.id === id)
        ?.materials?.map((ref) => ref.assetId)
    )
  ).toEqual([['asset-1'], ['asset-2']])
  await waitFor(
    () =>
      expect(
        useDemoStore.getState().agentRuns.find((item) => item.id === run.id)
          ?.status
      ).toBe('complete'),
    { timeout: 12000 }
  )
  expect(
    useDemoStore
      .getState()
      .agentRuns.find((item) => item.id === run.id)
      ?.independent?.outputs.filter(
        (output) => output.kind === 'video' && output.nodeId === 'node-a'
      )
  ).toHaveLength(2)
})
function chooseAssets(view: ReturnType<typeof render>) {
  const prefix = translate(CANVAS_NODE_KEYS.sourceAssets, 'en')
  const button = within(host(view))
    .getAllByRole('button')
    .find((button) => button.getAttribute('aria-label')?.startsWith(prefix))
  if (!button) throw new Error('real Source node asset action missing')
  fireEvent.click(button)
}
function imageAsset(): AssetRecord {
  return {
    id: 'global-image',
    kind: 'image',
    name: 'Reference.png',
    mime: 'image/png',
    size: 100,
    url: '/owned-reference.png',
    createdAt: Date.now(),
    source: 'upload',
  }
}
it('actual Source node asset action associates a canonical existing asset with that node only after the real metadata boundary', async () => {
  const view = seed(node('image', 1)),
    asset = imageAsset()
  act(() => useDemoStore.getState().addAsset(asset))
  chooseAssets(view)
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(new Blob(['real-image-boundary'], { type: 'image/png' }))
    )
  )
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 512, height: 512, close() {} }))
  )
  act(() =>
    window.dispatchEvent(new CustomEvent(REUSE_ASSET_EVENT, { detail: asset }))
  )
  await waitFor(() =>
    expect(
      useDemoStore.getState().agentRuns.find((item) => item.id === 'initial')
        ?.independent?.nodes[0].params?.assetIdsJSON
    ).toBe('["global-image"]')
  )
  expect(
    useDemoStore.getState().agentRuns.find((item) => item.id === 'initial')
      ?.independent?.materials
  ).toHaveLength(1)
  expect(useDemoStore.getState().assets).toHaveLength(1)
})
it('actual node deletion while asset metadata awaits never appends an orphan reference into the surviving Run', async () => {
  const view = seed(node('image', 1)),
    asset = imageAsset()
  act(() => useDemoStore.getState().addAsset(asset))
  chooseAssets(view)
  let release: (response: Response) => void = () => undefined
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve
        })
    )
  )
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 512, height: 512, close() {} }))
  )
  act(() =>
    window.dispatchEvent(new CustomEvent(REUSE_ASSET_EVENT, { detail: asset }))
  )
  act(() => {
    const run = useDemoStore
      .getState()
      .agentRuns.find((item) => item.id === 'initial')
    if (run?.independent) {
      useDemoStore.getState().updateAgentRun('initial', {
        independent: { ...run.independent, nodes: [] },
      })
    }
  })
  await act(async () =>
    release(new Response(new Blob(['boundary'], { type: 'image/png' })))
  )
  expect(
    useDemoStore.getState().agentRuns.find((item) => item.id === 'initial')
      ?.independent?.materials
  ).toEqual([])
  expect(useDemoStore.getState().agentRuns).toHaveLength(1)
})
it('actual pending Node controls reject edits and uploads without inert; history/new stay readable and editable after completion', async () => {
  const view = seed(node('image', 1), [], 'pending'),
    scope = within(host(view))
  const count = scope.getByRole('button', {
    name: translate(CANVAS_NODE_KEYS.count, 'en'),
  })
  expect(count).toBeDisabled()
  fireEvent.click(count)
  expect(screen.queryByRole('menuitemradio', { name: '10' })).toBeNull()
  expect(
    useDemoStore.getState().agentRuns.find((item) => item.id === 'initial')
      ?.independent?.nodes[0].params?.genCount
  ).toBe('1')
  expect(
    scope.getByRole('button', { name: translate('canvasNode.run', 'en') })
  ).toBeDisabled()
  expect(view.container.querySelector('[inert]')).toBeNull()
  expect(
    screen.getByRole('button', {
      name: SOURCE_INDEPENDENT_MESSAGES['ind.history'][0],
    })
  ).toBeEnabled()
  expect(
    screen.getByRole('button', {
      name: SOURCE_INDEPENDENT_MESSAGES['ind.new'][0],
    })
  ).toBeEnabled()
  act(() =>
    useDemoStore.getState().updateAgentRun('initial', { status: 'complete' })
  )
  const available = within(host(view)).getByRole('button', {
    name: translate(CANVAS_NODE_KEYS.count, 'en'),
  })
  expect(available).toBeEnabled()
  fireEvent.click(available)
  fireEvent.click(await screen.findByRole('menuitemradio', { name: '2' }))
  expect(
    useDemoStore.getState().agentRuns.find((item) => item.id === 'initial')
      ?.independent?.nodes[0].params?.genCount
  ).toBe('2')
  expect(useDemoStore.getState().tasks).toHaveLength(0)
})
