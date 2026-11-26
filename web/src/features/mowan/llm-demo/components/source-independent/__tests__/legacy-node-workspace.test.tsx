import '@testing-library/jest-dom/vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import {
  independentInitial,
  isSourceIndependentSnapshot,
  type SourceIndependentSnapshot,
  type SourceIndependentAgentId,
} from '../../../data/source-independent-state'
import type { LanguageTuple } from '../../../i18n/messages'
import {
  LEGACY_NODE_MESSAGE_KEYS,
  SOURCE_LEGACY_NODE_MESSAGES,
} from '../../../i18n/source-legacy-node-messages'
import { useDemoStore } from '../../../store'
import { legacyInputValid, legacyIds, legacyStages } from '../legacy-node-model'
import { LegacyNodeWorkspace } from '../legacy-node-workspace'

const M = Object.fromEntries(
  Object.entries(LEGACY_NODE_MESSAGE_KEYS).map(([key, fullKey]) => [
    key,
    SOURCE_LEGACY_NODE_MESSAGES[fullKey],
  ])
) as Record<keyof typeof LEGACY_NODE_MESSAGE_KEYS, LanguageTuple>
const initial = useDemoStore.getState()
const generate = vi.fn(),
  upload = vi.fn(),
  history = vi.fn(),
  assets = vi.fn()
function Harness({
  id,
  pending = false,
}: {
  id: SourceIndependentAgentId
  pending?: boolean
}) {
  const state = useDemoStore((store) => store.agentRuns[0].independent)
  if (!state) return null
  const patch = (change: Partial<SourceIndependentSnapshot>) => {
    const run = useDemoStore.getState().agentRuns[0]
    if (run.independent) {
      useDemoStore.getState().updateAgentRun('run', {
        independent: { ...run.independent, ...change },
      })
    }
  }
  return (
    <LegacyNodeWorkspace
      id={id}
      state={state}
      patch={patch}
      field={(key, value) =>
        patch({
          form: {
            ...useDemoStore.getState().agentRuns[0].independent?.form,
            [key]: value,
          },
        })
      }
      materials={state.materials}
      onRequestGenerate={generate}
      onOpenUpload={upload}
      onOpenAssets={assets}
      onOpenHistory={history}
      ownerKey={JSON.stringify([id, 'run', initial.epoch])}
      runStatus={pending ? 'pending' : 'complete'}
    />
  )
}
const snap = () => {
  const value = useDemoStore.getState().agentRuns[0].independent
  if (!value) {
    throw new TypeError('Missing independent snapshot in real store test')
  }
  return value
}
function setup(
  id: SourceIndependentAgentId = 'dianshang',
  change: Partial<SourceIndependentSnapshot> = {},
  pending = false
) {
  const state = { ...independentInitial(id), ...change }
  useDemoStore.setState({
    language: 'en',
    activeAgentId: id,
    activeAgentRunId: 'run',
    epoch: initial.epoch,
    agentRuns: [
      {
        id: 'run',
        agentId: id,
        status: pending ? 'pending' : 'complete',
        input: '',
        stage: 0,
        automatic: false,
        createdAt: 1,
        pages: 1,
        independent: state,
      },
    ],
  })
  return render(<Harness id={id} pending={pending} />)
}
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
it('Source inputs accept text OR images for image pages but require an image for old video', () => {
  expect(legacyInputValid('dianshang', 'text', 0)).toBe(true)
  expect(legacyInputValid('tongyongyijianshengtu', '', 1)).toBe(true)
  expect(legacyInputValid('dianshangshipin', 'text', 0)).toBe(false)
  expect(legacyInputValid('dianshangshipin', '', 9)).toBe(true)
  expect(legacyInputValid('dianshang', '', 10)).toBe(false)
  expect(legacyInputValid('dianshang', 'x'.repeat(5001), 1)).toBe(false)
  expect(
    legacyStages('tongyongyijianshengtu').some(
      ([stage]) => stage === 'platform'
    )
  ).toBe(false)
  expect(legacyIds('["asset","asset",3]')).toEqual(['asset'])
})
it('starts one explicit local native text node and never fabricates the Source sequence', () => {
  setup()
  fireEvent.change(screen.getByRole('textbox', { name: M.input[0] }), {
    target: { value: 'A blue cup on a desk' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Create local preview' }))
  expect(generate).toHaveBeenCalledExactlyOnceWith(undefined)
  expect(snap().nodes).toHaveLength(1)
  expect(snap().nodes[0].kind).toBe('text')
  expect(snap().form.activeStage).toBe(snap().nodes[0].id)
  expect(snap().form.legacyBatchIds).toBe('[]')
})
it.each([
  ['dianshang', 'b40941d4', '51c9615f', '45d7386a', 'platform'],
  ['dianshangshipin', 'e277cd91', '1345d504', 'da61f028', 'firstFrame'],
  ['tongyongyijianshengtu', '3d5d9120', '9adb6102', '9591107b', 'product'],
] as const)(
  'actual Source root and node scope for %s',
  (id, root, panel, body, stage) => {
    const view = setup(id, {
      nodes: [
        {
          id: 'p',
          kind: stage === 'firstFrame' ? 'image' : 'text',
          stage,
          text: 'local',
          x: 0,
          y: 0,
        },
      ],
    })
    expect(view.container.querySelector(`[data-v-${root}]`)).toBeTruthy()
    expect(
      view.container.querySelector(
        `[data-v-${panel}] .jieDian-content [data-v-${body}]`
      )
    ).toBeTruthy()
  }
)
it('pending locks edits while help, history, assets and node browsing stay reachable', async () => {
  setup('dianshang', {}, true)
  const before = JSON.stringify(snap())
  expect(screen.getByRole('textbox', { name: M.input[0] })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'History' }))
  fireEvent.click(screen.getByRole('button', { name: M.references[0] }))
  expect(history).toHaveBeenCalledOnce()
  expect(assets).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: M.help[0] }))
  expect(await screen.findByRole('dialog')).toBeTruthy()
  expect(JSON.stringify(snap())).toBe(before)
})
it('single media submission keeps canonical references, routing and selected model parameters', () => {
  const node = {
    id: 'image',
    kind: 'image' as const,
    stage: 'referenceImage',
    text: 'local',
    x: 0,
    y: 0,
    params: {
      modelId: 'image-001',
      assetIds: '["asset-real"]',
      'param.ratio': '1:1 正方形',
      routing: '价格优先',
      promptLanguage: 'English',
    },
  }
  setup('dianshangshipin', { nodes: [node] })
  fireEvent.click(screen.getByRole('button', { name: M.retry[0] }))
  expect(generate).toHaveBeenCalledExactlyOnceWith('image')
  expect(snap().form.activeStage).toBe('image')
  expect(snap().nodes[0].params).toEqual(node.params)
  expect(isSourceIndependentSnapshot(snap())).toBe(true)
})
it('rollback confirmation resets later statuses and removes only affected outputs', async () => {
  setup('dianshang', {
    nodes: [
      {
        id: 'a',
        kind: 'text',
        stage: 'product',
        text: 'a',
        x: 0,
        y: 0,
        status: 'confirmed',
      },
      {
        id: 'b',
        kind: 'image',
        stage: 'batchImage',
        text: 'b',
        x: 0,
        y: 0,
        status: 'confirmed',
      },
    ],
    outputs: [
      { id: 'a-out', kind: 'text', nodeId: 'a', text: 'a' },
      { id: 'b-out', kind: 'image', nodeId: 'b', assetId: 'b' },
    ],
  })
  fireEvent.click(screen.getAllByRole('button', { name: M.rollback[0] })[1])
  const modal = await screen.findByRole('dialog')
  fireEvent.click(within(modal).getByRole('button', { name: 'Confirm' }))
  expect(snap().nodes.map((node) => node.status)).toEqual([
    'confirmed',
    'waiting',
  ])
  expect(snap().outputs.map((output) => output.id)).toEqual(['a-out'])
})
it('stale open settings cannot mutate after owner or epoch changes', async () => {
  setup()
  fireEvent.click(screen.getByRole('button', { name: M.localSettings[0] }))
  const modal = await screen.findByRole('dialog')
  const before = JSON.stringify(snap())
  act(() => useDemoStore.setState({ epoch: initial.epoch + 1 }))
  fireEvent.change(
    within(modal).getByRole('spinbutton', { name: M.planningCap[0] }),
    { target: { value: '25' } }
  )
  expect(JSON.stringify(snap())).toBe(before)
  expect(upload).not.toHaveBeenCalled()
})
it('Source multi-chat and single-media settings persist across real store JSON rehydration and locale changes', async () => {
  setup()
  fireEvent.click(screen.getByRole('button', { name: M.localSettings[0] }))
  const modal = await screen.findByRole('dialog')
  const chats = within(modal).getByRole('group', { name: M.chatModels[0] })
  const buttons = within(chats).getAllByRole('button')
  fireEvent.click(buttons[0])
  fireEvent.click(buttons[1])
  expect(legacyIds(snap().form['legacy.chatModels'])).toHaveLength(2)
  const encoded = JSON.stringify(snap())
  const restored: unknown = JSON.parse(encoded)
  expect(isSourceIndependentSnapshot(restored)).toBe(true)
  act(() => useDemoStore.setState({ language: 'zhTW' }))
  expect(
    await screen.findByText(M.localSettings[2], {
      selector: '[data-slot="dialog-title"]',
    })
  ).toBeTruthy()
  expect(JSON.stringify(snap())).toBe(encoded)
})

it('visible model parameters use existing option values, preserve enum identity, and survive JSON restore', async () => {
  setup('dianshangshipin', {
    nodes: [
      {
        id: 'i',
        kind: 'image',
        stage: 'referenceImage',
        text: 'picture',
        x: 0,
        y: 0,
        params: { modelId: 'image-001' },
      },
    ],
  })
  const ratio = screen.getByRole('combobox', { name: 'Image ratio' })
  await userEvent.click(ratio)
  const option = await screen.findByRole('option', { name: '1:1 Square' })
  await userEvent.click(option)
  expect(snap().nodes[0].params?.['param.ratio']).toBe('1:1 正方形')
  expect(isSourceIndependentSnapshot(snap())).toBe(true)
})
