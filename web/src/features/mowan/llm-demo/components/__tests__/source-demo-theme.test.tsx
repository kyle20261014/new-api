import { existsSync, readFileSync } from 'node:fs'

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'

import { independentInitial } from '../../data/source-independent-state'
import { DemoApp } from '../../DemoApp'
import {
  CANVAS_KEYS,
  SOURCE_CANVAS_MESSAGES,
} from '../../i18n/source-canvas-messages'
import { useDemoStore } from '../../store'

const initial = useDemoStore.getState()
const originalClass = document.documentElement.className
const originalTheme = document.documentElement.getAttribute('data-theme')
const label = (key: keyof typeof CANVAS_KEYS) =>
  SOURCE_CANVAS_MESSAGES[CANVAS_KEYS[key]][1]
afterEach(() => {
  cleanup()
  document
    .querySelectorAll('style[data-demo-palette-test]')
    .forEach((style) => style.remove())
  useDemoStore.setState(initial, true)
  localStorage.clear()
  document.documentElement.className = originalClass
  if (originalTheme === null) {
    document.documentElement.removeAttribute('data-theme')
  } else document.documentElement.setAttribute('data-theme', originalTheme)
})

it('uses the demo theme boundary for the real old-Canvas controls without changing production preferences', () => {
  document.documentElement.classList.remove('dark', 'light')
  document.documentElement.setAttribute('data-theme', 'previous-host-theme')
  const paletteStyle = document.createElement('style')
  paletteStyle.dataset.demoPaletteTest = 'true'
  const scopedDark = readFileSync(
    'src/features/mowan/llm-demo/workspace-source.css',
    'utf8'
  )
  const lightPath = 'src/features/mowan/llm-demo/source-light-theme.css'
  paletteStyle.textContent =
    scopedDark.slice(0, scopedDark.indexOf('}') + 1) +
    (existsSync(lightPath) ? readFileSync(lightPath, 'utf8') : '')
  document.head.append(paletteStyle)
  localStorage.removeItem('mowan-llm-demo-theme')
  localStorage.setItem('newapi:theme:v1:mode', 'production-untouched')
  const independent = independentInitial('wuxianhuabu')
  independent.form = {
    ...independent.form,
    canvasId: 'theme-canvas',
    canvasTitle: 'Theme canvas',
  }
  useDemoStore.setState({
    language: 'zhCN',
    workspaceView: 'agents',
    activeAgentId: 'wuxianhuabu',
    activeAgentRunId: 'theme-run',
    agentRuns: [
      {
        id: 'theme-run',
        agentId: 'wuxianhuabu',
        input: 'Theme canvas',
        stage: 0,
        status: 'complete',
        automatic: false,
        createdAt: 1,
        pages: 0,
        independent,
      },
    ],
  })
  const view = render(<DemoApp />)
  expect(document.documentElement.classList.contains('dark')).toBe(true)
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  const host = view.container.querySelector('.source-agent-host')
  if (!host) throw new Error('Expected the actual Source host')
  expect(
    getComputedStyle(host).getPropertyValue('--bg-page').replaceAll(/\s/g, '')
  ).toBe('rgb(15,15,18)')
  fireEvent.click(
    screen.getByRole('button', {
      name: label('settingsGlobalModelConfiguration'),
    })
  )
  const dialog = screen.getByRole('dialog')
  const light = within(dialog).getByRole('button', {
    name: label('settingsColorThemeLight'),
  })
  fireEvent.click(light)
  expect(light.getAttribute('aria-pressed')).toBe('true')
  expect(document.documentElement.classList.contains('light')).toBe(true)
  expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  expect(
    getComputedStyle(host).getPropertyValue('--bg-page').replaceAll(/\s/g, '')
  ).toBe('rgb(248,249,250)')
  expect(localStorage.getItem('mowan-llm-demo-theme')).toBe('light')
  expect(localStorage.getItem('newapi:theme:v1:mode')).toBe(
    'production-untouched'
  )
  view.unmount()
  expect(document.documentElement.getAttribute('data-theme')).toBe(
    'previous-host-theme'
  )
  render(<DemoApp />)
  expect(document.documentElement.classList.contains('light')).toBe(true)
  expect(localStorage.getItem('newapi:theme:v1:mode')).toBe(
    'production-untouched'
  )
})
