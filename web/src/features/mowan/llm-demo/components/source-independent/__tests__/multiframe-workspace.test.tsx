import '@testing-library/jest-dom/vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import {
  independentInitial,
  isSourceIndependentSnapshot,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import {
  MULTIFRAME_MESSAGE_KEYS,
  SOURCE_MULTIFRAME_MESSAGES,
} from '../../../i18n/source-multiframe-messages'
import { useDemoStore } from '../../../store'
import { MultiframeWorkspace } from '../multiframe-workspace'

const label = (key: keyof typeof MULTIFRAME_MESSAGE_KEYS) =>
  SOURCE_MULTIFRAME_MESSAGES[MULTIFRAME_MESSAGE_KEYS[key]][0]
const initial = useDemoStore.getState()
const generate = vi.fn(),
  upload = vi.fn(),
  history = vi.fn()
function Harness({ pending = false }: { pending?: boolean }) {
  const state = useDemoStore((s) => s.agentRuns[0].independent)
  const epoch = useDemoStore((s) => s.epoch)
  if (!state) return null
  const patch = (change: Partial<SourceIndependentSnapshot>) => {
    const run = useDemoStore.getState().agentRuns[0]
    if (run.independent) {
      useDemoStore.getState().updateAgentRun(run.id, {
        independent: { ...run.independent, ...change },
      })
    }
  }
  return (
    <MultiframeWorkspace
      id='zhineng-duozhen'
      state={state}
      patch={patch}
      field={(key, value) => patch({ form: { ...state.form, [key]: value } })}
      materials={state.materials}
      onRequestGenerate={generate}
      onOpenUpload={upload}
      onOpenHistory={history}
      ownerKey={JSON.stringify(['zhineng-duozhen', 'run', epoch])}
      runStatus={pending ? 'pending' : 'complete'}
    />
  )
}
const snapshot = () => useDemoStore.getState().agentRuns[0].independent
function setup(pending = false) {
  const state = independentInitial('zhineng-duozhen')
  state.form.duration = 60
  useDemoStore.setState({
    language: 'en',
    activeAgentId: 'zhineng-duozhen',
    activeAgentRunId: 'run',
    agentRuns: [
      {
        id: 'run',
        agentId: 'zhineng-duozhen',
        input: '',
        status: pending ? 'pending' : 'complete',
        stage: 0,
        automatic: false,
        createdAt: 1,
        pages: 1,
        independent: state,
      },
    ],
  })
  return render(<Harness pending={pending} />)
}
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
it('duration rejects noninteger and outside 10..180 without corrupting snapshot', async () => {
  setup()
  fireEvent.click(screen.getByRole('button', { name: 'Duration' }))
  const modal = await screen.findByRole('dialog')
  const input = within(modal).getByRole('spinbutton')
  fireEvent.change(input, { target: { value: '9' } })
  expect(within(modal).getByRole('button', { name: 'Save' })).toBeDisabled()
  fireEvent.change(input, { target: { value: '45' } })
  fireEvent.click(within(modal).getByRole('button', { name: 'Save' }))
  expect(snapshot()?.form.duration).toBe(45)
})
it('text-only initial input is valid and delegates existing callback without invented workflow nodes', () => {
  setup()
  fireEvent.change(screen.getByRole('textbox', { name: 'Describe the idea' }), {
    target: { value: 'A train crossing a bridge' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Create local task' }))
  expect(generate).toHaveBeenCalledExactlyOnceWith('video')
  expect(snapshot()?.nodes).toHaveLength(0)
})
it('pending permits help and history while preserving data and disabling edits', async () => {
  setup(true)
  const before = JSON.stringify(snapshot())
  expect(
    screen.getByRole('textbox', { name: 'Describe the idea' })
  ).toHaveAttribute('readonly')
  fireEvent.click(screen.getByRole('button', { name: 'History' }))
  expect(history).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Help' }))
  expect(await screen.findByRole('dialog')).toBeTruthy()
  expect(JSON.stringify(snapshot())).toBe(before)
})
it('persisted first and last frame use canonical assets and selected shot remains a real node', () => {
  setup()
  const run = useDemoStore.getState().agentRuns[0]
  const state = snapshot()
  if (!state) throw new Error('state')
  act(() =>
    useDemoStore.getState().updateAgentRun(run.id, {
      independent: {
        ...state,
        nodes: [
          {
            id: 'shot',
            stage: 'multiframe-shot',
            kind: 'image',
            text: 'Bridge',
            x: 0,
            y: 0,
            params: {
              visual: 'Foggy bridge',
              firstFrame: 'asset-one',
              lastFrame: 'asset-two',
              videoPrompt: 'Push in',
            },
          },
        ],
        materials: [
          {
            id: 'one',
            assetId: 'asset-one',
            name: 'First reference',
            url: '/one.png',
            kind: 'image',
            mime: 'image/png',
            size: 1,
          },
          {
            id: 'two',
            assetId: 'asset-two',
            name: 'Last reference',
            url: '/two.png',
            kind: 'image',
            mime: 'image/png',
            size: 1,
          },
        ],
      },
    })
  )
  fireEvent.click(screen.getByRole('button', { name: /6 / }))
  const region = screen.getByRole('region', { name: /prompt/i })
  expect(within(region).getByAltText('First reference')).toHaveAttribute(
    'src',
    '/one.png'
  )
  expect(within(region).getByAltText('Last reference')).toHaveAttribute(
    'src',
    '/two.png'
  )
  const encoded = JSON.stringify(snapshot())
  expect(isSourceIndependentSnapshot(JSON.parse(encoded))).toBe(true)
})

it('a local segment sends its actual node ID once and clears stale batch IDs', () => {
  setup()
  fireEvent.click(screen.getByRole('button', { name: label('addSegment') }))
  const region = screen.getByRole('region', { name: label('framePrompt') })
  const fields = within(region).getAllByRole('textbox')
  fireEvent.change(fields[0], { target: { value: 'A bridge' } })
  fireEvent.change(fields[1], { target: { value: 'Fog at dawn' } })
  fireEvent.click(
    within(region).getByRole('button', { name: 'Create local preview' })
  )
  expect(generate).toHaveBeenCalledExactlyOnceWith('image')
  expect(snapshot()?.form.activeStage).toBe(snapshot()?.nodes[0].id)
  expect(snapshot()?.form.multiframeBatchIds).toBe('[]')
})
it('unsupported batch remains disabled even after selecting a valid segment', () => {
  setup()
  fireEvent.click(screen.getByRole('button', { name: label('addSegment') }))
  fireEvent.click(screen.getByRole('button', { name: /7 / }))
  const group = screen.getByRole('group', { name: label('segments') })
  fireEvent.click(within(group).getByRole('button', { name: '1' }))
  expect(
    within(group).getByRole('button', { name: 'Create local preview' })
  ).toBeDisabled()
  expect(generate).toHaveBeenCalledTimes(0)
})
it('an open frame picker cannot assign after the actual store owner changes', async () => {
  setup()
  fireEvent.click(screen.getByRole('button', { name: label('addSegment') }))
  fireEvent.click(screen.getAllByRole('button', { name: label('assign') })[0])
  await screen.findByRole('dialog')
  const before = JSON.stringify(snapshot())
  act(() => useDemoStore.setState({ activeAgentRunId: 'different-run' }))
  fireEvent.click(screen.getByRole('button', { name: label('upload') }))
  expect(upload).toHaveBeenCalledTimes(0)
  expect(JSON.stringify(snapshot())).toBe(before)
})
it('changing language retains edited notes and a JSON round trip remains valid', () => {
  setup()
  fireEvent.change(screen.getByRole('textbox', { name: label('describe') }), {
    target: { value: 'A bridge' },
  })
  const encoded = JSON.stringify(snapshot())
  act(() => useDemoStore.setState({ language: 'zhTW' }))
  expect(screen.getByRole('textbox', { name: '描述創意' })).toHaveValue(
    'A bridge'
  )
  expect(isSourceIndependentSnapshot(JSON.parse(encoded))).toBe(true)
})
