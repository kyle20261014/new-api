import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const css = readFileSync('src/features/mowan/llm-demo/demo.css', 'utf8')

const declarations = (selector: string) => {
  const rule = css.slice(css.indexOf(`${selector} {`)).split('}')[0]
  const element = document.createElement('span')
  element.style.cssText = rule.slice(rule.indexOf('{') + 1)
  return element.style
}

describe('public Source sidebar badge styles', () => {
  it('keeps the Source expanded row spacing content-driven and the pin outside its flow', () => {
    const row = declarations(
      ".demo-shell[data-compact='false'] .sidebar .model-row"
    )
    expect(row.margin).toBe('0.25rem 0.75rem')
    expect(row.padding).toBe('0.75rem 1rem')
    expect(row.minHeight).toBe('3.5rem')
    expect(row.height).toBe('')
    expect(row.gap).toBe('0.75rem')
    expect(declarations('.sidebar .model-icon-wrap').width).toBe('2.5rem')
    expect(declarations('.sidebar .model-icon-wrap .model-icon').width).toBe(
      '2rem'
    )
    expect(declarations('.sidebar .model-row-body').gap).toBe('0.25rem')
    const pin = declarations('.sidebar .model-icon-wrap .pin-button')
    expect(pin.position).toBe('absolute')
    expect(pin.width).toBe('1.25rem')
  })

  it('retains the Source rem typography when the physical-screen root changes', () => {
    const expected = {
      '.brand-name': '1.18rem',
      '.brand-sub': '0.625rem',
      '.sidebar .category-tab': '0.75rem',
      '.model-row-name': '0.8125rem',
      '.model-row-desc': '0.6875rem',
      '.sidebar .quick-tile': '0.6875rem',
    }
    for (const [selector, size] of Object.entries(expected)) {
      const rule = css.slice(css.lastIndexOf(`\n  ${selector} {`)).split('}')[0]
      const element = document.createElement('span')
      element.style.cssText = rule.slice(rule.indexOf('{') + 1)
      expect(element.style.fontSize).toBe(size)
      if (selector === '.brand-sub') {
        expect(element.style.lineHeight).toBe('1.25')
      }
      if (selector === '.sidebar .category-tab') {
        expect(element.style.lineHeight).toBe('normal')
      }
    }
  })

  it('keeps NEW on the icon right and category badges readable in their Source colors', () => {
    const badge = declarations('.model-new-badge')
    expect(badge.right).toBe('-0.3125rem')
    expect(badge.left).toBe('')
    expect(badge.fontSize).toBe('0.5rem')
    expect(badge.fontWeight).toBe('800')
    expect(declarations('.sidebar .quick-tile').fontWeight).toBe('500')
    expect(declarations('.model-category').fontSize).toBe('0.625rem')
    expect(declarations(".model-category[data-cat='image']").color).toBe(
      'rgb(168, 85, 247)'
    )
    expect(declarations(".model-category[data-cat='video']").color).toBe(
      'rgb(251, 146, 60)'
    )
    expect(declarations(".model-category[data-cat='audio']").color).toBe(
      'rgb(34, 197, 94)'
    )
  })
})
