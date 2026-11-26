import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { FIXTURES } from '../../../data/artifacts'
import { MODELS } from '../../../data/catalog'
import {
  independentInitial,
  isSourceIndependentSnapshot,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import { SOURCE_MANJU_S2_MESSAGES as M } from '../../../i18n/source-manju-s2-messages'
import { abortAllTimers } from '../../../lib/task-engine'
import { useDemoStore } from '../../../store'
import {
  manjuS2InputError,
  manjuS2Node,
  manjuS2NodeValid,
  manjuS2SettingsValid,
  MANJU_S2_SETTINGS,
} from '../manju-s2-helpers'
import {
  ManjuS2Workspace,
  type ManjuS2WorkspaceProps,
} from '../manju-s2-workspace'

const initial = useDemoStore.getState(),
  text = (k: keyof typeof M) => M[k][0]
function required<T>(value: T | null | undefined): T {
  if (value == null) {
    throw new Error('Missing real fixture')
  }
  return value
}
afterEach(() => {
  cleanup()
  abortAllTimers()
  vi.restoreAllMocks()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
function snapshot(project = 'p1', chapter = 'c1') {
  const state = independentInitial('manju-s2')
  state.form = {
    ...state.form,
    ...MANJU_S2_SETTINGS,
    projectId: project,
    chapterId: chapter,
    project,
    chapter: 1,
    title: chapter,
    prompt: 'A pilot crosses the harbor',
    'model.video': required(MODELS.find((model) => model.category === 'video'))
      .id,
  }
  const fixture = required(
    FIXTURES.find((item) => item.id === 'image-landscape')
  )
  state.materials = Array.from({ length: 10 }, (_, index) => ({
    id: `ref${index}`,
    assetId: `asset${index}`,
    name: `Image ${index}`,
    kind: 'image' as const,
    mime: fixture.mime,
    url: fixture.url,
    size: fixture.bytes,
  }))
  return state
}
function addRun(id: string, state: SourceIndependentSnapshot) {
  useDemoStore.getState().addAgentRun({
    id,
    agentId: 'manju-s2',
    input: String(state.form.prompt),
    stage: 0,
    status: 'complete',
    automatic: false,
    createdAt: Date.now(),
    pages: 0,
    materialIds: state.materials.map((item) => required(item.assetId)),
    independent: state,
  })
}
function seed(state = snapshot()) {
  useDemoStore.setState({
    activeAgentId: 'manju-s2',
    activeAgentRunId: null,
    agentRuns: [],
    tasks: [],
    language: 'en',
  })
  addRun('r1', state)
  useDemoStore.setState({ activeAgentRunId: 'r1' })
}
function current() {
  return required(
    useDemoStore
      .getState()
      .agentRuns.find(
        (run) => run.id === useDemoStore.getState().activeAgentRunId
      )?.independent
  )
}
// Actual store and public component contracts; generation remains the native boundary spy.
function Harness({
  generate = () => {},
  batch = false,
}: {
  generate?: ManjuS2WorkspaceProps['onRequestGenerate']
  batch?: boolean
}) {
  const runs = useDemoStore((state) => state.agentRuns),
    id = useDemoStore((state) => state.activeAgentRunId),
    epoch = useDemoStore((state) => state.epoch)
  const run = required(runs.find((item) => item.id === id)),
    state = required(run.independent)
  function patch(p: Partial<SourceIndependentSnapshot>) {
    const store = useDemoStore.getState(),
      r = store.agentRuns.find(
        (item) =>
          item.id === store.activeAgentRunId && item.agentId === 'manju-s2'
      )
    if (r?.independent && r.status !== 'pending') {
      store.updateAgentRun(r.id, { independent: { ...r.independent, ...p } })
    }
  }
  function field(key: string, value: string | number | boolean) {
    patch({ form: { ...current().form, [key]: value } })
  }
  return (
    <ManjuS2Workspace
      id='manju-s2'
      state={state}
      patch={patch}
      field={field}
      materials={state.materials}
      runStatus={run.status}
      ownerKey={JSON.stringify(['manju-s2', id, epoch])}
      onRequestGenerate={generate}
      supportsBatchGeneration={batch}
      projectDirectory={<aside aria-label='Parent project directory' />}
    />
  )
}
it('renders Source landing and starts one actual text intent node through one native callback with canonical reference IDs', () => {
  seed()
  const generate = vi.fn()
  render(<Harness generate={generate} />)
  expect(document.querySelector('[data-v-7e9f8901] .ability-card')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Reference images 0\/9/ }))
  const dialog = screen.getByRole('dialog')
  expect(dialog.classList.contains('source-agent-host')).toBe(false)
  for (let i = 0; i < 9; i++) {
    fireEvent.click(within(dialog).getByRole('button', { name: `Image ${i}` }))
  }
  fireEvent.click(within(dialog).getByRole('button', { name: 'Image 9' }))
  expect(JSON.parse(String(current().form.manjuS2ReferenceIds))).toHaveLength(9)
  fireEvent.click(
    within(dialog).getByRole('button', { name: text('s2.close') })
  )
  fireEvent.keyDown(screen.getByRole('textbox', { name: text('s2.prompt') }), {
    key: 'Enter',
    ctrlKey: true,
  })
  expect(generate).toHaveBeenCalledTimes(1)
  const state = current(),
    node = required(state.nodes[0])
  expect(node.kind).toBe('text')
  expect(node.params?.nodeType).toBe('意图分析')
  expect(state.form.activeStage).toBe(node.id)
  expect(state.form.requestedKind).toBe('')
  expect(state.form.manjuS2OriginalPrompt).toBe('A pilot crosses the harbor')
  expect(state.form.manjuS2BatchIds).toBe('[]')
  expect(isSourceIndependentSnapshot(state)).toBe(true)
})
it('edits and confirms actual nodes, removes only their edges/results, and sends selected real-shot IDs once when Parent advertises batch support', () => {
  const state = snapshot(),
    shot = manjuS2Node('分镜脚本'),
    other = manjuS2Node('资产提取')
  shot.params = {
    ...shot.params,
    visual: 'Harbor at dusk',
    videoPrompt: 'Camera tracks the pilot',
    dialogue: 'Ready',
  }
  other.params = {
    ...other.params,
    name: 'Pilot',
    type: '角色',
    description: 'Blue coat',
  }
  state.nodes = [shot, other]
  state.edges = [{ from: other.id, to: shot.id }]
  state.outputs = [
    { id: 'own', kind: 'text', text: 'own', nodeId: shot.id },
    { id: 'other', kind: 'text', text: 'keep', nodeId: other.id },
  ]
  seed(state)
  const generate = vi.fn()
  render(<Harness generate={generate} batch />)
  const card = required(
    document.querySelector<HTMLElement>(`[data-node-id='${shot.id}']`)
  )
  fireEvent.click(within(card).getByRole('button', { name: text('s2.edit') }))
  const dialog = screen.getByRole('dialog')
  fireEvent.change(
    within(dialog).getByRole('textbox', { name: text('s2.dialogue') }),
    { target: { value: 'New dialogue' } }
  )
  fireEvent.click(within(dialog).getByRole('button', { name: text('s2.save') }))
  expect(current().nodes[0].params?.dialogue).toBe('New dialogue')
  fireEvent.click(
    within(card).getByRole('button', { name: text('s2.confirm') })
  )
  expect(current().nodes[0].status).toBe('confirmed')
  fireEvent.click(
    within(card).getByRole('checkbox', { name: text('s2.selected') })
  )
  fireEvent.click(screen.getByRole('button', { name: text('s2.batch') }))
  expect(generate).toHaveBeenCalledExactlyOnceWith('image')
  expect(JSON.parse(String(current().form.manjuS2BatchIds))).toEqual([shot.id])
  fireEvent.click(within(card).getByRole('button', { name: text('s2.remove') }))
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: text('s2.remove'),
    })
  )
  expect(current().nodes.map((item) => item.id)).toEqual([other.id])
  expect(current().edges).toEqual([])
  expect(current().outputs.map((item) => item.id)).toEqual(['other'])
})
it('keeps two projects and chapters isolated through actual persist rehydration and discards an editor opened before a run/epoch switch', async () => {
  const state = snapshot(),
    node = manjuS2Node('剧本转换')
  node.text = 'First chapter script'
  state.nodes = [node]
  seed(state)
  addRun('r2', snapshot('p1', 'c2'))
  addRun('r3', snapshot('p2', 'c1'))
  render(<Harness />)
  fireEvent.click(screen.getByRole('button', { name: text('s2.edit') }))
  const oldSave = within(screen.getByRole('dialog')).getByRole('button', {
    name: text('s2.save'),
  })
  act(() => useDemoStore.setState({ activeAgentRunId: 'r2' }))
  fireEvent.click(oldSave)
  expect(current().nodes).toHaveLength(0)
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: text('s2.settings') }))
  const dialog = screen.getByRole('dialog')
  fireEvent.change(
    within(dialog).getByRole('spinbutton', { name: text('s2.retry') }),
    { target: { value: '6' } }
  )
  act(() =>
    useDemoStore.getState().updateAgentRun('r2', {
      independent: {
        ...current(),
        form: { ...current().form, prompt: 'Current native request' },
      },
    })
  )
  fireEvent.click(within(dialog).getByRole('button', { name: text('s2.save') }))
  expect(current().form.manjuS2Retry).toBe(6)
  expect(current().form.prompt).toBe('Current native request')
  await act(async () => {
    await useDemoStore.persist.rehydrate()
  })
  expect(useDemoStore.getState().agentRuns).toHaveLength(3)
  act(() =>
    useDemoStore.setState({
      activeAgentRunId: 'r1',
      epoch: useDemoStore.getState().epoch + 1,
    })
  )
  expect(current().nodes[0].text).toBe('First chapter script')
  expect(current().form.manjuS2Retry).toBe(3)
  act(() => useDemoStore.setState({ activeAgentRunId: 'r3' }))
  expect(current().form.projectId).toBe('p2')
  expect(current().form.manjuS2Retry).toBe(3)
})
it('enforces trust-boundary limits and keeps help/results/history/new visible while pending without permitting mutation', () => {
  const state = snapshot()
  expect(
    manjuS2InputError(
      { ...state, form: { ...state.form, chapterId: '' } },
      state.materials
    )
  ).toBe('selectChapter')
  expect(
    manjuS2InputError(
      { ...state, form: { ...state.form, prompt: 'x'.repeat(5001) } },
      state.materials
    )
  ).toBe('invalid')
  expect(
    manjuS2SettingsValid({ ...state.form, manjuS2Retry: Number.NaN })
  ).toBe(false)
  expect(
    manjuS2InputError(
      {
        ...state,
        form: { ...state.form, manjuS2ReferenceIds: '{"nested":[]}' },
      },
      state.materials
    )
  ).toBe('invalid')
  expect(manjuS2SettingsValid({ ...state.form, manjuS2ShotLimit: 2 })).toBe(
    false
  )
  const node = manjuS2Node('意图分析')
  node.params = { ...node.params, assetIdsJSON: '["asset0"]' }
  expect(manjuS2NodeValid(node, state.materials)).toBe(true)
  node.params.assetIdsJSON = '["missing"]'
  expect(manjuS2NodeValid(node, state.materials)).toBe(false)
  seed(state)
  useDemoStore.getState().updateAgentRun('r1', { status: 'pending' })
  const generate = vi.fn()
  render(<Harness generate={generate} />)
  expect(screen.getByRole('button', { name: text('s2.send') })).toBeDisabled()
  for (const key of ['s2.history', 's2.newTask', 's2.help'] as const) {
    for (const button of screen.getAllByRole('button', { name: text(key) })) {
      expect(button).not.toBeDisabled()
    }
  }
  fireEvent.click(screen.getAllByRole('button', { name: text('s2.help') })[0])
  const dialog = screen.getByRole('dialog')
  expect(dialog.querySelectorAll('.video-card')).toHaveLength(10)
  fireEvent.click(
    required(dialog.querySelector<HTMLButtonElement>('.video-hero-card'))
  )
  expect(
    required(screen.getByRole('dialog').querySelector('video')).getAttribute(
      'src'
    )
  ).toContain('/llm-demo/source/manju-s2/tutorial/')
  expect(generate).not.toHaveBeenCalled()
})
