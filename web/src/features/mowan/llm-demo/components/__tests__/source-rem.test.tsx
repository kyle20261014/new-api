import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { DemoApp } from '../../DemoApp'
import { getSourceRemBase } from '../../lib/source-rem'

const originalFont =
  document.documentElement.style.getPropertyValue('font-size')
const originalBase =
  document.documentElement.style.getPropertyValue('--app-rem-base')
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  document.documentElement.style.setProperty('font-size', originalFont)
  document.documentElement.style.setProperty('--app-rem-base', originalBase)
})

it.each([
  [1280, 14.4],
  [1536, 14.88],
  [1920, 15.6],
  [2560, 16.8],
  [3840, 18],
] as const)('matches Source screen %s at %s rem base', (width, expected) => {
  expect(getSourceRemBase(width)).toBeCloseTo(expected)
})

it('uses the Source server fallback without a screen', () =>
  expect(getSourceRemBase()).toBe(16.8))

it('uses Source screen width once at the demo boundary and restores the original inline values', () => {
  vi.spyOn(window.screen, 'width', 'get').mockReturnValue(1536)
  document.documentElement.style.fontSize = '19px'
  document.documentElement.style.setProperty('--app-rem-base', '19px')
  const view = render(<DemoApp />)
  expect(document.documentElement.style.fontSize).toBe('14.88px')
  expect(
    document.documentElement.style.getPropertyValue('--app-rem-base')
  ).toBe('14.88px')
  vi.spyOn(window.screen, 'width', 'get').mockReturnValue(3840)
  window.dispatchEvent(new Event('resize'))
  expect(document.documentElement.style.fontSize).toBe('14.88px')
  view.unmount()
  expect(document.documentElement.style.fontSize).toBe('19px')
  expect(
    document.documentElement.style.getPropertyValue('--app-rem-base')
  ).toBe('19px')
})
