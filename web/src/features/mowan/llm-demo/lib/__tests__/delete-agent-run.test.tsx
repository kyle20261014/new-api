import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { ProjectDirectory } from '../../components/source-independent/project-directory'
import { independentInitial } from '../../data/source-independent-state'
import { translate } from '../../i18n/messages'
import { useDemoStore, type AgentRun } from '../../store'
import {
  deleteAgentRunWithTasks,
  startMediaTask,
  abortAllTimers,
} from '../task-engine'

const initial = useDemoStore.getState()
function makeRun(
  id: string,
  agentId = 'manju-s2',
  projectId = 'project',
  chapterId = 'chapter'
): AgentRun {
  const independent = independentInitial(agentId)
  independent.form = {
    ...independent.form,
    projectId,
    project: projectId === 'project' ? 'Owned project' : 'Other project',
    chapterId,
    chapter: 1,
    title: 'Owned chapter',
  }
  return {
    id,
    agentId,
    input: 'local',
    stage: 0,
    status: 'pending',
    automatic: false,
    createdAt: Date.now(),
    pages: 1,
    independent,
  }
}
function start(sourceRunId?: string, sourceAgent?: string) {
  return startMediaTask({
    category: 'image',
    modelId: 'image-001',
    prompt: 'local owner deletion',
    materials: [],
    params: {
      count: '1',
      ...(sourceRunId ? { sourceRunId } : {}),
      ...(sourceAgent ? { sourceAgent } : {}),
    },
  })
}
function getTask(id: string) {
  const result = useDemoStore.getState().tasks.find((t) => t.id === id)
  if (!result) throw new Error(`Missing task ${id}`)
  return result
}
function ledger(id: string) {
  return useDemoStore.getState().ledger.filter((item) => item.taskId === id)
}
beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  useDemoStore.setState({
    ...initial,
    tasks: [],
    ledger: [],
    agentRuns: [],
    assets: [
      {
        id: 'original',
        name: 'original',
        kind: 'image',
        mime: 'image/png',
        size: 1,
        source: 'upload',
        createdAt: Date.now(),
      },
    ],
    activeAgentId: 'manju-s2',
    activeAgentRunId: null,
    epoch: initial.epoch + 1,
    flags: {
      ...initial.flags,
      slowNetwork: false,
      quotaNextTask: false,
      failNextTask: false,
    },
  })
})
afterEach(() => {
  cleanup()
  abortAllTimers()
  vi.clearAllTimers()
  vi.useRealTimers()
  localStorage.clear()
  useDemoStore.setState(initial)
})
it.each(['queued', 'running'] as const)(
  'public boundary deletes %s owned work without late artifacts, charge or duplicate refund',
  async (phase) => {
    const run = makeRun('owner')
    useDemoStore.getState().addAgentRun(run)
    const id = start(run.id, run.agentId)
    if (phase === 'running') await vi.advanceTimersByTimeAsync(420)
    expect(getTask(id).status).toBe(phase)
    deleteAgentRunWithTasks(run.id)
    expect(getTask(id).status).toBe('cancelled')
    expect(getTask(id).attempts[0]?.status).toBe('cancelled')
    expect(ledger(id).map((item) => item.status)).toEqual(['refunded'])
    const settled = structuredClone(ledger(id))
    deleteAgentRunWithTasks(run.id)
    await vi.runAllTimersAsync()
    expect(getTask(id).artifacts).toBeUndefined()
    expect(getTask(id).status).toBe('cancelled')
    expect(ledger(id)).toEqual(settled)
    expect(useDemoStore.getState().agentRuns).toEqual([])
    expect(useDemoStore.getState().assets.map((item) => item.id)).toEqual([
      'original',
    ])
    await useDemoStore.persist.rehydrate()
    expect(useDemoStore.getState().agentRuns).toEqual([])
    expect(getTask(id).status).toBe('cancelled')
    expect(ledger(id)).toEqual(settled)
  }
)
it('protects missing, foreign, legacy, standalone and already successful tasks/assets', async () => {
  const run = makeRun('owner')
  useDemoStore.getState().addAgentRun(run)
  const complete = start(run.id, run.agentId)
  await vi.runAllTimersAsync()
  const asset = structuredClone(getTask(complete).artifacts)
  const own = start(run.id, run.agentId),
    wrongAgent = start(run.id, 'foreign'),
    wrongRun = start('foreign', run.agentId),
    legacy = start(run.id),
    standalone = start(),
    missing = start('missing', run.agentId)
  if (!run.independent) throw new Error('Missing snapshot')
  useDemoStore.getState().updateAgentRun(run.id, {
    independent: {
      ...run.independent,
      form: {
        ...run.independent.form,
        mediaTaskIds: JSON.stringify([
          wrongAgent,
          wrongRun,
          legacy,
          standalone,
        ]),
      },
    },
  })
  const before = JSON.stringify({
    tasks: useDemoStore.getState().tasks,
    ledger: useDemoStore.getState().ledger,
    assets: useDemoStore.getState().assets,
  })
  deleteAgentRunWithTasks('missing')
  expect(
    JSON.stringify({
      tasks: useDemoStore.getState().tasks,
      ledger: useDemoStore.getState().ledger,
      assets: useDemoStore.getState().assets,
    })
  ).toBe(before)
  deleteAgentRunWithTasks(run.id)
  await vi.runAllTimersAsync()
  expect(getTask(own).status).toBe('cancelled')
  expect(ledger(own).map((item) => item.status)).toEqual(['refunded'])
  for (const id of [
    wrongAgent,
    wrongRun,
    legacy,
    standalone,
    missing,
    complete,
  ]) {
    expect(getTask(id).status).toBe('succeeded')
    expect(ledger(id).map((item) => item.status)).toEqual(['charged'])
    expect(getTask(id).artifacts).toHaveLength(1)
  }
  expect(getTask(complete).artifacts).toEqual(asset)
  expect(useDemoStore.getState().assets).toHaveLength(7)
})
it('does not treat empty owner strings as trusted identity', async () => {
  const run = makeRun('owner', '')
  useDemoStore.getState().addAgentRun(run)
  const id = start(run.id)
  useDemoStore.getState().updateTask(id, {
    params: { sourceRunId: run.id, sourceAgent: '', count: '1' },
  })
  deleteAgentRunWithTasks(run.id)
  await vi.runAllTimersAsync()
  expect(getTask(id).status).toBe('succeeded')
  expect(ledger(id).map((item) => item.status)).toEqual(['charged'])
})
it.each(['chapter', 'project'] as const)(
  'mounted ProjectDirectory %s deletion uses actual public boundary',
  async (kind) => {
    const own = makeRun('owner'),
      history = makeRun('history'),
      other = makeRun('other', 'manju-s2', 'other-project', 'other-chapter'),
      foreign = makeRun('foreign', 'manju', 'project', 'chapter')
    for (const run of [foreign, other, history, own]) {
      useDemoStore.getState().addAgentRun(run)
    }
    const ownedTask = start(own.id, own.agentId),
      historyTask = start(history.id, history.agentId),
      foreignTask = start(foreign.id, foreign.agentId),
      otherTask = start(other.id, other.agentId)
    const state = own.independent
    if (!state) throw new Error('Missing independent snapshot')
    render(
      <ProjectDirectory
        id='manju-s2'
        state={state}
        patch={() => {}}
        field={() => {}}
        materials={[]}
        onRequestGenerate={() => {}}
      />
    )
    const label = (key: Parameters<typeof translate>[0]) =>
      translate(key, 'zhCN')
    const ownCard = screen
      .getByRole('button', { name: 'Owned project' })
      .closest('section')
    if (!ownCard) throw new Error('Missing owner project card')
    if (kind === 'chapter') {
      fireEvent.click(
        within(ownCard).getByRole('button', { name: 'Owned project' })
      )
      const row = ownCard.querySelector('[data-chapter-id="chapter"]')
      if (!row) throw new Error('Missing actual chapter row')
      fireEvent.click(
        within(row as HTMLElement).getByRole('button', {
          name: label('ind.delete'),
        })
      )
    } else {
      fireEvent.click(
        within(ownCard).getByRole('button', { name: label('ind.delete') })
      )
    }
    const dialog = screen.getByRole('dialog')
    fireEvent.click(
      within(dialog).getByRole('button', { name: label('ind.delete') })
    )
    expect(
      useDemoStore
        .getState()
        .agentRuns.map((item) => item.id)
        .sort()
    ).toEqual(['foreign', 'other'])
    expect(getTask(ownedTask).status).toBe('cancelled')
    expect(getTask(historyTask).status).toBe('cancelled')
    await act(async () => {
      await vi.runAllTimersAsync()
    })
    for (const id of [ownedTask, historyTask]) {
      expect(getTask(id).artifacts).toBeUndefined()
      expect(ledger(id).map((item) => item.status)).toEqual(['refunded'])
    }
    for (const id of [foreignTask, otherTask]) {
      expect(getTask(id).status).toBe('succeeded')
    }
    expect(useDemoStore.getState().assets).toHaveLength(3)
  }
)
