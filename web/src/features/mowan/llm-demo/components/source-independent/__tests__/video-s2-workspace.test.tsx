import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { StrictMode, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FIXTURES } from '../../../data/artifacts'
import { MODELS } from '../../../data/catalog'
import {
  independentInitial,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../../data/video-models'
import { SOURCE_VIDEO_S2_MESSAGES } from '../../../i18n/source-video-s2-messages'
import { allowedParamOptions } from '../../../lib/param-display'
import { useDemoStore, type AgentRun } from '../../../store'
import type { AttachmentRef } from '../../../types'
import {
  videoS2Answers,
  videoS2Count,
  videoS2Defaults,
  videoS2ImageId,
  videoS2Images,
  videoS2OwnerCurrent,
  videoS2Plans,
  videoS2StringIds,
  videoS2Style,
  videoS2VideoParams,
} from '../video-s2-helpers'
import { VideoS2Workspace } from '../video-s2-workspace'

const initialStore = useDemoStore.getState()
const fixture = FIXTURES.find((item) => item.id === 'image-landscape')
const video = FIXTURES.find((item) => item.mime.startsWith('video/'))
if (!fixture || !video) {
  throw new Error('Expected actual same-origin image/video fixtures')
}
const material: AttachmentRef = {
  id: 'material-fixture',
  assetId: fixture.id,
  name: fixture.title,
  kind: 'image',
  mime: fixture.mime,
  size: fixture.bytes,
  url: fixture.url,
}
const text = (key: keyof typeof SOURCE_VIDEO_S2_MESSAGES) =>
  SOURCE_VIDEO_S2_MESSAGES[key][0]
const source = (suffix: string) =>
  text(`agent.shiPinS2.${suffix}` as keyof typeof SOURCE_VIDEO_S2_MESSAGES)
const defaults = () =>
  videoS2Defaults(
    {},
    {
      chat: MODELS.find((model) => model.category === 'chat')?.id ?? '',
      image: MODELS.find((model) => model.category === 'image')?.id ?? '',
      video: MODELS.find((model) => model.category === 'video')?.id ?? '',
    }
  )
const makeState = (
  form: SourceIndependentSnapshot['form'] = {}
): SourceIndependentSnapshot => ({
  ...independentInitial('dianshangshipins2'),
  form: { ...defaults(), ...form },
  materials: [material],
})
let latest: SourceIndependentSnapshot
let replaceSnapshot: (snapshot: SourceIndependentSnapshot) => void = () => {
  throw new Error('Harness not mounted')
}
const generate = vi.fn(),
  start = vi.fn(),
  history = vi.fn(),
  newTask = vi.fn(),
  cancel = vi.fn(),
  upload = vi.fn(),
  assets = vi.fn()
function Harness(props: {
  initial?: SourceIndependentSnapshot
  pending?: boolean
  uploading?: boolean
  owner?: string
  store?: boolean
}) {
  const [local, setLocal] = useState(props.initial ?? makeState())
  const saved = useDemoStore((state) =>
    state.agentRuns.find((run) => run.id === 's2-test-run')
  )
  const snapshot = props.store ? (saved?.independent ?? local) : local
  const patch = (values: Partial<SourceIndependentSnapshot>) => {
    const next = { ...snapshot, ...values }
    if (props.store) {
      useDemoStore
        .getState()
        .updateAgentRun('s2-test-run', { independent: next })
    } else setLocal(next)
  }
  latest = snapshot
  replaceSnapshot = (next) => patch(next)
  return (
    <VideoS2Workspace
      id='dianshangshipins2'
      state={snapshot}
      materials={snapshot.materials}
      patch={patch}
      field={(key, value) =>
        patch({ form: { ...snapshot.form, [key]: value } })
      }
      onRequestGenerate={generate}
      onStartTask={start}
      onOpenHistory={history}
      onOpenUpload={upload}
      onOpenAssets={assets}
      onNewTask={newTask}
      onCancelTask={cancel}
      ownerKey={props.owner ?? '["dianshangshipins2","s2-test-run",0]'}
      runStatus={props.pending ? 'pending' : 'complete'}
      isUploading={props.uploading}
    />
  )
}
function firstButton(name: string) {
  const button = screen.getAllByRole('button', { name })[0]
  if (!button) throw new Error(`Missing button ${name}`)
  return button
}
function submitStarter(container: HTMLElement) {
  const button = container.querySelector<HTMLElement>('button.send-button')
  if (!button) throw new Error('Expected Source starter submit')
  fireEvent.click(button)
}
function appendReference(snapshot = latest): SourceIndependentSnapshot {
  if (!fixture) throw new Error('Expected the real reference fixture')
  const node = snapshot.nodes.find((item) => item.stage === 's2-reference')
  if (!node) throw new Error('Expected actual reference plan node')
  return {
    ...snapshot,
    outputs: [
      ...snapshot.outputs,
      {
        id: 'reference-output',
        nodeId: node.id,
        assetId: fixture.id,
        kind: 'image',
        url: fixture.url,
        mime: fixture.mime,
        text: 'Local product reference',
      },
    ],
  }
}
function toReferencePlan(container: HTMLElement) {
  submitStarter(container)
  fireEvent.click(firstButton(source('wenDaKa.tiJiao')))
  fireEvent.click(firstButton(source('tiaoShuKa.queRen')))
}
function toShots(container: HTMLElement) {
  toReferencePlan(container)
  act(() => replaceSnapshot(appendReference()))
  fireEvent.click(firstButton(source('canKaoTuKa.biaoTi')))
  fireEvent.click(firstButton(source('canKaoTuKa.queRenCaiYong')))
  fireEvent.click(firstButton(source('canKaoTuKa.queRenCaiYong')))
}
beforeEach(() => {
  useDemoStore.setState({
    ...initialStore,
    language: 'en',
    agentRuns: [],
    activeAgentRunId: null,
  })
  localStorage.clear()
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  useDemoStore.setState(initialStore)
  localStorage.clear()
})

describe('Source Video S2 leaf', () => {
  it('validates Source limits, flat ownership data and actual model defaults without creating jobs', () => {
    expect(videoS2Count(100)).toBe(20)
    expect(videoS2Count(0)).toBe(10)
    expect(videoS2Count('bad')).toBe(10)
    expect(videoS2Count(9, 1, 6)).toBe(6)
    expect(
      videoS2Images([
        material,
        { ...material, id: 'same-asset' },
        { ...material, id: 'other', assetId: 'other-image' },
        { ...material, id: 'bad', kind: 'document' },
      ])
    ).toHaveLength(2)
    expect(videoS2StringIds('["a","a",{},3,"b"]', ['a'])).toEqual(['a'])
    expect(
      videoS2Answers('{"audience":"retained","unknown":1,"tone":{}}')
    ).toEqual({
      audience: 'retained',
    })
    expect(
      videoS2Style({
        videoS2Style: '自定义',
        videoS2StyleCustom: 'x'.repeat(100),
        videoS2Focus: '卖点展示',
      })
    ).toBe(`画面风格：${'x'.repeat(30)}；内容侧重：卖点展示`)
    const nodes = videoS2Plans('shot', 10, 'user prompt', defaults(), [
      videoS2ImageId(material),
    ])
    expect(nodes).toHaveLength(10)
    expect(new Set(nodes.map((node) => node.id)).size).toBe(10)
    expect(
      nodes.every(
        (node) => node.params?.count === '1' && node.stage === 's2-shot'
      )
    ).toBe(true)
    const modelId = String(defaults().videoS2VideoModel),
      params = videoS2VideoParams(modelId, defaults())
    for (const field of VIDEO_MODEL_CONFIGS[modelId]?.fields ?? []) {
      const options = allowedParamOptions(field, params)
      if (options.length && field.key !== 'count') {
        expect(options).toContain(params[field.key])
      }
    }
    expect(videoS2OwnerCurrent('same', 'same', true)).toBe(true)
    expect(videoS2OwnerCurrent('old', 'new', true)).toBe(false)
    expect(videoS2OwnerCurrent('same', 'same', false)).toBe(false)
  })
  it('mounts Source scoped first screen, nine exact art slots and 1..9 mandatory image start in StrictMode', () => {
    const state = makeState()
    state.materials = []
    const view = render(
      <StrictMode>
        <Harness initial={state} />
      </StrictMode>
    )
    expect(
      view.container.querySelector(
        '.qsy-moban-rongqi[data-v-d0e24d39][data-v-73e01336]'
      )
    ).toBeInTheDocument()
    expect(
      view.container.querySelector('.cover-hero[data-v-309a9581]')
    ).toBeInTheDocument()
    expect(
      view.container.querySelectorAll('.highlight-card[data-v-522de4e2]')
    ).toHaveLength(3)
    expect(view.container.querySelectorAll('.cover-wave > i')).toHaveLength(64)
    submitStarter(view.container)
    expect(start).not.toHaveBeenCalled()
    expect(generate).not.toHaveBeenCalled()
    fireEvent.click(firstButton(source('dianshang.qiShiYe.heroKaiShi')))
    expect(upload).toHaveBeenCalledOnce()
    act(() =>
      replaceSnapshot({
        ...latest,
        materials: Array.from({ length: 10 }, (_, i) => ({
          ...material,
          id: `m${i}`,
          assetId: `asset${i}`,
        })),
      })
    )
    submitStarter(view.container)
    expect(start).not.toHaveBeenCalled()
    act(() => replaceSnapshot({ ...latest, materials: [material] }))
    submitStarter(view.container)
    expect(start).toHaveBeenCalledOnce()
    expect(latest.form.videoS2Started).toBe(true)
    expect(generate).not.toHaveBeenCalled()
  })
  it('retains custom Source starter parameters and settings draft rollback, channel reset and save', () => {
    const view = render(<Harness />)
    fireEvent.click(
      firstButton(text('agent.shiPinS2.dianshang.canShuQu.fengGe.ziDingYi'))
    )
    const custom = screen.getByRole('textbox', {
      name: source('dianshang.canShuQu.huaMianFengGe'),
    })
    expect(custom).toHaveAttribute('maxlength', '30')
    fireEvent.change(custom, { target: { value: 'studio lighting' } })
    expect(latest.form.videoS2StyleCustom).toBe('studio lighting')
    act(() =>
      replaceSnapshot({
        ...latest,
        form: { ...latest.form, videoS2ChatChannel: 'retained-channel' },
      })
    )
    fireEvent.click(firstButton(source('qiShiYe.sheZhi')))
    const dialog = screen.getByRole('dialog', { name: source('sheZhi.biaoTi') })
    expect(dialog).toHaveAttribute('data-v-5398071e')
    expect(
      within(dialog).getByRole('spinbutton', {
        name: source('sheZhi.moRenTiaoShu'),
      })
    ).toHaveAttribute('max', '20')
    fireEvent.click(within(dialog).getByRole('button', { name: '5' }))
    fireEvent.click(
      within(dialog).getByRole('button', { name: source('gongGong.quXiao') })
    )
    fireEvent.click(firstButton(source('sheZhi.weiBaoCunFangQi')))
    expect(latest.form.videoS2Count).toBe(10)
    expect(latest.form.videoS2ChatChannel).toBe('retained-channel')
    fireEvent.click(firstButton(source('qiShiYe.sheZhi')))
    const reopened = screen.getByRole('dialog', {
      name: source('sheZhi.biaoTi'),
    })
    const alternative = MODELS.find(
      (model) =>
        model.category === 'chat' && model.id !== latest.form.videoS2ChatModel
    )
    const chatModel = within(reopened).getAllByRole('combobox')[0]
    if (!alternative || !chatModel) {
      throw new Error('Expected actual alternate chat model')
    }
    fireEvent.change(chatModel, { target: { value: alternative.id } })
    expect(latest.form.videoS2ChatChannel).toBe('retained-channel')
    fireEvent.click(within(reopened).getByRole('button', { name: '5' }))
    fireEvent.click(
      within(reopened).getByRole('button', { name: source('sheZhi.baoCun') })
    )
    expect(latest.form.videoS2Count).toBe(5)
    expect(latest.form.videoS2ChatChannel).toBe('')
    submitStarter(view.container)
    expect(start).toHaveBeenCalledOnce()
  })
  it('writes actual flat answers, count, reference prompt/model/count/material controls and parent image intent', () => {
    const view = render(<Harness />)
    submitStarter(view.container)
    const audience = screen.getByRole('textbox', {
      name: new RegExp(text('videoS2.question.audience')),
    })
    fireEvent.change(audience, { target: { value: 'travellers' } })
    expect(videoS2Answers(latest.form.videoS2AnswersJSON).audience).toBe(
      'travellers'
    )
    fireEvent.click(firstButton(source('wenDaKa.tiJiao')))
    fireEvent.change(
      screen.getByRole('spinbutton', { name: source('sheZhi.moRenTiaoShu') }),
      {
        target: { value: '10' },
      }
    )
    fireEvent.click(firstButton(source('tiaoShuKa.queRen')))
    expect(latest.nodes).toHaveLength(1)
    const plan = view.container.querySelector<HTMLElement>('.sps2-cktws')
    if (!plan) throw new Error('Expected Source reference workbench')
    expect(plan).toHaveAttribute('data-v-a1123f65')
    const prompt = within(plan).getByRole('textbox')
    fireEvent.change(prompt, { target: { value: 'Own product reference' } })
    expect(latest.nodes[0]?.params?.prompt).toBe('Own product reference')
    fireEvent.click(
      within(plan).getByRole('button', {
        name: source('cktGongZuoTai.quanBuShengCheng'),
      })
    )
    expect(generate).toHaveBeenLastCalledWith('image')
    expect(latest.form.videoS2GenerateTarget).toBe('reference')
    expect(latest.form.videoS2SelectedPlansJSON).toContain(latest.nodes[0]?.id)
  })
  it('confirms actual reference outputs and creates ten independent one-video rows, supports row prompt escape and generate', () => {
    const view = render(<Harness />)
    toShots(view.container)
    const shots = latest.nodes.filter((node) => node.stage === 's2-shot')
    expect(shots).toHaveLength(10)
    expect(shots.every((node) => node.params?.count === '1')).toBe(true)
    expect(
      view.container.querySelectorAll('.sps2-fabg-toubu colgroup col')
    ).toHaveLength(10)
    expect(
      view.container.querySelectorAll('.sps2-fabg-shenti tbody tr')
    ).toHaveLength(10)
    const prompt =
      view.container.querySelector<HTMLElement>('.sps2-fabg-kedian')
    if (!prompt) throw new Error('Expected native Source prompt editor trigger')
    const before = shots[0]?.params?.prompt
    fireEvent.click(prompt)
    const editor =
      view.container.querySelector<HTMLTextAreaElement>('.sps2-fabg-shuru')
    if (!editor) throw new Error('Expected Source edit textarea')
    fireEvent.change(editor, { target: { value: 'canceled prompt' } })
    fireEvent.keyDown(editor, { key: 'Escape' })
    expect(
      latest.nodes.find((node) => node.id === shots[0]?.id)?.params?.prompt
    ).toBe(before)
    fireEvent.click(firstButton(source('fangAnKa.quanBuShengCheng')))
    expect(generate).toHaveBeenLastCalledWith('video')
    expect(videoS2StringIds(latest.form.videoS2SelectedPlansJSON)).toHaveLength(
      10
    )
    expect(latest.form.videoS2GenerateTarget).toBe('video')
  })
  it('routes optional costume through an actual image node and links only the generated typed output to shots', () => {
    const view = render(<Harness />)
    toShots(view.container)
    fireEvent.click(firstButton(source('dingZhuangKa.biaoTi')))
    const costume = latest.nodes.find((node) => node.stage === 's2-costume')
    expect(costume?.kind).toBe('image')
    expect(generate).toHaveBeenLastCalledWith('image')
    expect(latest.form.videoS2GenerateTarget).toBe('costume')
    if (!costume) throw new Error('Expected real optional costume node')
    act(() =>
      replaceSnapshot({
        ...latest,
        outputs: [
          ...latest.outputs,
          {
            id: 'costume-output',
            assetId: fixture.id,
            nodeId: costume.id,
            kind: 'image',
            mime: fixture.mime,
            url: fixture.url,
          },
        ],
      })
    )
    const choice = screen.getByRole('button', { name: text('videoS2.costume') })
    fireEvent.click(choice)
    expect(latest.form.videoS2CostumeChoice).toBe('costume-output')
    expect(
      latest.nodes
        .filter((node) => node.stage === 's2-shot')
        .every((node) => node.params?.costumeId === fixture.id)
    ).toBe(true)
  })
  it('keeps pending tabs, guide, history, media and new task readable while rejecting mutations and generation', () => {
    const state = makeState({
      videoS2Started: true,
      videoS2Gate: 'shots',
      videoS2CanvasTab: 'jingtou',
    })
    state.nodes = videoS2Plans('shot', 2, 'retained', state.form, [fixture.id])
    state.outputs = [
      {
        id: 'real-video',
        kind: 'video',
        url: video.url,
        mime: video.mime,
        nodeId: state.nodes[0]?.id,
      },
    ]
    const view = render(<Harness initial={state} pending uploading />)
    const before = structuredClone(latest)
    fireEvent.click(
      screen.getByRole('tab', {
        name: new RegExp(source('huaBu.tabChengPian')),
      })
    )
    expect(view.container.querySelector('video')).toHaveAttribute(
      'src',
      video.url
    )
    expect(latest).toEqual(before)
    const preview = screen.getByRole('button', {
      name: `${source('huaBu.fangDa')} 1`,
    })
    fireEvent.click(preview)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(
      firstButton(text('video.gongGongZuJian.boFangQi.boFangQi.closeEsc'))
    )
    fireEvent.click(firstButton(source('qiShiYe.liShiRenWu')))
    expect(history).toHaveBeenCalledOnce()
    fireEvent.click(firstButton(source('gongZuo.xinJianRenWu')))
    expect(newTask).toHaveBeenCalledOnce()
    fireEvent.click(firstButton(text('videoS2.stop')))
    expect(cancel).toHaveBeenCalledOnce()
    fireEvent.click(
      screen.getByRole('tab', { name: new RegExp(source('huaBu.tabJingTou')) })
    )
    fireEvent.click(firstButton(source('fangAnKa.quanBuShengCheng')))
    expect(generate).not.toHaveBeenCalled()
    expect(latest).toEqual(before)
  })
  it('keeps the exact shared guide and player scopes, native controls, navigation and MIME download', () => {
    const state = makeState({
      videoS2Started: true,
      videoS2CanvasTab: 'chengpian',
      videoS2Gate: 'shots',
    })
    state.outputs = [
      {
        id: 'video-a',
        kind: 'video',
        mime: video.mime,
        url: video.url,
        text: 'Clip A',
      },
      {
        id: 'video-b',
        kind: 'video',
        mime: video.mime,
        url: video.url,
        text: 'Clip B',
      },
    ]
    const view = render(<Harness initial={state} />)
    fireEvent.click(
      firstButton(source('dianshang.qiShiYe.wanFaShuoMing.anNiuWenAn'))
    )
    const guideDialog = screen.getByRole('dialog')
    expect(guideDialog).toHaveAttribute('data-v-4fe70dd4')
    expect(guideDialog.querySelectorAll('.sps2-wf-bu')).toHaveLength(6)
    expect(guideDialog.querySelectorAll('.sps2-wf-yuangong')).toHaveLength(10)
    expect(guideDialog.querySelectorAll('.sps2-wf-zongjian')).toHaveLength(1)
    fireEvent.click(
      within(guideDialog).getByRole('button', {
        name: source('gongGong.guanBi'),
      })
    )
    fireEvent.click(
      screen.getByRole('button', { name: `${source('huaBu.fangDa')} 1` })
    )
    const player = screen.getByRole('dialog')
    expect(player).toHaveAttribute('data-v-905a8e1b')
    expect(player.querySelector('video')).toHaveAttribute('controls')
    const download = within(player).getByRole('button', {
      name: text('video.gongGongZuJian.boFangQi.boFangQi.downloadVideo'),
    })
    expect(download).toHaveAttribute('href', video.url)
    const nativeVideo = player.querySelector('video')
    if (!nativeVideo) throw new Error('Expected actual native player element')
    fireEvent.error(nativeVideo)
    expect(within(player).getByRole('alert')).toHaveTextContent(
      source('gongGong.caoZuoShiBai')
    )
    expect(download.getAttribute('download')).toMatch(
      /^s2-video-a\.(mp4|webm)$/
    )
    fireEvent.click(
      within(player).getByRole('button', {
        name: text('components.shiPinBoFangQi.xiaYiGe'),
      })
    )
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('Clip B')
    expect(
      within(screen.getByRole('dialog')).queryByRole('alert')
    ).not.toBeInTheDocument()
    fireEvent.click(
      firstButton(text('video.gongGongZuJian.boFangQi.boFangQi.closeEsc'))
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(view.container.querySelectorAll('.spgz-gezi')).toHaveLength(2)
  })
  it('remounts by owner identity, removes stale dialogs and restores source fields/nodes/outputs through actual AgentRun persistence', async () => {
    const state = makeState({
      videoS2Started: true,
      videoS2Gate: 'shots',
      videoS2CanvasTab: 'chengpian',
      videoS2Count: 3,
      videoS2AnswersJSON: '{"tone":"quiet"}',
    })
    state.nodes = videoS2Plans('shot', 3, 'retained request', state.form, [
      fixture.id,
    ])
    state.outputs = [
      {
        id: 'persisted-video',
        kind: 'video',
        nodeId: state.nodes[1]?.id,
        url: video.url,
        mime: video.mime,
        fixtureId: video.id,
      },
    ]
    const run: AgentRun = {
      id: 's2-test-run',
      agentId: 'dianshangshipins2',
      input: 'retained request',
      stage: 0,
      status: 'complete',
      automatic: false,
      createdAt: 1,
      pages: 0,
      independent: state,
    }
    useDemoStore.setState({ agentRuns: [run], activeAgentRunId: run.id })
    const view = render(
      <Harness store owner='["dianshangshipins2","s2-test-run",0]' />
    )
    fireEvent.click(firstButton(source('qiShiYe.sheZhi')))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    view.rerender(
      <Harness store owner='["dianshangshipins2","another-run",1]' />
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(latest.nodes).toHaveLength(3)
    view.unmount()
    const key = useDemoStore.persist.getOptions().name
    if (!key) throw new Error('Expected existing real persist storage key')
    const saved = localStorage.getItem(key)
    expect(saved).toBeTruthy()
    useDemoStore.setState({ agentRuns: [], activeAgentRunId: null })
    if (!saved) throw new Error('Missing actual persisted run')
    localStorage.setItem(key, saved)
    await act(async () => {
      await useDemoStore.persist.rehydrate()
    })
    render(<Harness store />)
    expect(latest.nodes).toHaveLength(3)
    expect(videoS2Answers(latest.form.videoS2AnswersJSON).tone).toBe('quiet')
    expect(latest.outputs[0]?.nodeId).toBe(state.nodes[1]?.id)
    expect(
      screen.getByRole('tab', {
        name: new RegExp(source('huaBu.tabChengPian')),
      })
    ).toHaveAttribute('aria-selected', 'true')
  })
})
