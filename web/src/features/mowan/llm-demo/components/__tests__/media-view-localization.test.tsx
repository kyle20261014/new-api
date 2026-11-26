import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { paramOption } from '../../lib/param-display'
import { useDemoStore } from '../../store'
import type { MediaTask } from '../../types'
import { MediaView } from '../MediaView'

const task: MediaTask = {
  id: 'localized-card',
  category: 'video',
  modelId: 'video-009',
  modelName: 'SD 2.5 满血版',
  prompt: '常量提示词',
  status: 'succeeded',
  progress: 100,
  createdAt: 1_700_000_000_000,
  params: {
    mode: '参考生',
    duration: '5秒',
    aspect: '16:9',
    resolution: '720p',
  },
  materials: [],
  attempts: [],
  activeAttempt: 0,
  charged: true,
}

describe('media task card parameter localization', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
  })

  afterEach(() => {
    cleanup()
    localStorage.clear()
  })

  it('localizes ordinary video mode and duration while keeping the raw prompt', () => {
    useDemoStore.setState({
      category: 'video',
      activeModelId: 'video-009',
      language: 'fr',
      tasks: [task],
    })
    render(<MediaView category='video' onOpenProcessing={() => undefined} />)
    const card = document.querySelector('.media-task')

    expect(card?.textContent).toContain(paramOption('参考生', 'fr'))
    expect(card?.textContent).toContain(paramOption('5秒', 'fr'))
    expect(card?.textContent).not.toContain('参考生')
    expect(card?.textContent).not.toContain('5秒')
    expect(card?.textContent).toContain('常量提示词')
  })

  it('keeps the original Chinese source values in zhCN', () => {
    useDemoStore.setState({
      category: 'video',
      activeModelId: 'video-009',
      language: 'zhCN',
      tasks: [task],
    })
    render(<MediaView category='video' onOpenProcessing={() => undefined} />)
    const card = document.querySelector('.media-task')

    expect(card?.textContent).toContain('参考生')
    expect(card?.textContent).toContain('5秒')
  })
})
