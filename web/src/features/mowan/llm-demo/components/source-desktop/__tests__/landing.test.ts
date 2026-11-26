// @vitest-environment jsdom
import { act, fireEvent, render, within } from '@testing-library/react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

import {
  isSourceDesktopAgentId,
  SOURCE_DESKTOP_PAGES,
} from '../../../data/source-desktop-pages'
import { DEMO_LANGUAGES, translate } from '../../../i18n/messages'
import { DesktopLanding } from '../DesktopLanding'

const ids = [
  'aichat',
  'codex',
  'claude',
  'zcode',
  'deepseek-harness',
  'opencode',
  'openclaw',
  'workbuddy',
]

it('renders all eight independent pages in seven languages with four selectable Source features', () => {
  expect(Object.keys(SOURCE_DESKTOP_PAGES).sort()).toEqual([...ids].sort())
  expect(isSourceDesktopAgentId('chat')).toBe(false)
  const signatures = new Set<string>()
  for (const id of ids) {
    const definition = SOURCE_DESKTOP_PAGES[id]
    expect(isSourceDesktopAgentId(id)).toBe(true)
    expect(definition.features).toHaveLength(4)
    signatures.add(JSON.stringify([definition.title, definition.features]))
    for (const language of DEMO_LANGUAGES) {
      const t = (
        key: Parameters<typeof translate>[0],
        params?: Record<string, string | number>
      ) => translate(key, language.code, params)
      const container = document.createElement('div')
      container.innerHTML = renderToStaticMarkup(
        createElement(DesktopLanding, {
          definition,
          t,
          language: language.code,
        })
      )
      const page = within(container)
      const title =
        'key' in definition.title ? t(definition.title.key) : definition.name
      if ('key' in definition.title) {
        expect(title).not.toBe(definition.title.key)
      }
      expect(page.getByRole('heading', { level: 1 }).textContent).toBe(title)
      const features = within(
        page.getByRole('region', { name: title })
      ).getAllByRole('button')
      expect(features).toHaveLength(4)
      expect(
        features.filter(
          (button) => button.getAttribute('aria-pressed') === 'true'
        )
      ).toHaveLength(1)
      expect(page.getByRole('status').textContent).toBe(
        t(definition.unavailable)
      )
      expect(page.getByRole('status').closest('button')?.disabled).toBe(true)
      expect(container.querySelector(`[${definition.scope}]`)).not.toBeNull()
      expect(container.querySelectorAll('.xz-chip')).toHaveLength(
        definition.persistentPlatforms ? 2 : 0
      )
      for (const asset of container.querySelectorAll('img')) {
        expect(asset.getAttribute('src')).toMatch(/^\/llm-demo\/source\//)
      }
      expect(container.querySelector('[download]')).toBeNull()
    }
  }
  expect(signatures.size).toBe(8)
  expect(SOURCE_DESKTOP_PAGES.openclaw.rootClass).toBe('qishiye-container')
  expect(SOURCE_DESKTOP_PAGES['deepseek-harness'].persistentPlatforms).toBe(
    true
  )
})

it('keeps the Source loading CTA disabled without inventing installer details', () => {
  const definition = SOURCE_DESKTOP_PAGES.aichat
  const t = (
    key: Parameters<typeof translate>[0],
    params?: Record<string, string | number>
  ) => translate(key, 'zhCN', params)
  const container = document.createElement('div')
  container.innerHTML = renderToStaticMarkup(
    createElement(DesktopLanding, {
      definition,
      t,
      language: 'zhCN',
      versionState: 'loading',
    })
  )
  const page = within(container)
  expect(page.getByRole('status').textContent).toBe(t(definition.loading))
  expect(page.getByRole('status').closest('button')?.disabled).toBe(true)
  expect(page.getByText(t('sourceDesktop.local'))).toBeDefined()
})

it('selects a feature with the real click callback and clears animation work on unmount', () => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  const definition = SOURCE_DESKTOP_PAGES.codex
  const t = (
    key: Parameters<typeof translate>[0],
    params?: Record<string, string | number>
  ) => translate(key, 'en', params)
  const view = render(
    createElement(DesktopLanding, { definition, t, language: 'en' })
  )
  try {
    const title =
      'key' in definition.title ? t(definition.title.key) : definition.name
    const cards = within(
      view.getByRole('region', { name: title })
    ).getAllByRole('button')
    fireEvent.click(cards[1])
    act(() => vi.advanceTimersByTime(300))
    expect(cards[1].getAttribute('aria-pressed')).toBe('true')
    expect(cards[0].getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(
      view.getByRole('button', { name: t('sourceDesktop.pause') })
    )
    act(() => vi.advanceTimersByTime(30_000))
    expect(cards[1].getAttribute('aria-pressed')).toBe('true')
  } finally {
    view.unmount()
    expect(vi.getTimerCount()).toBe(0)
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})
