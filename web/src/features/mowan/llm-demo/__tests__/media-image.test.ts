import { describe, expect, it } from 'vitest'

import { imageScale } from '../lib/media-image'

describe('image size transform scale', () => {
  it('applies compression scale to both drawing and output size calculations', () => {
    const scale = imageScale('compress', 50)
    expect([Math.round(1200 * scale), Math.round(800 * scale)]).toEqual([
      600, 400,
    ])
  })

  it('preserves resize enlargement and fractional scaling', () => {
    expect(imageScale('resize', 200)).toBe(2)
    expect(imageScale('compress', 62.5)).toBe(0.625)
  })

  it('keeps rotate and crop independent of a stale resize parameter', () => {
    expect(imageScale('rotate', 25)).toBe(1)
    expect(imageScale('crop', 200)).toBe(1)
  })

  it('rejects a nonpositive or nonfinite active scale instead of invalid canvas dimensions', () => {
    for (const percent of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => imageScale('compress', percent)).toThrow(RangeError)
    }
  })
})
