import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { validateIndependentFile } from '../../components/source-independent/local-results'
import { SourceIndependentWorkspace } from '../../components/source-independent/SourceIndependentWorkspace'
import { FIXTURES } from '../../data/artifacts'
import { MODELS } from '../../data/catalog'
import { independentInitial } from '../../data/source-independent-state'
import { SOURCE_INDEPENDENT_MESSAGES } from '../../i18n/source-independent-messages'
import { SOURCE_REMIX_MESSAGES } from '../../i18n/source-remix-messages'
import * as assetStore from '../../lib/asset-store'
import { cancelMediaTask } from '../../lib/task-engine'
import { useDemoStore } from '../../store'

it('actual Remix native audio metadata and screenshot upload preserve reference duration and typed role references', async () => {
  const view = seed(),
    create = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation((tag, options) => {
    const element = create(tag, options)
    if (tag === 'audio') {
      Object.defineProperty(element, 'duration', { value: 42 })
      Object.defineProperty(element, 'src', {
        set() {
          queueMicrotask(() =>
            element.dispatchEvent(new Event('loadedmetadata'))
          )
        },
      })
      Object.defineProperty(element, 'load', { value() {} })
    }
    return element
  })
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 128, height: 128, close() {} }))
  )
  vi.spyOn(assetStore, 'saveAssetBlob').mockResolvedValue(undefined)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('/local-upload')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  const input = view.container.querySelector<HTMLInputElement>(
    '.independent-materials input[type=file]'
  )
  if (!input) throw new Error('Native input missing')
  fireEvent.change(input, {
    target: {
      files: [new File(['audio'], 'music.mp3', { type: 'audio/mpeg' })],
    },
  })
  await waitFor(() =>
    expect(
      useDemoStore
        .getState()
        .agentRuns.find((run) => run.id === 'source-remix')
        ?.independent?.materials.some(
          (item) => item.kind === 'audio' && item.duration === 42
        )
    ).toBe(true)
  )
  const next = useDemoStore
    .getState()
    .agentRuns.find((run) => run.id === 'source-remix')?.independent
  expect(next?.form.end).toBe(10)
  expect(next?.form.duration).toBe(snapshot().form.duration)
  expect(next?.form.remixAudioId).toBeTruthy()
  fireEvent.change(input, {
    target: { files: [new File(['image'], 'shot.png', { type: 'image/png' })] },
  })
  await waitFor(() =>
    expect(
      useDemoStore
        .getState()
        .agentRuns.find((run) => run.id === 'source-remix')
        ?.independent?.materials.some(
          (item) => item.kind === 'image' && item.mime === 'image/png'
        )
    ).toBe(true)
  )
  expect(
    useDemoStore
      .getState()
      .agentRuns.find((run) => run.id === 'source-remix')
      ?.independent?.materials.find((item) => item.kind === 'video')?.duration
  ).toBe(10)
})
const initial = useDemoStore.getState(),
  text = (key: keyof typeof SOURCE_REMIX_MESSAGES) =>
    SOURCE_REMIX_MESSAGES[key][0]
afterEach(() => {
  cleanup()
  for (const task of useDemoStore.getState().tasks) {
    if (task.status === 'queued' || task.status === 'running') {
      cancelMediaTask(task.id)
    }
  }
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
function snapshot() {
  const video = MODELS.find((item) => item.category === 'video'),
    audio = MODELS.find((item) => item.category === 'audio'),
    fixture = FIXTURES.find((item) => item.mime.startsWith('video/'))
  if (!video || !audio || !fixture) throw new Error('Native media missing')
  const state = independentInitial('baokuanfuke')
  state.form = {
    ...state.form,
    prompt: 'Own replacement direction',
    start: 0,
    end: 10,
    ratio: '16:9',
    resolution: '720p',
    remixReferenceId: 'reference',
    remixView: 'editor',
    remixProjectId: 'p',
    title: 'Own reference remix',
    'model.video': video.id,
    'model.audio': audio.id,
  }
  state.materials = [
    {
      id: 'reference',
      name: 'reference.mp4',
      url: fixture.url,
      mime: 'video/mp4',
      kind: 'video',
      size: 100,
      duration: 10,
    },
  ]
  state.nodes = [1, 2].map((index) => ({
    id: `shot-${index}`,
    kind: 'video' as const,
    stage: 'remix-shot',
    text: `Direction ${index}`,
    x: 0,
    y: 0,
    params: {
      start: String((index - 1) * 5),
      end: String(index * 5),
      method: 'reference',
      dialogue: `Narration ${index}`,
      replacementIds: '[]',
    },
  }))
  return state
}
function seed() {
  const state = snapshot()
  useDemoStore.setState({
    ...initial,
    tasks: [],
    assets: [],
    activeAgentId: 'baokuanfuke',
    activeAgentRunId: 'source-remix',
    language: 'en',
    agentRuns: [
      {
        id: 'source-remix',
        agentId: 'baokuanfuke',
        input: 'Owned remix',
        stage: 0,
        status: 'complete',
        automatic: false,
        createdAt: Date.now(),
        pages: 1,
        independent: state,
      },
    ],
  })
  return render(
    <SourceIndependentWorkspace
      agentId='baokuanfuke'
      onOpenAssets={() => undefined}
    />
  )
}
function confirm() {
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: SOURCE_INDEPENDENT_MESSAGES['ind.confirmGenerate'][0],
    })
  )
}
it('actual Remix Source selected rows use native per-node video tasks and preserve original snapshot after switching', async () => {
  const view = seed()
  expect(view.container.querySelector('[data-v-71d7d4d4]')).not.toBeNull()
  const boxes = view.container.querySelectorAll<HTMLInputElement>(
    'input[type=checkbox]'
  )
  expect(boxes.length).toBeGreaterThan(0)
  for (const box of boxes) if (!box.checked) fireEvent.click(box)
  fireEvent.click(
    screen.getByRole('button', { name: text('remix.bianJi.piLiang.shiPin') })
  )
  confirm()
  const id = useDemoStore.getState().activeAgentRunId,
    tasks = useDemoStore.getState().tasks
  expect(tasks).toHaveLength(2)
  expect(
    tasks.every(
      (task) =>
        task.params.sourceRunId === id &&
        task.params.sourceAgent === 'baokuanfuke' &&
        task.params.count === '1'
    )
  ).toBe(true)
  expect(new Set(tasks.map((task) => task.params.sourceNodeId))).toEqual(
    new Set(['shot-1', 'shot-2'])
  )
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
  expect(
    useDemoStore
      .getState()
      .agentRuns.find((run) => run.id === id)
      ?.independent?.outputs.filter(
        (output) =>
          output.kind === 'video' &&
          output.mime === 'video/mp4' &&
          output.language === 'en' &&
          output.nodeId &&
          output.assetId &&
          output.fixtureId
      )
  ).toHaveLength(2)
  await useDemoStore.persist.rehydrate()
  expect(
    useDemoStore.getState().agentRuns.find((run) => run.id === 'source-remix')
      ?.independent?.form.end
  ).toBe(10)
})
it('actual Remix new work same event does not copy previous nodes/materials into fresh draft', () => {
  seed()
  fireEvent.click(
    screen.getAllByRole('button', { name: text('remix.bianJi.fanHui') })[0]
  )
  fireEvent.click(
    screen.getAllByRole('button', { name: text('remix.shouYe.xinJian') })[0]
  )
  expect(useDemoStore.getState().activeAgentRunId).toBeNull()
  expect(
    useDemoStore.getState().agentRuns.find((run) => run.id === 'source-remix')
      ?.independent?.nodes
  ).toHaveLength(2)
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).queryByText('reference.mp4')).toBeNull()
  expect(dialog.querySelector('video')).toBeNull()
  expect(useDemoStore.getState().tasks).toHaveLength(0)
})
it('actual Remix screenshot native decoder rejects after task switch and local audio rejects unsupported extension', async () => {
  const view = seed()
  let release:
    | ((value: { width: number; height: number; close: () => void }) => void)
    | undefined
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(
      () =>
        new Promise((resolve) => {
          release = resolve
        })
    )
  )
  const save = vi
    .spyOn(assetStore, 'saveAssetBlob')
    .mockResolvedValue(undefined)
  const input = view.container.querySelector<HTMLInputElement>(
    '.independent-materials input[type=file]'
  )
  if (!input) throw new Error('Native input missing')
  fireEvent.change(input, {
    target: { files: [new File(['image'], 'shot.png', { type: 'image/png' })] },
  })
  await waitFor(() => expect(release).toBeTypeOf('function'))
  act(() => useDemoStore.setState({ activeAgentRunId: null }))
  await act(async () => {
    release?.({ width: 128, height: 128, close() {} })
    await Promise.resolve()
  })
  expect(save).not.toHaveBeenCalled()
  await expect(
    validateIndependentFile(
      'baokuanfuke',
      new File(['bad'], 'audio.exe', { type: 'audio/mpeg' })
    )
  ).rejects.toThrow('ind.fileType')
})
