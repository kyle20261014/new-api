import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { DemoApp } from '../../DemoApp'
import { translate } from '../../i18n/messages'
import { useDemoStore, type AgentRun } from '../../store'

const initial = useDemoStore.getState()
const run: AgentRun = {
  id: 'actual-report',
  agentId: 'baogaoyandu',
  input: 'Actual parent research goal',
  stage: 0,
  status: 'pending',
  automatic: false,
  createdAt: 1,
  pages: 0,
  materialIds: ['report-document'],
  settings: {
    modelId: 'chat-002',
    outputLanguage: 'English',
    layout: '',
    questions: 'An original question',
    metrics: '',
    form: { sentinel: 'keep' },
  },
}
beforeEach(() => {
  localStorage.clear()
  useDemoStore.setState({
    ...initial,
    workspaceView: 'agents',
    language: 'en',
    activeAgentId: 'baogaoyandu',
    activeAgentRunId: run.id,
    agentRuns: [structuredClone(run)],
    assets: [
      {
        id: 'report-document',
        name: 'actual.txt',
        mime: 'text/plain',
        kind: 'text',
        size: 12,
        createdAt: 1,
        source: 'upload',
        text: 'Actual local input.',
      },
    ],
  })
})
afterEach(() => {
  cleanup()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
it('uses the actual Source report runtime and retains planning settings through its original five-stage parent', async () => {
  const view = render(<DemoApp />)
  expect(view.container.querySelector('.gzt[data-v-69dc1265]')).toBeTruthy()
  expect(
    view.container.querySelector('.source-agent-run .task-grid')
  ).toBeNull()
  fireEvent.click(
    screen.getByRole('button', { name: translate('agents.continue', 'en') })
  )
  expect(useDemoStore.getState().agentRuns[0].stage).toBe(1)
  fireEvent.click(screen.getByRole('button', { name: /Add section/ }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Report outline 1' }), {
    target: { value: 'Owned section' },
  })
  fireEvent.change(
    screen.getByRole('textbox', { name: 'Research questions 1' }),
    { target: { value: 'Updated actual question' } }
  )
  expect(useDemoStore.getState().agentRuns[0].settings?.questions).toBe(
    'Updated actual question'
  )
  const form = useDemoStore.getState().agentRuns[0].settings?.form
  expect(form?.sentinel).toBe('keep')
  expect(String(form?.reportOutline)).toContain('Owned section')
  fireEvent.click(
    screen.getByRole('button', { name: 'Confirm plan and start extraction' })
  )
  for (let index = 2; index < 5; index++) {
    expect(useDemoStore.getState().agentRuns[0].stage).toBe(index)
    fireEvent.click(
      screen.getByRole('button', { name: translate('agents.continue', 'en') })
    )
  }
  expect(useDemoStore.getState().agentRuns[0]).toMatchObject({
    id: run.id,
    status: 'complete',
    stage: 5,
    settings: { form: { sentinel: 'keep' } },
  })
  expect(view.container.querySelector('.source-report-results')).toBeTruthy()
  expect(view.container.querySelectorAll('.yjcj-canvas')).toHaveLength(1)
  view.unmount()
  await useDemoStore.persist.rehydrate()
  render(<DemoApp />)
  expect(useDemoStore.getState().activeAgentRunId).toBe(run.id)
  expect(
    screen.getByRole('textbox', { name: 'Follow-up questions' })
  ).toBeTruthy()
})
