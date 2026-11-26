import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  independentInitial,
  isSourceIndependentSnapshot,
  type IndependentNode,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import { translate } from '../../../i18n/messages'
import { CANVAS_KEYS } from '../../../i18n/source-canvas-messages'
import { useDemoStore } from '../../../store'
import {
  canvasConnectionAllowed,
  canvasLocalJSON,
  parseCanvasLocalJSON,
  CANVAS_LOCAL_LIMITS,
} from '../canvas-local'
import {
  CanvasSourceWorkspace,
  type CanvasSourceProps,
} from '../canvas-workspace'

const initialStore = useDemoStore.getState()
const label = (key: keyof typeof CANVAS_KEYS) =>
  translate(CANVAS_KEYS[key], useDemoStore.getState().language)
const generate = vi.fn(),
  upload = vi.fn(),
  assets = vi.fn(),
  sourceImport = vi.fn()
function requiredSnapshot(
  value: SourceIndependentSnapshot | undefined
): SourceIndependentSnapshot {
  if (!value) {
    throw new Error('Expected the actual Canvas snapshot')
  }
  return value
}
function localFileInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>('input[type=file]')
  if (!input) {
    throw new Error('Expected the actual local JSON file input')
  }
  return input
}
function current() {
  const store = useDemoStore.getState()
  return store.agentRuns.find((run) => run.id === store.activeAgentRunId)
    ?.independent
}
function ownRuns(id: string) {
  return useDemoStore
    .getState()
    .agentRuns.filter((run) => run.agentId === id && run.independent)
    .sort((a, b) => b.createdAt - a.createdAt)
}
function Harness({ id }: { id: 'wuxianhuabu' | 'wuxianhuabu1' }) {
  const runs = useDemoStore((s) => s.agentRuns),
    activeId = useDemoStore((s) => s.activeAgentRunId)
  const run = runs.find((run) => run.id === activeId && run.agentId === id)
  const state = run?.independent || independentInitial(id)
  const directory = [
    ...new Map(
      runs
        .filter((run) => run.agentId === id && run.independent)
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((run) => {
          const snapshot = requiredSnapshot(run.independent)
          return [
            String(snapshot.form.canvasId),
            {
              id: String(snapshot.form.canvasId),
              name: String(snapshot.form.title),
              createdAt: run.createdAt,
              folder: String(snapshot.form.canvasFolder || ''),
            },
          ] as const
        })
    ).values(),
  ]
  const patch = (changes: Partial<SourceIndependentSnapshot>) => {
    const store = useDemoStore.getState(),
      active = store.agentRuns.find(
        (run) => run.id === store.activeAgentRunId && run.agentId === id
      )
    if (active?.independent) {
      store.updateAgentRun(active.id, {
        independent: { ...active.independent, ...changes },
      })
    }
  }
  const props: CanvasSourceProps = {
    id,
    state,
    patch,
    field: (key, value) => {
      const latest = current() || state
      patch({ form: { ...latest.form, [key]: value } })
    },
    materials: [],
    onRequestGenerate: generate,
    onOpenUpload: upload,
    onOpenAssets: assets,
    onOpenSourceImport: sourceImport,
    canvases: directory,
    activeCanvasId: run ? String(state.form.canvasId) : undefined,
    activeHistoryId: run?.id,
    canvasHistory: runs
      .filter(
        (record) =>
          record.agentId === id &&
          record.independent?.form.canvasId === state.form.canvasId
      )
      .map((record) => ({
        id: record.id,
        name: record.input,
        createdAt: record.createdAt,
      })),
    onSelectCanvasHistory: (runId) => {
      const selected = useDemoStore
        .getState()
        .agentRuns.find(
          (record) =>
            record.id === runId &&
            record.agentId === id &&
            record.independent?.form.canvasId === state.form.canvasId
        )
      if (selected) useDemoStore.setState({ activeAgentRunId: selected.id })
    },
    onMoveCanvas: (canvasId, folder) => {
      const record = ownRuns(id).find(
        (record) => record.independent?.form.canvasId === canvasId
      )
      if (record?.independent) {
        useDemoStore.getState().updateAgentRun(record.id, {
          independent: {
            ...record.independent,
            form: { ...record.independent.form, canvasFolder: folder },
          },
        })
      }
    },
    onCreateCanvas: (name, graph) => {
      const store = useDemoStore.getState(),
        canvasId = `canvas-${store.agentRuns.length}`,
        runId = `run-${store.agentRuns.length}`
      store.addAgentRun({
        id: runId,
        agentId: id,
        input: name,
        status: 'complete',
        stage: 0,
        automatic: false,
        createdAt: Date.now(),
        pages: 1,
        independent: {
          ...independentInitial(id),
          ...graph,
          form: { ...independentInitial(id).form, title: name, canvasId },
        },
      })
      useDemoStore.setState({ activeAgentRunId: runId })
    },
    onSelectCanvas: (canvasId) => {
      const record = ownRuns(id).find(
        (run) => run.independent?.form.canvasId === canvasId
      )
      if (record) useDemoStore.setState({ activeAgentRunId: record.id })
    },
    onRenameCanvas: (canvasId, name) => {
      const store = useDemoStore.getState(),
        record = ownRuns(id).find(
          (run) => run.independent?.form.canvasId === canvasId
        )
      if (record?.independent) {
        store.updateAgentRun(record.id, {
          independent: {
            ...record.independent,
            form: { ...record.independent.form, title: name },
          },
        })
      }
    },
    onDeleteCanvas: (canvasId) => {
      const store = useDemoStore.getState()
      for (const record of store.agentRuns) {
        if (
          record.agentId === id &&
          record.independent?.form.canvasId === canvasId
        ) {
          store.deleteAgentRun(record.id)
        }
      }
    },
  }
  return <CanvasSourceWorkspace {...props} />
}
beforeEach(() => {
  useDemoStore.setState({
    ...initialStore,
    agentRuns: [],
    activeAgentRunId: null,
    language: 'en',
  })
  generate.mockClear()
  upload.mockClear()
  assets.mockClear()
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  })
})
afterEach(() => {
  cleanup()
  useDemoStore.setState(initialStore)
})
function create(name: string, old = false) {
  fireEvent.click(
    screen.getByRole('button', { name: label('directoryNewCanvas') })
  )
  fireEvent.change(
    screen.getByRole('textbox', { name: label('createCanvasName') }),
    { target: { value: name } }
  )
  fireEvent.click(
    screen.getByRole('button', {
      name: label(old ? 'createBlankCanvas' : 'createConfirmCreate'),
    })
  )
}

describe('Source Canvas component with existing AgentRun store and real UI controls', () => {
  it('keeps both canvas landing configuration icons in their workspace positioning context', () => {
    for (const id of ['wuxianhuabu', 'wuxianhuabu1'] as const) {
      cleanup()
      const view = render(<Harness id={id} />)
      const config = screen.getByRole('button', {
        name: label('heroModelConfigurationCommonToAllCanvases'),
      })
      expect(config.parentElement?.classList.contains('canvas-workspace')).toBe(
        true
      )
      expect(config.textContent).toBe('')
      expect(config.getAttribute('title')).toBe(
        label('heroModelConfigurationCommonToAllCanvases')
      )
      expect(config.querySelector('svg')?.getAttribute('width')).toBe(
        id === 'wuxianhuabu' ? '15' : '16'
      )
      expect(
        view.container.querySelector('.canvas-view-actions .global-config-btn')
      ).toBeNull()
      fireEvent.click(config)
      expect(
        screen.getByRole('dialog', {
          name: label('settingsGlobalModelConfiguration'),
        })
      ).toBeTruthy()
    }
  })

  it('opens the Source import dialog through its parent while keeping local JSON separate', () => {
    sourceImport.mockClear()
    render(<Harness id='wuxianhuabu1' />)
    create('Import boundary')
    fireEvent.click(
      screen.getByRole('button', {
        name: translate('agent.canvas.huaBu.huaBu.importCanvas', 'en'),
      })
    )
    expect(sourceImport).toHaveBeenCalledTimes(1)
    expect(
      screen.getByRole('button', { name: label('localImport') })
    ).toBeTruthy()
    expect(current()?.nodes).toEqual([])
    expect(generate).not.toHaveBeenCalled()
  })
  it('deletes the whole explicitly selected canvas history group without revival after rehydrate or touching another canvas/PPT', async () => {
    const seed = (
      runId: string,
      agentId: string,
      canvasId: string,
      title: string,
      createdAt: number
    ) =>
      useDemoStore.getState().addAgentRun({
        id: runId,
        agentId,
        input: title,
        status: 'complete',
        stage: 0,
        automatic: false,
        pages: 1,
        createdAt,
        independent: {
          ...independentInitial(agentId),
          form: { ...independentInitial(agentId).form, canvasId, title },
        },
      })
    seed('older', 'wuxianhuabu1', 'shared', 'Old history', 1)
    seed('latest', 'wuxianhuabu1', 'shared', 'Latest canvas', 2)
    seed('other', 'wuxianhuabu1', 'different', 'Other canvas', 3)
    seed('ppt-history', 'ppt', 'shared', 'PPT history', 4)
    useDemoStore.setState({ activeAgentRunId: 'latest' })
    const mounted = render(<Harness id='wuxianhuabu1' />)
    fireEvent.click(
      screen.getByRole('button', { name: label('directoryHistory') })
    )
    expect(screen.queryByRole('button', { name: 'Old history' })).toBeNull()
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
      requiredSnapshot(
        useDemoStore.getState().agentRuns.find((run) => run.id === 'older')
          ?.independent
      ).form.title
    ).toBe('Old history')
    expect(
      requiredSnapshot(
        useDemoStore.getState().agentRuns.find((run) => run.id === 'latest')
          ?.independent
      ).form.title
    ).toBe('Renamed group')
    fireEvent.click(
      screen.getByRole('button', {
        name: `${label('directoryDeleteCanvas')}: Renamed group`,
      })
    )
    dialog = screen.getByRole('dialog')
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: label('directoryDeleteCanvas'),
      })
    )
    expect(
      useDemoStore
        .getState()
        .agentRuns.map((run) => run.id)
        .sort()
    ).toEqual(['other', 'ppt-history'])
    mounted.unmount()
    await useDemoStore.persist.rehydrate()
    render(<Harness id='wuxianhuabu1' />)
    fireEvent.click(
      screen.getByRole('button', { name: label('directoryHistory') })
    )
    expect(screen.queryByRole('button', { name: 'Old history' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Renamed group' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Other canvas' })).toBeTruthy()
    expect(
      useDemoStore.getState().agentRuns.find((run) => run.id === 'ppt-history')
    ).toBeTruthy()
  })
  it('closes and cancels the new Source create dialog, rejects an empty name and applies a labelled local template', async () => {
    render(<Harness id='wuxianhuabu1' />)
    fireEvent.click(
      screen.getByRole('button', { name: label('directoryNewCanvas') })
    )
    let dialog = screen.getByRole('dialog')
    expect(dialog.classList.contains('dialog-box')).toBe(true)
    expect(dialog.hasAttribute('data-v-81f34043')).toBe(true)
    fireEvent.click(
      within(dialog).getByRole('button', { name: label('graphClose') })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(
      screen.getByRole('button', { name: label('directoryNewCanvas') })
    )
    dialog = screen.getByRole('dialog')
    fireEvent.change(
      within(dialog).getByRole('textbox', { name: label('createCanvasName') }),
      { target: { value: ' ' } }
    )
    expect(
      within(dialog)
        .getByRole('button', { name: label('createConfirmCreate') })
        .hasAttribute('disabled')
    ).toBe(true)
    fireEvent.change(
      within(dialog).getByRole('textbox', { name: label('createCanvasName') }),
      { target: { value: 'Local template' } }
    )
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: new RegExp(label('createSystemTemplate')),
      })
    )
    fireEvent.click(
      within(dialog).getByRole('button', { name: label('videoTemplate') })
    )
    fireEvent.click(
      within(dialog).getByRole('button', { name: label('createConfirmCreate') })
    )
    expect(requiredSnapshot(current()).nodes.map((node) => node.kind)).toEqual([
      'image',
      'video',
    ])
    expect(requiredSnapshot(current()).edges).toHaveLength(1)
    expect(requiredSnapshot(current()).outputs).toEqual([])
    expect(generate.mock.calls).toHaveLength(0)
  })
  it.each(['wuxianhuabu', 'wuxianhuabu1'] as const)(
    'creates, edits, restores and deletes an owned %s canvas',
    (id) => {
      const mounted = render(<Harness id={id} />)
      expect(mounted.container.querySelector('.ability-grid')).toBeTruthy()
      expect(
        mounted.container.querySelector('.logo-core img')?.getAttribute('src')
      ).toBe('/llm-demo/source/wuxianhuabu.svg')
      create('Alpha', id === 'wuxianhuabu')
      expect(current()?.form.title).toBe('Alpha')
      fireEvent.click(
        screen.getByRole('button', { name: label('graphInputModule') })
      )
      fireEvent.click(
        screen.getByRole('menuitem', { name: label('graphInputText') })
      )
      const first = requiredSnapshot(current()).nodes[0]
      expect(
        mounted.container
          .querySelector(`[data-node-id="${first.id}"] .node-shell`)
          ?.hasAttribute(
            id === 'wuxianhuabu' ? 'data-v-dcb5cb28' : 'data-v-c88326f6'
          )
      ).toBe(true)
      fireEvent.change(
        screen.getByRole('textbox', {
          name: `${label('nodeContent')}: ${label('graphInputText')}`,
        }),
        { target: { value: 'An original canvas prompt\nwith a real newline' } }
      )
      expect(requiredSnapshot(current()).nodes[0].text).toContain('\n')
      fireEvent.click(
        screen.getByRole('button', {
          name: `${label('nodeName')}: ${label('graphInputText')}`,
        })
      )
      fireEvent.keyDown(
        screen.getByRole('region', { name: label('heroInfiniteCanvas') }),
        { key: 'ArrowRight' }
      )
      expect(requiredSnapshot(current()).nodes[0].x).toBe(first.x + 10)
      const header = screen.getByRole('button', {
        name: `${label('nodeName')}: ${label('graphInputText')}`,
      })
      const stage = screen.getByRole('region', {
        name: label('heroInfiniteCanvas'),
      })
      fireEvent.pointerDown(header, {
        button: 0,
        pointerId: 1,
        clientX: 100,
        clientY: 100,
      })
      fireEvent.pointerMove(stage, { pointerId: 1, clientX: 140, clientY: 125 })
      fireEvent.pointerUp(stage, { pointerId: 1 })
      expect(requiredSnapshot(current()).nodes[0].x).toBe(first.x + 50)
      fireEvent.click(
        screen.getByRole('button', { name: label('graphZoomIn') })
      )
      expect(requiredSnapshot(current()).form.zoom).toBe(105)
      fireEvent.click(
        screen.getByRole('button', { name: label('graphOutputModule') })
      )
      fireEvent.click(
        screen.getByRole('menuitem', {
          name: label('graphDefaultImageGenerationName'),
        })
      )
      const second = requiredSnapshot(current()).nodes[1]
      fireEvent.click(
        screen.getByRole('button', {
          name: `${label('outputPort')}: ${label('graphInputText')}`,
        })
      )
      fireEvent.click(
        screen.getByRole('button', {
          name: `${label('inputPort')}: ${label('graphDefaultImageGenerationName')}`,
        })
      )
      expect(requiredSnapshot(current()).edges).toEqual([
        { from: first.id, to: second.id },
      ])
      fireEvent.click(
        screen.getByRole('button', {
          name: `${label('outputPort')}: ${label('graphDefaultImageGenerationName')}`,
        })
      )
      fireEvent.click(
        screen.getByRole('button', {
          name: `${label('inputPort')}: ${label('graphInputText')}`,
        })
      )
      expect(requiredSnapshot(current()).edges).toHaveLength(1)
      expect(screen.getByRole('status').textContent).toBe(
        label('graphConnectWouldCreateCycle')
      )
      fireEvent.change(
        screen.getByRole('textbox', {
          name: `${label('nodeContent')}: ${label('graphDefaultImageGenerationName')}`,
        }),
        { target: { value: 'Draw the connected scene' } }
      )
      const imageNode = mounted.container.querySelector<HTMLElement>(
        `[data-node-id="${second.id}"]`
      )
      if (!imageNode) throw new Error('Expected the created image node')
      expect(
        imageNode
          .querySelector('.node-shell')
          ?.hasAttribute(
            id === 'wuxianhuabu' ? 'data-v-ad6d35a3' : 'data-v-1b39368d'
          )
      ).toBe(true)
      fireEvent.click(
        within(imageNode as HTMLElement).getByRole('button', {
          name: label('graphRun'),
        })
      )
      expect(generate).toHaveBeenLastCalledWith('image')
      expect(requiredSnapshot(current()).form.activeStage).toBe(second.id)
      expect(requiredSnapshot(current()).form.prompt).toBe(
        'Draw the connected scene'
      )
      fireEvent.click(
        screen.getByRole('button', { name: label('graphUpload') })
      )
      expect(upload).toHaveBeenCalledOnce()
      fireEvent.click(
        screen.getByRole('button', { name: label('graphAssets') })
      )
      expect(assets).toHaveBeenCalledOnce()
      const snapshot = JSON.parse(JSON.stringify(current()))
      expect(isSourceIndependentSnapshot(snapshot)).toBe(true)
      mounted.unmount()
      render(<Harness id={id} />)
      expect(current()).toEqual(snapshot)
      expect(
        (
          screen.getByRole('textbox', {
            name: `${label('nodeContent')}: ${label('graphInputText')}`,
          }) as HTMLTextAreaElement
        ).value
      ).toBe('An original canvas prompt\nwith a real newline')
      fireEvent.click(
        screen.getByRole('button', { name: label('directoryHistory') })
      )
      fireEvent.change(
        screen.getByRole('textbox', {
          name: label('directorySearchCanvasPlaceholder'),
        }),
        { target: { value: 'absent' } }
      )
      expect(screen.queryByRole('button', { name: 'Alpha' })).toBeNull()
      fireEvent.change(
        screen.getByRole('textbox', {
          name: label('directorySearchCanvasPlaceholder'),
        }),
        { target: { value: 'Alpha' } }
      )
      fireEvent.click(
        screen.getByRole('button', {
          name: `${label('directoryRename')}: Alpha`,
        })
      )
      const dialog = screen.getByRole('dialog')
      fireEvent.change(within(dialog).getByRole('textbox'), {
        target: { value: 'Renamed' },
      })
      fireEvent.click(
        within(dialog).getByRole('button', { name: label('save') })
      )
      expect(requiredSnapshot(current()).form.title).toBe('Renamed')
      fireEvent.change(
        screen.getByRole('textbox', {
          name: label('directorySearchCanvasPlaceholder'),
        }),
        { target: { value: '' } }
      )
      create('Beta', id === 'wuxianhuabu')
      expect(requiredSnapshot(current()).nodes).toHaveLength(0)
      fireEvent.click(screen.getByRole('button', { name: 'Renamed' }))
      expect(requiredSnapshot(current()).nodes).toHaveLength(2)
      fireEvent.click(
        screen.getByRole('button', {
          name: `${label('directoryDeleteCanvas')}: Renamed`,
        })
      )
      fireEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: label('directoryDeleteCanvas'),
        })
      )
      expect(
        useDemoStore
          .getState()
          .agentRuns.some((run) => run.independent?.form.title === 'Renamed')
      ).toBe(false)
      expect(
        useDemoStore
          .getState()
          .agentRuns.some((run) => run.independent?.form.title === 'Beta')
      ).toBe(true)
    }
  )
  it('rejects self, missing, duplicate and indirect-cycle links without mutating the graph', () => {
    const nodes: IndependentNode[] = ['a', 'b', 'c'].map((id) => ({
        id,
        kind: 'text',
        text: '',
        x: 0,
        y: 0,
      })),
      edges = [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
      ]
    expect(canvasConnectionAllowed(nodes, edges, 'c', 'a')).toBe(false)
    expect(canvasConnectionAllowed(nodes, edges, 'a', 'a')).toBe(false)
    expect(canvasConnectionAllowed(nodes, edges, 'missing', 'c')).toBe(false)
    expect(canvasConnectionAllowed(nodes, edges, 'a', 'b')).toBe(false)
    expect(canvasConnectionAllowed(nodes, edges, 'a', 'c')).toBe(true)
    expect(edges).toHaveLength(2)
  })
  it('validates local JSON types, bounds, ownership-safe materials and graph structure without importing outputs or URLs', () => {
    const nodes: IndependentNode[] = [
      {
        id: 'a',
        kind: 'text',
        text: 'Line one\nLine two <script>not executable</script>',
        x: 20,
        y: 40,
        stage: 'input',
      },
      {
        id: 'b',
        kind: 'image',
        text: 'Draw',
        x: 400,
        y: 40,
        stage: 'generate',
      },
    ]
    const graph = { nodes, edges: [{ from: 'a', to: 'b' }] },
      valid = canvasLocalJSON(graph)
    expect(parseCanvasLocalJSON(valid).nodes[0].text).toBe(nodes[0].text)
    const base = JSON.parse(valid)
    const bad: unknown[] = [
      null,
      [],
      { ...base, schema: 'Source.unknown' },
      { ...base, url: 'https://example.com/file.svg' },
      { ...base, outputs: [] },
      { ...base, nodes: [{ ...nodes[0], kind: 'script' }] },
      { ...base, nodes: [{ ...nodes[0], x: -1 }] },
      { ...base, nodes: [{ ...nodes[0], y: Infinity }] },
      { ...base, nodes: [{ ...nodes[0], x: 100001 }] },
      {
        ...base,
        nodes: [
          { ...nodes[0], text: 'x'.repeat(CANVAS_LOCAL_LIMITS.text + 1) },
        ],
      },
      { ...base, nodes: [nodes[0], nodes[0]] },
      { ...base, edges: [{ from: 'a', to: 'missing' }] },
      { ...base, edges: [...graph.edges, { from: 'b', to: 'a' }] },
      { ...base, edges: [...graph.edges, ...graph.edges] },
      {
        ...base,
        nodes: [{ ...nodes[1], params: { assetId: 'unknown' } }],
        edges: [],
      },
      {
        ...base,
        nodes: [{ ...nodes[1], params: { url: 'javascript:alert(1)' } }],
        edges: [],
      },
      {
        ...base,
        nodes: [{ ...nodes[1], url: 'data:image/svg+xml,<svg/>' }],
        edges: [],
      },
    ]
    for (const value of bad) {
      expect(() => parseCanvasLocalJSON(JSON.stringify(value))).toThrow()
    }
    expect(() =>
      parseCanvasLocalJSON(
        '{"schema":"mowan.canvas.local.v1","nodes":[],"edges":[],"__proto__":{"polluted":true}}'
      )
    ).toThrow()
    expect('polluted' in {}).toBe(false)
    expect(() =>
      parseCanvasLocalJSON('é'.repeat(CANVAS_LOCAL_LIMITS.bytes / 2 + 1))
    ).toThrow(/bytes/)
    const materialJSON = canvasLocalJSON({
      nodes: [
        {
          ...nodes[1],
          params: { assetId: 'owned', title: 'Existing material' },
        },
      ],
      edges: [],
    })
    expect(
      parseCanvasLocalJSON(materialJSON, [
        { id: 'attachment', assetId: 'owned', kind: 'image' },
      ]).nodes[0].params?.assetId
    ).toBe('owned')
    expect(() =>
      parseCanvasLocalJSON(materialJSON, [
        { id: 'attachment', assetId: 'owned', kind: 'audio' },
      ])
    ).toThrow()
  })
  it('applies real Source behavior switches, numeric bounds, wheel pan/zoom, snap and space-drag through the local snapshot', async () => {
    render(<Harness id='wuxianhuabu1' />)
    create('Settings')
    fireEvent.click(
      screen.getByRole('button', { name: label('graphInputModule') })
    )
    fireEvent.click(
      screen.getByRole('menuitem', { name: label('graphInputText') })
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: label('settingsGlobalModelConfiguration'),
      })
    )
    let dialog = screen.getByRole('dialog')
    expect(dialog.classList.contains('pref-panel')).toBe(true)
    expect(dialog.hasAttribute('data-v-5f9383c3')).toBe(true)
    fireEvent.click(
      within(dialog).getByRole('switch', {
        name: label('settingsSnapNodesToGrid'),
      })
    )
    fireEvent.click(
      within(dialog).getByRole('button', { name: label('cancel') })
    )
    expect(requiredSnapshot(current()).form.canvasSnap).toBeUndefined()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(
      screen.getByRole('button', {
        name: label('settingsGlobalModelConfiguration'),
      })
    )
    dialog = screen.getByRole('dialog')
    for (const key of [
      'settingsSnapNodesToGrid',
      'settingsWheelPanCanvas',
      'settingsSpaceToDragCanvas',
      'settingsShowTutorialTips',
    ] as const) {
      fireEvent.click(within(dialog).getByRole('switch', { name: label(key) }))
    }
    expect(
      within(dialog)
        .getByRole('switch', { name: label('settingsZoomRequiresCtrl') })
        .getAttribute('aria-checked')
    ).toBe('true')
    expect(
      within(dialog)
        .getByRole('switch', { name: label('settingsZoomRequiresCtrl') })
        .hasAttribute('data-disabled')
    ).toBe(true)
    fireEvent.change(
      within(dialog).getByRole('spinbutton', {
        name: label('settingsMouseWheelZoomRatio'),
      }),
      { target: { value: '99' } }
    )
    expect(
      (within(dialog).getByRole('spinbutton') as HTMLInputElement).value
    ).toBe('50')
    fireEvent.change(within(dialog).getByRole('spinbutton'), {
      target: { value: '7' },
    })
    fireEvent.change(
      within(dialog).getByRole('combobox', {
        name: label('settingsBaseFontSize'),
      }),
      { target: { value: '18' } }
    )
    fireEvent.click(within(dialog).getByRole('button', { name: label('save') }))
    expect(requiredSnapshot(current()).form.canvasZoomStep).toBe(7)
    expect(requiredSnapshot(current()).form.canvasFont).toBe(18)
    expect(requiredSnapshot(current()).form.canvasSnap).toBe(true)
    expect(
      (
        document.querySelector('.canvas-native-graph') as HTMLElement
      ).style.getPropertyValue('--canvas-base-font')
    ).toBe('18px')
    const stage = screen.getByRole('region', {
      name: label('heroInfiniteCanvas'),
    })
    fireEvent.wheel(stage, { deltaY: 12 })
    expect(requiredSnapshot(current()).form.canvasPanY).toBe(-12)
    fireEvent.wheel(stage, { ctrlKey: true, deltaY: -10 })
    expect(requiredSnapshot(current()).form.zoom).toBe(107)
    fireEvent.pointerDown(stage, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(stage, { clientX: 130, clientY: 140 })
    fireEvent.pointerUp(stage)
    expect(requiredSnapshot(current()).form.canvasPanX || 0).toBe(0)
    fireEvent.keyDown(stage, { key: ' ' })
    fireEvent.pointerDown(stage, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(stage, { clientX: 130, clientY: 140 })
    fireEvent.pointerUp(stage)
    fireEvent.keyUp(stage, { key: ' ' })
    expect(requiredSnapshot(current()).form.canvasPanX).toBe(30)
    expect(requiredSnapshot(current()).form.canvasPanY).toBe(28)
    const header = screen.getByRole('button', {
      name: `${label('nodeName')}: ${label('graphInputText')}`,
    })
    fireEvent.pointerDown(header, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(stage, { clientX: 113, clientY: 113 })
    fireEvent.pointerUp(stage)
    expect(requiredSnapshot(current()).nodes[0].x % 20).toBe(0)
    expect(requiredSnapshot(current()).nodes[0].y % 20).toBe(0)
    expect(document.querySelector('.canvas-graph-help')).toBeNull()
  })
  it('copies Source memory marker, pastes fresh IDs with 44px offsets, and actually undoes/redoes edits without changing another run', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined),
      readText = vi.fn().mockResolvedValue('untrusted external clipboard')
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText, readText },
    })
    render(<Harness id='wuxianhuabu1' />)
    create('Clipboard')
    fireEvent.click(
      screen.getByRole('button', { name: label('graphInputModule') })
    )
    fireEvent.click(
      screen.getByRole('menuitem', { name: label('graphInputText') })
    )
    const first = { ...requiredSnapshot(current()).nodes[0] }
    fireEvent.change(
      screen.getByRole('textbox', {
        name: `${label('nodeContent')}: ${label('graphInputText')}`,
      }),
      { target: { value: 'Clipboard line one\nline two' } }
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: label('localCopy') }))
    })
    expect(writeText).toHaveBeenCalledWith('[lingke-canvas-nodes]')
    for (let number = 1; number <= 2; number++) {
      await act(async () => {
        fireEvent.click(
          screen.getByRole('button', { name: label('localPaste') })
        )
      })
      const dialog = screen.getByRole('dialog')
      fireEvent.click(
        within(dialog).getByRole('button', { name: label('applyGraph') })
      )
      expect(requiredSnapshot(current()).nodes[number].x).toBe(
        first.x + 44 * number
      )
      expect(requiredSnapshot(current()).nodes[number].text).toContain('\n')
    }
    expect(
      new Set(requiredSnapshot(current()).nodes.map((node) => node.id)).size
    ).toBe(3)
    expect(readText.mock.calls).toHaveLength(0)
    fireEvent.click(
      screen.getByRole('button', { name: label('graphUndoTitle') })
    )
    expect(requiredSnapshot(current()).nodes).toHaveLength(2)
    fireEvent.click(
      screen.getByRole('button', { name: label('graphRedoTitle') })
    )
    expect(requiredSnapshot(current()).nodes).toHaveLength(3)
  })
  it('moves only the latest canvas representative to a local folder and restores an existing own run without duplicating history', () => {
    const mounted = render(<Harness id='wuxianhuabu1' />)
    create('Folder canvas')
    const store = useDemoStore.getState(),
      latest = store.agentRuns[0]
    act(() => {
      store.addAgentRun({
        ...latest,
        id: 'older-folder-run',
        input: 'Older saved graph',
        createdAt: latest.createdAt - 1,
        independent: {
          ...requiredSnapshot(latest.independent),
          nodes: [{ id: 'oldnode', kind: 'text', text: 'Past', x: 10, y: 10 }],
          form: {
            ...requiredSnapshot(latest.independent).form,
            title: 'Original history',
          },
        },
      })
    })
    fireEvent.click(
      screen.getByRole('button', { name: label('directoryHistory') })
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: `${label('moveFolder')}: Folder canvas`,
      })
    )
    const dialog = screen.getByRole('dialog')
    fireEvent.change(
      within(dialog).getByRole('textbox', { name: label('folderName') }),
      { target: { value: 'Project α' } }
    )
    fireEvent.click(within(dialog).getByRole('button', { name: label('save') }))
    expect(
      requiredSnapshot(
        useDemoStore
          .getState()
          .agentRuns.find((record) => record.id === latest.id)?.independent
      ).form.canvasFolder
    ).toBe('Project α')
    expect(
      requiredSnapshot(
        useDemoStore
          .getState()
          .agentRuns.find((record) => record.id === 'older-folder-run')
          ?.independent
      ).form.canvasFolder
    ).toBeUndefined()
    fireEvent.change(
      screen.getByRole('combobox', { name: label('allFolders') }),
      { target: { value: 'folder:Project α' } }
    )
    expect(screen.getByRole('button', { name: 'Folder canvas' })).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', { name: label('localVersions') })
    )
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: /Older saved graph/,
      })
    )
    expect(useDemoStore.getState().activeAgentRunId).toBe('older-folder-run')
    expect(requiredSnapshot(current()).nodes[0].text).toBe('Past')
    expect(useDemoStore.getState().agentRuns).toHaveLength(2)
    mounted.unmount()
    render(<Harness id='wuxianhuabu1' />)
    expect(requiredSnapshot(current()).nodes[0].id).toBe('oldnode')
  })
  it('renames and removes a local old-Canvas folder while keeping every canvas and historical run', () => {
    render(<Harness id='wuxianhuabu' />)
    create('Folder group', true)
    fireEvent.click(
      screen.getByRole('button', { name: label('directoryHistory') })
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: `${label('moveFolder')}: Folder group`,
      })
    )
    let dialog = screen.getByRole('dialog')
    fireEvent.change(
      within(dialog).getByRole('textbox', { name: label('folderName') }),
      { target: { value: 'Old folder' } }
    )
    fireEvent.click(within(dialog).getByRole('button', { name: label('save') }))
    expect(document.querySelector('.mulu-item[data-v-fd273388]')).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', {
        name: `${label('directoryRenameFolder')}: Old folder`,
      })
    )
    dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'Renamed folder' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: label('save') }))
    expect(requiredSnapshot(current()).form.canvasFolder).toBe('Renamed folder')
    fireEvent.click(
      screen.getByRole('button', {
        name: `${label('directoryDeleteFolder')}: Renamed folder`,
      })
    )
    dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toContain(label('folderGroupingNote'))
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: label('directoryDeleteFolder'),
      })
    )
    expect(requiredSnapshot(current()).form.canvasFolder).toBe('')
    expect(useDemoStore.getState().agentRuns).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Folder group' })).toBeTruthy()
  })
  it('keeps a submitted pending snapshot immutable but permits editing again after completion', () => {
    const mounted = render(<Harness id='wuxianhuabu1' />)
    create('Pending graph')
    fireEvent.click(
      screen.getByRole('button', { name: label('graphInputModule') })
    )
    fireEvent.click(
      screen.getByRole('menuitem', { name: label('graphInputText') })
    )
    const store = useDemoStore.getState(),
      runId = store.activeAgentRunId,
      snapshot = structuredClone(current())
    if (!runId) {
      throw new Error('Expected the active Canvas Run')
    }
    act(() => store.updateAgentRun(runId, { status: 'pending' }))
    const stage = screen.getByRole('region', {
        name: label('heroInfiniteCanvas'),
      }),
      text = screen.getByRole('textbox', {
        name: `${label('nodeContent')}: ${label('graphInputText')}`,
      })
    expect(stage.hasAttribute('inert')).toBe(false)
    expect((text as HTMLTextAreaElement).readOnly).toBe(true)
    fireEvent.change(text, {
      target: { value: 'Must not overwrite submitted input' },
    })
    fireEvent.wheel(stage, { ctrlKey: true, deltaY: -20 })
    fireEvent.keyDown(stage, { key: 'Delete' })
    fireEvent.pointerDown(stage, { button: 0, clientX: 100, clientY: 100 })
    fireEvent.pointerMove(stage, { clientX: 130, clientY: 120 })
    fireEvent.pointerUp(stage)
    const read = vi.fn().mockResolvedValue('{}'),
      file = new File(['{}'], 'pending.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: read })
    fireEvent.change(localFileInput(mounted.container), {
      target: { files: [file] },
    })
    expect(current()).toEqual(snapshot)
    expect(read.mock.calls).toHaveLength(0)
    expect(
      mounted.container
        .querySelector('.canvas-native-viewport')
        ?.getAttribute('style')
    ).toContain('translate(30px,20px) scale(1.05)')
    act(() => store.updateAgentRun(runId, { status: 'complete' }))
    fireEvent.change(text, { target: { value: 'Allowed after completion' } })
    expect(requiredSnapshot(current()).nodes[0].text).toBe(
      'Allowed after completion'
    )
  })
  it('rejects non-JSON files, cancels replacement and confirms only the active graph without changing another saved canvas', async () => {
    const mounted = render(<Harness id='wuxianhuabu1' />)
    create('Import target')
    fireEvent.click(
      screen.getByRole('button', { name: label('graphInputModule') })
    )
    fireEvent.click(
      screen.getByRole('menuitem', { name: label('graphInputText') })
    )
    const store = useDemoStore.getState(),
      run = store.agentRuns[0],
      initial = structuredClone(requiredSnapshot(current()))
    initial.outputs = [
      {
        id: 'old-result',
        kind: 'text',
        text: 'Preserve until confirmation',
        nodeId: initial.nodes[0].id,
      },
    ]
    act(() => {
      store.updateAgentRun(run.id, { independent: initial })
      store.addAgentRun({
        ...run,
        id: 'other-import-canvas',
        independent: {
          ...structuredClone(initial),
          form: {
            ...initial.form,
            canvasId: 'untouched-canvas',
            title: 'Untouched',
          },
        },
      })
    })
    const untouched = JSON.stringify(
      useDemoStore
        .getState()
        .agentRuns.find((record) => record.id === 'other-import-canvas')
    )
    const input = localFileInput(mounted.container),
      read = vi.fn().mockResolvedValue('{}'),
      bad = new File(['{}'], 'not-json.html', { type: 'text/html' })
    Object.defineProperty(bad, 'text', { value: read })
    fireEvent.change(input, { target: { files: [bad] } })
    expect(read.mock.calls).toHaveLength(0)
    expect(requiredSnapshot(current()).outputs).toHaveLength(1)
    const json = canvasLocalJSON({
        nodes: [
          {
            id: 'imported',
            kind: 'text',
            text: 'Imported line one\nline two',
            x: 9000,
            y: 7000,
          },
        ],
        edges: [],
      }),
      file = new File([json], 'graph.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', { value: async () => json })
    await act(async () =>
      fireEvent.change(input, { target: { files: [file] } })
    )
    let dialog = screen.getByRole('dialog')
    fireEvent.click(
      within(dialog).getByRole('button', { name: label('cancel') })
    )
    expect(requiredSnapshot(current()).outputs).toHaveLength(1)
    expect(requiredSnapshot(current()).nodes[0].id).toBe(initial.nodes[0].id)
    await act(async () =>
      fireEvent.change(input, { target: { files: [file] } })
    )
    dialog = screen.getByRole('dialog')
    fireEvent.click(
      within(dialog).getByRole('button', { name: label('applyGraph') })
    )
    expect(requiredSnapshot(current()).nodes).toHaveLength(1)
    expect(requiredSnapshot(current()).nodes[0].text).toContain('\n')
    expect(requiredSnapshot(current()).outputs).toHaveLength(0)
    expect(
      Number(
        mounted.container
          .querySelector('.canvas-native-edges')
          ?.getAttribute('width')
      )
    ).toBe(9440)
    expect(
      Number(
        mounted.container
          .querySelector('.canvas-native-edges')
          ?.getAttribute('height')
      )
    ).toBe(7440)
    expect(
      JSON.stringify(
        useDemoStore
          .getState()
          .agentRuns.find((record) => record.id === 'other-import-canvas')
      )
    ).toBe(untouched)
  })
  it.each(['history', 'epoch', 'unmount'] as const)(
    'drops a late JSON read on %s ownership change',
    async (change) => {
      const mounted = render(<Harness id='wuxianhuabu1' />)
      create('Import owner')
      const store = useDemoStore.getState(),
        run = store.agentRuns[0]
      let resolve!: (text: string) => void
      const pending = new Promise<string>((done) => {
          resolve = done
        }),
        file = new File(['{}'], 'canvas.json', { type: 'application/json' })
      Object.defineProperty(file, 'text', { value: () => pending })
      fireEvent.change(localFileInput(mounted.container), {
        target: { files: [file] },
      })
      if (change === 'history') {
        act(() => {
          store.addAgentRun({
            ...run,
            id: 'restored-run',
            createdAt: run.createdAt - 1,
            independent: structuredClone(requiredSnapshot(run.independent)),
          })
          useDemoStore.setState({ activeAgentRunId: 'restored-run' })
        })
      }
      if (change === 'epoch') {
        act(() => useDemoStore.setState({ epoch: store.epoch + 1 }))
      }
      if (change === 'unmount') mounted.unmount()
      await act(async () => {
        resolve(
          canvasLocalJSON({
            nodes: [
              { id: 'late', kind: 'text', text: 'Never publish', x: 10, y: 10 },
            ],
            edges: [],
          })
        )
        await pending
      })
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(
        useDemoStore
          .getState()
          .agentRuns.every(
            (record) => requiredSnapshot(record.independent).nodes.length === 0
          )
      ).toBe(true)
    }
  )
})
