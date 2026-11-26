import { describe, expect, it } from 'vitest'

import { CHART_TYPE_ORDER } from '../../data/samples'
import { createDemoChartPayload } from '../chart-data'

describe('local chart payload contracts', () => {
  it.each(CHART_TYPE_ORDER)(
    '%s returns bounded aligned finite data',
    (type) => {
      const payload = createDemoChartPayload('演示图表', type)
      expect(payload.type).toBe('chart')
      expect(payload.chartType).toBe(type)
      expect(payload.title).toContain('本地')
      expect(payload.categories.length).toBeGreaterThan(0)
      expect(payload.categories.length).toBeLessThanOrEqual(7)
      expect(new Set(payload.categories).size).toBe(payload.categories.length)
      expect(payload.series.length).toBeGreaterThan(0)
      expect(payload.series.length).toBeLessThanOrEqual(4)
      for (const series of payload.series) {
        expect(series.values).toHaveLength(payload.categories.length)
        expect(
          series.values.every((value) => Number.isFinite(value) && value >= 0)
        ).toBe(true)
      }
    }
  )
  it('candlestick supplies all four OHLC dimensions within high and low', () => {
    const payload = createDemoChartPayload('', 'candlestick')
    expect(payload.series).toHaveLength(4)
    payload.categories.forEach((_, index) => {
      const [open, high, low, close] = payload.series.map(
        (item) => item.values[index]
      )
      expect([open, high, low, close].every(Number.isFinite)).toBe(true)
      expect(high).toBeGreaterThanOrEqual(Math.max(open, close))
      expect(low).toBeLessThanOrEqual(Math.min(open, close))
    })
  })
  it('scatter supplies distinct complete X and Y dimensions', () => {
    const payload = createDemoChartPayload('', 'scatter')
    expect(payload.series).toHaveLength(2)
    expect(payload.series[0].values).not.toEqual(payload.series[1].values)
    expect(payload.series[1].values.every(Number.isFinite)).toBe(true)
  })
  it('sankey supplies three source and three target marginals with conserved total', () => {
    const payload = createDemoChartPayload('', 'sankey')
    expect(payload.categories).toHaveLength(6)
    const values = payload.series[0].values
    expect(values.slice(0, 3).reduce((a, b) => a + b, 0)).toBe(
      values.slice(3).reduce((a, b) => a + b, 0)
    )
  })
  it('funnel counts decrease at each conversion stage', () => {
    const values = createDemoChartPayload('', 'funnel').series[0].values
    expect(
      values.every((value, index) => index === 0 || value <= values[index - 1])
    ).toBe(true)
  })
  it('gauge supplies one percentage and radar stays inside its 100-point scale', () => {
    const gauge = createDemoChartPayload('', 'gauge')
    expect(gauge.categories).toHaveLength(1)
    expect(gauge.valueSuffix).toBe('%')
    expect(gauge.series[0].values[0]).toBeLessThanOrEqual(100)
    expect(
      createDemoChartPayload('', 'radar')
        .series.flatMap((item) => item.values)
        .every((value) => value <= 100)
    ).toBe(true)
  })
  it('heatmap supplies multiple named aligned rows', () => {
    const payload = createDemoChartPayload('', 'heatmap')
    expect(payload.series.length).toBeGreaterThan(1)
    expect(new Set(payload.series.map((item) => item.name)).size).toBe(
      payload.series.length
    )
  })
  it.each([
    ['K线图', 'candlestick'],
    ['散点图', 'scatter'],
    ['桑基图', 'sankey'],
    ['横向条形图', 'hbar'],
    ['热力图', 'heatmap'],
    ['bar chart', 'bar'],
  ] as const)('prompt %s selects %s on repeated attempts', (prompt, type) => {
    expect(createDemoChartPayload(prompt).chartType).toBe(type)
    expect(createDemoChartPayload(prompt)).toEqual(
      createDemoChartPayload(prompt)
    )
  })
  it('empty and generic prompts use stable line fallback and calls do not share arrays', () => {
    const first = createDemoChartPayload('')
    expect(first.chartType).toBe('line')
    expect(createDemoChartPayload('图表').chartType).toBe('line')
    first.categories[0] = 'mutated'
    first.series[0].values[0] = -1
    expect(createDemoChartPayload('').series[0].values[0]).toBeGreaterThan(0)
    expect(createDemoChartPayload('').categories[0]).not.toBe('mutated')
  })
  it('explicit type takes precedence over prompt hints', () => {
    expect(createDemoChartPayload('K线', 'scatter').chartType).toBe('scatter')
  })
})
