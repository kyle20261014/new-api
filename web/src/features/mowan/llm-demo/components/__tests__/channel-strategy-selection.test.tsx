import { readFileSync } from 'node:fs'

import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { getDemoChannels } from '../../data/channels'
import { useDemoStore } from '../../store'
import { ChannelPicker } from '../ChannelDialog'
import { ChatComposer, MediaComposer } from '../Composer'

function openPicker(modelId = 'chat-001') {
  const view = render(
    <ChannelPicker
      modelId={modelId}
      trigger={<button type='button'>渠道入口</button>}
    />
  )
  const trigger = screen.getByRole('button', { name: '渠道入口' })
  fireEvent.click(trigger)
  return { ...view, trigger }
}

describe('anchored channel strategy selection', () => {
  it.each(['chat', 'video'] as const)(
    'keeps a real long %s channel trigger untruncated',
    (category) => {
      const modelId = category === 'chat' ? 'chat-001' : 'video-001'
      const channel = {
        ...getDemoChannels(modelId)[0],
        id: 'custom-long-name',
        name: '火山引擎 · 完整渠道名称与线路说明',
      }
      useDemoStore.setState({
        category,
        activeModelId: modelId,
        channelId: channel.id,
        customChannels: [channel],
        enabledChannelIds: [channel.id],
      })
      const css = readFileSync('src/features/mowan/llm-demo/demo.css', 'utf8')
      const style = document.createElement('style')
      style.textContent = css.match(/\.channel-text\s*\{[^}]*\}/)?.[0] ?? ''
      document.head.append(style)
      try {
        const view = render(
          category === 'chat' ? (
            <ChatComposer
              streaming={false}
              onSend={() => undefined}
              onStop={() => undefined}
              onOpenPanel={() => undefined}
              quoted=''
              onClearQuote={() => undefined}
            />
          ) : (
            <MediaComposer
              onGenerate={() => undefined}
              onOpenProcessing={() => undefined}
            />
          )
        )
        const text = view.container.querySelector<HTMLElement>('.channel-text')
        expect(text?.textContent).toBe(channel.name)
        if (!text) throw new Error('Expected the actual channel trigger text')
        expect(getComputedStyle(text).textOverflow).not.toBe('ellipsis')
        expect(getComputedStyle(text).overflow).not.toBe('hidden')
        fireEvent.click(text.closest('button') as HTMLButtonElement)
        expect(screen.getByRole('dialog', { name: '选择渠道' })).toBeTruthy()
      } finally {
        style.remove()
      }
    }
  )
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({ language: 'zhCN' })
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('selects a strategy immediately, clears manual routing and closes the anchored picker', async () => {
    useDemoStore.setState({ channelId: 'official', channelStrategy: 'auto' })
    const { trigger } = openPicker()
    expect(screen.getByRole('dialog', { name: '选择渠道' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '综合最优' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '速度优先' }))
    expect(useDemoStore.getState().channelStrategy).toBe('speed')
    expect(useDemoStore.getState().channelId).toBeNull()
    await waitFor(() =>
      expect(trigger.getAttribute('aria-expanded')).toBe('false')
    )
  })

  it('shows model-specific per-call video pricing and selects the applicable local channel', () => {
    openPicker('video-001')
    expect(screen.getByText(/7.2765\/次/)).toBeTruthy()
    expect(screen.queryByText(/token/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /YS-星算线/ }))
    expect(useDemoStore.getState().channelId).toBe('video-001:official')
  })

  it('keeps management participation unchanged on cancel', () => {
    const before = [...useDemoStore.getState().enabledChannelIds]
    openPicker()
    fireEvent.click(screen.getByRole('button', { name: '管理渠道' }))
    const checks = screen.getAllByRole('checkbox')
    fireEvent.click(checks[1])
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(useDemoStore.getState().enabledChannelIds).toEqual(before)
  })

  it('cannot disable the only applicable media channel and preserves other models participation', () => {
    const before = [...useDemoStore.getState().enabledChannelIds]
    openPicker('video-001')
    fireEvent.click(screen.getByRole('button', { name: '管理渠道' }))
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByRole('checkbox').getAttribute('aria-checked')).not.toBe(
      'false'
    )
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(useDemoStore.getState().enabledChannelIds).toEqual(before)
  })

  it('clears a manual channel that does not apply when switching models', () => {
    useDemoStore.setState({ channelId: 'deepseek' })
    useDemoStore.getState().setActiveModel('video-001')
    expect(useDemoStore.getState().channelId).toBeNull()
  })

  it('backfills legacy media participation without enabling an excluded chat channel', async () => {
    localStorage.setItem(
      'mowan-llm-demo-v1',
      JSON.stringify({
        version: 1,
        state: {
          activeModelId: 'video-001',
          category: 'video',
          channelId: 'official',
          enabledChannelIds: ['abx'],
        },
      })
    )
    await useDemoStore.persist.rehydrate()
    expect(useDemoStore.getState().enabledChannelIds).not.toContain('official')
    expect(useDemoStore.getState().enabledChannelIds).toContain(
      'video-001:official'
    )
    expect(useDemoStore.getState().channelId).toBeNull()
  })

  it('preserves chat exclusions while initializing a separate participating media channel', () => {
    const state = useDemoStore.getState()
    state.setEnabledChannels(
      state.enabledChannelIds.filter((id) => id !== 'official')
    )
    state.setActiveModel('video-001')
    const applicable = getDemoChannels('video-001')
    expect(applicable[0].id).not.toBe('official')
    expect(useDemoStore.getState().enabledChannelIds).toContain(
      applicable[0].id
    )
    openPicker('video-001')
    fireEvent.click(screen.getByRole('button', { name: '管理渠道' }))
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(useDemoStore.getState().enabledChannelIds).not.toContain('official')
    expect(useDemoStore.getState().enabledChannelIds).toContain(
      applicable[0].id
    )
  })

  it('opens the same anchored picker from the media balanced pill', () => {
    useDemoStore.setState({ category: 'image', activeModelId: 'image-001' })
    const { container } = render(
      <MediaComposer
        onGenerate={() => undefined}
        onOpenProcessing={() => undefined}
      />
    )
    const pill = container.querySelector('.param-pill[data-primary]')
    if (!pill) throw new Error('Expected channel pill')
    expect(pill.textContent).toContain('综合最优')
    fireEvent.click(pill)
    expect(screen.getByRole('dialog', { name: '选择渠道' })).toBeTruthy()
    expect(
      within(screen.getByRole('dialog', { name: '选择渠道' })).getAllByText(
        /\/次/
      ).length
    ).toBeTruthy()
  })
})
