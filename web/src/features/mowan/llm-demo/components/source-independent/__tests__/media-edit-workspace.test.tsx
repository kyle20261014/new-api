import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import {
  independentInitial,
  isSourceIndependentSnapshot,
  validRegion,
  type SourceIndependentAgentId,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import { mediaEditText } from '../../../i18n/source-media-edit-messages'
import { useDemoStore } from '../../../store'
import { MediaEditWorkspace } from '../media-edit-workspace'

const initial = useDemoStore.getState()
const request = vi.fn(),
  upload = vi.fn(),
  assets = vi.fn()
const text = (key: string) => mediaEditText(key, 'en')
function Harness() {
  const run = useDemoStore((store) => store.agentRuns[0])
  const snapshot = run.independent
  if (!snapshot || !isSourceIndependentSnapshot(snapshot)) return null
  const patch = (value: Partial<SourceIndependentSnapshot>) => {
    const live = useDemoStore.getState().agentRuns[0]
    if (live.independent) {
      useDemoStore.getState().updateAgentRun(live.id, {
        independent: { ...live.independent, ...value },
      })
    }
  }
  return (
    <MediaEditWorkspace
      id={run.agentId as SourceIndependentAgentId}
      state={snapshot}
      materials={snapshot.materials}
      patch={patch}
      field={(key, value) =>
        patch({ form: { ...snapshot.form, [key]: value } })
      }
      onRequestGenerate={request}
      onUpload={upload}
      onOpenAssets={assets}
      readOnly={run.status === 'pending'}
    />
  )
}
const state = () => {
  const value = useDemoStore.getState().agentRuns[0].independent
  if (!value) throw new Error('Missing test editor snapshot')
  return value
}
function start(id: SourceIndependentAgentId, pending = false, empty = false) {
  const snapshot = independentInitial(id)
  snapshot.materials = empty
    ? []
    : [
        {
          id: 'original',
          name: id === 'imageedit' ? 'original.png' : 'original.webm',
          kind: id === 'imageedit' ? 'image' : 'video',
          url: '/fixtures/original',
          mime: id === 'imageedit' ? 'image/png' : 'video/webm',
          size: 100,
          duration: id === 'videoerase' ? 12 : undefined,
        },
      ]
  useDemoStore.setState({
    language: 'en',
    activeAgentId: id,
    activeAgentRunId: 'editing',
    agentRuns: [
      {
        id: 'editing',
        agentId: id,
        input: '',
        stage: 0,
        status: pending ? 'pending' : 'complete',
        automatic: false,
        createdAt: 1,
        pages: 1,
        independent: snapshot,
      },
    ],
  })
  return render(<Harness />)
}
beforeEach(() => {
  vi.stubGlobal(
    'PointerEvent',
    class extends MouseEvent {
      pointerId: number
      constructor(type: string, props: PointerEventInit = {}) {
        super(type, props)
        this.pointerId = props.pointerId ?? 1
      }
    }
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width: 100,
      height: 100,
      right: 100,
      bottom: 100,
      toJSON: () => ({}),
    })
  )
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(
    () => undefined
  )
  if (!HTMLElement.prototype.setPointerCapture) {
    Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', {
      configurable: true,
      value: () => undefined,
    })
  }
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})

it('empty image delegates upload and assets to the parent and never offers a fake smart selection', () => {
  start('imageedit', false, true)
  fireEvent.click(screen.getAllByRole('button', { name: text('upload') })[0])
  fireEvent.click(screen.getByRole('button', { name: text('assets') }))
  expect(upload).toHaveBeenCalledOnce()
  expect(assets).toHaveBeenCalledOnce()
  expect(
    screen.getByRole('button', { name: text('tool.subject') })
  ).toBeDisabled()
  expect(screen.getByRole('button', { name: text('generate') })).toBeDisabled()
})

it('reverse drag is normalized to the visible image and undo restores the previous valid selection', () => {
  start('imageedit')
  const canvas = screen.getByRole('region', { name: text('selectionSurface') })
  fireEvent.pointerDown(canvas, {
    button: 0,
    pointerId: 1,
    clientX: 90,
    clientY: 80,
  })
  fireEvent.pointerMove(canvas, { pointerId: 1, clientX: -5, clientY: 20 })
  fireEvent.pointerUp(canvas, { pointerId: 1, clientX: -5, clientY: 20 })
  expect(state().regions[0]).toMatchObject({ x: 0, y: 0.2, width: 0.9 })
  expect(state().regions[0].height).toBeCloseTo(0.6)
  const persisted = JSON.stringify(state())
  expect(isSourceIndependentSnapshot(JSON.parse(persisted))).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: text('undo') }))
  expect(state().regions).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: text('redo') }))
  expect(state().regions).toHaveLength(1)
})

it('lasso points use normalized coordinates and cancellation never submits a partial gesture', () => {
  start('imageedit')
  fireEvent.click(screen.getByRole('button', { name: text('tool.lasso') }))
  const canvas = screen.getByRole('region', { name: text('selectionSurface') })
  fireEvent.pointerDown(canvas, {
    button: 0,
    pointerId: 1,
    clientX: 10,
    clientY: 10,
  })
  fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 80, clientY: 15 })
  fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 40, clientY: 90 })
  fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 10, clientY: 10 })
  expect(JSON.parse(String(state().form.maskPath))).toContainEqual({
    x: 0.4,
    y: 0.9,
  })
  const previous = JSON.stringify(state())
  fireEvent.pointerDown(canvas, {
    button: 0,
    pointerId: 2,
    clientX: 0,
    clientY: 0,
  })
  fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 100, clientY: 100 })
  fireEvent.pointerCancel(canvas, { pointerId: 2 })
  expect(JSON.stringify(state())).toBe(previous)
})

it('a completed local image can be applied, hidden, and deleted while retaining the base input', () => {
  start('imageedit')
  act(() =>
    useDemoStore.getState().updateAgentRun('editing', {
      independent: {
        ...state(),
        outputs: [
          {
            id: 'out',
            kind: 'image',
            url: '/fixtures/generated.png',
            assetId: 'saved',
            mime: 'image/png',
          },
        ],
      },
    })
  )
  fireEvent.click(screen.getByRole('button', { name: `${text('pick')} 1` }))
  fireEvent.click(screen.getByRole('button', { name: text('apply') }))
  expect(state().materials[0].assetId).toBe('saved')
  expect(state().nodes.map((node) => node.stage)).toEqual([
    'media-base',
    'media-layer',
  ])
  fireEvent.click(screen.getByRole('button', { name: text('hideLayer') }))
  expect(state().materials[0].url).toBe('/fixtures/original')
  fireEvent.click(screen.getByRole('button', { name: `${text('pick')} 1` }))
  fireEvent.click(screen.getByRole('button', { name: text('apply') }))
  expect(state().materials[0].assetId).toBe('saved')
  expect(
    state().nodes.filter((node) => node.stage === 'media-layer')
  ).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: text('deleteLayer') }))
  expect(
    state().nodes.filter((node) => node.stage === 'media-layer')
  ).toHaveLength(0)
  expect(isSourceIndependentSnapshot(state())).toBe(true)
})

it('pending images preserve data while zoom, candidate preview, download and help remain reachable', async () => {
  start('imageedit', true)
  act(() =>
    useDemoStore.getState().updateAgentRun('editing', {
      independent: {
        ...state(),
        outputs: [{ id: 'out', kind: 'image', url: '/fixtures/generated.png' }],
      },
    })
  )
  const prior = JSON.stringify(state())
  expect(screen.getByRole('button', { name: text('generate') })).toBeDisabled()
  expect(
    screen.getByRole('textbox', { name: text('instruction') })
  ).toBeDisabled()
  const surface = screen.getByRole('region', { name: text('selectionSurface') })
  fireEvent.pointerDown(surface, {
    button: 0,
    pointerId: 1,
    clientX: 5,
    clientY: 5,
  })
  fireEvent.pointerUp(surface, { pointerId: 1, clientX: 90, clientY: 90 })
  fireEvent.keyDown(surface, { key: 'Escape' })
  fireEvent.click(screen.getByRole('button', { name: text('zoomIn') }))
  expect(screen.getByText('125%')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: `${text('pick')} 1` }))
  expect(screen.getByRole('link', { name: text('download') })).toHaveAttribute(
    'href',
    '/fixtures/generated.png'
  )
  expect(screen.getByRole('button', { name: text('apply') })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: text('help') }))
  expect(
    await screen.findByRole('dialog', { name: text('help') })
  ).toBeVisible()
  expect(JSON.stringify(state())).toBe(prior)
})

it('video regions stop at ten and consent routes the existing typed generation callback', () => {
  start('videoerase')
  for (let i = 0; i < 10; i++) {
    fireEvent.click(screen.getByRole('button', { name: text('addRegion') }))
  }
  expect(state().regions).toHaveLength(10)
  expect(screen.getByRole('button', { name: text('addRegion') })).toBeDisabled()
  expect(state().regions.every((region) => validRegion(region, 12, true))).toBe(
    true
  )
  expect(
    screen.getByRole('button', { name: text('submitVideo') })
  ).toBeDisabled()
  fireEvent.click(screen.getByRole('checkbox', { name: text('consent') }))
  fireEvent.click(screen.getByRole('button', { name: text('submitVideo') }))
  expect(request).toHaveBeenCalledWith('video')
})

it('whole-video toggles and numeric edits preserve valid timed ranges and reject out-of-frame geometry', () => {
  start('videoerase')
  fireEvent.click(screen.getByRole('button', { name: text('addRegion') }))
  fireEvent.click(screen.getByRole('checkbox', { name: text('wholeVideo') }))
  expect(state().regions[0]).toMatchObject({ start: 0, end: 12 })
  fireEvent.change(
    screen.getByRole('spinbutton', { name: `${text('start')} 1` }),
    { target: { value: '2.3' } }
  )
  fireEvent.change(
    screen.getByRole('spinbutton', { name: `${text('end')} 1` }),
    { target: { value: '5.7' } }
  )
  expect(state().regions[0]).toMatchObject({ start: 2.3, end: 5.7 })
  const prior = state().regions[0].x
  fireEvent.change(
    screen.getByRole('spinbutton', { name: `${text('geometry.x')} 1` }),
    { target: { value: '95' } }
  )
  expect(state().regions[0].x).toBe(prior)
  fireEvent.click(screen.getByRole('checkbox', { name: text('wholeVideo') }))
  expect(state().regions[0]).toMatchObject({ start: 0, end: 0 })
})

it('video pointer selection, moving and cancellation preserve normalized bounds', () => {
  const view = start('videoerase')
  const surface = screen.getByRole('region', { name: text('selectionSurface') })
  fireEvent.pointerDown(surface, {
    button: 0,
    pointerId: 1,
    clientX: 80,
    clientY: 80,
  })
  fireEvent.pointerUp(surface, { pointerId: 1, clientX: 20, clientY: 20 })
  expect(state().regions[0]).toMatchObject({ x: 0.2, y: 0.2 })
  expect(state().regions[0].width).toBeCloseTo(0.6)
  const region = view.container.querySelector('.ve-area')
  if (!region) throw new Error('Missing selected video region')
  fireEvent.pointerDown(region, {
    button: 0,
    pointerId: 2,
    clientX: 30,
    clientY: 30,
  })
  fireEvent.pointerMove(surface, { pointerId: 2, clientX: 100, clientY: 100 })
  fireEvent.pointerUp(surface, { pointerId: 2, clientX: 100, clientY: 100 })
  expect(state().regions.every((value) => validRegion(value, 12, true))).toBe(
    true
  )
  expect(state().regions[0].x + state().regions[0].width).toBeCloseTo(1)
  const prior = JSON.stringify(state())
  fireEvent.pointerDown(surface, {
    button: 0,
    pointerId: 3,
    clientX: 10,
    clientY: 10,
  })
  fireEvent.pointerMove(surface, { pointerId: 3, clientX: 50, clientY: 50 })
  fireEvent.pointerCancel(surface, { pointerId: 3 })
  expect(JSON.stringify(state())).toBe(prior)
})

it('comparison follows result playback and pause while keeping the original muted', () => {
  const view = start('videoerase')
  act(() =>
    useDemoStore.getState().updateAgentRun('editing', {
      independent: {
        ...state(),
        outputs: [
          {
            id: 'fixed',
            kind: 'video',
            url: '/fixtures/fixed.webm',
            fixtureId: 'fixture',
          },
        ],
      },
    })
  )
  fireEvent.click(screen.getByRole('button', { name: text('compare') }))
  const [original, result] = [...view.container.querySelectorAll('video')]
  Object.defineProperty(original, 'duration', { configurable: true, value: 12 })
  Object.defineProperty(result, 'duration', { configurable: true, value: 8 })
  result.currentTime = 3
  fireEvent.loadedMetadata(result)
  fireEvent.play(result)
  expect(original.currentTime).toBe(3)
  expect(original.muted).toBe(true)
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce()
  fireEvent.pause(result)
  expect(HTMLMediaElement.prototype.pause).toHaveBeenCalledOnce()
})

it('keeps the actual MP4 artifact download extension in comparison', () => {
  start('videoerase')
  act(() =>
    useDemoStore.getState().updateAgentRun('editing', {
      independent: {
        ...state(),
        outputs: [
          {
            id: 'fixed',
            kind: 'video',
            mime: 'video/mp4',
            url: '/llm-demo/fixtures/video-landscape.mp4',
          },
        ],
      },
    })
  )
  fireEvent.click(screen.getByRole('button', { name: text('compare') }))
  expect(screen.getByRole('link', { name: text('download') })).toHaveAttribute(
    'download',
    'video-demo.mp4'
  )
})

it('exposes video modes as native pressed buttons without an incomplete radio pattern', () => {
  start('videoerase')
  const subtitle = screen.getByRole('button', {
    name: `${text('mode.subtitle')}${text('mode.subtitleDesc')}`,
  })
  fireEvent.click(subtitle)
  expect(subtitle).toHaveAttribute('aria-pressed', 'true')
  expect(state().form.mode).toBe('subtitle')
})

it('pending video keeps playback, seeking and fixed-sample comparison available but cannot mutate regions', async () => {
  start('videoerase', true)
  act(() =>
    useDemoStore.getState().updateAgentRun('editing', {
      independent: {
        ...state(),
        regions: [
          { x: 0.1, y: 0.1, width: 0.3, height: 0.3, start: 0, end: 0 },
        ],
        outputs: [
          {
            id: 'fixed',
            kind: 'video',
            url: '/fixtures/fixed.webm',
            fixtureId: 'fixture',
          },
        ],
      },
    })
  )
  const prior = JSON.stringify(state())
  expect(screen.getByRole('button', { name: text('addRegion') })).toBeDisabled()
  expect(
    screen.getByRole('checkbox', { name: text('consent') })
  ).toHaveAttribute('aria-disabled', 'true')
  fireEvent.click(screen.getByRole('checkbox', { name: text('consent') }))
  fireEvent.click(screen.getByRole('button', { name: text('play') }))
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce()
  const seek = await screen.findByRole('slider', { name: text('seek') })
  expect(seek.hasAttribute('disabled')).toBe(false)
  fireEvent.keyDown(seek, { key: 'ArrowRight' })
  fireEvent.click(screen.getByRole('button', { name: text('compare') }))
  expect(
    await screen.findByRole('slider', { name: text('comparisonSplit') })
  ).toBeInTheDocument()
  expect(screen.getByText(text('fixedSample'))).toBeInTheDocument()
  expect(screen.getByRole('link', { name: text('download') })).toHaveAttribute(
    'href',
    '/fixtures/fixed.webm'
  )
  expect(JSON.stringify(state())).toBe(prior)
})

it('changing the existing store language refreshes labels without losing the editor snapshot', () => {
  expect(mediaEditText('areaN', 'en', { n: 2 })).toBe('Area 2')
  expect(mediaEditText('areaN', 'zhTW', { n: 3 })).toBe('區域 3')
  start('imageedit')
  const prior = JSON.stringify(state())
  act(() => useDemoStore.setState({ language: 'zhTW' }))
  expect(
    screen.getByRole('tab', { name: mediaEditText('op.cutout', 'zhTW') })
  ).toHaveAttribute('aria-selected', 'false')
  expect(JSON.stringify(state())).toBe(prior)
})
