import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { CHART_SAMPLES, CHART_TYPE_ORDER } from '../../data/samples'
import { createDemoChartPayload } from '../../lib/chart-data'
import { ChartView } from '../ChartView'

afterEach(cleanup)

describe('SVG chart data and tooltips', () => {
  it.each(CHART_TYPE_ORDER)(
    '%s renders finite geometry from generated data',
    (type) => {
      const { container } = render(
        <ChartView payload={createDemoChartPayload('', type)} />
      )
      expect(container.querySelector('svg[role="img"]')?.outerHTML).not.toMatch(
        /NaN|undefined|Infinity/
      )
    }
  )
  it('sankey edges and nodes expose real counts and legend still hides source with attached edges', () => {
    const { container } = render(
      <ChartView payload={createDemoChartPayload('', 'sankey')} />
    )
    const edge = container.querySelector('svg[role="img"] path')
    expect(edge).not.toBeNull()
    if (!edge) throw new Error('Expected a Sankey flow edge')
    fireEvent.mouseEnter(edge, { clientX: 20, clientY: 20 })
    const tip = container.querySelector('.chart-tooltip')
    expect(tip?.textContent).toContain('聊天 → 成功')
    expect(tip?.querySelector('strong')?.textContent).toBe('284.4')
    fireEvent.mouseLeave(edge)
    expect(container.querySelector('.chart-tooltip')).toBeNull()
    const source = screen.getByText('聊天 320')
    fireEvent.mouseEnter(source)
    expect(container.querySelector('.chart-tooltip')?.textContent).toBe(
      '聊天320'
    )
    fireEvent.mouseLeave(source)
    fireEvent.click(screen.getByRole('button', { name: '聊天' }))
    expect(screen.queryByText('聊天 320')).toBeNull()
    expect(container.querySelectorAll('svg[role="img"] path')).toHaveLength(6)
    fireEvent.click(screen.getByRole('button', { name: '聊天' }))
    expect(container.querySelectorAll('svg[role="img"] path')).toHaveLength(9)
    fireEvent.mouseEnter(screen.getByText('成功 640'))
    expect(container.querySelector('.chart-tooltip')?.textContent).toBe(
      '成功640'
    )
    fireEvent.mouseLeave(screen.getByText('成功 640'))
    fireEvent.click(screen.getByRole('button', { name: '失败' }))
    const visibleEdge = container.querySelector('svg[role="img"] path')
    if (!visibleEdge) throw new Error('Expected remaining Sankey flow edge')
    fireEvent.mouseEnter(visibleEdge)
    expect(container.querySelector('.chart-tooltip strong')?.textContent).toBe(
      '284.4'
    )
  })
  it('legacy incomplete candlestick skips unavailable points instead of exposing undefined OHLC', () => {
    const payload = {
      ...CHART_SAMPLES.candlestick,
      series: [CHART_SAMPLES.candlestick.series[0]],
    }
    const { container } = render(<ChartView payload={payload} />)
    expect(container.querySelectorAll('svg rect')).toHaveLength(1)
  })
  it('legacy incomplete scatter skips missing Y values instead of fabricating zero points', () => {
    const payload = {
      ...CHART_SAMPLES.scatter,
      series: [CHART_SAMPLES.scatter.series[0]],
    }
    const { container } = render(<ChartView payload={payload} />)
    expect(container.querySelectorAll('svg circle')).toHaveLength(0)
  })
  it('complete OHLC hover exposes numeric open high low close and category legend hides candle', () => {
    const payload = CHART_SAMPLES.candlestick
    const { container } = render(<ChartView payload={payload} />)
    const candle = container.querySelectorAll('svg rect')[1]
    fireEvent.mouseEnter(candle)
    expect(container.querySelector('.chart-tooltip')?.textContent).toBe(
      '11-14O 42 H 58 L 38 C 50'
    )
    fireEvent.click(screen.getByRole('button', { name: '11-14' }))
    expect(container.querySelectorAll('svg rect')).toHaveLength(7)
  })
  it('complete scatter hover exposes both dimensions and category legend hides point', () => {
    const { container } = render(
      <ChartView payload={createDemoChartPayload('', 'scatter')} />
    )
    fireEvent.mouseEnter(container.querySelectorAll('svg circle')[0])
    expect(container.querySelector('.chart-tooltip')?.textContent).toBe(
      '官方6.4 / 92.7'
    )
    fireEvent.click(screen.getByRole('button', { name: '官方' }))
    expect(container.querySelectorAll('svg circle')).toHaveLength(4)
  })

  it('gauge arc exposes its value and does not reveal a hidden category', () => {
    const { container } = render(
      <ChartView payload={createDemoChartPayload('', 'gauge')} />
    )
    const valueArc = container.querySelector('svg path[stroke="#35d3e4"]')
    if (!valueArc) throw new Error('Expected gauge value arc')
    fireEvent.mouseEnter(valueArc, { clientX: 30, clientY: 30 })
    expect(container.querySelector('.chart-tooltip')?.textContent).toContain(
      '任务成功率'
    )
    expect(container.querySelector('.chart-tooltip strong')?.textContent).toBe(
      '89%'
    )
    fireEvent.mouseLeave(valueArc)
    expect(container.querySelector('.chart-tooltip')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '成功率' }))
    fireEvent.mouseEnter(valueArc, { clientX: 30, clientY: 30 })
    expect(container.querySelector('.chart-tooltip strong')?.textContent).toBe(
      '0%'
    )
  })

  it('heatmap cell center text shares its cell hover value', () => {
    const { container } = render(
      <ChartView payload={createDemoChartPayload('', 'heatmap')} />
    )
    const cell = [...container.querySelectorAll('svg rect')].find(
      (rect) => rect.getAttribute('fill') === '#1b9fb0'
    )
    const valueText = cell?.nextElementSibling
    if (!valueText) throw new Error('Expected heatmap cell text')
    fireEvent.mouseEnter(valueText, { clientX: 20, clientY: 20 })
    expect(container.querySelector('.chart-tooltip')?.textContent).toContain(
      '周一 · 上午'
    )
    expect(container.querySelector('.chart-tooltip strong')?.textContent).toBe(
      '12'
    )
    fireEvent.mouseLeave(valueText)
    expect(container.querySelector('.chart-tooltip')).toBeNull()
  })
})
