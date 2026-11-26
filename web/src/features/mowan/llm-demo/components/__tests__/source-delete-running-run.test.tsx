import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { independentInitial } from '../../data/source-independent-state'
import { translate } from '../../i18n/messages'
import { abortAllTimers, startMediaTask } from '../../lib/task-engine'
import { useDemoStore } from '../../store'
import { SourceIndependentWorkspace } from '../source-independent/SourceIndependentWorkspace'

const initial = useDemoStore.getState()
afterEach(() => {
  cleanup()
  abortAllTimers()
  vi.useRealTimers()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})

it('deletes actual pending Main history through cancellation without a late asset or charge', async () => {
  vi.useFakeTimers()
  localStorage.clear()
  useDemoStore.setState({
    ...initial,
    language: 'en',
    activeAgentId: 'duomoxing',
    activeAgentRunId: null,
    tasks: [],
    ledger: [],
    assets: [],
    agentRuns: [],
  })
  const independent = independentInitial('duomoxing')
  useDemoStore.getState().addAgentRun({
    id: 'pending-owner',
    agentId: 'duomoxing',
    input: 'Pending owner',
    stage: 0,
    status: 'pending',
    automatic: false,
    createdAt: 1,
    pages: 0,
    independent,
  })
  useDemoStore.setState({ activeAgentRunId: 'pending-owner' })
  const taskId = startMediaTask({
    category: 'image',
    modelId: 'image-001',
    prompt: 'Owned pending fixture',
    materials: [],
    params: {
      sourceAgent: 'duomoxing',
      sourceRunId: 'pending-owner',
      count: '1',
    },
  })
  render(
    <SourceIndependentWorkspace
      agentId='duomoxing'
      onOpenAssets={() => undefined}
    />
  )
  fireEvent.click(
    screen.getByRole('button', { name: translate('ind.history', 'en') })
  )
  const dialog = screen.getByRole('dialog', {
    name: translate('ind.history', 'en'),
  })
  fireEvent.click(
    within(dialog).getByRole('button', { name: translate('ind.delete', 'en') })
  )
  expect(useDemoStore.getState().agentRuns).toHaveLength(0)
  expect(
    useDemoStore.getState().tasks.find((task) => task.id === taskId)?.status
  ).toBe('cancelled')
  await vi.runAllTimersAsync()
  expect(
    useDemoStore.getState().tasks.find((task) => task.id === taskId)?.artifacts
  ).toBeUndefined()
  expect(useDemoStore.getState().assets).toHaveLength(0)
  expect(
    useDemoStore
      .getState()
      .ledger.filter((entry) => entry.taskId === taskId)
      .map((entry) => entry.status)
  ).toEqual(['refunded'])
})
