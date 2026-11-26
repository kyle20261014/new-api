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

import { SourceIndependentWorkspace } from '../../components/source-independent/SourceIndependentWorkspace'
import { MODELS } from '../../data/catalog'
import { independentInitial } from '../../data/source-independent-state'
import { translate } from '../../i18n/messages'
import { SOURCE_INDEPENDENT_MESSAGES } from '../../i18n/source-independent-messages'
import { OLD_MANJU_KEYS as K } from '../../i18n/source-old-manju-messages'
import * as assetStore from '../../lib/asset-store'
import { cancelMediaTask } from '../../lib/task-engine'
import { useDemoStore } from '../../store'

const initial = useDemoStore.getState()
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
function seed(agentId: 'manju' | 'manju-jieshuo', pending = false) {
  const model = MODELS.find((item) => item.category === 'video')
  if (!model) throw new Error('known video model missing')
  const state = independentInitial(agentId)
  state.form = {
    ...state.form,
    projectId: 'p',
    project: 'Owned project',
    projectDescription: '',
    chapterId: 'c',
    chapter: 1,
    title: 'Owned chapter',
    style: 'local-sample',
    ratio: '16:9',
    channelPolicy: 'smart_best',
    'model.video': model.id,
    oldManjuVideoCount: 10,
    oldManjuGenerateAll: false,
  }
  state.nodes = [1, 2].map((id) => ({
    id: `shot-${id}`,
    kind: 'video' as const,
    stage: 'old-manju-shot',
    text: `Shot ${id}`,
    x: 0,
    y: 0,
    params: {
      visual: `Visual ${id}`,
      narration: `Narration ${id}`,
      duration: '8',
    },
  }))
  state.outputs = [
    {
      id: 'chapter-audio',
      kind: 'audio',
      url: '/chapter.mp3',
      mime: 'audio/mpeg',
      language: 'fr',
    },
  ]
  useDemoStore.setState({
    ...initial,
    tasks: [],
    assets: [],
    language: 'en',
    activeAgentId: agentId,
    activeAgentRunId: 'source-run',
    agentRuns: [
      {
        id: 'source-run',
        agentId,
        input: 'Owned chapter',
        stage: 0,
        status: pending ? 'pending' : 'complete',
        automatic: false,
        createdAt: Date.now(),
        pages: 1,
        independent: state,
      },
    ],
  })
  return render(
    <SourceIndependentWorkspace
      agentId={agentId}
      onOpenAssets={() => undefined}
    />
  )
}
it.each(['manju', 'manju-jieshuo'] as const)(
  'actual %s old Source leaf batch submits six owned requests, keeps twenty videos, chapter audio and original language after switching',
  async (agentId) => {
    const view = seed(agentId)
    expect(view.container.querySelector('[data-v-2117e274]')).not.toBeNull()
    fireEvent.click(
      screen.getByRole('button', {
        name: new RegExp(translate(K.generateAll, 'en')),
      })
    )
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: SOURCE_INDEPENDENT_MESSAGES['ind.confirmGenerate'][0],
      })
    )
    const id = useDemoStore.getState().activeAgentRunId,
      run = useDemoStore.getState().agentRuns.find((run) => run.id === id)
    expect(
      run?.independent?.form.mediaTaskIds,
      JSON.stringify({
        status: run?.status,
        form: run?.independent?.form,
        nodes: run?.independent?.nodes,
      })
    ).toBeTypeOf('string')
    const ids = JSON.parse(
      String(run?.independent?.form.mediaTaskIds)
    ) as string[]
    expect(ids).toHaveLength(6)
    expect(
      ids.map(
        (taskId) =>
          useDemoStore.getState().tasks.find((task) => task.id === taskId)
            ?.params.count
      )
    ).toEqual(['4', '4', '2', '4', '4', '2'])
    expect(
      ids.every((taskId) => {
        const task = useDemoStore
          .getState()
          .tasks.find((item) => item.id === taskId)
        return (
          task?.params.sourceRunId === id &&
          task.params.sourceAgent === agentId &&
          ['shot-1', 'shot-2'].includes(task.params.sourceNodeId)
        )
      })
    ).toBe(true)
    act(() =>
      useDemoStore.setState({
        activeAgentRunId: null,
        activeAgentId: 'duomoxing',
        language: 'ja',
      })
    )
    await waitFor(
      () =>
        expect(
          useDemoStore.getState().agentRuns.find((run) => run.id === id)?.status
        ).toBe('complete'),
      { timeout: 16000 }
    )
    const result = useDemoStore
      .getState()
      .agentRuns.find((run) => run.id === id)?.independent
    expect(
      result?.outputs.filter((output) => output.kind === 'video')
    ).toHaveLength(20)
    for (const nodeId of ['shot-1', 'shot-2']) {
      expect(
        result?.outputs.filter(
          (output) => output.kind === 'video' && output.nodeId === nodeId
        )
      ).toHaveLength(10)
    }
    expect(
      result?.outputs.find((output) => output.id === 'chapter-audio')?.language
    ).toBe('fr')
    expect(
      result?.outputs
        .filter((output) => output.kind === 'video')
        .every(
          (output) =>
            output.language === 'en' &&
            output.mime === 'video/mp4' &&
            output.assetId &&
            output.fixtureId
        )
    ).toBe(true)
    await useDemoStore.persist.rehydrate()
    expect(
      useDemoStore
        .getState()
        .agentRuns.find((run) => run.id === id)
        ?.independent?.outputs.filter((output) => output.kind === 'video')
    ).toHaveLength(20)
  }
)
it('actual old commentary narration uses real LF, original audio Core and typed chapter-wide audio', async () => {
  const view = seed('manju-jieshuo')
  const audio = view.container.querySelector<HTMLElement>('[data-v-b845a62c]')
  if (!audio) throw new Error('actual Source audio section missing')
  fireEvent.click(
    within(audio).getByRole('button', { name: translate(K.generate, 'en') })
  )
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: SOURCE_INDEPENDENT_MESSAGES['ind.confirmGenerate'][0],
    })
  )
  const id = useDemoStore.getState().activeAgentRunId,
    task = useDemoStore.getState().tasks[0]
  expect(task.category).toBe('audio')
  expect(task.prompt.charCodeAt('Narration 1'.length)).toBe(10)
  expect(task.params.sourceNodeId).toBe('')
  expect(task.params.sourceRunId).toBe(id)
  await waitFor(
    () =>
      expect(
        useDemoStore.getState().agentRuns.find((run) => run.id === id)?.status
      ).toBe('complete'),
    { timeout: 16000 }
  )
  const outputs = useDemoStore.getState().agentRuns.find((run) => run.id === id)
    ?.independent?.outputs
  expect(
    outputs?.some(
      (output) =>
        output.kind === 'audio' &&
        output.mime?.startsWith('audio/') &&
        output.assetId &&
        output.fixtureId
    )
  ).toBe(true)
  expect(outputs?.some((output) => output.id === 'chapter-audio')).toBe(false)
})
it('actual old Source text send binds its real message node and creates no media task', async () => {
  seed('manju')
  fireEvent.change(screen.getByRole('textbox'), {
    target: { value: 'A local plot revision' },
  })
  fireEvent.click(screen.getByRole('button', { name: translate(K.send, 'en') }))
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: SOURCE_INDEPENDENT_MESSAGES['ind.confirmGenerate'][0],
    })
  )
  const run = useDemoStore
      .getState()
      .agentRuns.find(
        (run) => run.id === useDemoStore.getState().activeAgentRunId
      ),
    node = run?.independent?.nodes.find(
      (node) => node.stage === 'old-manju-message'
    )
  expect(node?.text).toBe('A local plot revision')
  expect(run?.status).toBe('complete')
  expect(
    run?.independent?.outputs.some(
      (output) => output.kind === 'text' && output.nodeId === node?.id
    )
  ).toBe(true)
  expect(useDemoStore.getState().tasks).toHaveLength(0)
})
it('actual old Source single-shot control uses count1 and only its real node', async () => {
  seed('manju')
  const original = useDemoStore.getState().agentRuns[0]
  act(() =>
    useDemoStore.getState().updateAgentRun(original.id, {
      independent: original.independent
        ? {
            ...original.independent,
            form: { ...original.independent.form, oldManjuVideoCount: 1 },
          }
        : undefined,
    })
  )
  fireEvent.click(
    screen.getByRole('button', { name: `${translate(K.generate, 'en')} 1` })
  )
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: SOURCE_INDEPENDENT_MESSAGES['ind.confirmGenerate'][0],
    })
  )
  const id = useDemoStore.getState().activeAgentRunId
  expect(useDemoStore.getState().tasks).toHaveLength(1)
  expect(useDemoStore.getState().tasks[0].params.count).toBe('1')
  expect(useDemoStore.getState().tasks[0].params.sourceNodeId).toBe('shot-1')
  await waitFor(
    () =>
      expect(
        useDemoStore.getState().agentRuns.find((run) => run.id === id)?.status
      ).toBe('complete'),
    { timeout: 16000 }
  )
  expect(
    useDemoStore
      .getState()
      .agentRuns.find((run) => run.id === id)
      ?.independent?.outputs.filter((output) => output.kind === 'video')
  ).toHaveLength(1)
})
it('actual old Parent ignores a late image probe after chapter selection changes', async () => {
  const view = seed('manju')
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
  const input =
    view.container.querySelector<HTMLInputElement>('input[type=file]')
  if (!input) throw new Error('real native upload input missing')
  fireEvent.change(input, {
    target: {
      files: [new File(['native boundary'], 'late.png', { type: 'image/png' })],
    },
  })
  await waitFor(() => expect(release).toBeTypeOf('function'))
  const original = useDemoStore.getState().agentRuns[0]
  act(() => {
    useDemoStore.getState().addAgentRun({
      ...original,
      id: 'other-chapter',
      independent: original.independent
        ? {
            ...original.independent,
            form: {
              ...original.independent.form,
              chapterId: 'other',
              title: 'Other chapter',
            },
            materials: [],
          }
        : undefined,
    })
    useDemoStore.setState({ activeAgentRunId: 'other-chapter' })
  })
  await act(async () => {
    release?.({ width: 128, height: 128, close() {} })
    await Promise.resolve()
  })
  expect(save).not.toHaveBeenCalled()
  expect(
    useDemoStore
      .getState()
      .agentRuns.every((run) => run.independent?.materials.length === 0)
  ).toBe(true)
  expect(useDemoStore.getState().activeAgentRunId).toBe('other-chapter')
})
