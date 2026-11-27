/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import type { SupportedVChartType } from '../agent/types'

export const SUPPORTED_VCHART_TYPES: readonly SupportedVChartType[] = [
  'line',
  'bar',
  'horizontal_bar',
  'pie',
  'scatter',
  'radar',
  'funnel',
  'gauge',
  'heatmap',
  'treemap',
  'sankey',
  'candlestick',
] as const

export function normalizeVChartType(raw: string): SupportedVChartType {
  const lower = (raw || '').toLowerCase().trim()
  if ((SUPPORTED_VCHART_TYPES as readonly string[]).includes(lower)) {
    return lower as SupportedVChartType
  }
  if (lower === 'kline' || lower === 'k_line' || lower === 'ohlc') {
    return 'candlestick'
  }
  if (lower === 'hbar' || lower === 'horizontal') {
    return 'horizontal_bar'
  }
  return 'bar'
}

/**
 * Normalizes any of the 12 supported chart types (including `horizontal_bar`,
 * `sankey`, `treemap`, `heatmap`, and `candlestick` K-line) into a complete,
 * interactive `@visactor/react-vchart` specification with hover tooltips and
 * clickable legend series toggles (A19).
 */
export function buildVChartSpec(
  rawChartType: string,
  rawSpec: Record<string, unknown>,
  title?: string
): Record<string, unknown> {
  const chartType = normalizeVChartType(rawChartType)
  const base: Record<string, unknown> = { ...rawSpec }
  let values: unknown[] | undefined
  if (Array.isArray(base.values)) {
    values = base.values
  } else if (Array.isArray(base.data)) {
    values = base.data
  }

  if (!base.tooltip) {
    base.tooltip = { visible: true }
  }
  const hasMultipleSeries =
    Boolean(base.seriesField) ||
    chartType === 'pie' ||
    chartType === 'radar' ||
    chartType === 'funnel' ||
    chartType === 'candlestick'
  if (
    !base.legends &&
    hasMultipleSeries &&
    chartType !== 'gauge' &&
    chartType !== 'sankey' &&
    chartType !== 'treemap'
  ) {
    base.legends = { visible: true, orient: 'bottom', interactive: true }
  }
  if (title && !base.title) {
    base.title = { visible: true, text: title }
  }

  if (chartType === 'horizontal_bar') {
    return {
      ...base,
      type: 'bar',
      direction: 'horizontal',
      data: base.data ?? (values ? [{ id: 'data', values }] : []),
      xField: base.xField ?? 'value',
      yField: base.yField ?? 'category',
    }
  }

  if (chartType === 'candlestick') {
    const klineValues = (values ?? []) as Array<Record<string, unknown>>
    const normalizedKline = klineValues.map((row) => {
      const open = Number(row.open ?? row.o ?? 0)
      const close = Number(row.close ?? row.c ?? 0)
      const high = Number(row.high ?? row.h ?? Math.max(open, close))
      const low = Number(row.low ?? row.l ?? Math.min(open, close))
      return {
        ...row,
        date: row.date ?? row.time ?? row.x ?? '',
        open,
        close,
        high,
        low,
        bodyMin: Math.min(open, close),
        bodyMax: Math.max(open, close),
        trend: close >= open ? 'up' : 'down',
      }
    })
    return {
      ...base,
      type: 'common',
      data:
        Array.isArray(base.data) && !values
          ? base.data
          : [{ id: 'kline', values: normalizedKline }],
      series: base.series ?? [
        {
          type: 'bar',
          dataId: 'kline',
          xField: 'date',
          yField: ['low', 'high'],
          barWidth: 2,
          seriesField: 'trend',
          bar: {
            style: {
              fill: (d: { trend?: string }) =>
                d.trend === 'up' ? '#10b981' : '#ef4444',
            },
          },
        },
        {
          type: 'bar',
          dataId: 'kline',
          xField: 'date',
          yField: ['bodyMin', 'bodyMax'],
          barWidth: 12,
          seriesField: 'trend',
          bar: {
            style: {
              fill: (d: { trend?: string }) =>
                d.trend === 'up' ? '#10b981' : '#ef4444',
            },
          },
        },
      ],
      axes: base.axes ?? [
        { orient: 'bottom', type: 'band' },
        { orient: 'left', type: 'linear', zero: false },
      ],
      legends: { visible: true, orient: 'bottom', interactive: true },
    }
  }

  let normalizedData: unknown = base.data ?? []
  if (base.data && !Array.isArray(base.values)) {
    normalizedData = base.data
  } else if (values) {
    normalizedData = [{ id: 'data', values }]
  }

  switch (chartType) {
    case 'pie':
      return {
        ...base,
        type: 'pie',
        data: normalizedData,
        valueField: base.valueField ?? 'value',
        categoryField: base.categoryField ?? 'category',
      }
    case 'radar':
      return {
        ...base,
        type: 'radar',
        data: normalizedData,
        categoryField: base.categoryField ?? 'category',
        valueField: base.valueField ?? 'value',
        seriesField: base.seriesField ?? 'series',
      }
    case 'funnel':
      return {
        ...base,
        type: 'funnel',
        data: normalizedData,
        categoryField: base.categoryField ?? 'stage',
        valueField: base.valueField ?? 'value',
      }
    case 'gauge':
      return {
        ...base,
        type: 'gauge',
        data: normalizedData,
        categoryField: base.categoryField ?? 'name',
        valueField: base.valueField ?? 'value',
        outerRadius: base.outerRadius ?? 0.85,
        innerRadius: base.innerRadius ?? 0.65,
      }
    case 'heatmap':
      return {
        ...base,
        type: 'heatmap',
        data: normalizedData,
        xField: base.xField ?? 'x',
        yField: base.yField ?? 'y',
        valueField: base.valueField ?? 'value',
      }
    case 'treemap':
      return {
        ...base,
        type: 'treemap',
        data: normalizedData,
        categoryField: base.categoryField ?? 'name',
        valueField: base.valueField ?? 'value',
      }
    case 'sankey':
      return {
        ...base,
        type: 'sankey',
        data: normalizedData,
        categoryField: base.categoryField ?? 'name',
        valueField: base.valueField ?? 'value',
        sourceField: base.sourceField ?? 'source',
        targetField: base.targetField ?? 'target',
      }
    case 'scatter':
      return {
        ...base,
        type: 'scatter',
        data: normalizedData,
        xField: base.xField ?? 'x',
        yField: base.yField ?? 'y',
      }
    case 'line':
      return {
        ...base,
        type: 'line',
        data: normalizedData,
        xField: base.xField ?? 'x',
        yField: base.yField ?? 'y',
      }
    default:
      return {
        ...base,
        type: 'bar',
        data: normalizedData,
        xField: base.xField ?? 'category',
        yField: base.yField ?? 'value',
      }
  }
}
