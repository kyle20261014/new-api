import { describe, expect, it } from 'vitest'

import { layoutSourceMasonry } from '../lib/source-masonry'

describe('Source six-column shortest-column layout', () => {
  it('matches observed desktop cards and preserves the six narrow mobile columns', () => {
    // Captured 1366px Source item rectangles, minus its fixed 80px info area.
    const ratios = [
      188 / 162,
      288 / 162,
      92 / 162,
      91 / 162,
      1,
      288 / 162,
      243 / 162,
      92 / 162,
    ]
    const desktop = layoutSourceMasonry(ratios, 1093)
    expect(desktop.positions[0]).toEqual({
      left: 0,
      top: 0,
      width: 162,
      height: 268,
      imageHeight: 188,
    })
    expect(desktop.positions[6]).toEqual({
      left: 534,
      top: 187,
      width: 162,
      height: 323,
      imageHeight: 243,
    })
    expect(desktop.positions[7]).toEqual({
      left: 356,
      top: 188,
      width: 162,
      height: 172,
      imageHeight: 92,
    })
    const mobile = layoutSourceMasonry(ratios, 390)
    expect(mobile.positions[5].left).toBe(305)
    expect(mobile.positions[0].width).toBe(45)
    expect(
      layoutSourceMasonry([Number.NaN], 1093).positions[0].imageHeight
    ).toBe(194)
  })
})
