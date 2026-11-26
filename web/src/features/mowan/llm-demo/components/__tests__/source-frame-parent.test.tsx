import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'

import { SourceIndependentWorkspace } from '../../components/source-independent/SourceIndependentWorkspace'
import { MODELS } from '../../data/catalog'
import { independentInitial } from '../../data/source-independent-state'
import { SOURCE_INDEPENDENT_MESSAGES as M } from '../../i18n/source-independent-messages'
import { SOURCE_STORY_MESSAGES as S } from '../../i18n/source-story-messages'
import { cancelMediaTask } from '../../lib/task-engine'
import { useDemoStore } from '../../store'

it('actual Story batch modal submits selected rows and canonical first/last frames to real Core', async () => {
  seed('gushizhuanshipin')
  act(() => {
    const run = useDemoStore.getState().agentRuns[0]
    if (!run.independent) throw new Error('Missing run')
    useDemoStore.getState().updateAgentRun(run.id, {
      independent: {
        ...run.independent,
        nodes: run.independent.nodes.map((node) => ({
          ...node,
          params: { ...node.params, assetId: 'reference' },
        })),
        form: {
          ...run.independent.form,
          'story.firstFrame': 'reference',
          'story.lastFrame': 'reference',
          storyRatio: '16:9',
          storyResolution: '720P',
        },
      },
    })
  })
  fireEvent.click(
    screen.getByRole('button', {
      name: S['agent.guShiZhuanShiPin.shengTu.piLiang.biaoTi'][0],
    })
  )
  expect(
    within(screen.getByRole('dialog')).getAllByRole('checkbox', {
      checked: true,
    })
  ).toHaveLength(2)
  await waitFor(() =>
    expect(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: M['ind.confirm'][0],
      })
    ).not.toBeDisabled()
  )
  await userEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: M['ind.confirm'][0],
    })
  )
  await waitFor(() =>
    expect(document.querySelector('.source-story-modal')).toBeNull()
  )
  const parentConfirm = await screen.findByRole('button', {
    name: M['ind.confirmGenerate'][0],
  })
  let clicked = 0
  parentConfirm.addEventListener('click', () => clicked++)
  await userEvent.click(parentConfirm)
  expect(clicked).toBe(1)
  await waitFor(() =>
    expect(
      useDemoStore.getState().tasks,
      JSON.stringify({
        run: useDemoStore.getState().agentRuns[0],
        alerts: screen.queryAllByRole('alert').map((item) => item.textContent),
      })
    ).toHaveLength(2)
  )
  const tasks = useDemoStore.getState().tasks
  expect(
    tasks.every(
      (task) =>
        task.params.firstFrame === 'reference' &&
        task.params.lastFrame === 'reference' &&
        task.params.ratio === '16:9' &&
        task.params.resolution === '720P' &&
        task.materials.length === 1 &&
        task.materials[0].id === 'reference'
    )
  ).toBe(true)
  const id = useDemoStore.getState().activeAgentRunId
  await waitFor(
    () =>
      expect(
        useDemoStore.getState().agentRuns.find((run) => run.id === id)?.status
      ).toBe('complete'),
    { timeout: 14000 }
  )
  expect(
    useDemoStore
      .getState()
      .agentRuns.find((run) => run.id === id)
      ?.independent?.outputs.filter(
        (output) => output.kind === 'video' && output.nodeId && output.assetId
      )
  ).toHaveLength(2)
})
it('invalid Source generation closes confirmation so the validation alert is accessible', async () => {
  seed('gushizhuanshipin')
  fireEvent.click(
    screen.getByRole('button', {
      name: S['agent.guShiZhuanShiPin.shengTu.piLiang.biaoTi'][0],
    })
  )
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: M['ind.confirm'][0],
    })
  )
  await waitFor(() =>
    expect(document.querySelector('.source-story-modal')).toBeNull()
  )
  const before = JSON.stringify(useDemoStore.getState().agentRuns)
  await userEvent.click(
    screen.getByRole('button', { name: M['ind.confirmGenerate'][0] })
  )
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByRole('alert')).toHaveTextContent(
    M['ind.storyImagesRequired'][0]
  )
  expect(useDemoStore.getState().tasks).toHaveLength(0)
  expect(JSON.stringify(useDemoStore.getState().agentRuns)).toBe(before)
})
const initial = useDemoStore.getState()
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
function stateFor(id: 'gushizhuanshipin' | 'zhineng-duozhen') {
  const state = independentInitial(id)
  state.form = {
    ...state.form,
    prompt: 'Own scene',
    duration: 60,
    'model.image': MODELS.find((model) => model.category === 'image')?.id ?? '',
    'model.video': MODELS.find((model) => model.category === 'video')?.id ?? '',
    'model.audio': MODELS.find((model) => model.category === 'audio')?.id ?? '',
    requestedKind: 'video',
  }
  state.tab = id === 'gushizhuanshipin' ? 'images' : 'video'
  state.materials = [
    {
      id: 'reference',
      kind: 'image',
      name: 'reference.png',
      mime: 'image/png',
      url: '/reference.png',
      size: 10,
    },
  ]
  state.nodes = [1, 2].map((index) => ({
    id: `shot-${index}`,
    kind: 'image' as const,
    stage: id === 'gushizhuanshipin' ? 'story-shot' : 'multiframe-shot',
    text: `Own shot ${index}`,
    x: 0,
    y: 0,
    params: {
      visual: `Visual ${index}`,
      videoPrompt: `Movement ${index}`,
      assetIds: '[]',
    },
  }))
  return state
}
function seed(id: 'gushizhuanshipin' | 'zhineng-duozhen') {
  const state = stateFor(id)
  useDemoStore.setState({
    ...initial,
    tasks: [],
    assets: [],
    activeAgentId: id,
    activeAgentRunId: 'frame-owner',
    language: 'en',
    agentRuns: [
      {
        id: 'frame-owner',
        agentId: id,
        input: 'Own frames',
        stage: 0,
        status: 'complete',
        automatic: false,
        createdAt: Date.now(),
        pages: 1,
        independent: state,
      },
    ],
  })
  return render(
    <SourceIndependentWorkspace agentId={id} onOpenAssets={() => undefined} />
  )
}
function confirm() {
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: M['ind.confirmGenerate'][0],
    })
  )
}
it('actual Story image-page single video maps one Core output to selected node and clears old batch', async () => {
  seed('gushizhuanshipin')
  fireEvent.click(screen.getByRole('button', { name: M['ind.tab.video'][0] }))
  confirm()
  const run = useDemoStore
      .getState()
      .agentRuns.find(
        (item) => item.id === useDemoStore.getState().activeAgentRunId
      ),
    tasks = useDemoStore.getState().tasks
  expect(tasks).toHaveLength(1)
  expect(tasks[0].params.sourceNodeId).toBe('shot-1')
  expect(run?.independent?.form.storyBatchIds).toBe('[]')
  const id = run?.id
  act(() =>
    useDemoStore.setState({
      activeAgentId: 'duomoxing',
      activeAgentRunId: null,
      language: 'ja',
    })
  )
  await waitFor(
    () =>
      expect(
        useDemoStore.getState().agentRuns.find((item) => item.id === id)?.status
      ).toBe('complete'),
    { timeout: 14000 }
  )
  expect(
    useDemoStore
      .getState()
      .agentRuns.find((item) => item.id === id)
      ?.independent?.outputs.some(
        (output) =>
          output.nodeId === 'shot-1' &&
          output.kind === 'video' &&
          output.mime === 'video/mp4' &&
          output.language === 'en' &&
          output.assetId &&
          output.fixtureId
      )
  ).toBe(true)
})
it('actual Story narration creates a typed audio task using subtitle text rather than visual prompt', async () => {
  seed('gushizhuanshipin')
  fireEvent.click(screen.getByRole('button', { name: M['ind.tab.voice'][0] }))
  confirm()
  const task = useDemoStore.getState().tasks[0]
  expect(task.category).toBe('audio')
  expect(task.prompt).toBe('Own shot 1')
  const id = useDemoStore.getState().activeAgentRunId
  await waitFor(
    () =>
      expect(
        useDemoStore.getState().agentRuns.find((run) => run.id === id)?.status
      ).toBe('complete'),
    { timeout: 14000 }
  )
  expect(
    useDemoStore
      .getState()
      .agentRuns.find((run) => run.id === id)
      ?.independent?.outputs.some(
        (output) =>
          output.kind === 'audio' &&
          output.nodeId === 'shot-1' &&
          output.mime?.startsWith('audio/') &&
          output.assetId
      )
  ).toBe(true)
})
it('actual MultiFrame Source selected rows use two real Core requests and restore original language', async () => {
  const view = seed('zhineng-duozhen')
  fireEvent.click(screen.getByRole('button', { name: /^9 / }))
  const batch = view.container.querySelector('.mf-local-batch')
  if (!batch) throw new Error('Actual batch UI missing')
  for (const button of within(batch as HTMLElement).getAllByRole('button', {
    pressed: false,
  })) {
    fireEvent.click(button)
  }
  fireEvent.click(
    within(batch as HTMLElement).getByRole('button', {
      name: M['ind.generate'][0],
    })
  )
  confirm()
  const id = useDemoStore.getState().activeAgentRunId
  expect(useDemoStore.getState().tasks).toHaveLength(2)
  expect(
    new Set(
      useDemoStore.getState().tasks.map((task) => task.params.sourceNodeId)
    )
  ).toEqual(new Set(['shot-1', 'shot-2']))
  act(() =>
    useDemoStore.setState({
      activeAgentId: 'duomoxing',
      activeAgentRunId: null,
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
  expect(
    useDemoStore
      .getState()
      .agentRuns.find((run) => run.id === id)
      ?.independent?.outputs.filter(
        (output) =>
          output.kind === 'video' &&
          output.language === 'en' &&
          output.assetId &&
          output.fixtureId
      )
  ).toHaveLength(2)
  await useDemoStore.persist.rehydrate()
  expect(
    useDemoStore.getState().agentRuns.find((run) => run.id === id)?.independent
      ?.form.duration
  ).toBe(60)
})
