import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import {
  independentInitial,
  isSourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { useDemoStore } from '../../store'
import { SourceIndependentWorkspace } from '../source-independent/SourceIndependentWorkspace'

const initial = useDemoStore.getState()
afterEach(() => {
  cleanup()
  useDemoStore.setState(initial, true)
  localStorage.clear()
})

it('dispatches the actual avatar parent to the captured Source hero', () => {
  useDemoStore.setState({
    activeAgentId: 'shuziren',
    activeAgentRunId: null,
    agentRuns: [],
    language: 'zhCN',
  })
  const view = render(
    <SourceIndependentWorkspace agentId='shuziren' onOpenAssets={() => {}} />
  )
  expect(
    view.container.querySelector('.szr-hero[data-v-b906d6a3]')
  ).not.toBeNull()
  expect(
    view.container.querySelector<HTMLInputElement>('input[type=file]')?.accept
  ).toBe('image/png,image/jpeg,image/webp')
})

it('retains image duration zero from real shared uploads while rejecting invalid media metadata', () => {
  const snapshot = independentInitial('shuziren')
  snapshot.materials = [
    {
      id: 'attachment',
      assetId: 'asset',
      kind: 'image',
      name: 'portrait.png',
      mime: 'image/png',
      size: 10,
      url: 'blob:portrait',
      duration: 0,
    },
  ]
  expect(isSourceIndependentSnapshot(snapshot)).toBe(true)
  for (const duration of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
    expect(
      isSourceIndependentSnapshot({
        ...snapshot,
        materials: [{ ...snapshot.materials[0], duration }],
      })
    ).toBe(false)
  }
  for (const kind of ['audio', 'video'] as const) {
    expect(
      isSourceIndependentSnapshot({
        ...snapshot,
        materials: [{ ...snapshot.materials[0], kind, duration: 0 }],
      })
    ).toBe(false)
  }
})
