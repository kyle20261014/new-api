import '@testing-library/jest-dom/vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import {
  independentInitial,
  isSourceIndependentSnapshot,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import { useDemoStore } from '../../../store'
import {
  reorderStoryShot,
  splitStoryShot,
  storySubtitleFile,
} from '../source-story-model'
import { StoryWorkspace } from '../story-workspace'

const initial = useDemoStore.getState()
const request = vi.fn(),
  upload = vi.fn(),
  assets = vi.fn()
function Harness() {
  const run = useDemoStore((state) => state.agentRuns[0])
  const epoch = useDemoStore((state) => state.epoch)
  const state = run?.independent
  if (!state) return null
  const patch = (value: Partial<SourceIndependentSnapshot>) => {
    const live = useDemoStore.getState().agentRuns[0]
    if (live?.independent) {
      useDemoStore.getState().updateAgentRun(live.id, {
        independent: { ...live.independent, ...value },
      })
    }
  }
  return (
    <StoryWorkspace
      id='gushizhuanshipin'
      state={state}
      materials={state.materials}
      patch={patch}
      field={(key, value) => patch({ form: { ...state.form, [key]: value } })}
      onRequestGenerate={request}
      onOpenUpload={upload}
      onOpenAssets={assets}
      runStatus={run.status}
      ownerKey={JSON.stringify([run.agentId, run.id, epoch])}
    />
  )
}
const snapshot = () => useDemoStore.getState().agentRuns[0].independent
function start(pending = false) {
  const state = independentInitial('gushizhuanshipin')
  state.form = {
    ...state.form,
    storyStarted: true,
    prompt: 'One\nTwo',
    selectedShot: 'shot-one',
  }
  state.nodes = [
    {
      id: 'shot-one',
      stage: 'story-shot',
      kind: 'image',
      text: 'First 😀 shot',
      x: 0,
      y: 0,
      params: { visual: 'First image', scene: '1' },
    },
    {
      id: 'shot-two',
      stage: 'story-shot',
      kind: 'image',
      text: 'Second shot',
      x: 0,
      y: 0,
      params: { visual: 'Second image', scene: '2' },
    },
    {
      id: 'character',
      stage: 'story-character',
      kind: 'image',
      text: 'Hero',
      x: 0,
      y: 0,
      params: { visual: 'Blue coat' },
    },
  ]
  state.materials = [
    {
      id: 'image',
      assetId: 'canonical-image',
      name: 'Local picture',
      kind: 'image',
      url: '/fixtures/image.png',
      mime: 'image/png',
      size: 10,
    },
  ]
  useDemoStore.setState({
    language: 'en',
    activeAgentId: 'gushizhuanshipin',
    activeAgentRunId: 'story-run',
    agentRuns: [
      {
        id: 'story-run',
        agentId: 'gushizhuanshipin',
        input: '',
        stage: 0,
        status: pending ? 'pending' : 'complete',
        automatic: false,
        createdAt: 1,
        pages: 1,
        independent: state,
      },
    ],
  })
  return render(<Harness />)
}
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(
    () => undefined
  )
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
it('four Source steps stay browseable while pending and do not persist a data edit', () => {
  start(true)
  const before = JSON.stringify(snapshot())
  const navigation = screen.getByRole('navigation')
  for (const button of within(navigation).getAllByRole('button')) {
    expect(button).toBeEnabled()
    fireEvent.click(button)
  }
  expect(screen.getByText('Preview selected shot')).toBeTruthy()
  expect(JSON.stringify(snapshot())).toBe(before)
})
it('script modal splits only after explicit local confirmation and keeps valid persisted state', async () => {
  start()
  fireEvent.click(screen.getByRole('button', { name: 'Edit script' }))
  const modal = await screen.findByRole('dialog')
  fireEvent.change(
    within(modal).getByRole('textbox', { name: 'Edit script' }),
    { target: { value: 'Alpha\nBeta' } }
  )
  fireEvent.click(within(modal).getByRole('button', { name: 'Split locally' }))
  expect(
    snapshot()
      ?.nodes.filter((node) => node.stage === 'story-shot')
      .map((node) => node.text)
  ).toEqual(['Alpha', 'Beta'])
  const encoded = JSON.stringify(snapshot())
  expect(isSourceIndependentSnapshot(JSON.parse(encoded))).toBe(true)
})
it('delete requires modal confirmation and Escape leaves nodes unchanged', async () => {
  start()
  fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0])
  const modal = await screen.findByRole('dialog')
  expect(
    within(modal).getByText('Remove this item and its linked local outputs?')
  ).toBeTruthy()
  fireEvent.keyDown(modal, { key: 'Escape', code: 'Escape' })
  expect(snapshot()?.nodes).toHaveLength(3)
})
it('character library chooses canonical material ID explicitly without creating a new asset store', async () => {
  start()
  fireEvent.click(
    within(screen.getByRole('navigation')).getAllByRole('button')[1]
  )
  fireEvent.click(screen.getByRole('button', { name: 'Look library' }))
  const modal = await screen.findByRole('dialog')
  fireEvent.click(within(modal).getByRole('button', { name: 'Local picture' }))
  fireEvent.click(
    within(modal).getByRole('button', { name: 'Use selected asset' })
  )
  expect(
    snapshot()?.nodes.find((node) => node.id === 'character')?.params?.assetId
  ).toBe('canonical-image')
})
it('late script read is discarded when owner epoch changes', async () => {
  start()
  fireEvent.click(screen.getByRole('button', { name: 'Edit script' }))
  await screen.findByRole('dialog')
  let resolve: (value: string) => void = () => undefined
  const file = new File(['ignored'], 'script.txt', { type: 'text/plain' })
  Object.defineProperty(file, 'text', {
    value: () =>
      new Promise<string>((done) => {
        resolve = done
      }),
  })
  const input = document.querySelector<HTMLInputElement>('input[type=file]')
  if (!input) throw new Error('Missing script import')
  fireEvent.change(input, { target: { files: [file] } })
  act(() => useDemoStore.getState().bumpEpoch())
  await act(async () => resolve('Late wrong script'))
  expect(snapshot()?.form.prompt).toBe('One\nTwo')
  expect(screen.queryByText('Late wrong script')).toBeNull()
})
it('shot reordering and codepoint split preserve nonshot nodes and subtitle export has valid timings', () => {
  start()
  const nodes = snapshot()?.nodes
  if (!nodes) throw new Error('Missing nodes')
  const moved = reorderStoryShot(nodes, 'shot-two', -1)
  expect(moved.map((node) => node.id)).toEqual([
    'shot-two',
    'shot-one',
    'character',
  ])
  const split = splitStoryShot(nodes, 'shot-one', 'new-shot')
  expect(
    split
      .filter((node) => node.stage === 'story-shot')
      .slice(0, 2)
      .map((node) => node.text)
      .join('')
  ).toBe('First 😀 shot')
  expect(
    storySubtitleFile(nodes.filter((node) => node.stage === 'story-shot'))
  ).toContain('00:00:05,000 --> 00:00:10,000')
  expect(storySubtitleFile(nodes).split('\n')[0]).toBe('1')
})
it('new character validates its name and saves gender in the existing snapshot', async () => {
  start()
  fireEvent.click(
    within(screen.getByRole('navigation')).getAllByRole('button')[1]
  )
  fireEvent.click(screen.getByRole('button', { name: 'Add' }))
  const modal = await screen.findByRole('dialog')
  const save = within(modal).getByRole('button', { name: 'Save' })
  expect(save).toBeDisabled()
  const inputs = within(modal).getAllByRole('textbox')
  fireEvent.change(inputs[0], { target: { value: 'New hero' } })
  fireEvent.change(inputs[1], { target: { value: 'Green coat' } })
  fireEvent.click(within(modal).getByRole('button', { name: 'Female' }))
  fireEvent.click(save)
  expect(snapshot()?.nodes.at(-1)).toMatchObject({
    text: 'New hero',
    stage: 'story-character',
    params: { visual: 'Green coat', gender: '女' },
  })
  const encoded = JSON.stringify(snapshot())
  expect(isSourceIndependentSnapshot(JSON.parse(encoded))).toBe(true)
})
it('unsupported batch stays disabled while the modal explains the missing service', async () => {
  start()
  fireEvent.click(
    within(screen.getByRole('navigation')).getAllByRole('button')[2]
  )
  fireEvent.click(screen.getByRole('button', { name: 'Batch animate' }))
  const modal = await screen.findByRole('dialog')
  expect(
    within(modal).getByText(
      'Requires the Source service; unavailable in this local demo.'
    )
  ).toBeTruthy()
  expect(
    within(modal).getByRole('button', { name: 'Confirm local preview' })
  ).toBeDisabled()
  expect(request).toHaveBeenCalledTimes(0)
})
it('single animation clears stale batch IDs and delegates the existing typed callback once', async () => {
  start()
  const live = useDemoStore.getState().agentRuns[0]
  const independent = live.independent
  if (!independent) throw new Error('Missing story state')
  act(() =>
    useDemoStore.getState().updateAgentRun(live.id, {
      independent: {
        ...independent,
        form: { ...independent.form, storyBatchIds: '["shot-two"]' },
      },
    })
  )
  fireEvent.click(
    within(screen.getByRole('navigation')).getAllByRole('button')[2]
  )
  fireEvent.click(screen.getByRole('button', { name: 'Animate' }))
  const modal = await screen.findByRole('dialog')
  fireEvent.click(
    within(modal).getByRole('button', { name: 'Confirm local preview' })
  )
  expect(request).toHaveBeenCalledExactlyOnceWith('video')
  expect(snapshot()?.form).toMatchObject({
    activeStage: 'shot-one',
    storyBatchIds: '[]',
  })
})
it('compose options survive language changes and remount from persisted state', async () => {
  const mounted = start()
  fireEvent.click(
    within(screen.getByRole('navigation')).getAllByRole('button')[3]
  )
  fireEvent.click(screen.getByRole('button', { name: 'Render video' }))
  const modal = await screen.findByRole('dialog')
  fireEvent.click(within(modal).getByRole('button', { name: '16:9' }))
  fireEvent.click(within(modal).getByRole('button', { name: '720P' }))
  const saved = JSON.stringify(snapshot())
  act(() => useDemoStore.setState({ language: 'zhTW' }))
  expect(screen.getByRole('dialog')).toBeTruthy()
  mounted.unmount()
  const live = useDemoStore.getState().agentRuns[0]
  act(() =>
    useDemoStore
      .getState()
      .updateAgentRun(live.id, { independent: JSON.parse(saved) })
  )
  render(<Harness />)
  expect(snapshot()?.form).toMatchObject({
    storyRatio: '16:9',
    storyResolution: '720P',
  })
})
