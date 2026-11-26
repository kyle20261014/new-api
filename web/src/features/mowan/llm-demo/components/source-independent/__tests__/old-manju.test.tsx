import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { MODELS } from '../../../data/catalog'
import {
  independentInitial,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import {
  OLD_MANJU_KEYS as K,
  SOURCE_OLD_MANJU_MESSAGES as M,
} from '../../../i18n/source-old-manju-messages'
import { abortAllTimers, startMediaTask } from '../../../lib/task-engine'
import { useDemoStore } from '../../../store'
import {
  deleteOldGroup,
  newOldChapter,
  newOldProject,
  newOldShot,
  oldAssetIds,
  oldChapterValid,
  oldDuration,
  oldProjectValid,
  oldProjects,
  oldRuns,
  saveOldRun,
  selectOldRun,
} from '../old-manju-helper'
import {
  OldManjuWorkspace,
  type OldManjuWorkspaceProps,
} from '../old-manju-workspace'

function required<T>(value: T | null | undefined): T {
  if (value == null) {
    throw new Error('Expected test fixture or persisted snapshot')
  }
  return value
}
const initial = useDemoStore.getState()
const text = (key: keyof typeof M) => M[key][0]
const videoModel = required(MODELS.find((model) => model.category === 'video'))
afterEach(() => {
  cleanup()
  abortAllTimers()
  vi.restoreAllMocks()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
function project(id: 'manju' | 'manju-jieshuo' = 'manju') {
  const state = newOldProject(id)
  state.form = {
    ...state.form,
    project: 'Local project',
    style: 'local-sample',
    'model.video': videoModel.id,
  }
  return state
}
function seed(id: 'manju' | 'manju-jieshuo' = 'manju') {
  useDemoStore.setState({
    activeAgentId: id,
    activeAgentRunId: null,
    agentRuns: [],
    tasks: [],
    assets: [],
    language: 'en',
  })
  const state = project(id)
  saveOldRun(id, state)
  const chapter = newOldChapter(
    oldProjects(id, useDemoStore.getState().agentRuns)[0],
    1,
    'Chapter one'
  )
  chapter.nodes = [newOldShot('A local scene', 'Local narration')]
  const runId = required(saveOldRun(id, chapter))
  return { state: chapter, runId }
}
// Harness only adapts the real store to the public FamilyProps; generation stays the native callback boundary.
function Harness(props: {
  onGenerate?: OldManjuWorkspaceProps['onRequestGenerate']
}) {
  const id = useDemoStore((store) => store.activeAgentId) as
    | 'manju'
    | 'manju-jieshuo'
  const runs = useDemoStore((store) => store.agentRuns)
  const selected = useDemoStore((store) => store.activeAgentRunId)
  const run = runs.find((item) => item.id === selected && item.agentId === id)
  const state = run?.independent ?? independentInitial(id)
  function patch(value: Partial<SourceIndependentSnapshot>) {
    const store = useDemoStore.getState()
    const current = store.agentRuns.find(
      (item) => item.id === store.activeAgentRunId && item.agentId === id
    )
    if (current?.independent && current.status !== 'pending') {
      store.updateAgentRun(current.id, {
        independent: { ...current.independent, ...value },
      })
    }
  }
  function field(key: string, value: string | number | boolean) {
    const current = useDemoStore
      .getState()
      .agentRuns.find(
        (item) => item.id === useDemoStore.getState().activeAgentRunId
      )
    if (current?.independent) {
      patch({ form: { ...current.independent.form, [key]: value } })
    }
  }
  return (
    <OldManjuWorkspace
      id={id}
      state={state}
      patch={patch}
      field={field}
      materials={state.materials}
      runStatus={run?.status}
      onRequestGenerate={props.onGenerate ?? (() => {})}
    />
  )
}
it('uses Source scopes and scalar trust boundaries without assuming unknown durations', () => {
  const state = project()
  expect(oldProjectValid(state.form)).toBe(true)
  for (const count of [0, 11, 1.2, Number.NaN]) {
    expect(oldProjectValid({ ...state.form, oldManjuVideoCount: count })).toBe(
      false
    )
  }
  expect(oldChapterValid(1, ' title ')).toBe(true)
  expect(oldChapterValid(0, 'title')).toBe(false)
  expect(oldChapterValid(1, '  ')).toBe(false)
  const shot = newOldShot('scene')
  expect(oldDuration(shot)).toBe(8)
  expect(oldDuration({ ...shot, params: {} })).toBeUndefined()
  expect(
    oldAssetIds({ ...shot, params: { assetIdsJSON: '["a","b","a"]' } })
  ).toEqual(['a', 'b'])
  expect(
    oldAssetIds({
      ...shot,
      params: { assetIdsJSON: '{"deep":[]}', assetId: 'legacy' },
    })
  ).toEqual(['legacy'])
  useDemoStore.setState({
    activeAgentId: 'manju',
    agentRuns: [],
    activeAgentRunId: null,
    language: 'en',
  })
  const ui = render(<Harness />)
  expect(
    ui.container.querySelector('.manju-container[data-v-2117e274]')
  ).toBeTruthy()
  expect(
    ui.container.querySelector('.xiangmu-container[data-v-b637662e]')
  ).toBeTruthy()
  expect(
    ui.container.querySelector('.chushi-container[data-v-f13a99fc]')
  ).toBeTruthy()
})
it('adds and restores a real chapter shot, saves narration, and passes captured scalar metadata to the native callback', async () => {
  const { runId } = seed('manju-jieshuo')
  const calls: SourceIndependentSnapshot[] = []
  render(
    <Harness
      onGenerate={() => {
        calls.push(
          structuredClone(
            required(
              required(
                useDemoStore
                  .getState()
                  .agentRuns.find(
                    (item) =>
                      item.id === useDemoStore.getState().activeAgentRunId
                  )
              ).independent
            )
          )
        )
      }}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: text(K.addShot) }))
  const dialog = screen.getByRole('dialog')
  expect(dialog.querySelector('h2 button')).toBeNull()
  fireEvent.change(within(dialog).getByRole('textbox'), {
    target: { value: 'Second local scene' },
  })
  fireEvent.click(within(dialog).getByRole('button', { name: text(K.save) }))
  expect(
    useDemoStore.getState().agentRuns.find((item) => item.id === runId)
      ?.independent?.nodes
  ).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: `${text(K.visual)} 1` }))
  const detail = screen.getByRole('dialog')
  fireEvent.change(within(detail).getByLabelText(text(K.narration)), {
    target: { value: 'Updated narration' },
  })
  fireEvent.click(
    within(detail).getAllByRole('button', { name: text(K.save) })[1]
  )
  fireEvent.click(
    within(detail).getByRole('button', { name: text(K.generate) })
  )
  expect(calls).toHaveLength(1)
  expect(calls[0].form.activeStage).toBe(calls[0].nodes[0].id)
  expect(calls[0].nodes[0].params?.narration).toBe('Updated narration')
  expect(calls[0].form['model.video']).toBe(videoModel.id)
  fireEvent.click(within(detail).getByRole('button', { name: 'Close' }))
  const persisted = localStorage.getItem('mowan-llm-demo-v1')
  expect(persisted).toBeTruthy()
  cleanup()
  useDemoStore.setState({ agentRuns: [], activeAgentRunId: null })
  localStorage.setItem('mowan-llm-demo-v1', required(persisted))
  await useDemoStore.persist.rehydrate()
  expect(useDemoStore.getState().activeAgentRunId).toBe(runId)
  render(<Harness />)
  expect(screen.getByText('Updated narration')).toBeTruthy()
  expect(screen.getByText('Second local scene')).toBeTruthy()
  expect(screen.getByText(text(K.chapterAudio))).toBeTruthy()
})
it('cancels only exact native task ownership on chapter deletion and preserves sibling/other-agent/legacy tasks', () => {
  const { state, runId } = seed()
  const sibling = newOldChapter(
    oldProjects('manju', useDemoStore.getState().agentRuns)[0],
    2,
    'Chapter two'
  )
  const siblingId = required(saveOldRun('manju', sibling))
  const create = (params: Record<string, string>) =>
    startMediaTask({
      category: 'video',
      modelId: videoModel.id,
      prompt: 'local sample',
      materials: [],
      params,
    })
  const owned = create({ sourceAgent: 'manju', sourceRunId: runId })
  const siblingTask = create({ sourceAgent: 'manju', sourceRunId: siblingId })
  const foreign = create({ sourceAgent: 'manju-s2', sourceRunId: runId })
  const legacy = create({ sourceRunId: runId })
  deleteOldGroup(
    'manju',
    String(state.form.projectId),
    String(state.form.chapterId)
  )
  const store = useDemoStore.getState()
  expect(store.tasks.find((item) => item.id === owned)?.status).toBe(
    'cancelled'
  )
  for (const id of [siblingTask, foreign, legacy]) {
    expect(store.tasks.find((item) => item.id === id)?.status).not.toBe(
      'cancelled'
    )
  }
  expect(oldRuns('manju').map((item) => item.id)).toContain(siblingId)
  expect(oldRuns('manju').map((item) => item.id)).not.toContain(runId)
  act(() => selectOldRun('manju', siblingId))
  expect(useDemoStore.getState().activeAgentRunId).toBe(siblingId)
  useDemoStore.setState({ activeAgentId: 'manju-jieshuo' })
  deleteOldGroup('manju', String(state.form.projectId))
  expect(oldRuns('manju').map((item) => item.id)).toContain(siblingId)
})
it('creates a project and chapter through the real dialogs and keeps read actions available while pending', () => {
  useDemoStore.setState({
    activeAgentId: 'manju',
    activeAgentRunId: null,
    agentRuns: [],
    tasks: [],
    assets: [],
    language: 'en',
  })
  render(<Harness />)
  fireEvent.click(screen.getByRole('button', { name: text(K.newProject) }))
  const projectDialog = screen.getByRole('dialog')
  expect(projectDialog.classList.contains('source-agent-host')).toBe(false)
  fireEvent.click(
    within(projectDialog).getByRole('button', { name: text(K.save) })
  )
  expect(within(projectDialog).getByRole('alert')).toBeTruthy()
  fireEvent.change(
    within(projectDialog).getByRole('textbox', { name: /Project name/i }),
    { target: { value: 'Created in UI' } }
  )
  fireEvent.click(
    within(projectDialog).getByRole('button', { name: text(K.localStyle) })
  )
  fireEvent.click(
    within(projectDialog).getByRole('button', { name: videoModel.name })
  )
  fireEvent.click(
    within(projectDialog).getByRole('button', { name: text(K.save) })
  )
  expect(
    oldProjects('manju', useDemoStore.getState().agentRuns)[0].snapshot.form
      .project
  ).toBe('Created in UI')
  fireEvent.click(screen.getByRole('button', { name: text(K.newChapter) }))
  const chapterDialog = screen.getByRole('dialog')
  fireEvent.change(
    within(chapterDialog).getByRole('textbox', { name: /Chapter title/ }),
    { target: { value: 'UI chapter' } }
  )
  fireEvent.click(
    within(chapterDialog).getByRole('button', { name: text(K.save) })
  )
  const run = required(
    useDemoStore
      .getState()
      .agentRuns.find(
        (item) => item.id === useDemoStore.getState().activeAgentRunId
      )
  )
  expect(run.independent?.form.title).toBe('UI chapter')
  act(() =>
    useDemoStore.getState().updateAgentRun(run.id, { status: 'pending' })
  )
  expect(screen.getByRole('button', { name: text(K.history) })).toBeEnabled()
  expect(screen.getByRole('button', { name: text(K.help) })).toBeEnabled()
  expect(screen.getByRole('button', { name: text(K.newProject) })).toBeEnabled()
  expect(screen.getByRole('button', { name: text(K.newTask) })).toBeEnabled()
  expect(screen.getByRole('button', { name: text(K.addShot) })).toBeDisabled()
})
