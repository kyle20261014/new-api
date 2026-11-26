import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { SourceIndependentWorkspace } from '../../components/source-independent/SourceIndependentWorkspace'
import { FIXTURES } from '../../data/artifacts'
import { MODELS } from '../../data/catalog'
import {
  independentInitial,
  independentTaskResult,
} from '../../data/source-independent-state'
import { translate } from '../../i18n/messages'
import { SOURCE_INDEPENDENT_MESSAGES } from '../../i18n/source-independent-messages'
import { startMediaTask, cancelMediaTask } from '../../lib/task-engine'
import { useDemoStore } from '../../store'
import { canvasNodeModelParams } from '../source-independent/canvas-node-helpers'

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
})
function start(
  count: number,
  sourceNodeId = 'node-a',
  sourceRunId = 'run-a',
  category: 'image' | 'video' = 'image'
) {
  const model = MODELS.find((model) => model.category === category)
  if (!model) throw new Error('Expected actual model')
  return startMediaTask({
    category,
    modelId: model.id,
    prompt: 'Actual Core result',
    materials: [],
    params: {
      count: String(count),
      sourceAgent: 'wuxianhuabu1',
      sourceRunId,
      sourceNodeId,
      ratio: '16:9',
      aspect: '16:9',
    },
  })
}
async function done(ids: string[]) {
  await waitFor(
    () =>
      expect(
        ids.every(
          (id) =>
            useDemoStore.getState().tasks.find((task) => task.id === id)
              ?.status === 'succeeded'
        )
      ).toBe(true),
    { timeout: 12000 }
  )
}
function snapshot(ids: string[], count = 1) {
  const state = independentInitial('wuxianhuabu1')
  state.nodes = [
    {
      id: 'node-a',
      kind: 'image',
      text: 'First node',
      x: 0,
      y: 0,
      stage: 'generate',
      params: { genCount: String(count) },
    },
    { id: 'node-b', kind: 'video', text: 'Second node', x: 100, y: 0 },
  ]
  const model = MODELS.find((model) => model.category === 'image')
  if (!model) throw new Error('Expected the actual image model')
  state.nodes[0].params = canvasNodeModelParams(state.nodes[0], model.id)
  state.form = {
    ...state.form,
    mediaTaskIds: JSON.stringify(ids),
    activeStage: 'node-a',
    requestedKind: 'image',
    outputLanguage: 'ja',
  }
  return state
}
it.each([1, 2])(
  'aggregates all %s real Core artifact(s), retains typed identity and does not double-add the legacy first artifact',
  async (count) => {
    const id = start(count)
    await done([id])
    const task = useDemoStore.getState().tasks.find((task) => task.id === id)
    expect(task?.artifacts).toHaveLength(count)
    const state = snapshot([id])
    const result = independentTaskResult(
      state,
      useDemoStore.getState().tasks,
      FIXTURES,
      { id: 'run-a', agentId: 'wuxianhuabu1' }
    )
    expect(result?.status).toBe('complete')
    expect(
      result?.outputs.filter((output) => output.kind === 'image')
    ).toHaveLength(count)
    expect(new Set(result?.outputs.map((output) => output.id)).size).toBe(count)
    for (const output of result?.outputs ?? []) {
      expect(output).toMatchObject({
        kind: 'image',
        nodeId: 'node-a',
        mime: 'image/png',
        language: 'ja',
      })
    }
    expect(
      result?.outputs.every((output) => output.assetId && output.fixtureId)
    ).toBe(true)
    const duplicated = independentTaskResult(
      snapshot([id, id]),
      useDemoStore.getState().tasks,
      FIXTURES,
      { id: 'run-a', agentId: 'wuxianhuabu1' }
    )
    expect(duplicated?.outputs).toHaveLength(count)
  }
)
it('maps per-task Source node IDs for actual multi-node Core outputs while preserving unrelated node/category and frozen language', async () => {
  const first = start(2, 'node-a'),
    second = start(1, 'node-b', 'run-a', 'video')
  await done([first, second])
  const state = snapshot([first, second])
  state.form.activeStage = ''
  state.form.requestedKind = ''
  state.outputs = [
    { id: 'old-target', kind: 'image', nodeId: 'node-a', url: '/old.png' },
    {
      id: 'other-kind',
      kind: 'audio',
      nodeId: 'node-a',
      url: '/old.mp3',
      language: 'fr',
    },
    {
      id: 'unrelated',
      kind: 'video',
      nodeId: 'not-targeted',
      url: '/old.mp4',
      language: 'zhTW',
    },
  ]
  const result = independentTaskResult(
    state,
    useDemoStore.getState().tasks,
    FIXTURES,
    { id: 'run-a', agentId: 'wuxianhuabu1' }
  )
  expect(result?.status).toBe('complete')
  expect(
    result?.outputs.filter(
      (output) => output.nodeId === 'node-a' && output.kind === 'image'
    )
  ).toHaveLength(2)
  expect(
    result?.outputs.filter(
      (output) => output.nodeId === 'node-b' && output.kind === 'video'
    )
  ).toHaveLength(1)
  expect(result?.outputs.some((output) => output.id === 'old-target')).toBe(
    false
  )
  expect(
    result?.outputs.find((output) => output.id === 'other-kind')?.language
  ).toBe('fr')
  expect(
    result?.outputs.find((output) => output.id === 'unrelated')?.language
  ).toBe('zhTW')
})
it('rejects another Run or agent task even if raw IDs collide with a current snapshot list', async () => {
  const id = start(1, 'node-a', 'foreign-run')
  await done([id])
  const state = snapshot([id])
  const result = independentTaskResult(
    state,
    useDemoStore.getState().tasks,
    FIXTURES,
    { id: 'run-a', agentId: 'wuxianhuabu1' }
  )
  expect(result?.status).toBe('error')
  expect(result?.outputs).toEqual([])
  const task = useDemoStore.getState().tasks.find((task) => task.id === id)
  if (!task) throw new Error('Missing actual task')
  expect(
    independentTaskResult(
      state,
      [
        {
          ...task,
          params: {
            ...task.params,
            sourceAgent: 'other-agent',
            sourceRunId: 'run-a',
          },
        },
      ],
      FIXTURES,
      { id: 'run-a', agentId: 'wuxianhuabu1' }
    )?.outputs
  ).toEqual([])
})
it('retains artifact fallback for the compatible unscoped helper but never infers unknown legacy ownership in a scoped caller', async () => {
  const id = start(1)
  await done([id])
  const task = useDemoStore.getState().tasks.find((task) => task.id === id)
  if (!task) throw new Error('Missing actual task')
  const legacy = {
    id: task.id,
    status: task.status,
    category: task.category,
    artifact: task.artifact,
  }
  const state = snapshot([id])
  expect(
    independentTaskResult(state, [legacy], FIXTURES)?.outputs
  ).toHaveLength(1)
  expect(
    independentTaskResult(state, [legacy], FIXTURES, {
      id: 'run-a',
      agentId: 'wuxianhuabu1',
    })?.status
  ).toBe('error')
  expect(
    independentTaskResult(state, [legacy], FIXTURES, {
      id: 'run-a',
      agentId: 'wuxianhuabu1',
    })?.outputs
  ).toEqual([])
})

function seedRun(
  id: string,
  state: ReturnType<typeof independentInitial>,
  status: 'pending' | 'complete' = 'complete'
) {
  useDemoStore.getState().addAgentRun({
    id,
    agentId: 'wuxianhuabu1',
    input: 'Source Core ownership',
    stage: 0,
    status,
    automatic: false,
    createdAt: Date.now(),
    pages: 1,
    independent: {
      ...state,
      form: {
        ...state.form,
        canvasId: `canvas-${id}`,
        title: `Canvas ${id}`,
      },
    },
  })
  useDemoStore.setState({ activeAgentRunId: id })
}
const mount = () =>
  render(
    <SourceIndependentWorkspace
      agentId='wuxianhuabu1'
      onOpenAssets={() => undefined}
    />
  )
function generate(view: ReturnType<typeof render>) {
  const node = view.container.querySelector<HTMLElement>(
    '[data-node-id="node-a"]'
  )
  if (!node) throw new Error('Expected actual Canvas Source node')
  fireEvent.click(
    within(node).getByRole('button', {
      name: translate('canvasNode.run', 'en'),
    })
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
  if (!run?.independent) throw new Error('Expected submitted actual Main Run')
  return run
}
it.each([1, 2])(
  'actual Main restore caller preserves all %s Core artifact(s) for the original pending Run',
  async (count) => {
    const id = start(count)
    await done([id])
    seedRun('run-a', snapshot([id]), 'pending')
    mount()
    await waitFor(() =>
      expect(
        useDemoStore.getState().agentRuns.find((run) => run.id === 'run-a')
          ?.status
      ).toBe('complete')
    )
    const outputs =
      useDemoStore.getState().agentRuns.find((run) => run.id === 'run-a')
        ?.independent?.outputs ?? []
    expect(outputs.filter((output) => output.kind === 'image')).toHaveLength(
      count
    )
    expect(
      outputs.every(
        (output) =>
          output.nodeId === 'node-a' &&
          output.assetId &&
          output.fixtureId &&
          output.language === 'ja'
      )
    ).toBe(true)
  }
)
it('actual Main restore caller rejects a wrongly referenced completed foreign Run task', async () => {
  const id = start(2, 'node-a', 'foreign-run')
  await done([id])
  seedRun('run-a', snapshot([id]), 'pending')
  mount()
  await waitFor(() =>
    expect(
      useDemoStore.getState().agentRuns.find((run) => run.id === 'run-a')
        ?.status
    ).toBe('error')
  )
  expect(
    useDemoStore.getState().agentRuns.find((run) => run.id === 'run-a')
      ?.independent?.outputs
  ).toEqual([])
  expect(
    useDemoStore.getState().tasks.find((task) => task.id === id)?.status
  ).toBe('succeeded')
})
it('actual Main live settle keeps count2 outputs, freezes trusted sourceNodeId after user params and survives selection change', async () => {
  const state = snapshot([], 2)
  state.form = {
    ...state.form,
    count: 2,
    sourceAgent: 'forged-agent',
    sourceRunId: 'forged-run',
    sourceNodeId: 'forged-node',
  }
  state.nodes = state.nodes.slice(0, 1)
  seedRun('initial', state)
  const view = mount(),
    run = generate(view)
  const tasks = useDemoStore
    .getState()
    .tasks.filter((task) => task.params.sourceRunId === run.id)
  expect(tasks).toHaveLength(1)
  expect(tasks[0].params.sourceNodeId).toBe('node-a')
  act(() => useDemoStore.setState({ activeAgentRunId: null, language: 'fr' }))
  await waitFor(
    () =>
      expect(
        useDemoStore.getState().agentRuns.find((item) => item.id === run.id)
          ?.status
      ).toBe('complete'),
    { timeout: 12000 }
  )
  const outputs = useDemoStore
    .getState()
    .agentRuns.find((item) => item.id === run.id)
    ?.independent?.outputs.filter((output) => output.kind === 'image')
  expect(outputs).toHaveLength(2)
  expect(
    outputs?.every(
      (output) =>
        output.nodeId === 'node-a' &&
        output.language === 'en' &&
        output.assetId &&
        output.fixtureId
    )
  ).toBe(true)
})
it('actual Main live settle ignores a foreign raw Task ID while retaining the genuine original node outputs', async () => {
  const state = snapshot([], 2)
  state.form.count = 2
  state.nodes = state.nodes.slice(0, 1)
  seedRun('initial', state)
  const view = mount(),
    run = generate(view)
  let foreign = ''
  act(() => {
    foreign = start(1, 'node-a', 'foreign-run')
    const current = useDemoStore
      .getState()
      .agentRuns.find((item) => item.id === run.id)
    if (!current?.independent) {
      throw new Error('Expected own submitted snapshot')
    }
    const ids = JSON.parse(String(current.independent.form.mediaTaskIds))
    useDemoStore.getState().updateAgentRun(run.id, {
      independent: {
        ...current.independent,
        form: {
          ...current.independent.form,
          mediaTaskIds: JSON.stringify([...ids, foreign]),
        },
      },
    })
  })
  await waitFor(
    () =>
      expect(
        useDemoStore.getState().agentRuns.find((item) => item.id === run.id)
          ?.status
      ).toBe('error'),
    { timeout: 12000 }
  )
  const outputs = useDemoStore
    .getState()
    .agentRuns.find((item) => item.id === run.id)
    ?.independent?.outputs.filter((output) => output.kind === 'image')
  expect(outputs).toHaveLength(2)
  await done([foreign])
  const foreignIds =
    useDemoStore
      .getState()
      .tasks.find((task) => task.id === foreign)
      ?.artifacts?.map((artifact) => artifact.id) ?? []
  expect(outputs?.some((output) => foreignIds.includes(output.id))).toBe(false)
})
