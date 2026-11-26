import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { SourceIndependentWorkspace } from '../../components/source-independent/SourceIndependentWorkspace'
import { FIXTURES } from '../../data/artifacts'
import { MODELS } from '../../data/catalog'
import { independentInitial } from '../../data/source-independent-state'
import { SOURCE_INDEPENDENT_MESSAGES } from '../../i18n/source-independent-messages'
import { SOURCE_VIDEO_S2_MESSAGES } from '../../i18n/source-video-s2-messages'
import * as assetStore from '../../lib/asset-store'
import { cancelMediaTask, startMediaTask } from '../../lib/task-engine'
import { useDemoStore } from '../../store'

const initial = useDemoStore.getState()
const label = (suffix: string) => {
  const key = `agent.shiPinS2.${suffix}`
  if (!Object.hasOwn(SOURCE_VIDEO_S2_MESSAGES, key)) {
    throw new Error(`Unknown Source label ${key}`)
  }
  return SOURCE_VIDEO_S2_MESSAGES[
    key as keyof typeof SOURCE_VIDEO_S2_MESSAGES
  ][0]
}
afterEach(() => {
  cleanup()
  for (const task of useDemoStore.getState().tasks) {
    if (task.status === 'queued' || task.status === 'running') {
      cancelMediaTask(task.id)
    }
  }
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
function seed(
  target: 'reference' | 'video' | 'starter' = 'reference',
  count = 6
) {
  const image = MODELS.find((item) => item.category === 'image'),
    video = MODELS.find((item) => item.category === 'video'),
    chat = MODELS.find((item) => item.category === 'chat'),
    fixture = FIXTURES.find((item) => item.mime.startsWith('image/'))
  if (!image || !video || !chat || !fixture) {
    throw new Error('Real models/fixture missing')
  }
  const state = independentInitial('dianshangshipins2')
  state.form = {
    ...state.form,
    prompt: 'Owned product',
    videoS2Started: target !== 'starter',
    videoS2Gate: target === 'video' ? 'shots' : 'reference-plan',
    videoS2CanvasTab: target === 'video' ? 'jingtou' : 'cankaotu',
    videoS2ImageModel: image.id,
    videoS2VideoModel: video.id,
    videoS2ChatModel: chat.id,
    videoS2Count: 20,
    videoS2GenerateTarget: target === 'starter' ? 'reference' : target,
  }
  state.materials = [
    {
      id: 'original',
      name: 'original.png',
      mime: fixture.mime,
      url: fixture.url,
      kind: 'image',
      size: fixture.bytes,
    },
  ]
  state.nodes = [
    {
      id: 'reference',
      kind: 'image',
      stage: 's2-reference',
      text: 'Own reference scene',
      x: 0,
      y: 0,
      params: {
        model: image.id,
        count: String(count),
        prompt: 'Own reference scene',
        materialIds: '["original"]',
      },
    },
  ]
  if (target === 'video') {
    state.outputs = [
      {
        id: 'reference-output',
        assetId: 'known-reference',
        nodeId: 'reference',
        kind: 'image',
        mime: fixture.mime,
        url: fixture.url,
        language: 'fr',
      },
    ]
    state.nodes.push(
      ...Array.from({ length: 20 }, (_, index) => ({
        id: `shot-${index}`,
        kind: 'video' as const,
        stage: 's2-shot',
        text: `Shot ${index}`,
        x: index,
        y: 0,
        params: {
          model: video.id,
          count: '1',
          prompt: `Own scene ${index}`,
          referenceIds: '["known-reference"]',
          materialIds: '["original"]',
        },
      }))
    )
  }
  if (target === 'video') {
    state.form.videoS2ReferenceChoicesJSON = '["reference-output"]'
  }
  state.form.videoS2SelectedPlansJSON = JSON.stringify(
    target === 'video'
      ? state.nodes
          .filter((node) => node.stage === 's2-shot')
          .map((node) => node.id)
      : ['reference']
  )
  useDemoStore.setState({
    ...initial,
    tasks: [],
    assets: [],
    language: 'en',
    activeAgentId: 'dianshangshipins2',
    activeAgentRunId: target === 'starter' ? null : 'original-run',
    agentRuns:
      target === 'starter'
        ? []
        : [
            {
              id: 'original-run',
              agentId: 'dianshangshipins2',
              input: 'Product reference',
              stage: 0,
              status: 'complete',
              automatic: false,
              createdAt: Date.now(),
              pages: 1,
              independent: state,
            },
          ],
  })
  const view = render(
    <SourceIndependentWorkspace
      agentId='dianshangshipins2'
      onOpenAssets={() => undefined}
    />
  )
  if (target === 'starter') {
    const input =
      view.container.querySelector<HTMLInputElement>('input[type=file]')
    if (!input) throw new Error('Native input missing')
    return { view, state, input }
  }
  return { view, state }
}
function confirm() {
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: SOURCE_INDEPENDENT_MESSAGES['ind.confirmGenerate'][0],
    })
  )
}
it('actual S2 starter stores a new legal draft after native image upload without making any Core job', async () => {
  const { view, input } = seed('starter')
  if (!input) throw new Error('Input missing')
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 128, height: 128, close() {} }))
  )
  vi.spyOn(assetStore, 'saveAssetBlob').mockResolvedValue(undefined)
  fireEvent.change(input, {
    target: {
      files: [new File(['native image'], 'product.png', { type: 'image/png' })],
    },
  })
  await waitFor(() =>
    expect(view.container.querySelector('.send-button')).not.toBeDisabled()
  )
  const send = view.container.querySelector<HTMLElement>('.send-button')
  if (!send) throw new Error('Source starter missing')
  fireEvent.click(send)
  const store = useDemoStore.getState(),
    run = store.agentRuns.find((item) => item.id === store.activeAgentRunId)
  expect(run?.agentId).toBe('dianshangshipins2')
  expect(run?.status).toBe('complete')
  expect(run?.independent?.form.videoS2Started).toBe(true)
  expect(run?.independent?.materials).toHaveLength(1)
  expect(run?.independent?.outputs).toHaveLength(0)
  expect(store.tasks).toHaveLength(0)
  await useDemoStore.persist.rehydrate()
  expect(
    useDemoStore.getState().agentRuns.find((item) => item.id === run?.id)
      ?.independent?.form.videoS2Started
  ).toBe(true)
})
it('actual S2 New task rejects a late native image probe before it can attach or start a draft', async () => {
  const { view, input } = seed('starter')
  if (!input) throw new Error('Input missing')
  let release:
    | ((image: { width: number; height: number; close: () => void }) => void)
    | undefined
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(
      () =>
        new Promise((resolve) => {
          release = resolve
        })
    )
  )
  const save = vi
    .spyOn(assetStore, 'saveAssetBlob')
    .mockResolvedValue(undefined)
  fireEvent.change(input, {
    target: {
      files: [new File(['native image'], 'late.png', { type: 'image/png' })],
    },
  })
  await waitFor(() => expect(release).toBeTypeOf('function'))
  fireEvent.click(
    screen.getByRole('button', {
      name: SOURCE_INDEPENDENT_MESSAGES['ind.new'][0],
    })
  )
  await act(async () => {
    release?.({ width: 128, height: 128, close() {} })
    await Promise.resolve()
  })
  expect(save).not.toHaveBeenCalled()
  expect(useDemoStore.getState().agentRuns).toHaveLength(0)
  expect(useDemoStore.getState().tasks).toHaveLength(0)
  expect(view.container.querySelector('.send-button')).toBeDisabled()
})
it('actual S2 reference plan count6 produces six typed current-node image outputs', async () => {
  const { view } = seed()
  expect(view.container.querySelector('.sps2-cktws')).not.toBeNull()
  fireEvent.click(
    screen.getByRole('button', {
      name: label('cktGongZuoTai.quanBuShengCheng'),
    })
  )
  confirm()
  const id = useDemoStore.getState().activeAgentRunId
  expect(useDemoStore.getState().tasks).toHaveLength(1)
  expect(useDemoStore.getState().tasks[0].params.count).toBe('6')
  expect(useDemoStore.getState().tasks[0].params.sourceNodeId).toBe('reference')
  await waitFor(
    () =>
      expect(
        useDemoStore.getState().agentRuns.find((run) => run.id === id)?.status
      ).toBe('complete'),
    { timeout: 14000 }
  )
  const outputs = useDemoStore
    .getState()
    .agentRuns.find((run) => run.id === id)
    ?.independent?.outputs.filter((output) => output.kind === 'image')
  expect(outputs).toHaveLength(6)
  expect(
    outputs?.every(
      (output) =>
        output.nodeId === 'reference' &&
        output.mime?.startsWith('image/') &&
        output.assetId &&
        output.fixtureId
    )
  ).toBe(true)
})
it('actual S2 twenty-row Source action creates twenty count1 owned video tasks and restores exact nodes after switching', async () => {
  seed('video')
  fireEvent.click(
    screen.getAllByRole('button', {
      name: label('fangAnKa.quanBuShengCheng'),
    })[0]
  )
  confirm()
  const store = useDemoStore.getState(),
    id = store.activeAgentRunId
  expect(store.tasks).toHaveLength(20)
  expect(
    store.tasks.every(
      (task) =>
        task.params.count === '1' &&
        task.params.sourceAgent === 'dianshangshipins2' &&
        task.params.sourceRunId === id
    )
  ).toBe(true)
  expect(
    new Set(store.tasks.map((task) => task.params.sourceNodeId)).size
  ).toBe(20)
  act(() =>
    useDemoStore.setState({
      activeAgentRunId: 'foreign',
      activeAgentId: 'duomoxing',
      language: 'ja',
    })
  )
  await waitFor(
    () =>
      expect(
        useDemoStore.getState().agentRuns.find((run) => run.id === id)?.status
      ).toBe('complete'),
    { timeout: 14000 }
  )
  const result = useDemoStore
    .getState()
    .agentRuns.find((run) => run.id === id)?.independent
  expect(
    result?.outputs.filter((output) => output.kind === 'video')
  ).toHaveLength(20)
  expect(
    result?.outputs.find((output) => output.id === 'reference-output')?.language
  ).toBe('fr')
  expect(
    result?.outputs
      .filter((output) => output.kind === 'video')
      .every(
        (output) =>
          output.nodeId?.startsWith('shot-') &&
          output.mime === 'video/mp4' &&
          output.language === 'en' &&
          output.assetId &&
          output.fixtureId
      )
  ).toBe(true)
  await useDemoStore.persist.rehydrate()
  expect(
    useDemoStore
      .getState()
      .agentRuns.find((run) => run.id === id)
      ?.independent?.outputs.filter((output) => output.kind === 'video')
  ).toHaveLength(20)
})
it('actual S2 cancel rejects injected foreign and legacy IDs while cancelling only original owned Core tasks', async () => {
  seed('video')
  const video = MODELS.find((item) => item.category === 'video')
  if (!video) throw new Error('model missing')
  const foreign = startMediaTask({
      category: 'video',
      modelId: video.id,
      prompt: 'foreign',
      materials: [],
      params: { sourceAgent: 'dianshangshipins2', sourceRunId: 'other-run' },
    }),
    legacy = startMediaTask({
      category: 'video',
      modelId: video.id,
      prompt: 'legacy',
      materials: [],
      params: { sourceAgent: 'dianshangshipins2' },
    })
  fireEvent.click(
    screen.getAllByRole('button', {
      name: label('fangAnKa.quanBuShengCheng'),
    })[0]
  )
  confirm()
  const id = useDemoStore.getState().activeAgentRunId,
    owner = useDemoStore.getState().agentRuns.find((run) => run.id === id)
  if (!owner?.independent) throw new Error('owner missing')
  const snapshot = owner.independent
  const ids = JSON.parse(
    String(owner.independent.form.mediaTaskIds)
  ) as string[]
  act(() =>
    useDemoStore.getState().updateAgentRun(owner.id, {
      independent: {
        ...snapshot,
        form: {
          ...snapshot.form,
          mediaTaskIds: JSON.stringify([...ids, foreign, legacy]),
        },
      },
    })
  )
  const cancel = screen.getAllByRole('button', {
    name: SOURCE_VIDEO_S2_MESSAGES['videoS2.stop'][0],
  })[0]
  fireEvent.click(cancel)
  expect(
    ids.every(
      (taskId) =>
        useDemoStore.getState().tasks.find((task) => task.id === taskId)
          ?.status === 'cancelled'
    )
  ).toBe(true)
  expect(
    useDemoStore.getState().tasks.find((task) => task.id === foreign)?.status
  ).not.toBe('cancelled')
  expect(
    useDemoStore.getState().tasks.find((task) => task.id === legacy)?.status
  ).not.toBe('cancelled')
})
