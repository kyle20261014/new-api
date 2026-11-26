import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { FIXTURES } from '../../../data/artifacts'
import { MODELS } from '../../../data/catalog'
import {
  independentInitial,
  isSourceIndependentSnapshot,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import { SOURCE_REMIX_MESSAGES as M } from '../../../i18n/source-remix-messages'
import { abortAllTimers, startMediaTask } from '../../../lib/task-engine'
import { useDemoStore } from '../../../store'
import {
  deleteRemix,
  remixError,
  remixNode,
  remixOwner,
  remixOwnerLive,
  remixRegionValid,
  remixShots,
  saveRemix,
  selectRemix,
} from '../remix-helper'
import { RemixWorkspace, type RemixWorkspaceProps } from '../remix-workspace'

const initial = useDemoStore.getState(),
  text = (k: keyof typeof M) => M[k][0]
function required<T>(v: T | null | undefined): T {
  if (v == null) throw new Error('Missing real fixture')
  return v
}
afterEach(() => {
  cleanup()
  abortAllTimers()
  vi.restoreAllMocks()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})
function snapshot(editor = true) {
  const s = independentInitial('baokuanfuke')
  s.form = {
    ...s.form,
    start: 0,
    end: 10,
    prompt: 'Keep rhythm',
    ratio: '',
    resolution: '720p',
    remixView: editor ? 'editor' : 'home',
    remixAudioMode: 'original',
    remixReferenceId: 'video-asset',
    title: 'Local remix',
  }
  const fixture = required(FIXTURES.find((f) => f.id === 'video-landscape'))
  s.materials = [
    {
      id: 'video-ref',
      assetId: 'video-asset',
      kind: 'video',
      mime: fixture.mime,
      name: 'Reference.mp4',
      size: fixture.bytes,
      url: fixture.url,
      duration: 10,
    },
  ]
  if (editor) {
    s.nodes = [
      remixNode('remix-shot', {
        start: '0',
        end: '10',
        method: 'reference',
        dialogue: 'Local words',
      }),
    ]
  }
  return s
}
function seed(s = snapshot()) {
  useDemoStore.setState({
    activeAgentId: 'baokuanfuke',
    activeAgentRunId: null,
    agentRuns: [],
    tasks: [],
    assets: [],
    language: 'en',
  })
  return required(saveRemix(s))
}
// Real Zustand store + public props adapter. Only the native generation callback is spied.
function Harness({
  generate,
  importFile,
}: {
  generate?: RemixWorkspaceProps['onRequestGenerate']
  importFile?: RemixWorkspaceProps['onImportFile']
}) {
  const runs = useDemoStore((s) => s.agentRuns),
    id = useDemoStore((s) => s.activeAgentRunId),
    epoch = useDemoStore((s) => s.epoch)
  const run = runs.find((r) => r.id === id && r.agentId === 'baokuanfuke'),
    s = run?.independent ?? snapshot(false)
  function patch(p: Partial<SourceIndependentSnapshot>) {
    const st = useDemoStore.getState(),
      r = st.agentRuns.find(
        (r) => r.id === st.activeAgentRunId && r.agentId === 'baokuanfuke'
      )
    if (r?.independent && r.status !== 'pending') {
      st.updateAgentRun(r.id, { independent: { ...r.independent, ...p } })
    }
  }
  function field(k: string, v: string | number | boolean) {
    const r = useDemoStore
      .getState()
      .agentRuns.find((r) => r.id === useDemoStore.getState().activeAgentRunId)
    if (r?.independent) patch({ form: { ...r.independent.form, [k]: v } })
  }
  return (
    <RemixWorkspace
      id='baokuanfuke'
      state={s}
      field={field}
      patch={patch}
      materials={s.materials}
      ownerKey={JSON.stringify(['baokuanfuke', id, epoch])}
      runStatus={run?.status}
      onRequestGenerate={generate ?? (() => {})}
      onImportFile={importFile}
    />
  )
}
it('creates a local work from the actual Source new-work form, clamps its native range and routes drops only through the native import callback', () => {
  seed(snapshot(false))
  const importFile = vi.fn()
  render(<Harness importFile={importFile} />)
  const hero = required(document.querySelector<HTMLElement>('.bk-hero')),
    image = required(hero.querySelector('img'))
  fireEvent.load(image)
  expect(hero.classList.contains('is-jinru')).toBe(true)
  vi.spyOn(hero, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 100,
    bottom: 100,
    width: 100,
    height: 100,
    toJSON: () => ({}),
  })
  fireEvent.mouseMove(hero, { clientX: 75, clientY: 25 })
  expect(hero.style.getPropertyValue('--px')).toBe('0.500')
  expect(hero.style.getPropertyValue('--py')).toBe('-0.500')
  fireEvent.mouseLeave(hero)
  expect(hero.style.getPropertyValue('--px')).toBe('0.000')
  fireEvent.click(
    screen.getAllByRole('button', { name: text('remix.shouYe.xinJian') })[0]
  )
  const dialog = screen.getByRole('dialog')
  const end = within(dialog).getByRole('slider', {
    name: text('remix.quJian.jieShu'),
  })
  fireEvent.change(end, { target: { value: '999' } })
  expect(end).toHaveValue('10')
  fireEvent.change(
    within(dialog).getByRole('slider', { name: text('remix.quJian.kaiShi') }),
    { target: { value: '2' } }
  )
  fireEvent.change(end, { target: { value: '8' } })
  fireEvent.change(
    within(dialog).getByRole('textbox', { name: text('remix.xinJian.yaoQiu') }),
    { target: { value: 'Actual form input' } }
  )
  const video = new File([new Uint8Array([0, 0, 0, 24])], 'sample.mp4', {
    type: 'video/mp4',
  })
  const drop = within(dialog).getByRole('button', {
    name: new RegExp(text('remix.xinJian.dianJiShangChuan')),
  })
  fireEvent.drop(drop, { dataTransfer: { files: [video] } })
  expect(importFile).toHaveBeenCalledWith(video, 'remix-reference')
  fireEvent.drop(drop, {
    dataTransfer: {
      files: [new File(['bad'], 'fake.mp4', { type: 'text/plain' })],
    },
  })
  expect(importFile).toHaveBeenCalledTimes(1)
  fireEvent.click(
    within(dialog).getByRole('button', { name: text('remix.yinPin.tiHuan') })
  )
  const audio = new File([new Uint8Array([73, 68, 51])], 'TAKE.MP3', {
    type: 'audio/mpeg',
  })
  fireEvent.change(required(document.querySelector('input[accept^=".mp3"]')), {
    target: { files: [audio] },
  })
  expect(importFile).toHaveBeenLastCalledWith(audio, 'remix-audio')
  fireEvent.click(
    within(dialog).getByRole('button', { name: text('remix.yinPin.yuanSheng') })
  )
  fireEvent.click(
    within(dialog).getByRole('button', {
      name: text('remix.xinJian.chuangJian'),
    })
  )
  const run = required(
    useDemoStore
      .getState()
      .agentRuns.find((r) => r.id === useDemoStore.getState().activeAgentRunId)
  )
  expect(run.independent?.form.prompt).toBe('Actual form input')
  expect(run.independent?.form.remixView).toBe('editor')
  expect(run.independent?.form.remixOpenNew).toBe(false)
  expect(run.independent?.form.start).toBe(2)
  expect(run.independent?.form.end).toBe(8)
  expect(
    run.independent?.nodes.filter((n) => n.stage === 'remix-shot')
  ).toHaveLength(1)
})
it('keeps Source home and edits real shot/dialogue state, submits native boundary and restores persisted history', async () => {
  const id = seed(),
    generate = vi.fn()
  render(<Harness generate={generate} />)
  fireEvent.change(screen.getByLabelText(text('remix.bianJi.biaoTi')), {
    target: { value: 'Renamed local work' },
  })
  fireEvent.change(
    screen.getByLabelText(`${text('remix.jingTou.buChongZhanWei')} 1`),
    { target: { value: 'Night scene' } }
  )
  fireEvent.change(screen.getByLabelText(`${text('remix.taiCi.zhanWei')} 1`), {
    target: { value: 'Saved words' },
  })
  fireEvent.click(
    screen.getByRole('button', { name: text('remix.jingTou.shengCheng') })
  )
  expect(generate).toHaveBeenCalledWith('video')
  let saved = required(
    useDemoStore.getState().agentRuns.find((r) => r.id === id)?.independent
  )
  expect(saved.form.remixAction).toBe('shot')
  expect(saved.form.activeStage).toBe(saved.nodes[0].id)
  expect(saved.form.start).toBe(0)
  expect(saved.form.end).toBe(10)
  expect(saved.nodes[0].text).toBe('Night scene')
  expect(saved.nodes[0].params?.dialogue).toBe('Saved words')
  const persisted = localStorage.getItem('mowan-llm-demo-v1')
  expect(persisted).toBeTruthy()
  cleanup()
  useDemoStore.setState({ agentRuns: [], activeAgentRunId: null })
  if (persisted) localStorage.setItem('mowan-llm-demo-v1', persisted)
  await act(async () => {
    await useDemoStore.persist.rehydrate()
  })
  saved = required(
    useDemoStore.getState().agentRuns.find((r) => r.id === id)?.independent
  )
  expect(saved.form.title).toBe('Renamed local work')
  expect(saved.nodes[0].params?.dialogue).toBe('Saved words')
  render(<Harness generate={generate} />)
  expect(screen.getByLabelText(text('remix.bianJi.biaoTi'))).toHaveValue(
    'Renamed local work'
  )
  fireEvent.click(
    screen.getByRole('button', { name: text('remix.bianJi.fanHui') })
  )
  expect(
    screen.getByRole('heading', { name: text('remix.shouYe.biaoTi'), level: 1 })
  ).toBeTruthy()
  expect(
    document.querySelector('.bk-hero-ka-nei[data-v-38de2ef4]')
  ).toBeTruthy()
})
it('uses finite real metadata, preserves range constraints, split/merge and rejects malformed reference/replacement/audio', () => {
  const id = seed(),
    generate = vi.fn()
  render(<Harness generate={generate} />)
  const metadata = document.querySelector('.remix-metadata-probe')
  expect(metadata).toBeTruthy()
  if (metadata) {
    Object.defineProperty(metadata, 'duration', {
      value: 12,
      configurable: true,
    })
    fireEvent.loadedMetadata(metadata)
  }
  let s = required(
    useDemoStore.getState().agentRuns.find((r) => r.id === id)?.independent
  )
  expect(s.materials[0].duration).toBe(12)
  fireEvent.click(
    screen.getByRole('button', { name: text('remix.jingTou.chaiFenShuoMing') })
  )
  s = required(
    useDemoStore.getState().agentRuns.find((r) => r.id === id)?.independent
  )
  expect(remixShots(s)).toHaveLength(2)
  expect(remixShots(s)[0].params?.end).toBe('5')
  fireEvent.click(
    screen.getByRole('checkbox', { name: text('remix.bianJi.quanXuan') })
  )
  fireEvent.click(
    screen.getByRole('button', { name: text('remix.bianJi.piLiang.shiPin') })
  )
  const batch = required(
    useDemoStore.getState().agentRuns.find((r) => r.id === id)?.independent
  )
  expect(batch.form.remixGenerateAll).toBe(true)
  expect(batch.form.remixAction).toBe('shots')
  expect(JSON.parse(String(batch.form.remixSelectedShotIds))).toEqual(
    remixShots(s).map((n) => n.id)
  )
  expect(generate).toHaveBeenCalledExactlyOnceWith('video')
  fireEvent.click(
    screen.getAllByRole('button', {
      name: text('remix.jingTou.heBingShuoMing'),
    })[0]
  )
  s = required(
    useDemoStore.getState().agentRuns.find((r) => r.id === id)?.independent
  )
  expect(remixShots(s)).toHaveLength(1)
  expect(remixError({ ...s, form: { ...s.form, end: Infinity } })).toBe(
    'local.range'
  )
  expect(
    remixError({ ...s, form: { ...s.form, duration: 999, end: 99 } })
  ).toBe('local.range')
  expect(
    remixRegionValid('{"x":0,"y":0,"width":2,"height":1,"time":0}', 12)
  ).toBe(false)
  expect(
    remixError({
      ...s,
      nodes: [
        ...s.nodes,
        remixNode('remix-replacement', { target: 'person', description: '' }),
      ],
    })
  ).toBe('local.replacement')
  expect(
    remixError({
      ...s,
      form: { ...s.form, remixAudioMode: 'replace', remixAudioId: 'missing' },
    })
  ).toBe('local.audio')
  expect(
    remixError({ ...s, form: { ...s.form, remixAudioMode: 'clone' } })
  ).toBe('local.clone')
})
it('ignores an old metadata event after switching or deleting runs; pending keeps history/help/read-only controls available', () => {
  const first = seed(),
    other = required(saveRemix(snapshot()))
  selectRemix(first)
  render(<Harness />)
  const old = document.querySelector('.remix-metadata-probe'),
    owner = remixOwner()
  act(() => selectRemix(other))
  expect(remixOwnerLive(owner)).toBe(false)
  if (old) {
    Object.defineProperty(old, 'duration', { value: 999, configurable: true })
    fireEvent.loadedMetadata(old)
  }
  expect(
    useDemoStore.getState().agentRuns.find((r) => r.id === other)?.independent
      ?.materials[0].duration
  ).toBe(10)
  act(() =>
    useDemoStore.getState().updateAgentRun(other, { status: 'pending' })
  )
  expect(
    screen.getByRole('button', { name: text('remix.jingTou.shengCheng') })
  ).toBeDisabled()
  fireEvent.click(
    screen.getByRole('button', { name: text('remix.chengPian.liShi') })
  )
  expect(screen.getByRole('dialog')).toBeTruthy()
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: text('remix.liShi.guanBi'),
    })
  )
  fireEvent.click(
    screen.getByRole('button', { name: text('remix.shouYe.kanJiaoCheng') })
  )
  expect(screen.getByRole('dialog')).toBeTruthy()
})
it('deletes only exact native task owners and leaves sibling, foreign and unknown legacy tasks intact', () => {
  const id = seed(),
    other = required(saveRemix(snapshot())),
    model = required(MODELS.find((m) => m.category === 'video'))
  const task = (params: Record<string, string>) =>
    startMediaTask({
      category: 'video',
      modelId: model.id,
      prompt: 'Local reference',
      materials: snapshot().materials,
      params,
    })
  const own = task({ sourceAgent: 'baokuanfuke', sourceRunId: id }),
    sibling = task({ sourceAgent: 'baokuanfuke', sourceRunId: other }),
    foreign = task({ sourceAgent: 'videoerase', sourceRunId: id }),
    legacy = task({})
  deleteRemix(id)
  const tasks = useDemoStore.getState().tasks
  expect(tasks.find((t) => t.id === own)?.status).toBe('cancelled')
  for (const taskId of [sibling, foreign, legacy]) {
    expect(tasks.find((t) => t.id === taskId)?.status).not.toBe('cancelled')
  }
  expect(useDemoStore.getState().agentRuns.some((r) => r.id === other)).toBe(
    true
  )
  expect(
    isSourceIndependentSnapshot(
      useDemoStore.getState().agentRuns.find((r) => r.id === other)?.independent
    )
  ).toBe(true)
})
