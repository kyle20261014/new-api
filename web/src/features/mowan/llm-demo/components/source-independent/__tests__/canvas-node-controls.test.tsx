import assert from 'node:assert/strict'

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MODELS } from '../../../data/catalog'
import {
  independentInitial,
  type IndependentNode,
  type IndependentOutput,
} from '../../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../../data/video-models'
import { translate } from '../../../i18n/messages'
import {
  CANVAS_NODE_KEYS as K,
  SOURCE_CANVAS_NODE_MESSAGES,
  type CanvasNodeMessageKey,
} from '../../../i18n/source-canvas-node-messages'
import { useDemoStore } from '../../../store'
import type { AttachmentRef } from '../../../types'
import {
  CanvasNodeControls,
  type CanvasNodeControlsProps,
} from '../canvas-node-controls'
import {
  CANVAS_NODE_SCOPES,
  canvasNodeCanGenerate,
  canvasNodeFieldParams,
  canvasNodeFieldValues,
  canvasNodeMaterialParams,
  canvasNodeMaterialPlans,
  canvasNodeMaterialLimit,
  canvasNodeModelParams,
  canvasNodeSafeMediaUrl,
  canvasNodeSelectedMaterials,
  canvasNodeStoryboardParams,
  canvasNodeStoryboardSegments,
  canvasNodeVisibleFields,
} from '../canvas-node-helpers'

const label = (key: CanvasNodeMessageKey) => translate(key, 'zhCN')
const generate = vi.fn()
const tool = vi.fn()
const upload = vi.fn()
const asset = (
  index: number,
  kind: IndependentNode['kind'] = 'image'
): AttachmentRef => ({
  id: `ref-${kind}-${index}`,
  assetId: `asset-${kind}-${index}`,
  name: `${kind}-${index}`,
  kind,
  mime: {
    image: 'image/png',
    video: 'video/mp4',
    audio: 'audio/mpeg',
    text: 'text/plain',
  }[kind],
  size: 123,
  url: `/llm-demo/fixtures/${{ image: 'sample.png', video: 'demo.mp4', audio: 'voice.mp3', text: 'sample.txt' }[kind]}`,
})
const node = (
  kind: IndependentNode['kind'],
  stage = 'generate'
): IndependentNode => ({
  id: 'node-owned',
  kind,
  stage,
  text: stage === 'input' ? 'Original content' : 'A local prompt',
  x: 80,
  y: 100,
  params: {},
})
function seed(
  value: IndependentNode,
  materials: AttachmentRef[] = [],
  outputs: IndependentOutput[] = [],
  id = 'run-owned'
) {
  const snapshot = {
    ...independentInitial('wuxianhuabu'),
    nodes: [value],
    materials,
    outputs,
  }
  useDemoStore.getState().addAgentRun({
    id,
    agentId: 'wuxianhuabu',
    input: value.text,
    stage: 0,
    status: 'complete',
    automatic: false,
    createdAt: 1,
    pages: 1,
    independent: snapshot,
  })
  useDemoStore.setState({ activeAgentRunId: id, activeAgentId: 'wuxianhuabu' })
}
function currentNode() {
  const value = useDemoStore
    .getState()
    .agentRuns.find(
      (run) => run.id === useDemoStore.getState().activeAgentRunId
    )?.independent?.nodes[0]
  assert(value, 'Expected current owned test node')
  return value
}
function Harness(extra: Partial<CanvasNodeControlsProps> = {}) {
  const run = useDemoStore((state) =>
    state.agentRuns.find((item) => item.id === state.activeAgentRunId)
  )
  const epoch = useDemoStore((state) => state.epoch)
  if (!run?.independent?.nodes[0]) return null
  const snapshot = run.independent
  const ownedId = run.id
  return (
    <CanvasNodeControls
      agentId='wuxianhuabu'
      node={snapshot.nodes[0]}
      materials={snapshot.materials}
      outputs={snapshot.outputs}
      ownerKey={`${run.agentId}:${run.id}:${epoch}`}
      readOnly={run.status === 'pending'}
      onPatchNode={(id, patch) => {
        const state = useDemoStore.getState()
        const owned = state.agentRuns.find((item) => item.id === ownedId)
        if (
          state.activeAgentRunId !== ownedId ||
          owned?.status === 'pending' ||
          !owned?.independent
        ) {
          return
        }
        state.updateAgentRun(ownedId, {
          independent: {
            ...owned.independent,
            nodes: owned.independent.nodes.map((item) =>
              item.id === id ? { ...item, ...patch } : item
            ),
          },
        })
      }}
      onNodeGenerate={generate}
      onRequestUpload={upload}
      onResultAction={tool}
      {...extra}
    />
  )
}
beforeEach(() => {
  localStorage.clear()
  useDemoStore.setState({
    agentRuns: [],
    activeAgentRunId: null,
    activeAgentId: 'wuxianhuabu',
    language: 'zhCN',
    assets: [],
    epoch: 0,
  })
  vi.clearAllMocks()
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('owned Canvas node controls', () => {
  it('renders eight real scopes, only text surfaces have text input, and keeps seven-tuples complete', () => {
    for (const kind of ['text', 'image', 'video', 'audio'] as const) {
      for (const stage of ['input', 'generate'] as const) {
        seed(node(kind, stage))
        const view = render(<Harness />)
        expect(
          view.container.querySelector(
            `[data-v-${CANVAS_NODE_SCOPES.old[stage][kind]}]`
          ) !== null
        ).toBe(true)
        expect(view.container.querySelector('textarea') !== null).toBe(
          stage === 'generate' || kind === 'text'
        )
        view.unmount()
      }
    }
    for (const tuple of Object.values(SOURCE_CANVAS_NODE_MESSAGES)) {
      expect(tuple).toHaveLength(7)
      for (const text of tuple) {
        expect(typeof text === 'string' && text.length > 0).toBe(true)
      }
    }
  })
  it('edits, counts, folds, expands with cancel/save and restores the actual persisted run', async () => {
    seed(node('text', 'input'))
    const view = render(<Harness />)
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Line one\nLine two' },
    })
    expect(currentNode()?.text).toBe('Line one\nLine two')
    fireEvent.click(
      screen.getByRole('button', { name: label('canvasNode.collapse') })
    )
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: label('canvasNode.expand') })
    )
    fireEvent.click(screen.getByRole('button', { name: label(K.preview) }))
    let dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'Cancelled' },
    })
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(currentNode()?.text).toBe('Line one\nLine two')
    fireEvent.click(screen.getByRole('button', { name: label(K.preview) }))
    dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'Saved\nnewlines' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: label(K.save) }))
    expect(currentNode()?.text).toBe('Saved\nnewlines')
    view.unmount()
    await useDemoStore.persist.rehydrate()
    render(<Harness />)
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(
      'Saved\nnewlines'
    )
  })
  it('resolves canonical owned references, enforces Source image/audio caps and removes without touching the asset library', () => {
    const images = Array.from({ length: 10 }, (_, index) => asset(index))
    let value = node('image', 'input')
    value = { ...value, params: canvasNodeMaterialParams(value, images) }
    expect(canvasNodeSelectedMaterials(value, images)).toHaveLength(9)
    const audios = Array.from({ length: 6 }, (_, index) =>
      asset(index, 'audio')
    )
    const audio = node('audio', 'input')
    expect(
      canvasNodeSelectedMaterials(
        { ...audio, params: canvasNodeMaterialParams(audio, audios) },
        audios
      )
    ).toHaveLength(5)
    seed(value, images)
    render(<Harness />)
    const first = images[0]
    fireEvent.click(
      screen.getAllByRole('button', {
        name: translate('canvasNode.removeMaterial', 'zhCN', {
          name: first.name,
        }),
      })[0]
    )
    expect(canvasNodeSelectedMaterials(currentNode(), images)).toHaveLength(8)
    expect(
      useDemoStore.getState().agentRuns[0].independent?.materials
    ).toHaveLength(10)
    expect(
      canvasNodeSelectedMaterials(
        {
          ...value,
          params: { assetId: first.assetId ?? first.id, assetIdsJSON: '[]' },
        },
        images
      )
    ).toHaveLength(0)
    expect(
      canvasNodeSelectedMaterials(
        { ...value, params: { assetIdsJSON: '["https://example.com/a"]' } },
        images
      )
    ).toHaveLength(0)
    expect(
      canvasNodeSelectedMaterials(
        { ...value, params: { assetIdsJSON: '["missing"]' } },
        images
      )
    ).toHaveLength(0)
  })
  it('opens actual model/parameter menus, preserves refs and clears incompatible model values', async () => {
    const image = asset(1)
    let value = node('image')
    value = {
      ...value,
      params: {
        title: 'Keep me',
        ...canvasNodeMaterialParams(
          { ...value, params: { modelId: 'image-001' } },
          [image]
        ),
        modelId: 'image-001',
        'modelParam.unknown': 'stale',
      },
    }
    seed(value, [image])
    render(<Harness />)
    const initialModel = MODELS.find((item) => item.id === 'image-001')
    assert(initialModel)
    fireEvent.click(screen.getByRole('button', { name: initialModel.name }))
    const choice = MODELS.find((item) => item.id === 'image-002')
    assert(choice)
    const menu = screen.getByRole('menu')
    const option = within(menu)
      .getAllByRole('menuitemradio')
      .find((item) => item.textContent?.includes(choice.name))
    assert(option)
    fireEvent.click(option)
    expect(currentNode()?.params?.modelId).toBe('image-002')
    expect(currentNode()?.params?.title).toBe('Keep me')
    expect(currentNode()?.params?.['modelParam.unknown']).toBeUndefined()
    expect(canvasNodeSelectedMaterials(currentNode(), [image])).toHaveLength(1)
    fireEvent.click(
      screen.getByRole('button', { name: label('canvasNode.capturedFields') })
    )
    expect(screen.getByRole('menu')).toBeDefined()
    expect(canvasNodeVisibleFields(currentNode()).length > 0).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
  })
  it('uses captured field dependencies rather than generic PPT fields', () => {
    let value = node('image')
    value = { ...value, params: canvasNodeModelParams(value, 'image-001') }
    const fields = canvasNodeVisibleFields(value)
    const ratio = fields.find((item) => item.key === 'ratio')
    if (ratio?.options.includes('自适应')) {
      value = {
        ...value,
        params: canvasNodeFieldParams(value, 'ratio', '自适应'),
      }
      expect(canvasNodeFieldValues(value).resolution).toBe('自适应')
    }
    const before = { ...value.params }
    expect(canvasNodeFieldParams(value, 'not-a-real-param', 'PPT')).toEqual(
      before
    )
    expect(
      Object.keys(value.params ?? {}).some((key) => /page|slide/i.test(key))
    ).toBe(false)
  })
  it('does not allow more assets than a captured slot capacity', () => {
    const entry = Object.entries(VIDEO_MODEL_CONFIGS).find(
      ([id, config]) =>
        MODELS.some((item) => item.id === id) &&
        config.materials.some(
          (slot) => slot.max === 1 && slot.accept === 'image'
        )
    )
    assert(entry)
    const value = {
      ...node('video'),
      params: canvasNodeModelParams(node('video'), entry[0]),
    }
    const slot = entry[1].materials.find(
      (item) => item.max === 1 && item.accept === 'image'
    )
    assert(slot)
    const images = [asset(1), asset(2)].map((item) => ({
      ...item,
      slot: slot.key,
    }))
    expect(canvasNodeCanGenerate(value, images)).toBe(false)
    seed(value)
    const openAssets = vi.fn()
    render(<Harness onOpenAssets={openAssets} />)
    fireEvent.click(
      screen.getByRole('button', {
        name: `${label('canvasNode.upload')} · ${translate('nav.image', 'zhCN')}`,
      })
    )
    expect(upload).toHaveBeenCalledWith('node-owned', 'image')
    fireEvent.click(
      screen.getByRole('button', {
        name: `${label(K.sourceAssets)} · ${translate('nav.image', 'zhCN')}`,
      })
    )
    expect(openAssets).toHaveBeenCalledWith('node-owned', 'image')
  })
  it('keeps Source count/storyboard/text branches and real newline segmentation separate', () => {
    const value = node('video')
    const storyboard = {
      ...value,
      text: 'One\nTwo\n\nThree',
      params: canvasNodeStoryboardParams(
        { ...value, params: { genCount: '10' } },
        'newline'
      ),
    }
    expect(storyboard.params.genCount).toBe('1')
    expect(canvasNodeStoryboardSegments(storyboard)).toEqual([
      'One',
      'Two',
      'Three',
    ])
    expect(
      canvasNodeStoryboardSegments({
        ...storyboard,
        text: 'One&==========&Two',
        params: { ...storyboard.params, delimiter: '&==========&' },
      })
    ).toEqual(['One', 'Two'])
    expect(
      canvasNodeStoryboardSegments({
        ...storyboard,
        text: 'One. Two!',
        params: { storyboardMode: 'ai' },
      })
    ).toEqual(['One.', 'Two!'])
    expect(
      canvasNodeStoryboardSegments(
        { ...storyboard, params: { storyboardMode: 'byimage' } },
        [asset(1), asset(2)]
      )
    ).toHaveLength(2)
    seed({ ...node('text'), params: { modelId: 'text-001' } })
    const view = render(<Harness />)
    expect(screen.queryByRole('button', { name: label(K.count) })).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: label(K.referenceMode) })
    )
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(2)
    fireEvent.click(screen.getByRole('menuitemradio', { name: label(K.plain) }))
    fireEvent.click(screen.getByRole('button', { name: label(K.split) }))
    expect(screen.getByRole('spinbutton')).toBeDefined()
    view.unmount()
    seed({
      ...node('text'),
      params: { sourceNodeType: 'fantui', modelId: 'text-001' },
    })
    render(<Harness />)
    expect(
      screen.queryByRole('button', { name: label(K.referenceMode) })
    ).toBeNull()
    expect(
      screen.getByRole('button', { name: label(K.language) })
    ).toBeDefined()
  })
  it('allows preview/help while pending, blocks snapshot mutation and stale expanded-editor saves', async () => {
    seed(node('text', 'input'))
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: label(K.preview) }))
    fireEvent.change(within(screen.getByRole('dialog')).getByRole('textbox'), {
      target: { value: 'Late old draft' },
    })
    act(() =>
      useDemoStore.getState().updateAgentRun('run-owned', { status: 'pending' })
    )
    const before = JSON.stringify(useDemoStore.getState().agentRuns)
    const save = within(screen.getByRole('dialog')).getByRole('button', {
      name: label(K.save),
    })
    expect((save as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(save)
    expect(JSON.stringify(useDemoStore.getState().agentRuns)).toBe(before)
    act(() => {
      seed(
        { ...node('text', 'input'), id: 'new-node', text: 'New owner' },
        [],
        [],
        'run-new'
      )
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(currentNode()?.text).toBe('New owner')
    expect(
      useDemoStore.getState().agentRuns.find((item) => item.id === 'run-owned')
        ?.independent?.nodes[0].text
    ).toBe('Original content')
  })
  it('filters results by node, keeps unknown remote tools disabled and sends only owned tool ids', () => {
    const value = { ...node('image'), params: { modelId: 'image-001' } }
    const outputs: IndependentOutput[] = [
      {
        id: 'owned-output',
        nodeId: value.id,
        kind: 'image',
        url: '/llm-demo/fixtures/sample.png',
        mime: 'image/png',
      },
      {
        id: 'sibling-output',
        nodeId: 'other-node',
        kind: 'text',
        text: 'Must never show',
      },
    ]
    seed(value, [], outputs)
    render(<Harness supportedResultActions={['image-upscale']} />)
    expect(screen.queryByText('Must never show')).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: label('canvasNode.imageUpscale') })
    )
    expect(tool).toHaveBeenCalledWith({
      nodeId: value.id,
      outputId: 'owned-output',
      assetId: undefined,
      action: 'image-upscale',
      options: undefined,
    })
    const remote = screen.getByRole('button', {
      name: label(K.editImage),
    }) as HTMLButtonElement
    expect(remote.disabled).toBe(true)
    fireEvent.click(remote)
    expect(tool).toHaveBeenCalledTimes(1)
    expect(
      canvasNodeSafeMediaUrl('https://example.com/foreign.png')
    ).toBeUndefined()
    expect(canvasNodeSafeMediaUrl('javascript:alert(1)')).toBeUndefined()
  })
  it('selects Source count 10, generates the owned node and resets to one for a real newline storyboard', () => {
    seed({
      ...node('image'),
      params: canvasNodeModelParams(node('image'), 'image-001'),
    })
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: label(K.count) }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: '10' }))
    expect(currentNode().params?.genCount).toBe('10')
    const runButton = screen.getByRole('button', {
      name: label('canvasNode.run'),
    })
    fireEvent.click(runButton)
    expect(generate).toHaveBeenCalledWith('node-owned')
    fireEvent.click(
      screen.getByRole('button', {
        name: `${label(K.storyboard)} · ${label(K.noStoryboard)}`,
      })
    )
    fireEvent.click(
      screen.getByRole('menuitemradio', { name: label(K.newline) })
    )
    expect(currentNode().params?.genCount).toBe('1')
    expect(currentNode().params?.storyboardMode).toBe('newline')
    expect(screen.queryByRole('button', { name: label(K.count) })).toBeNull()
  })
  it('previews actual audio trim and speed without claiming a processed download or mutating the run', () => {
    const audio = asset(0, 'audio')
    const value = node('audio', 'input')
    seed({ ...value, params: canvasNodeMaterialParams(value, [audio]) }, [
      audio,
    ])
    render(<Harness />)
    const before = JSON.stringify(useDemoStore.getState().agentRuns)
    fireEvent.click(
      screen.getByRole('button', { name: `${label(K.preview)} ${audio.name}` })
    )
    const dialog = screen.getByRole('dialog')
    const media = dialog.querySelector('audio')
    assert(media)
    expect(dialog.querySelector('video')).toBeNull()
    Object.defineProperty(media, 'duration', { configurable: true, value: 10 })
    fireEvent.loadedMetadata(media)
    fireEvent.click(within(dialog).getByRole('button', { name: label(K.trim) }))
    fireEvent.change(
      within(dialog).getByRole('spinbutton', {
        name: label('canvasNode.start'),
      }),
      {
        target: { value: '2' },
      }
    )
    fireEvent.change(
      within(dialog).getByRole('spinbutton', { name: label('canvasNode.end') }),
      {
        target: { value: '5' },
      }
    )
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: label('canvasNode.applyPreview'),
      })
    )
    expect(media.currentTime).toBe(2)
    fireEvent.click(
      within(dialog).getByRole('button', { name: label(K.speed) })
    )
    const speed = within(dialog).getByRole('spinbutton', {
      name: label('canvasNode.speed'),
    })
    fireEvent.change(speed, { target: { value: '1.5' } })
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: label('canvasNode.applyPreview'),
      })
    )
    expect(media.playbackRate).toBe(1.5)
    fireEvent.change(speed, { target: { value: '4.1' } })
    fireEvent.click(
      within(dialog).getByRole('button', {
        name: label('canvasNode.applyPreview'),
      })
    )
    expect(media.playbackRate).toBe(1.5)
    expect(JSON.stringify(useDemoStore.getState().agentRuns)).toBe(before)
    expect(tool.mock.calls).toHaveLength(0)
  })
})

describe('byimage collection UI regression', () => {
  it('keeps required non-image refs and their slot caps on every single-image plan', () => {
    const entry = Object.entries(VIDEO_MODEL_CONFIGS).find(
      ([id, config]) =>
        MODELS.some((model) => model.id === id) &&
        config.materials.some(
          (slot) => slot.accept === 'image' && slot.required
        ) &&
        config.materials.some(
          (slot) => slot.accept === 'audio' && slot.required && slot.max === 1
        )
    )
    assert(entry, 'Expected an actual image-and-audio required model')
    const audioSlot = entry[1].materials.find((slot) => slot.accept === 'audio')
    assert(audioSlot)
    const base = {
      ...node('video'),
      params: canvasNodeModelParams(node('video'), entry[0]),
    }
    const value = {
      ...base,
      params: canvasNodeStoryboardParams(base, 'byimage'),
    }
    const images = Array.from({ length: 9 }, (_, index) => asset(index))
    const audio = { ...asset(1, 'audio'), slot: audioSlot.key }
    seed(value)
    const mounted = render(<Harness connectedMaterials={images} />)
    expect(
      screen.getByRole<HTMLButtonElement>('button', {
        name: label('canvasNode.run'),
      }).disabled
    ).toBe(true)
    mounted.rerender(<Harness connectedMaterials={[...images, audio]} />)
    expect(
      screen.getByRole<HTMLButtonElement>('button', {
        name: label('canvasNode.run'),
      }).disabled
    ).toBe(false)
    const plans = canvasNodeMaterialPlans(value, [...images, audio])
    expect(plans).toHaveLength(9)
    for (const plan of plans) {
      expect(plan.filter((item) => item.kind === 'image')).toHaveLength(1)
      expect(plan.filter((item) => item.kind === 'audio')).toEqual([audio])
      expect(
        canvasNodeCanGenerate(
          { ...value, params: canvasNodeStoryboardParams(value, 'off') },
          plan
        )
      ).toBe(true)
    }
    expect(
      canvasNodeCanGenerate(value, [
        ...images,
        audio,
        { ...asset(2, 'audio'), slot: audioSlot.key },
      ])
    ).toBe(false)
    act(() =>
      useDemoStore.getState().updateAgentRun('run-owned', { status: 'pending' })
    )
    const run = screen.getByRole<HTMLButtonElement>('button', {
      name: label('canvasNode.run'),
    })
    expect(run.disabled).toBe(true)
    fireEvent.click(run)
    expect(generate.mock.calls).toHaveLength(0)
  })
  function singleImageNode() {
    const entry = Object.entries(VIDEO_MODEL_CONFIGS).find(
      ([id, config]) =>
        MODELS.some((model) => model.id === id) &&
        config.materials.length === 1 &&
        config.materials[0]?.accept === 'image' &&
        config.materials[0].max === 1 &&
        canvasNodeCanGenerate(
          {
            ...node('video'),
            params: canvasNodeModelParams(node('video'), id),
          },
          [{ ...asset(1), slot: config.materials[0].key }]
        )
    )
    assert(entry, 'Expected a real captured single-image video model')
    const slot = entry[1].materials[0]
    assert(slot)
    const value = {
      ...node('video'),
      params: canvasNodeModelParams(node('video'), entry[0]),
    }
    return {
      value: { ...value, params: canvasNodeStoryboardParams(value, 'byimage') },
      slot,
    }
  }
  it('accepts nine slotted upstream images without treating the collection as one request', () => {
    const { value, slot } = singleImageNode()
    const images = Array.from({ length: 9 }, (_, index) => ({
      ...asset(index),
      slot: slot.key,
    }))
    seed(value)
    render(<Harness connectedMaterials={images} />)
    const run = screen.getByRole<HTMLButtonElement>('button', {
      name: label('canvasNode.run'),
    })
    expect(run.disabled).toBe(false)
    fireEvent.click(run)
    expect(generate).toHaveBeenCalledWith(value.id)
    expect(canvasNodeStoryboardSegments(value, images)).toHaveLength(9)
    const plans = canvasNodeMaterialPlans(value, images)
    expect(plans).toHaveLength(9)
    const first = images[0]
    assert(first)
    expect(canvasNodeMaterialPlans(value, [...images, first])).toHaveLength(9)
    expect(
      canvasNodeStoryboardSegments(value, [...images, first])
    ).toHaveLength(9)
    expect(canvasNodeMaterialLimit(value, 'image')).toBe(1)
    plans.forEach((plan, index) => {
      expect(plan).toHaveLength(1)
      expect(plan[0]?.assetId).toBe(images[index]?.assetId)
      expect(plan[0]?.slot).toBe(slot.key)
      expect(
        canvasNodeCanGenerate(
          { ...value, params: canvasNodeStoryboardParams(value, 'off') },
          plan
        )
      ).toBe(true)
    })
  })
  it('retains per-request caps in ordinary mode and accepts nine unassigned byimage refs', () => {
    const { value } = singleImageNode()
    const images = Array.from({ length: 9 }, (_, index) => asset(index))
    seed({ ...value, params: canvasNodeStoryboardParams(value, 'off') })
    const mounted = render(<Harness connectedMaterials={images} />)
    expect(
      screen.getByRole<HTMLButtonElement>('button', {
        name: label('canvasNode.run'),
      }).disabled
    ).toBe(true)
    act(() =>
      useDemoStore.getState().updateAgentRun('run-owned', {
        independent: {
          ...independentInitial('wuxianhuabu'),
          nodes: [value],
          materials: images,
        },
      })
    )
    mounted.rerender(<Harness connectedMaterials={images} />)
    const run = screen.getByRole<HTMLButtonElement>('button', {
      name: label('canvasNode.run'),
    })
    expect(run.disabled).toBe(false)
    fireEvent.click(run)
    expect(generate).toHaveBeenCalledWith(value.id)
    expect(canvasNodeMaterialPlans(value, images)).toHaveLength(9)
  })
  it('keeps all nine local-picker selections in the finite supplied material pool', async () => {
    const { value } = singleImageNode()
    const images = Array.from({ length: 9 }, (_, index) => asset(index))
    seed(value, images)
    render(<Harness />)
    fireEvent.click(
      screen.getByRole('button', { name: label('canvasNode.selectMaterials') })
    )
    const dialog = screen.getByRole('dialog')
    for (const image of images) {
      fireEvent.click(
        within(dialog).getByRole('checkbox', { name: image.name })
      )
    }
    expect(canvasNodeSelectedMaterials(currentNode(), images)).toHaveLength(9)
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const run = screen.getByRole<HTMLButtonElement>('button', {
      name: label('canvasNode.run'),
    })
    expect(run.disabled).toBe(false)
    fireEvent.click(run)
    expect(generate).toHaveBeenCalledWith(value.id)
    expect(
      canvasNodeMaterialPlans(
        currentNode(),
        canvasNodeSelectedMaterials(currentNode(), images)
      )
    ).toHaveLength(9)
  })
})
