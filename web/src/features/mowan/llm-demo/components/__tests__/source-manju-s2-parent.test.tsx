import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { manjuS2MediaRequests } from '../../components/source-independent/manju-s2-generation'
import { SourceIndependentWorkspace } from '../../components/source-independent/SourceIndependentWorkspace'
import { MODELS } from '../../data/catalog'
import {
  independentInitial,
  independentError,
} from '../../data/source-independent-state'
import { SOURCE_INDEPENDENT_MESSAGES as M } from '../../i18n/source-independent-messages'
import { SOURCE_MANJU_S2_MESSAGES as S } from '../../i18n/source-manju-s2-messages'
import { cancelMediaTask } from '../../lib/task-engine'
import { useDemoStore } from '../../store'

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
function makeState() {
  const state = independentInitial('manju-s2')
  state.form = {
    ...state.form,
    projectId: 'project-one',
    project: 'Project One',
    chapterId: 'chapter-one',
    title: 'Chapter One',
    prompt: 'Own scene',
    'model.video': MODELS.find((model) => model.category === 'video')?.id ?? '',
    'model.image': MODELS.find((model) => model.category === 'image')?.id ?? '',
    manjuS2ReferenceIds: '["reference"]',
  }
  state.materials = [
    {
      id: 'attachment',
      assetId: 'reference',
      kind: 'image',
      mime: 'image/png',
      name: 'reference.png',
      url: '/reference.png',
      size: 10,
    },
  ]
  return state
}
function seed(state = makeState()) {
  useDemoStore.setState({
    ...initial,
    language: 'en',
    activeAgentId: 'manju-s2',
    activeAgentRunId: 'chapter-owner',
    tasks: [],
    assets: [],
    agentRuns: [
      {
        id: 'chapter-owner',
        agentId: 'manju-s2',
        input: 'Own scene',
        createdAt: Date.now(),
        status: 'complete',
        stage: 0,
        pages: 1,
        automatic: false,
        independent: state,
      },
    ],
  })
  return render(
    <SourceIndependentWorkspace
      agentId='manju-s2'
      onOpenAssets={() => undefined}
    />
  )
}
function confirm() {
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: M['ind.confirmGenerate'][0],
    })
  )
}
it('actual ManjuS2 ref-only startup creates native text intent with canonical refs and zero media tasks', () => {
  const state = makeState()
  state.form.prompt = ''
  seed(state)
  fireEvent.click(screen.getByRole('button', { name: S['s2.send'][0] }))
  confirm()
  const run = useDemoStore
    .getState()
    .agentRuns.find(
      (run) => run.id === useDemoStore.getState().activeAgentRunId
    )
  expect(run?.id).not.toBe('chapter-owner')
  expect(run?.status).toBe('complete')
  expect(
    run?.independent?.outputs.some(
      (output) =>
        output.kind === 'text' &&
        output.nodeId === run.independent?.form.activeStage
    )
  ).toBe(true)
  expect(useDemoStore.getState().tasks).toHaveLength(0)
})
it('ref-only validation accepts only actual active intent with own canonical image IDs', () => {
  const state = makeState()
  state.form.prompt = ''
  state.form.activeStage = 'intent'
  state.nodes = [
    {
      id: 'intent',
      kind: 'text',
      stage: 'manju-s2-script',
      text: '',
      x: 0,
      y: 0,
      params: { nodeType: '意图分析', assetIdsJSON: '["reference"]' },
    },
  ]
  expect(independentError('manju-s2', state)).toBeNull()
  for (const ids of [
    '[]',
    '["foreign"]',
    '["reference","reference"]',
    'not-json',
    JSON.stringify(Array.from({ length: 10 }, (_, i) => `id-${i}`)),
  ]) {
    const changed = structuredClone(state)
    changed.nodes[0].params = { ...changed.nodes[0].params, assetIdsJSON: ids }
    expect(independentError('manju-s2', changed)).toBe('ind.inputRequired')
  }
  for (const stage of ['manju-s2-shot', 'foreign']) {
    const changed = structuredClone(state)
    changed.nodes[0].stage = stage
    expect(independentError('manju-s2', changed)).toBe('ind.inputRequired')
  }
  const wrongActive = structuredClone(state)
  wrongActive.form.activeStage = 'foreign'
  expect(independentError('manju-s2', wrongActive)).toBe('ind.inputRequired')
  const audio = structuredClone(state)
  audio.materials[0].kind = 'audio'
  audio.materials[0].mime = 'audio/mpeg'
  expect(independentError('manju-s2', audio)).toBe('ind.inputRequired')
})
it('ManjuS2 plans preserve real node membership, settings, canonical refs and unknown durations', () => {
  const state = makeState()
  state.form.requestedKind = 'video'
  state.form.manjuS2BatchIds = '["a","b"]'
  state.nodes = ['a', 'b'].map((id) => ({
    id,
    kind: 'image',
    stage: 'manju-s2-shot',
    text: `Own ${id}`,
    x: 0,
    y: 0,
    params: {
      nodeType: '视频制作',
      visual: `Visual ${id}`,
      videoPrompt: `Motion ${id}`,
      assetIdsJSON: '["reference"]',
    },
  }))
  const before = JSON.stringify(state),
    plans = manjuS2MediaRequests(state)
  expect(plans?.map((plan) => [plan.nodeId, plan.input.params.count])).toEqual([
    ['a', '1'],
    ['b', '1'],
  ])
  expect(state.nodes.every((node) => node.params?.duration === undefined)).toBe(
    true
  )
  expect(JSON.stringify(state)).toBe(before)
  state.nodes[0].params = {
    ...state.nodes[0].params,
    assetIdsJSON: '["foreign"]',
  }
  expect(manjuS2MediaRequests(state)).toBeNull()
})
it('actual ManjuS2 batch dispatch creates two owned Core videos and preserves original language and chapter on restore', async () => {
  const state = makeState()
  state.nodes = ['a', 'b'].map((id) => ({
    id,
    kind: 'image',
    stage: 'manju-s2-shot',
    text: `Own ${id}`,
    x: 0,
    y: 0,
    params: {
      nodeType: '视频制作',
      visual: `Visual ${id}`,
      videoPrompt: `Motion ${id}`,
      assetIdsJSON: '["reference"]',
    },
  }))
  const view = seed(state)
  for (const checkbox of view.container.querySelectorAll(
    'input[type=checkbox]'
  )) {
    if (checkbox.closest('.s2-check')) fireEvent.click(checkbox)
  }
  const videos = screen.getAllByRole('button', {
    name: S['s2.generateVideo'][0],
  })
  const generate = videos.at(-1)
  if (!generate) {
    throw new Error('Expected the actual selected-shot video action')
  }
  fireEvent.click(generate)
  confirm()
  expect(useDemoStore.getState().tasks).toHaveLength(2)
  const id = useDemoStore.getState().activeAgentRunId
  expect(
    new Set(
      useDemoStore.getState().tasks.map((task) => task.params.sourceNodeId)
    )
  ).toEqual(new Set(['a', 'b']))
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
  await useDemoStore.persist.rehydrate()
  const saved = useDemoStore
    .getState()
    .agentRuns.find((run) => run.id === id)?.independent
  expect(saved?.form.chapterId).toBe('chapter-one')
  expect(
    saved?.outputs.filter(
      (output) =>
        output.kind === 'video' &&
        output.language === 'en' &&
        output.assetId &&
        output.fixtureId
    )
  ).toHaveLength(2)
})
