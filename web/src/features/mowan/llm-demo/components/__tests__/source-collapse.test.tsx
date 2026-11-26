import { readFileSync } from 'node:fs'

import { act, cleanup, fireEvent, render, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { DemoApp } from '../../DemoApp'
import { translate } from '../../i18n/messages'
import { useDemoStore } from '../../store'

const initial = useDemoStore.getState()
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  document
    .querySelectorAll('style[data-collapse-test]')
    .forEach((node) => node.remove())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  useDemoStore.setState(initial, true)
})
function mount(width = 1105) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 1366,
  })
  const observers: Array<{
    callback: ResizeObserverCallback
    target?: Element
  }> = []
  vi.stubGlobal(
    'ResizeObserver',
    class {
      item: (typeof observers)[number]
      constructor(callback: ResizeObserverCallback) {
        this.item = { callback }
        observers.push(this.item)
      }
      observe(target: Element) {
        this.item.target = target
        this.item.callback(
          [{ target, contentRect: { width } } as ResizeObserverEntry],
          this as unknown as ResizeObserver
        )
      }
      disconnect() {}
      unobserve() {}
    }
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({
      width,
      height: 768,
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: 768,
      toJSON() {},
    })
  )
  useDemoStore.setState({
    workspaceView: 'models',
    category: 'chat',
    activeModelId: 'chat-001',
    language: 'en',
    threads: [],
    activeThreadId: null,
  })
  const view = render(<DemoApp />)
  return {
    ...view,
    resize(next: number) {
      width = next
      act(() => {
        for (const item of observers) {
          if (item.target) {
            item.callback(
              [
                {
                  target: item.target,
                  contentRect: { width: next },
                } as ResizeObserverEntry,
              ],
              {} as ResizeObserver
            )
          }
        }
      })
    },
  }
}
it('keeps the same history panel mounted across rail, dock and closed sidebar round trips', () => {
  const view = mount()
  const panel = view.container.querySelector<HTMLElement>(
    '.chat-side-panel:not(.messages-panel)'
  )
  expect(panel).toBeTruthy()
  expect(panel?.getAttribute('aria-hidden')).toBe('true')
  fireEvent.click(
    within(
      view.container.querySelector('.chat-container') as HTMLElement
    ).getByRole('button', { name: translate('nav.history', 'en') })
  )
  expect(panel?.getAttribute('aria-hidden')).toBe('false')
  expect(
    view.container.querySelector('.celan-panel--overlay.is-open')
  ).toBeTruthy()
  fireEvent.click(
    within(panel as HTMLElement).getByRole('button', {
      name: translate('common.close', 'en'),
    })
  )
  expect(panel?.getAttribute('aria-hidden')).toBe('true')
  expect(
    view.container.querySelector('.chat-side-panel:not(.messages-panel)')
  ).toBe(panel)
  const collapse = view.container.querySelector<HTMLButtonElement>(
    '.logo-collapse-btn:not(.sidebar-floating-collapse-btn)'
  )
  if (!collapse) throw new Error('Expected the real logo collapse control')
  fireEvent.click(collapse)
  expect(document.body.classList.contains('sidebar-open')).toBe(false)
  expect(
    view.container.querySelector('.sidebar')?.getAttribute('inert')
  ).not.toBeNull()
  expect(
    view.container
      .querySelector('.sidebar-floating-collapse-btn')
      ?.getAttribute('aria-label')
  ).toBe(translate('nav.models', 'en'))
  view.resize(1366)
  fireEvent.click(
    within(
      view.container.querySelector('.chat-container') as HTMLElement
    ).getByRole('button', { name: translate('nav.history', 'en') })
  )
  expect(view.container.querySelector('.celan-root.is-dock-open')).toBeTruthy()
  view.resize(1105)
  expect(panel?.getAttribute('aria-hidden')).toBe('true')
  view.resize(1366)
  expect(panel?.getAttribute('aria-hidden')).toBe('false')
})
it('ignores Enter and Space from history row descendants but retains direct row keyboard selection', () => {
  const view = mount()
  act(() => {
    const id = useDemoStore.getState().createThread('chat-002')
    useDemoStore.getState().addMessage(id, {
      id: 'saved-a',
      role: 'user',
      content: 'Saved A',
      createdAt: 1,
      status: 'done',
    })
  })
  const wanted = useDemoStore.getState().activeThreadId
  act(() => {
    const id = useDemoStore.getState().createThread('chat-001')
    useDemoStore.getState().addMessage(id, {
      id: 'saved-b',
      role: 'user',
      content: 'Saved B',
      createdAt: 2,
      status: 'done',
    })
  })
  const original = useDemoStore.getState().activeThreadId
  fireEvent.click(
    within(
      view.container.querySelector('.chat-container') as HTMLElement
    ).getByRole('button', { name: translate('nav.history', 'en') })
  )
  const row = [
    ...view.container.querySelectorAll<HTMLElement>('.thread-row'),
  ].find(
    (node) =>
      !node.hasAttribute('data-active') ||
      node.getAttribute('data-active') === 'false'
  )
  if (!row) throw new Error('Expected another real history row')
  const checkbox = within(row).getByRole('checkbox')
  fireEvent.keyDown(checkbox, { key: ' ' })
  expect(useDemoStore.getState().activeThreadId).toBe(original)
  fireEvent.keyDown(
    within(row).getByRole('button', {
      name: translate('chat.pinThread', 'en'),
    }),
    { key: 'Enter' }
  )
  expect(useDemoStore.getState().activeThreadId).toBe(original)
  fireEvent.keyDown(row, { key: 'Enter' })
  expect(useDemoStore.getState().activeThreadId).toBe(wanted)
})

it('does not hide the main controls or sole messages entry just because closed history remains mounted', () => {
  const css = readFileSync('src/features/mowan/llm-demo/demo.css', 'utf8')
  const style = document.createElement('style')
  style.dataset.collapseTest = ''
  style.textContent = [
    ...css.matchAll(
      /\.main:has\(\.(?:chat-side-panel|messages-panel)\)\s+\.(?:topbar|chat-stage|floating-tabs)\s*\{[^}]*\}|\.floating-tabs:has\(\.floating-tab:only-child\)\s*\{[^}]*\}/g
    ),
  ]
    .map((match) => match[0])
    .join('\n')
  document.head.append(style)
  const view = mount()
  act(() => {
    const id = useDemoStore.getState().createThread('chat-001')
    useDemoStore.getState().addMessage(id, {
      id: 'retained-history-css',
      role: 'user',
      content: 'A saved message',
      createdAt: 1,
      status: 'done',
    })
  })
  const topbar = view.container.querySelector<HTMLElement>('.topbar')
  const stage = view.container.querySelector<HTMLElement>('.chat-stage')
  const tabs = view.container.querySelector<HTMLElement>('.floating-tabs')
  if (!topbar || !stage || !tabs) {
    throw new Error('Expected the actual main controls and message entry')
  }
  expect(getComputedStyle(topbar).display).not.toBe('none')
  expect(getComputedStyle(stage).paddingLeft).not.toBe('272px')
  expect(getComputedStyle(tabs).display).not.toBe('none')
  fireEvent.click(
    within(tabs).getByRole('button', { name: translate('nav.messages', 'en') })
  )
  expect(view.container.querySelector('.messages-panel')).toBeTruthy()
})

it('keeps a sheet mounted through drag-close and returns focus to its actual opening control', () => {
  const style = document.createElement('style')
  style.dataset.collapseTest = ''
  style.textContent = readFileSync(
    'src/features/mowan/llm-demo/source-collapse.css',
    'utf8'
  )
  document.head.append(style)
  const view = mount(390)
  act(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 390,
    })
    window.dispatchEvent(new Event('resize'))
  })
  const trigger =
    view.container.querySelector<HTMLButtonElement>('.topbar-orb-clock')
  if (!trigger) throw new Error('Expected the real mobile history control')
  act(() => trigger.focus())
  fireEvent.click(trigger)
  const panel = document.querySelector<HTMLElement>('.celan-panel--sheet')
  const grip = panel?.querySelector('.celan-sheet-grip')
  if (!panel || !grip) {
    throw new Error('Expected the real sheet and its Source drag handle')
  }
  expect(panel.closest('.celan-layer')?.parentElement).toBe(document.body)
  const backdrop = document.querySelector('.celan-backdrop')
  if (!backdrop) throw new Error('Expected the actual sheet backdrop')
  expect(Number(getComputedStyle(backdrop).zIndex)).toBeLessThan(
    Number(getComputedStyle(panel).zIndex)
  )
  expect(panel.getAttribute('aria-hidden')).toBe('false')
  act(() =>
    within(panel)
      .getByRole('textbox', { name: translate('chat.searchThreads', 'en') })
      .focus()
  )
  fireEvent.touchStart(grip, { touches: [{ clientY: 20 }] })
  fireEvent.touchMove(grip, { touches: [{ clientY: 120 }] })
  fireEvent.touchEnd(grip)
  expect(panel.getAttribute('aria-hidden')).toBe('true')
  expect(document.querySelector('.celan-panel--sheet')).toBe(panel)
  expect(document.activeElement).toBe(trigger)
})

it('does not auto-close while the actual history search has keyboard focus', () => {
  const view = mount()
  fireEvent.click(
    within(
      view.container.querySelector('.chat-container') as HTMLElement
    ).getByRole('button', { name: translate('nav.history', 'en') })
  )
  const panel = view.container.querySelector<HTMLElement>(
    '.celan-panel.is-open'
  )
  if (!panel) throw new Error('Expected the open Source history panel')
  act(() =>
    within(panel)
      .getByRole('textbox', { name: translate('chat.searchThreads', 'en') })
      .focus()
  )
  vi.useFakeTimers()
  fireEvent.mouseLeave(panel)
  act(() => {
    vi.advanceTimersByTime(341)
  })
  expect(panel.getAttribute('aria-hidden')).toBe('false')
})

it('keeps demo dialogs stacked above history rail/sheet and prevents history action overflow', () => {
  const collapseCss = readFileSync(
    'src/features/mowan/llm-demo/source-collapse.css',
    'utf8'
  )
  const dialogCss = readFileSync(
    'src/features/mowan/llm-demo/dialog-flow.css',
    'utf8'
  )
  const demoCss = readFileSync('src/features/mowan/llm-demo/demo.css', 'utf8')
  expect(dialogCss).toContain(
    "body:has(.demo-shell) [data-slot='dialog-content']"
  )
  expect(dialogCss).toContain('z-index: 310;')
  expect(collapseCss).toContain(
    '.celan-panel .celan-panel__actions .history-new-chat.celan-new-btn'
  )
  expect(collapseCss).toContain(
    'body:not(.sidebar-open) .demo-shell .sidebar-floating-collapse-btn'
  )
  expect(collapseCss).toContain('.celan-root.is-dock-open')
  expect(demoCss).toContain(
    '.media-layout .media-prompt-ai {\n    bottom: 6.125rem;'
  )
  expect(demoCss).toContain('.model-search .search-clear')
})

it('opens the Open API future-entry notice dialog instead of the developer coverage audit', () => {
  const view = mount()
  fireEvent.click(
    within(view.container.querySelector('.sidebar') as HTMLElement).getByRole(
      'button',
      { name: translate('nav.openApi', 'en') }
    )
  )
  expect(
    document.body.textContent?.includes(translate('nav.openApiNote', 'en'))
  ).toBe(true)
})
