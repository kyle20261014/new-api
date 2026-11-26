import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { FIXTURES } from '../../../data/artifacts'
import {
  independentInitial,
  type SourceIndependentSnapshot,
} from '../../../data/source-independent-state'
import { SOURCE_VIDEO_S2_MESSAGES } from '../../../i18n/source-video-s2-messages'
import { useDemoStore, type AgentRun } from '../../../store'
import type { AssetRecord } from '../../../types'
import { VideoS2Workspace } from '../video-s2-workspace'

const original = useDemoStore.getState()
const image = FIXTURES.find((item) => item.id === 'image-landscape')
if (!image) throw new Error('Expected existing image fixture')
const imageUrl = image.url
const message = (key: string) =>
  SOURCE_VIDEO_S2_MESSAGES[
    `agent.shiPinS2.${key}` as keyof typeof SOURCE_VIDEO_S2_MESSAGES
  ][0]
function state(): SourceIndependentSnapshot {
  const current = useDemoStore
    .getState()
    .agentRuns.find((run) => run.id === 'output-links-run')?.independent
  if (!current) throw new Error('Expected persisted Source Run')
  return current
}
function Harness() {
  const run = useDemoStore((store) =>
    store.agentRuns.find((item) => item.id === 'output-links-run')
  )
  const epoch = useDemoStore((store) => store.epoch)
  if (!run?.independent) return null
  const patch = (delta: Partial<SourceIndependentSnapshot>) =>
    useDemoStore
      .getState()
      .updateAgentRun(run.id, { independent: { ...state(), ...delta } })
  return (
    <VideoS2Workspace
      id='dianshangshipins2'
      state={run.independent}
      materials={run.independent.materials}
      runStatus={run.status}
      ownerKey={JSON.stringify([run.agentId, run.id, epoch])}
      patch={patch}
      field={(key, value) => patch({ form: { ...state().form, [key]: value } })}
      onRequestGenerate={() => undefined}
      onOpenUpload={() => undefined}
      onOpenAssets={() => undefined}
      onOpenHistory={() => undefined}
    />
  )
}
function seed(shared = false) {
  const snapshot = independentInitial('dianshangshipins2')
  const refAsset = shared ? 'shared-asset' : 'ref-asset'
  const costumeAsset = shared ? 'shared-asset' : 'costume-asset'
  snapshot.form = {
    ...snapshot.form,
    videoS2Started: true,
    videoS2Gate: 'shots',
    videoS2CanvasTab: 'cankaotu',
    videoS2ReferenceChoicesJSON: '["reference-ui"]',
    videoS2CostumeChoice: 'costume-ui',
  }
  snapshot.materials = [
    {
      id: 'upload-ui',
      assetId: 'material-asset',
      name: 'product.png',
      kind: 'image',
      mime: 'image/png',
      size: 17051,
      url: imageUrl,
    },
  ]
  snapshot.nodes = [
    {
      id: 'reference-node',
      kind: 'image',
      stage: 's2-reference',
      text: 'reference',
      x: 0,
      y: 0,
    },
    {
      id: 'costume-node',
      kind: 'image',
      stage: 's2-costume',
      text: 'costume',
      x: 0,
      y: 0,
    },
    {
      id: 'shot',
      kind: 'video',
      stage: 's2-shot',
      text: 'shot',
      x: 0,
      y: 0,
      params: {
        count: '1',
        referenceIds: JSON.stringify([refAsset, 'other-reference']),
        costumeId: costumeAsset,
      },
    },
    {
      id: 'unrelated-shot',
      kind: 'video',
      stage: 's2-shot',
      text: 'other shot',
      x: 0,
      y: 0,
      params: {
        count: '1',
        referenceIds: '["unrelated-reference"]',
        costumeId: 'other-costume',
      },
    },
  ]
  snapshot.outputs = [
    {
      id: 'reference-ui',
      kind: 'image',
      nodeId: 'reference-node',
      assetId: refAsset,
      mime: 'image/png',
      url: imageUrl,
      text: 'Reference result',
    },
    {
      id: 'costume-ui',
      kind: 'image',
      nodeId: 'costume-node',
      assetId: costumeAsset,
      mime: 'image/png',
      url: imageUrl,
      text: 'Costume result',
    },
  ]
  const run: AgentRun = {
    id: 'output-links-run',
    agentId: 'dianshangshipins2',
    input: 'product',
    stage: 0,
    status: 'complete',
    automatic: false,
    createdAt: 1,
    pages: 0,
    independent: snapshot,
  }
  const assets: AssetRecord[] = [
    ...new Set([refAsset, costumeAsset, 'material-asset']),
  ].map((id) => ({
    id,
    name: 'image.png',
    kind: 'image',
    mime: 'image/png',
    size: 17051,
    createdAt: 1,
    source: 'generated',
    url: imageUrl,
  }))
  useDemoStore.setState({
    ...original,
    language: 'en',
    agentRuns: [run],
    activeAgentId: run.agentId,
    activeAgentRunId: run.id,
    assets,
  })
}
async function removeOutput(name: string) {
  const user = userEvent.setup()
  const tile = screen
    .getByRole('img', { name })
    .closest<HTMLElement>('.spgz-gezi')
  if (!tile) throw new Error('Expected actual Source result tile')
  await user.click(
    within(tile).getByRole('button', { name: message('gongGong.shanChu') })
  )
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', {
      name: message('gongGong.shanChu'),
    })
  )
  await act(async () => {
    await useDemoStore.persist.rehydrate()
  })
}
beforeEach(() => {
  localStorage.clear()
  seed()
})
afterEach(() => {
  cleanup()
  useDemoStore.setState(original)
  localStorage.clear()
})
it('clears deleted selected costume and only matching shot links after native confirmation and actual persistence', async () => {
  const assets = useDemoStore.getState().assets
  const materials = state().materials
  const unrelated = state().nodes.find((node) => node.id === 'unrelated-shot')
  render(<Harness />)
  await removeOutput('Costume result')
  expect(state().outputs.map((output) => output.id)).toEqual(['reference-ui'])
  expect(state().form.videoS2CostumeChoice).toBe('')
  expect(
    state().nodes.find((node) => node.id === 'shot')?.params?.costumeId
  ).toBeUndefined()
  expect(
    state().nodes.find((node) => node.id === 'shot')?.params?.referenceIds
  ).toBe('["ref-asset","other-reference"]')
  expect(state().nodes.find((node) => node.id === 'unrelated-shot')).toEqual(
    unrelated
  )
  expect(state().materials).toEqual(materials)
  expect(useDemoStore.getState().assets).toEqual(assets)
})
it('clears only deleted reference canonical ID while retaining reference order and unrelated costume after persistence', async () => {
  const assets = useDemoStore.getState().assets
  render(<Harness />)
  await removeOutput('Reference result')
  const shot = state().nodes.find((node) => node.id === 'shot')
  expect(shot?.params?.referenceIds).toBe('["other-reference"]')
  expect(shot?.params?.costumeId).toBe('costume-asset')
  expect(state().form.videoS2CostumeChoice).toBe('costume-ui')
  expect(JSON.parse(String(state().form.videoS2ReferenceChoicesJSON))).toEqual(
    []
  )
  expect(useDemoStore.getState().assets).toEqual(assets)
})
it.each(['costume', 'reference'] as const)(
  'preserves remaining %s cross-role support when two typed outputs share the same asset',
  async (removed) => {
    seed(true)
    const assets = useDemoStore.getState().assets
    render(<Harness />)
    await removeOutput(
      removed === 'costume' ? 'Costume result' : 'Reference result'
    )
    const params = state().nodes.find((node) => node.id === 'shot')?.params
    if (removed === 'costume') {
      expect(params?.costumeId).toBeUndefined()
      expect(params?.referenceIds).toBe('["shared-asset","other-reference"]')
      expect(state().form.videoS2CostumeChoice).toBe('')
    } else {
      expect(params?.referenceIds).toBe('["other-reference"]')
      expect(params?.costumeId).toBe('shared-asset')
      expect(state().form.videoS2CostumeChoice).toBe('costume-ui')
    }
    expect(state().outputs).toHaveLength(1)
    expect(useDemoStore.getState().assets).toEqual(assets)
  }
)
