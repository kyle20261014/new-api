import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useDemoStore } from '../../store'
import { MediaView } from '../MediaView'

describe('quota gate from the real media submit chain', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    useDemoStore.setState({
      category: 'image',
      activeModelId: 'image-001',
      language: 'zhCN',
    })
    vi.useFakeTimers()
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      configurable: true,
      value: vi.fn(),
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('binds a checked quotaNextTask to the next submitted task', () => {
    useDemoStore.getState().setFlag('quotaNextTask', true)
    const { container } = render(
      <MediaView category='image' onOpenProcessing={() => undefined} />
    )
    const prompt = container.querySelector('textarea')
    if (!prompt) throw new Error('Expected media prompt')
    fireEvent.change(prompt, { target: { value: 'quota UI chain' } })
    fireEvent.click(container.querySelector('.composer-send') as HTMLElement)

    act(() => {
      vi.advanceTimersByTime(30_000)
    })

    const task = useDemoStore
      .getState()
      .tasks.find((item) => item.category === 'image')
    expect(task?.status).toBe('failed')
    expect(task?.failureReason).toContain('额度不足')
    expect(useDemoStore.getState().flags.quotaNextTask).toBe(false)
    expect(
      useDemoStore.getState().ledger.find((entry) => entry.taskId === task?.id)
        ?.status
    ).toBe('refunded')
  })

  it('binds a newly armed next-task failure to the next submitted task', () => {
    const { container } = render(
      <MediaView category='image' onOpenProcessing={() => undefined} />
    )
    const prompt = container.querySelector('textarea')
    if (!prompt) throw new Error('Expected media prompt')
    const submit = () => {
      fireEvent.change(prompt, { target: { value: 'next failure chain' } })
      fireEvent.click(container.querySelector('.composer-send') as HTMLElement)
    }
    submit()
    act(() => {
      vi.advanceTimersByTime(500)
    })
    const oldTask = useDemoStore
      .getState()
      .tasks.find((item) => item.category === 'image')
    if (!oldTask) throw new Error('Expected older task')

    useDemoStore.getState().setFlag('failNextTask', true)
    submit()
    const nextTask = useDemoStore
      .getState()
      .tasks.find((item) => item.category === 'image' && item.id !== oldTask.id)
    if (!nextTask) throw new Error('Expected next task')
    expect(useDemoStore.getState().flags.failNextTask).toBe(false)

    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    const tasks = useDemoStore.getState().tasks
    expect(tasks.find((item) => item.id === oldTask.id)?.status).toBe(
      'succeeded'
    )
    expect(tasks.find((item) => item.id === nextTask.id)?.status).toBe('failed')
  })
})
