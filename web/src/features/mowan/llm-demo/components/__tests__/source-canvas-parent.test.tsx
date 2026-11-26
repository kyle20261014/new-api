import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { SourceIndependentWorkspace } from '../../components/source-independent/SourceIndependentWorkspace'
import { MODELS } from '../../data/catalog'
import { SKILLS } from '../../data/skills'
import {
  independentInitial,
  type IndependentNode,
} from '../../data/source-independent-state'
import { translate, type MessageKey } from '../../i18n/messages'
import { CANVAS_KEYS } from '../../i18n/source-canvas-messages'
import { CANVAS_NODE_KEYS } from '../../i18n/source-canvas-node-messages'
import * as blobs from '../../lib/asset-store'
import { REUSE_ASSET_EVENT } from '../../lib/asset-use'
import { cancelMediaTask, startMediaTask } from '../../lib/task-engine'
import { useDemoStore, type AgentRun } from '../../store'
import { canvasNodeModelParams } from '../source-independent/canvas-node-helpers'

const initial = useDemoStore.getState()
const label = (key: keyof typeof CANVAS_KEYS) =>
  translate(CANVAS_KEYS[key], 'en')
const text = (key: MessageKey) => translate(key, 'en')
const active = () =>
  useDemoStore
    .getState()
    .agentRuns.find(
      (run) => run.id === useDemoStore.getState().activeAgentRunId
    )
function seed(
  id: string,
  agentId: string,
  canvasId: string,
  title: string,
  createdAt: number,
  nodes: IndependentNode[] = []
): AgentRun {
  const state = independentInitial(agentId)
  const run: AgentRun = {
    id,
    agentId,
    input: title,
    status: 'complete',
    stage: 0,
    automatic: false,
    createdAt,
    pages: 1,
    independent: {
      ...state,
      nodes,
      form: { ...state.form, prompt: 'A graph prompt', title, canvasId },
    },
  }
  useDemoStore.getState().addAgentRun(run)
  return run
}
function mount(agentId = 'wuxianhuabu1') {
  return render(
    <SourceIndependentWorkspace
      agentId={agentId}
      onOpenAssets={() => undefined}
    />
  )
}
function runNode(container: HTMLElement, id: string) {
  const node = container.querySelector<HTMLElement>(`[data-node-id="${id}"]`)
  if (!node) throw new Error(`Missing actual Canvas node ${id}`)
  fireEvent.click(
    within(node).getByRole('button', { name: text('canvasNode.run') })
  )
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: text('ind.confirmGenerate'),
    })
  )
}
const node = (id: string, kind: IndependentNode['kind']): IndependentNode => {
  const model = MODELS.find(
    (model) => model.category === (kind === 'text' ? 'chat' : kind)
  )
  if (!model) throw new Error('Expected an actual node model')
  const value: IndependentNode = {
    id,
    kind,
    text: `Local ${kind} output`,
    x: 100,
    y: 100,
    stage: 'generate',
    status: 'waiting',
  }
  return { ...value, params: canvasNodeModelParams(value, model.id) }
}
beforeEach(() => {
  localStorage.clear()
  useDemoStore.setState({
    ...initial,
    language: 'en',
    activeAgentId: 'wuxianhuabu1',
    activeAgentRunId: null,
    agentRuns: [],
    tasks: [],
    assets: [],
    installedSkillIds: SKILLS.slice(0, 3).map((skill) => skill.id),
    customSkills: [],
    selectedSkillIds: [],
    residentSkillId: null,
    channelId: null,
    channelStrategy: 'auto',
  })
  vi.spyOn(blobs, 'saveAssetBlob').mockResolvedValue(undefined)
  vi.spyOn(blobs, 'deleteAssetBlob').mockResolvedValue(undefined)
  const Original = URL
  vi.stubGlobal(
    'URL',
    class extends Original {
      static createObjectURL() {
        return 'blob:canvas-probe'
      }
      static revokeObjectURL() {}
    }
  )
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => ({ width: 64, height: 64, close() {} }))
  )
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      blob: async () => new Blob(['image'], { type: 'image/png' }),
    }))
  )
})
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

it('actual Main creates a distinct canvas ID, saves graph edits and restores its original Run', async () => {
  const view = mount()
  fireEvent.click(
    screen.getByRole('button', { name: label('directoryNewCanvas') })
  )
  const dialog = screen.getByRole('dialog')
  fireEvent.change(
    within(dialog).getByRole('textbox', { name: label('createCanvasName') }),
    { target: { value: 'Actual parent canvas' } }
  )
  fireEvent.click(
    within(dialog).getByRole('button', { name: label('createConfirmCreate') })
  )
  const run = active()
  expect(run?.independent?.form.title).toBe('Actual parent canvas')
  expect(run?.independent?.form.canvasId).not.toBe(run?.id)
  fireEvent.click(
    screen.getByRole('button', { name: label('graphInputModule') })
  )
  fireEvent.click(
    screen.getByRole('menuitem', { name: label('graphInputText') })
  )
  fireEvent.change(
    screen.getByRole('textbox', {
      name: text(CANVAS_NODE_KEYS.textPlaceholder),
    }),
    { target: { value: 'An owned input' } }
  )
  expect(active()?.independent?.nodes[0]?.text).toBe('An owned input')
  const id = active()?.id
  view.unmount()
  await useDemoStore.persist.rehydrate()
  mount()
  expect(active()?.id).toBe(id)
  expect(
    screen.getByRole('textbox', {
      name: text(CANVAS_NODE_KEYS.textPlaceholder),
    })
  ).toHaveValue('An owned input')
})
it('actual Main renames only the latest representative and deletes all own canvas versions without reviving PPT collisions', async () => {
  seed('old', 'wuxianhuabu1', 'shared', 'Old version', 1)
  seed('latest', 'wuxianhuabu1', 'shared', 'Latest canvas', 2)
  seed('other', 'wuxianhuabu1', 'different', 'Other canvas', 3)
  seed('ppt', 'ppt', 'shared', 'PPT collision', 4)
  const corrupt = seed(
    'corrupt',
    'wuxianhuabu1',
    'shared',
    'Invalid version',
    0
  )
  if (corrupt.independent) {
    useDemoStore.getState().updateAgentRun(corrupt.id, {
      independent: {
        ...corrupt.independent,
        form: { ...corrupt.independent.form, count: Number.NaN },
      },
    })
  }
  useDemoStore.setState({ activeAgentRunId: 'latest' })
  const view = mount()
  fireEvent.click(
    screen.getByRole('button', { name: label('directoryHistory') })
  )
  fireEvent.click(
    screen.getByRole('button', {
      name: `${label('directoryRename')}: Latest canvas`,
    })
  )
  let dialog = screen.getByRole('dialog')
  fireEvent.change(within(dialog).getByRole('textbox'), {
    target: { value: 'Renamed group' },
  })
  fireEvent.click(within(dialog).getByRole('button', { name: label('save') }))
  expect(
    useDemoStore.getState().agentRuns.find((run) => run.id === 'old')
      ?.independent?.form.title
  ).toBe('Old version')
  expect(
    useDemoStore.getState().agentRuns.find((run) => run.id === 'latest')
      ?.independent?.form.title
  ).toBe('Renamed group')
  fireEvent.click(
    screen.getByRole('button', {
      name: `${label('directoryDeleteCanvas')}: Renamed group`,
    })
  )
  dialog = screen.getByRole('dialog')
  fireEvent.click(
    within(dialog).getByRole('button', { name: label('directoryDeleteCanvas') })
  )
  expect(
    useDemoStore
      .getState()
      .agentRuns.map((run) => run.id)
      .sort()
  ).toEqual(['other', 'ppt'])
  expect(useDemoStore.getState().activeAgentRunId).toBeNull()
  view.unmount()
  await useDemoStore.persist.rehydrate()
  mount()
  expect(
    useDemoStore
      .getState()
      .agentRuns.map((run) => run.id)
      .sort()
  ).toEqual(['other', 'ppt'])
})
it('actual version selection keeps its original Run ID while title and folder changes affect only the newest representative', () => {
  seed('old', 'wuxianhuabu1', 'same', 'Old version', 1, [
    node('old-text', 'text'),
  ])
  seed('latest', 'wuxianhuabu1', 'same', 'Latest version', 2, [
    node('new-text', 'text'),
  ])
  useDemoStore.setState({ activeAgentRunId: 'latest' })
  mount()
  fireEvent.click(screen.getByRole('button', { name: label('localVersions') }))
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: /^Old version/,
    })
  )
  expect(active()?.id).toBe('old')
  fireEvent.change(
    screen.getByRole('textbox', { name: label('createCanvasName') }),
    { target: { value: 'Current canvas name' } }
  )
  expect(active()?.independent?.form.title).toBe('Old version')
  expect(
    useDemoStore.getState().agentRuns.find((run) => run.id === 'latest')
      ?.independent?.form.title
  ).toBe('Current canvas name')
  fireEvent.click(
    screen.getByRole('button', { name: label('directoryHistory') })
  )
  fireEvent.click(
    screen.getByRole('button', {
      name: `${label('moveFolder')}: Current canvas name`,
    })
  )
  const dialog = screen.getByRole('dialog')
  fireEvent.change(
    within(dialog).getByRole('textbox', { name: label('folderName') }),
    { target: { value: 'Owned folder' } }
  )
  fireEvent.click(within(dialog).getByRole('button', { name: label('save') }))
  expect(
    useDemoStore.getState().agentRuns.find((run) => run.id === 'latest')
      ?.independent?.form.canvasFolder
  ).toBe('Owned folder')
  expect(active()?.independent?.form.canvasFolder ?? '').toBe('')
  expect(active()?.id).toBe('old')
})
it('actual mixed graph text node completes without creating media tasks and binds only its own result', () => {
  const other = {
    id: 'existing-image',
    kind: 'image' as const,
    nodeId: 'picture',
    mime: 'image/png',
    url: '/existing.png',
    assetId: 'existing',
    language: 'fr',
  }
  const run = seed('graph', 'wuxianhuabu1', 'mixed', 'Mixed graph', 1, [
    node('text', 'text'),
    node('picture', 'image'),
  ])
  if (!run.independent) throw new Error('Missing graph')
  useDemoStore.getState().updateAgentRun(run.id, {
    independent: { ...run.independent, outputs: [other] },
  })
  useDemoStore.setState({ activeAgentRunId: run.id })
  const view = mount()
  runNode(view.container, 'text')
  expect(active()?.status).toBe('complete')
  expect(useDemoStore.getState().tasks).toHaveLength(0)
  expect(
    active()?.independent?.outputs.find((output) => output.nodeId === 'text')
      ?.kind
  ).toBe('text')
  expect(active()?.independent?.outputs).toContainEqual(other)
})
it('actual media node uses the existing engine and settles its original Run after another canvas is selected', async () => {
  seed('graph', 'wuxianhuabu1', 'original', 'Original canvas', 1, [
    node('picture', 'image'),
    node('other-text', 'text'),
  ])
  seed('other', 'wuxianhuabu1', 'other', 'Other canvas', 2, [
    node('other-picture', 'image'),
  ])
  useDemoStore.setState({ activeAgentRunId: 'graph' })
  const view = mount()
  runNode(view.container, 'picture')
  const original = active()
  expect(original?.status).toBe('pending')
  expect(useDemoStore.getState().tasks).toHaveLength(1)
  expect(useDemoStore.getState().tasks[0]?.params.sourceRunId).toBe(
    original?.id
  )
  act(() => useDemoStore.setState({ activeAgentRunId: 'other' }))
  await waitFor(
    () =>
      expect(
        useDemoStore.getState().agentRuns.find((run) => run.id === original?.id)
          ?.status
      ).toBe('complete'),
    { timeout: 12000 }
  )
  const output = useDemoStore
    .getState()
    .agentRuns.find((run) => run.id === original?.id)
    ?.independent?.outputs.find((output) => output.kind === 'image')
  expect(output).toMatchObject({
    nodeId: 'picture',
    kind: 'image',
    mime: 'image/png',
    language: 'en',
  })
  expect(output?.assetId).toBeTruthy()
  expect(output?.fixtureId).toBeTruthy()
  expect(active()?.id).toBe('other')
  expect(active()?.independent?.outputs).toEqual([])
})
it('actual pending Canvas blocks a stale node edit while permitting history and group deletion cancels only its media task', () => {
  seed('graph', 'wuxianhuabu1', 'same', 'Pending canvas', 1, [
    node('picture', 'image'),
  ])
  seed('old', 'wuxianhuabu1', 'same', 'Old canvas', 0)
  seed('ppt', 'ppt', 'same', 'PPT collision', 2)
  useDemoStore.setState({ activeAgentRunId: 'graph' })
  const view = mount()
  const input = screen.getByRole('textbox', {
    name: text(CANVAS_NODE_KEYS.prompt),
  })
  runNode(view.container, 'picture')
  const pending = active(),
    before = JSON.stringify(pending?.independent)
  fireEvent.change(input, { target: { value: 'Must not resurrect' } })
  expect(JSON.stringify(active()?.independent)).toBe(before)
  expect(view.container.querySelector('[inert]')).toBeNull()
  fireEvent.click(
    screen.getByRole('button', { name: label('directoryHistory') })
  )
  fireEvent.click(
    screen.getByRole('button', {
      name: `${label('directoryDeleteCanvas')}: Pending canvas`,
    })
  )
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: label('directoryDeleteCanvas'),
    })
  )
  expect(useDemoStore.getState().agentRuns.map((run) => run.id)).toEqual([
    'ppt',
  ])
  expect(useDemoStore.getState().tasks[0]?.status).toBe('cancelled')
})
it('actual Canvas asset callback probes and reuses canonical assets without writing a second Blob', async () => {
  seed('graph', 'wuxianhuabu1', 'assets', 'Assets canvas', 1)
  useDemoStore.setState({ activeAgentRunId: 'graph' })
  const asset = {
    id: 'library-image',
    name: 'reference.png',
    kind: 'image' as const,
    mime: 'image/png',
    size: 12,
    createdAt: 1,
    url: '/reference.png',
    source: 'upload' as const,
  }
  useDemoStore.getState().addAsset(asset)
  const view = mount()
  const host = view.container.querySelector<HTMLElement>('.canvas-source-host')
  if (!host) throw new Error('Missing actual Canvas source host')
  fireEvent.click(
    within(host).getByRole('button', { name: label('graphAssets') })
  )
  await act(async () => {
    window.dispatchEvent(new CustomEvent(REUSE_ASSET_EVENT, { detail: asset }))
  })
  await waitFor(() =>
    expect(active()?.independent?.materials[0]?.assetId).toBe(asset.id)
  )
  expect(blobs.saveAssetBlob).not.toHaveBeenCalled()
  expect(useDemoStore.getState().assets).toHaveLength(1)
})
it('does not cancel another canvas or unproven legacy task when raw task IDs are wrongly referenced by the deleted group', () => {
  seed('graph', 'wuxianhuabu1', 'same', 'Owned group', 1, [
    node('picture', 'image'),
  ])
  seed('other', 'wuxianhuabu1', 'other', 'Other canvas', 2)
  useDemoStore.setState({ activeAgentRunId: 'graph' })
  const view = mount()
  runNode(view.container, 'picture')
  const owned = active(),
    ownTask = useDemoStore.getState().tasks[0]
  const model = MODELS.find((model) => model.category === 'image')
  if (!model || !owned?.independent || !ownTask) {
    throw new Error('Missing actual engine context')
  }
  const snapshot = owned.independent
  const foreign = startMediaTask({
    category: 'image',
    modelId: model.id,
    prompt: 'Other canvas',
    materials: [],
    params: { sourceAgent: 'wuxianhuabu1', sourceRunId: 'other' },
  })
  const legacy = startMediaTask({
    category: 'image',
    modelId: model.id,
    prompt: 'Unproven legacy',
    materials: [],
    params: { sourceAgent: 'wuxianhuabu1' },
  })
  act(() =>
    useDemoStore.getState().updateAgentRun(owned.id, {
      independent: {
        ...snapshot,
        form: {
          ...snapshot.form,
          mediaTaskIds: JSON.stringify([ownTask.id, foreign, legacy]),
        },
      },
    })
  )
  fireEvent.click(
    screen.getByRole('button', { name: label('directoryHistory') })
  )
  fireEvent.click(
    screen.getByRole('button', {
      name: `${label('directoryDeleteCanvas')}: Owned group`,
    })
  )
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: label('directoryDeleteCanvas'),
    })
  )
  expect(
    useDemoStore.getState().tasks.find((task) => task.id === ownTask.id)?.status
  ).toBe('cancelled')
  expect(
    useDemoStore.getState().tasks.find((task) => task.id === foreign)?.status
  ).not.toBe('cancelled')
  expect(
    useDemoStore.getState().tasks.find((task) => task.id === legacy)?.status
  ).not.toBe('cancelled')
  expect(useDemoStore.getState().agentRuns.map((run) => run.id)).toEqual([
    'other',
  ])
})
it.each([2, 5])(
  'actual Main produces %s model answers plus typed summary using only family-wide context and restores them',
  async (count) => {
    useDemoStore.setState({ activeAgentId: 'duomoxing' })
    const models = MODELS.filter((model) => model.category === 'chat').slice(
      0,
      count
    )
    const role = SKILLS[0],
      skill = SKILLS[1]
    if (!role || !skill) throw new Error('Expected actual skill catalog')
    const state = independentInitial('duomoxing')
    state.models = models.map((model) => model.id)
    state.form = {
      ...state.form,
      prompt: 'An original multi-model question',
      summary: true,
      summaryModel: models[0]?.id ?? '',
      multiRole: role.id,
      multiSkills: JSON.stringify([skill.id]),
      multiChannel: 'smart_speed',
    }
    useDemoStore.getState().addAgentRun({
      id: 'duo',
      agentId: 'duomoxing',
      input: 'Question',
      stage: 0,
      status: 'complete',
      automatic: false,
      createdAt: 1,
      pages: 1,
      independent: state,
    })
    useDemoStore.setState({ activeAgentRunId: 'duo' })
    const globals = {
      activeModelId: useDemoStore.getState().activeModelId,
      residentSkillId: useDemoStore.getState().residentSkillId,
      selectedSkillIds: useDemoStore.getState().selectedSkillIds,
      channelStrategy: useDemoStore.getState().channelStrategy,
    }
    const view = mount('duomoxing')
    fireEvent.click(screen.getByRole('button', { name: text('chat.send') }))
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: text('ind.confirmGenerate'),
      })
    )
    const result = active()
    expect(result?.id).not.toBe('duo')
    expect(result?.status).toBe('complete')
    expect(result?.independent?.outputs).toHaveLength(count + 1)
    expect(
      result?.independent?.outputs
        .filter((output) => output.id !== 'summary')
        .map((output) => output.modelId)
    ).toEqual(state.models)
    for (const output of result?.independent?.outputs ?? []) {
      expect(output.text).toContain(role.name)
      expect(output.text).toContain(skill.name)
      expect(output.text).toContain(text('channel.speed'))
    }
    expect(
      result?.independent?.outputs.find((output) => output.id === 'summary')
        ?.modelId
    ).toBe(models[0]?.id)
    expect(useDemoStore.getState()).toMatchObject(globals)
    expect(useDemoStore.getState().tasks).toHaveLength(0)
    const saved = JSON.parse(JSON.stringify(result?.independent))
    view.unmount()
    await useDemoStore.persist.rehydrate()
    mount('duomoxing')
    expect(active()?.independent).toEqual(saved)
  }
)
