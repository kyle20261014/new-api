import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DemoApp } from '../DemoApp'
import { useDemoStore } from '../store'

let restoreStorage: (() => void) | undefined

function mockWritableStorage() {
  const original = localStorage.setItem.bind(localStorage)
  const prototype = Object.getPrototypeOf(localStorage) as Storage
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'setItem')
  let failing = false
  let writes = 0
  let attempts = 0
  const setItem = (key: string, value: string) => {
    attempts += 1
    if (failing) throw new Error('QuotaExceededError')
    writes += 1
    original(key, value)
  }
  Object.defineProperty(prototype, 'setItem', {
    configurable: true,
    writable: true,
    value: setItem,
  })
  return {
    setItem,
    fail: (value: boolean) => {
      failing = value
    },
    writes: () => writes,
    attempts: () => attempts,
    restore: () => {
      if (descriptor) Object.defineProperty(prototype, 'setItem', descriptor)
      else delete (prototype as unknown as { setItem?: unknown }).setItem
    },
  }
}

describe('storage runtime notice', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
  })

  afterEach(() => {
    restoreStorage?.()
    restoreStorage = undefined
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('shows one notice per failure period and a new notice after recovery', async () => {
    const storage = mockWritableStorage()
    restoreStorage = storage.restore
    render(<DemoApp />)
    await waitFor(() =>
      expect(document.querySelector('.demo-shell')).toBeInTheDocument()
    )
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    storage.fail(true)
    expect(() => localStorage.setItem('test-failure', 'x')).toThrow()
    const storageEvents: Event[] = []
    const capture = (event: Event) => storageEvents.push(event)
    window.addEventListener('llm-demo:storage-error', capture)
    act(() => useDemoStore.getState().setCategory('video'))
    expect(storageEvents).toHaveLength(1)
    window.removeEventListener('llm-demo:storage-error', capture)
    const first = await screen.findByRole('status')
    expect(first).toHaveTextContent(
      /本地存储不可用|Local storage is unavailable/
    )
    const writesAfterFirst = storage.writes()
    const attemptsAfterFirst = storage.attempts()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(storage.attempts()).toBe(attemptsAfterFirst)

    act(() => useDemoStore.getState().setLanguage('en'))
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(storage.writes()).toBe(writesAfterFirst)

    storage.fail(false)
    act(() => useDemoStore.getState().setLanguage('zhCN'))
    fireEvent.click(within(first).getByRole('button', { name: '关闭' }))
    await waitFor(() =>
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    )

    storage.fail(true)
    act(() => useDemoStore.getState().setCategory('video'))
    expect(await screen.findByRole('status')).toBeInTheDocument()
  })

  it('shows a notice when a storage error is dispatched', async () => {
    render(<DemoApp />)
    await waitFor(() =>
      expect(document.querySelector('.demo-shell')).toBeInTheDocument()
    )
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    act(() => {
      window.dispatchEvent(
        new CustomEvent('llm-demo:storage-error', {
          detail: new Error('QuotaExceededError'),
        })
      )
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      /本地存储不可用|Local storage is unavailable/
    )
  })
})
