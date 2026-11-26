import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { SourceIndependentWorkspace } from '../../components/source-independent/SourceIndependentWorkspace'
import { independentInitial } from '../../data/source-independent-state'
import { SOURCE_INDEPENDENT_MESSAGES as M } from '../../i18n/source-independent-messages'
import { SOURCE_LEGACY_NODE_MESSAGES as L } from '../../i18n/source-legacy-node-messages'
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
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
function seed(
  agentId: 'dianshang' | 'dianshangshipin' | 'tongyongyijianshengtu',
  kind: 'text' | 'image' | 'video' = 'image'
) {
  const state = independentInitial(agentId),
    nodeId = 'native-row'
  state.form = {
    ...state.form,
    prompt: 'Own product',
    activeStage: nodeId,
    legacyBatchIds: '[]',
    'legacy.chatModels': '["chat-001","chat-002"]',
    'legacy.params.chat-002': '{"temperature":0.7}',
  }
  state.materials = [
    {
      id: 'uploaded',
      assetId: 'reference',
      kind: 'image',
      mime: 'image/png',
      name: 'reference.png',
      url: '/reference.png',
      size: 10,
    },
  ]
  state.nodes = [
    {
      id: nodeId,
      kind,
      stage: { text: 'product', video: 'video', image: 'batchImage' }[kind],
      text: 'Own product row',
      x: 0,
      y: 0,
      params: {
        modelId: { text: 'chat-001', video: 'video-001', image: 'image-001' }[
          kind
        ],
        assetIds: '["reference"]',
        'param.count': kind === 'video' ? '4条' : '3条',
      },
    },
  ]
  state.outputs = [
    {
      id: 'sibling-result',
      nodeId: 'unrelated-row',
      kind: 'text',
      text: 'Unrelated French result',
      language: 'fr',
    },
  ]
  useDemoStore.setState({
    ...initial,
    language: 'en',
    activeAgentId: agentId,
    activeAgentRunId: 'owner',
    tasks: [],
    assets: [],
    agentRuns: [
      {
        id: 'owner',
        agentId,
        input: 'Own product',
        createdAt: Date.now(),
        status: 'complete',
        stage: 0,
        pages: 1,
        automatic: false,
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
function generate() {
  fireEvent.click(
    screen.getByRole('button', { name: L['legacyNode.retry'][0] })
  )
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: M['ind.confirmGenerate'][0],
    })
  )
}
for (const id of [
  'dianshang',
  'dianshangshipin',
  'tongyongyijianshengtu',
] as const) {
  it(`actual ${id} Source entry generates native text with primary/backup context and no media jobs`, () => {
    const view = seed(id, 'text')
    expect(view.container.querySelector('.source-legacy-node')).not.toBeNull()
    generate()
    expect(useDemoStore.getState().tasks).toHaveLength(0)
    const run = useDemoStore
      .getState()
      .agentRuns.find(
        (run) => run.id === useDemoStore.getState().activeAgentRunId
      )
    expect(run?.status).toBe('complete')
    expect(
      run?.independent?.outputs.find((output) => output.nodeId === 'native-row')
        ?.text
    ).toContain('0.7')
    expect(
      run?.independent?.outputs.some(
        (output) => output.id === 'sibling-result' && output.language === 'fr'
      )
    ).toBe(true)
  })
}
for (const [id, kind, count] of [
  ['dianshang', 'image', 3],
  ['dianshangshipin', 'video', 4],
] as const) {
  it(`actual ${id} ${kind} count stays per selected model and Core artifacts retain node/Run/language across restore`, async () => {
    seed(id, kind)
    generate()
    const store = useDemoStore.getState(),
      runId = store.activeAgentRunId
    expect(store.tasks).toHaveLength(1)
    expect(store.tasks[0].params).toMatchObject({
      sourceAgent: id,
      sourceRunId: runId,
      sourceNodeId: 'native-row',
      count: `${count}条`,
    })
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
          useDemoStore.getState().agentRuns.find((run) => run.id === runId)
            ?.status
        ).toBe('complete'),
      { timeout: 14000 }
    )
    await useDemoStore.persist.rehydrate()
    const state = useDemoStore
      .getState()
      .agentRuns.find((run) => run.id === runId)?.independent
    expect(
      state?.outputs.filter(
        (output) =>
          output.kind === kind &&
          output.nodeId === 'native-row' &&
          output.language === 'en' &&
          output.assetId &&
          output.fixtureId
      )
    ).toHaveLength(count)
    expect(
      state?.outputs.some(
        (output) => output.id === 'sibling-result' && output.language === 'fr'
      )
    ).toBe(true)
  })
}
