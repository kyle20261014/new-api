import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { SourceIndependentWorkspace } from '../../components/source-independent/SourceIndependentWorkspace'
import {
  independentInitial,
  type IndependentNode,
  type SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { translate, type MessageKey } from '../../i18n/messages'
import { CANVAS_KEYS } from '../../i18n/source-canvas-messages'
import { useDemoStore, type AgentRun } from '../../store'

const initial = useDemoStore.getState()
const msg = (key: MessageKey) => translate(key, 'en')
const label = (key: keyof typeof CANVAS_KEYS) => msg(CANVAS_KEYS[key])
const keys = {
  title: 'agent.canvas.huaBu.huaBu.importCanvas',
  mine: 'agent.canvas.huaBu.huaBu.importTabMine',
  code: 'agent.canvas.huaBu.huaBu.importCode',
  import: 'agent.canvas.huaBu.huaBu.import',
  codeLabel: 'agent.canvas.huaBu.huaBu.enterImportCode',
} as const
const active = () =>
  useDemoStore
    .getState()
    .agentRuns.find(
      (run) => run.id === useDemoStore.getState().activeAgentRunId
    )
const node = (
  id: string,
  kind: IndependentNode['kind'] = 'text'
): IndependentNode => ({
  id,
  kind,
  text: `Owned ${id}`,
  x: 10,
  y: 10,
  stage: kind === 'text' ? 'input' : 'generate',
  status: 'waiting',
})
function seed(
  id: string,
  canvasId: string,
  title: string,
  createdAt: number,
  nodes: IndependentNode[],
  edges: SourceIndependentSnapshot['edges'] = [],
  agentId = 'wuxianhuabu1'
) {
  const state = independentInitial(agentId)
  const run: AgentRun = {
    id,
    agentId,
    input: title,
    status: 'complete',
    automatic: false,
    stage: 0,
    pages: 1,
    createdAt,
    independent: {
      ...state,
      nodes,
      edges,
      form: { ...state.form, title, canvasId, prompt: 'Owned graph' },
    },
  }
  useDemoStore.getState().addAgentRun(run)
  return run
}
beforeEach(() => {
  localStorage.clear()
  useDemoStore.setState({
    ...initial,
    language: 'en',
    activeAgentId: 'wuxianhuabu1',
    activeAgentRunId: null,
    agentRuns: [],
    assets: [],
    tasks: [],
  })
  seed('target', 'target-canvas', 'Target canvas', 1, [node('input')])
  seed('source-old', 'source-canvas', 'Old source history', 2, [node('old')])
  seed(
    'source',
    'source-canvas',
    'Known source canvas',
    3,
    [node('input'), node('generated', 'image')],
    [{ from: 'input', to: 'generated' }]
  )
  seed('ppt', 'ppt-collision', 'Foreign PPT', 4, [node('foreign')], [], 'ppt')
  useDemoStore.setState({ activeAgentRunId: 'target' })
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new Error('Source import must not fetch')
    })
  )
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
const mount = () =>
  render(
    <SourceIndependentWorkspace
      agentId='wuxianhuabu1'
      onOpenAssets={() => undefined}
    />
  )
function open() {
  fireEvent.click(screen.getByRole('button', { name: msg(keys.title) }))
  const dialog = screen.getByRole('dialog', { name: msg(keys.title) })
  expect(dialog.hasAttribute('data-v-1cfb9bf1')).toBe(true)
  return dialog
}
async function queue() {
  const dialog = open()
  fireEvent.click(within(dialog).getByRole('tab', { name: msg(keys.mine) }))
  expect(
    within(dialog).queryByRole('button', { name: /Target canvas/ })
  ).toBeNull()
  expect(
    within(dialog).queryByRole('button', { name: /Foreign PPT/ })
  ).toBeNull()
  expect(
    within(dialog).queryByRole('button', { name: /Old source history/ })
  ).toBeNull()
  fireEvent.click(
    within(dialog).getByRole('button', { name: /Known source canvas/ })
  )
  fireEvent.click(
    within(dialog).getByRole('button', { name: msg(keys.import) })
  )
  return await screen.findByRole('dialog', { name: label('applyGraph') })
}
it('actual Source import shows its source-empty tabs without duplicate local examples; unknown trim-32 code calls no API or parent mutation', () => {
  mount()
  const before = JSON.stringify(useDemoStore.getState().agentRuns)
  const dialog = open()
  expect(
    within(dialog).getByText(msg('agent.canvas.huaBu.huaBu.noImportTemplates'))
  ).toBeTruthy()
  expect(dialog.querySelector('.canvas-import-local-examples')).toBeNull()
  fireEvent.click(within(dialog).getByRole('tab', { name: msg(keys.code) }))
  const input = within(dialog).getByRole('textbox', {
    name: msg(keys.codeLabel),
  })
  expect(input).toHaveAttribute('maxlength', '32')
  fireEvent.change(input, { target: { value: 'x'.repeat(31) } })
  expect(
    within(dialog).getByRole('button', { name: msg(keys.import) })
  ).toBeDisabled()
  fireEvent.change(input, { target: { value: 'x'.repeat(32) } })
  fireEvent.click(
    within(dialog).getByRole('button', { name: msg(keys.import) })
  )
  expect(within(dialog).getByRole('alert')).toBeTruthy()
  expect(JSON.stringify(useDemoStore.getState().agentRuns)).toBe(before)
  expect(fetch).not.toHaveBeenCalled()
})
it('actual mine import replaces only the current owned graph with fresh node IDs and remapped edges; original history/PPT stay intact', async () => {
  const before = JSON.stringify(
    useDemoStore.getState().agentRuns.filter((run) => run.id !== 'target')
  )
  mount()
  const dialog = await queue()
  fireEvent.click(
    within(dialog).getByRole('button', { name: label('replaceGraph') })
  )
  const graph = active()?.independent
  expect(active()?.id).toBe('target')
  expect(graph?.form.canvasId).toBe('target-canvas')
  expect(graph?.nodes).toHaveLength(2)
  expect(
    graph?.nodes.every((node) => !['input', 'generated'].includes(node.id))
  ).toBe(true)
  expect(graph?.edges).toEqual([
    { from: graph?.nodes[0]?.id, to: graph?.nodes[1]?.id },
  ])
  expect(graph?.outputs).toEqual([])
  expect(
    JSON.stringify(
      useDemoStore.getState().agentRuns.filter((run) => run.id !== 'target')
    )
  ).toBe(before)
  expect(fetch).not.toHaveBeenCalled()
  expect(useDemoStore.getState().tasks).toHaveLength(0)
})
it('actual append keeps existing nodes/results and canonical material references without duplicating IDs or changing source records', async () => {
  const target = active(),
    source = useDemoStore
      .getState()
      .agentRuns.find((run) => run.id === 'source')
  if (!target?.independent || !source?.independent) {
    throw new Error('Missing actual seed')
  }
  const material = {
    id: 'material-original',
    assetId: 'asset-reference',
    name: 'reference.png',
    kind: 'image' as const,
    mime: 'image/png',
    size: 12,
    url: '/reference.png',
    duration: 0,
  }
  useDemoStore.getState().addAsset({
    id: material.assetId,
    name: material.name,
    kind: 'image',
    mime: material.mime,
    size: 12,
    url: material.url,
    createdAt: 1,
    source: 'upload',
  })
  useDemoStore.getState().updateAgentRun(source.id, {
    independent: {
      ...source.independent,
      materials: [material],
      nodes: source.independent.nodes.map((node, index) =>
        index === 0 ? { ...node, params: { assetId: material.assetId } } : node
      ),
    },
  })
  useDemoStore.getState().updateAgentRun(target.id, {
    independent: {
      ...target.independent,
      outputs: [
        {
          id: 'kept',
          nodeId: 'input',
          kind: 'text',
          text: 'An existing result',
          language: 'fr',
        },
      ],
    },
  })
  mount()
  const dialog = await queue()
  fireEvent.click(
    within(dialog).getByRole('button', { name: label('appendGraph') })
  )
  const graph = active()?.independent
  expect(graph?.nodes).toHaveLength(3)
  expect(graph?.nodes[0]?.id).toBe('input')
  expect(new Set(graph?.nodes.map((node) => node.id)).size).toBe(3)
  expect(graph?.outputs[0]).toMatchObject({ id: 'kept', language: 'fr' })
  expect(graph?.materials).toHaveLength(1)
  expect(graph?.materials[0]?.assetId).toBe(material.assetId)
  expect(graph?.nodes[1]?.params?.assetId).toBe(material.assetId)
  expect(graph?.edges[0]).toEqual({
    from: graph?.nodes[1]?.id,
    to: graph?.nodes[2]?.id,
  })
  expect(useDemoStore.getState().assets).toHaveLength(1)
})
it('fresh Main pending guard rejects an already-open import confirmation before React updates the displayed button', async () => {
  mount()
  const dialog = await queue(),
    button = within(dialog).getByRole('button', { name: label('replaceGraph') })
  const before = JSON.stringify(active()?.independent)
  act(() => {
    useDemoStore.getState().updateAgentRun('target', { status: 'pending' })
    fireEvent.click(button)
  })
  expect(JSON.stringify(active()?.independent)).toBe(before)
  expect(active()?.status).toBe('pending')
  expect(fetch).not.toHaveBeenCalled()
})
it('fresh Main owner and epoch guards discard an old import confirmation after history selection or reset', async () => {
  mount()
  let dialog = await queue(),
    button = within(dialog).getByRole('button', { name: label('appendGraph') })
  const original = JSON.stringify(useDemoStore.getState().agentRuns)
  act(() => {
    useDemoStore.setState({ activeAgentRunId: 'source-old' })
    fireEvent.click(button)
  })
  expect(JSON.stringify(useDemoStore.getState().agentRuns)).toBe(original)
  expect(active()?.id).toBe('source-old')
  act(() => useDemoStore.setState({ activeAgentRunId: 'target' }))
  dialog = await queue()
  button = within(dialog).getByRole('button', { name: label('replaceGraph') })
  act(() => {
    useDemoStore.getState().resetDemo()
    fireEvent.click(button)
  })
  expect(useDemoStore.getState().agentRuns).toHaveLength(0)
  expect(useDemoStore.getState().assets).toHaveLength(7)
  expect(fetch).not.toHaveBeenCalled()
})
it('actual MultiModel mobile history action opens the existing own Run history rather than a second history store', () => {
  const state = independentInitial('duomoxing')
  state.form = {
    ...state.form,
    title: 'Duo saved turn',
    prompt: 'Saved question',
  }
  useDemoStore.getState().addAgentRun({
    id: 'duo',
    agentId: 'duomoxing',
    input: 'Saved question',
    createdAt: 5,
    status: 'complete',
    automatic: false,
    stage: 0,
    pages: 1,
    independent: state,
  })
  useDemoStore.setState({ activeAgentId: 'duomoxing', activeAgentRunId: 'duo' })
  render(
    <SourceIndependentWorkspace
      agentId='duomoxing'
      onOpenAssets={() => undefined}
    />
  )
  fireEvent.click(
    screen.getByRole('button', { name: msg('chat.chat.mobileActions') })
  )
  const history = screen.getByRole('button', {
    name: msg('chat.liShiCeLan.mobileHistory'),
  })
  expect(history).not.toBeDisabled()
  fireEvent.click(history)
  expect(
    screen.getByRole('dialog', { name: msg('ind.history') })
  ).toHaveTextContent('Saved question')
  expect(
    screen.getByRole('dialog', { name: msg('ind.history') })
  ).not.toHaveTextContent('Target canvas')
  expect(active()?.id).toBe('duo')
})
