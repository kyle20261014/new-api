import {
  cleanup,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { translate } from '../../i18n/messages'
import { useDemoStore } from '../../store'
import { SourceReportHistory } from '../SourceReportHistory'

const initial = useDemoStore.getState()
const label = (
  key: 'gengDuo' | 'chongMingMing' | 'zhiDing' | 'shanChu' | 'shanChuBiaoTi'
) => translate(`agent.baoGaoYanDu.ceLan.${key}`, 'en')

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})

function prepare() {
  localStorage.clear()
  useDemoStore.setState({
    language: 'en',
    agentRuns: [
      {
        id: 'target',
        agentId: 'baogaoyandu',
        input: 'Review target',
        stage: 0,
        status: 'complete',
        automatic: false,
        createdAt: Date.now(),
        pages: 0,
      },
      {
        id: 'selected',
        agentId: 'baogaoyandu',
        input: 'Already selected',
        stage: 0,
        status: 'complete',
        automatic: false,
        createdAt: Date.now(),
        pages: 0,
      },
    ],
    activeAgentRunId: 'selected',
  })
  const selected = vi.fn()
  function Host() {
    const runs = useDemoStore((state) => state.agentRuns)
    return (
      <SourceReportHistory
        runs={runs}
        selectedId='selected'
        onSelect={selected}
        onCreate={vi.fn()}
        onClose={vi.fn()}
        closed={false}
      />
    )
  }
  render(<Host />)
  const row = screen
    .getByText('Review target')
    .closest<HTMLElement>('[role="listitem"]')
  if (!row) throw new Error('Expected actual report project row')
  return { selected, row, user: userEvent.setup() }
}

it('selects a report project when its row is clicked', async () => {
  const { user, row, selected } = prepare()
  await user.click(row)
  expect(selected).toHaveBeenCalledExactlyOnceWith('target')
})

it.each([
  ['rename', 'chongMingMing'],
  ['pin', 'zhiDing'],
  ['delete', 'shanChu'],
] as const)(
  '%s in the portalled menu does not select the project',
  async (action, key) => {
    const { user, row, selected } = prepare()
    await user.click(
      within(row).getByRole('button', { name: label('gengDuo') })
    )
    const item = await screen.findByRole('menuitem', { name: label(key) })
    expect(row.contains(item)).toBe(false)
    expect(document.body.contains(item)).toBe(true)
    expect(selected).not.toHaveBeenCalled()
    await user.click(item)
    if (action === 'rename') {
      await screen.findByRole('textbox', { name: label('chongMingMing') })
    }
    if (action === 'pin') {
      await waitFor(() =>
        expect(
          useDemoStore.getState().agentRuns.find((run) => run.id === 'target')
            ?.reportMeta?.pinned
        ).toBe(true)
      )
    }
    if (action === 'delete') {
      await screen.findByRole('dialog', { name: label('shanChuBiaoTi') })
    }
    expect(selected).not.toHaveBeenCalled()
  }
)
