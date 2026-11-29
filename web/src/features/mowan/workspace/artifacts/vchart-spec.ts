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

const PREFERRED_CATEGORY_KEYS = [
  'x',
  'category',
  'name',
  'label',
  'date',
  'time',
  'month',
  'quarter',
  'year',
  'day',
  'stage',
  'item',
  'dimension',
  'dim',
  'key',
  'type',
] as const

const PREFERRED_VALUE_KEYS = [
  'y',
  'value',
  'val',
  'count',
  'amount',
  'total',
  'score',
  'rate',
  'revenue',
  'sales',
  'price',
  'percent',
  'percentage',
  'num',
] as const

const PREFERRED_SERIES_KEYS = ['series', 'group', 'seriesName', 'legend'] as const

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val))
}

function isFiniteNumeric(val: unknown): boolean {
  if (typeof val === 'number') return Number.isFinite(val)
  if (typeof val === 'string' && val.trim() !== '') {
    return Number.isFinite(Number(val))
  }
  return false
}

function extractRowsFromData(data: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(data)) return []
  if (data.length === 0) return []
  const first = data[0]
  if (isPlainObject(first) && Array.isArray(first.values)) {
    return first.values.filter(isPlainObject)
  }
  return data.filter(isPlainObject)
}

function inferFieldNames(
  rows: Array<Record<string, unknown>>,
  preferredCategory: string,
  preferredValue: string,
  isScatter = false
): {
  categoryKey: string
  valueKey: string
  seriesKey?: string
} {
  if (rows.length === 0) {
    return { categoryKey: preferredCategory, valueKey: preferredValue }
  }
  const sample = rows[0]
  const keys = Object.keys(sample)
  if (keys.length === 0) {
    return { categoryKey: preferredCategory, valueKey: preferredValue }
  }

  if (isScatter) {
    let xKey = keys.includes(preferredCategory) ? preferredCategory : ''
    let yKey = keys.includes(preferredValue) ? preferredValue : ''
    const numericKeys = keys.filter((k) => isFiniteNumeric(sample[k]))
    if (!xKey) {
      xKey = numericKeys[0] ?? keys[0] ?? preferredCategory
    }
    if (!yKey) {
      yKey =
        numericKeys.find((k) => k !== xKey) ??
        keys.find((k) => k !== xKey) ??
        preferredValue
    }
    const seriesKey = PREFERRED_SERIES_KEYS.find(
      (k) =>
        k !== xKey &&
        k !== yKey &&
        keys.includes(k) &&
        typeof sample[k] === 'string'
    )
    return { categoryKey: xKey, valueKey: yKey, seriesKey }
  }

  let catKey = keys.includes(preferredCategory) ? preferredCategory : ''
  if (!catKey) {
    catKey =
      PREFERRED_CATEGORY_KEYS.find(
        (k) => keys.includes(k) && typeof sample[k] === 'string'
      ) ??
      PREFERRED_CATEGORY_KEYS.find((k) => keys.includes(k)) ??
      keys.find((k) => typeof sample[k] === 'string') ??
      keys[0] ??
      preferredCategory
  }

  let valKey = keys.includes(preferredValue) ? preferredValue : ''
  if (!valKey) {
    valKey =
      PREFERRED_VALUE_KEYS.find(
        (k) => k !== catKey && keys.includes(k) && isFiniteNumeric(sample[k])
      ) ??
      keys.find((k) => k !== catKey && isFiniteNumeric(sample[k])) ??
      keys.find((k) => k !== catKey) ??
      preferredValue
  }

  const seriesKey = PREFERRED_SERIES_KEYS.find(
    (k) =>
      k !== catKey &&
      k !== valKey &&
      keys.includes(k) &&
      typeof sample[k] === 'string' &&
      rows.some((r) => typeof r[k] === 'string' && String(r[k]).trim() !== '')
  )

  return { categoryKey: catKey, valueKey: valKey, seriesKey }
}

function formatOhlcValue(val: unknown): string {
  const num = Number(val)
  if (!Number.isFinite(num)) return '-'
  return String(Math.round(num * 10000) / 10000)
}

function normalizeSankeySpec(
  base: Record<string, unknown>,
  rawValues: unknown[] | undefined
): Record<string, unknown> {
  const categoryField =
    typeof base.categoryField === 'string' && base.categoryField
      ? base.categoryField
      : 'name'
  const sourceField =
    typeof base.sourceField === 'string' && base.sourceField
      ? base.sourceField
      : 'source'
  const targetField =
    typeof base.targetField === 'string' && base.targetField
      ? base.targetField
      : 'target'
  const valueField =
    typeof base.valueField === 'string' && base.valueField
      ? base.valueField
      : 'value'

  let rawNodes: unknown[] = []
  let rawLinks: unknown[] = []

  if (Array.isArray(base.nodes) || Array.isArray(base.links)) {
    rawNodes = Array.isArray(base.nodes) ? base.nodes : []
    rawLinks = Array.isArray(base.links) ? base.links : []
  } else if (isPlainObject(base.data)) {
    rawNodes = Array.isArray(base.data.nodes) ? base.data.nodes : []
    rawLinks = Array.isArray(base.data.links) ? base.data.links : []
  } else if (Array.isArray(base.data)) {
    const nodesDataset = base.data.find(
      (d) => isPlainObject(d) && d.id === 'nodes' && Array.isArray(d.values)
    ) as { values: unknown[] } | undefined
    const linksDataset = base.data.find(
      (d) => isPlainObject(d) && d.id === 'links' && Array.isArray(d.values)
    ) as { values: unknown[] } | undefined
    if (nodesDataset || linksDataset) {
      rawNodes = nodesDataset?.values ?? []
      rawLinks = linksDataset?.values ?? []
    } else if (
      base.data.length > 0 &&
      isPlainObject(base.data[0]) &&
      Array.isArray(base.data[0].values)
    ) {
      const innerValues = base.data[0].values
      if (
        innerValues.length > 0 &&
        isPlainObject(innerValues[0]) &&
        (Array.isArray(innerValues[0].links) ||
          Array.isArray(innerValues[0].nodes))
      ) {
        rawNodes = Array.isArray(innerValues[0].nodes)
          ? innerValues[0].nodes
          : []
        rawLinks = Array.isArray(innerValues[0].links)
          ? innerValues[0].links
          : []
      } else {
        rawLinks = innerValues
      }
    } else if (
      base.data.length > 0 &&
      isPlainObject(base.data[0]) &&
      (Array.isArray(base.data[0].links) || Array.isArray(base.data[0].nodes))
    ) {
      rawNodes = Array.isArray(base.data[0].nodes) ? base.data[0].nodes : []
      rawLinks = Array.isArray(base.data[0].links) ? base.data[0].links : []
    } else {
      rawLinks = base.data
    }
  } else if (Array.isArray(rawValues)) {
    if (
      rawValues.length > 0 &&
      isPlainObject(rawValues[0]) &&
      (Array.isArray(rawValues[0].links) || Array.isArray(rawValues[0].nodes))
    ) {
      rawNodes = Array.isArray(rawValues[0].nodes) ? rawValues[0].nodes : []
      rawLinks = Array.isArray(rawValues[0].links) ? rawValues[0].links : []
    } else {
      rawLinks = rawValues
    }
  }

  const normalizedNodes: Array<Record<string, unknown>> = []
  const seenNodeNames = new Set<string>()
  const pushNode = (name: string, extra?: Record<string, unknown>) => {
    const trimmed = name.trim()
    if (!trimmed || seenNodeNames.has(trimmed)) return
    seenNodeNames.add(trimmed)
    normalizedNodes.push({
      ...extra,
      [categoryField]: trimmed,
      name: trimmed,
    })
  }

  for (const item of rawNodes) {
    if (typeof item === 'string') {
      pushNode(item)
    } else if (isPlainObject(item)) {
      const nameVal = String(
        item[categoryField] ?? item.name ?? item.id ?? item.label ?? ''
      )
      pushNode(nameVal, item)
    }
  }

  const hasExplicitNodes = normalizedNodes.length > 0
  const normalizedLinks: Array<Record<string, unknown>> = []

  for (const rawLink of rawLinks) {
    if (!isPlainObject(rawLink)) continue
    const src = rawLink[sourceField] ?? rawLink.from
    const tgt = rawLink[targetField] ?? rawLink.to
    if (src === undefined || tgt === undefined) continue
    const numericVal = Number(rawLink[valueField] ?? rawLink.weight ?? 1)
    const safeVal =
      Number.isFinite(numericVal) && numericVal > 0 ? numericVal : 1

    const usesNumericIndex =
      hasExplicitNodes && typeof src === 'number' && typeof tgt === 'number'
    if (usesNumericIndex) {
      normalizedLinks.push({
        ...rawLink,
        [sourceField]: src,
        [targetField]: tgt,
        [valueField]: safeVal,
      })
    } else {
      const srcName = String(src).trim()
      const tgtName = String(tgt).trim()
      if (!srcName || !tgtName || srcName === tgtName) continue
      pushNode(srcName)
      pushNode(tgtName)
      normalizedLinks.push({
        ...rawLink,
        [sourceField]: srcName,
        [targetField]: tgtName,
        [valueField]: safeVal,
      })
    }
  }

  const cleaned = { ...base }
  delete cleaned.nodes
  delete cleaned.links
  delete cleaned.values

  return {
    ...cleaned,
    type: 'sankey',
    data: [
      {
        id: 'data',
        values: [
          {
            nodes: normalizedNodes,
            links: normalizedLinks,
          },
        ],
      },
    ],
    categoryField,
    valueField,
    sourceField,
    targetField,
    nodeKey:
      cleaned.nodeKey ??
      ((datum: Record<string, unknown>) =>
        String(datum[categoryField] ?? datum.name ?? '')),
    nodeAlign: cleaned.nodeAlign ?? 'justify',
    nodeGap: cleaned.nodeGap ?? 8,
    nodeWidth: cleaned.nodeWidth ?? 12,
    label: cleaned.label ?? { visible: true },
  }
}

function normalizeTreemapValues(
  rows: Array<Record<string, unknown>>,
  categoryField: string,
  valueField: string,
  rootTitle?: string
): Array<Record<string, unknown>> {
  if (rows.length === 0) return []
  const alreadyHierarchical = rows.some((row) => Array.isArray(row.children))
  if (alreadyHierarchical) {
    return rows
  }

  const sample = rows[0]
  const groupKey = ['parent', 'group', 'category'].find(
    (k) =>
      k !== categoryField &&
      k !== valueField &&
      typeof sample[k] === 'string' &&
      String(sample[k]).trim() !== ''
  )

  if (groupKey) {
    const grouped = new Map<string, Array<Record<string, unknown>>>()
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i]
      const groupName = String(row[groupKey] ?? rootTitle ?? 'Other').trim()
      const leafName = String(
        row[categoryField] ?? row.name ?? row.label ?? `Item ${i + 1}`
      ).trim()
      const rawNum = Number(row[valueField] ?? row.value ?? 1)
      const val = Number.isFinite(rawNum) && rawNum > 0 ? rawNum : 1
      const list = grouped.get(groupName) ?? []
      list.push({
        ...row,
        [categoryField]: leafName,
        [valueField]: val,
      })
      grouped.set(groupName, list)
    }
    return [...grouped.entries()].map(([name, children]) => ({
      [categoryField]: name,
      children,
    }))
  }

  const flatLeaves = rows.map((row, idx) => {
    const leafName = String(
      row[categoryField] ??
        row.name ??
        row.category ??
        row.label ??
        `Item ${idx + 1}`
    ).trim()
    const rawNum = Number(row[valueField] ?? row.value ?? 1)
    return {
      ...row,
      [categoryField]: leafName,
      [valueField]: Number.isFinite(rawNum) && rawNum > 0 ? rawNum : 1,
    }
  })

  return [
    {
      [categoryField]: rootTitle?.trim() || 'Root',
      children: flatLeaves,
    },
  ]
}

/**
 * Normalizes any of the 12 supported chart types (including `horizontal_bar`,
 * `sankey`, `treemap`, `heatmap`, `gauge`, `radar`, and `candlestick` K-line)
 * into a complete, interactive `@visactor/react-vchart` v2.1.7 specification with
 * hover tooltips and clickable legend series toggles (A19, W-06).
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
    const first = base.data[0]
    if (isPlainObject(first) && Array.isArray(first.values)) {
      values = first.values
    } else {
      values = base.data
    }
  }

  // Normalize ECharts-style `{ x / categories / labels, series: [{ name?, data: [...] }] }`
  // specs emitted by some LLMs so VChart never receives non-VChart `series` items and crashes.
  const isVChartSeriesSpec = (item: unknown) =>
    Boolean(
      item &&
        typeof item === 'object' &&
        typeof (item as Record<string, unknown>).type === 'string'
    )
  if (
    !values &&
    !base.data &&
    Array.isArray(base.series) &&
    base.series.length > 0 &&
    !base.series.some(isVChartSeriesSpec)
  ) {
    const xAxisObj =
      base.xAxis && typeof base.xAxis === 'object'
        ? (base.xAxis as Record<string, unknown>)
        : null
    let rawLabels: unknown[] = []
    if (Array.isArray(base.x)) {
      rawLabels = base.x
    } else if (Array.isArray(base.categories)) {
      rawLabels = base.categories
    } else if (Array.isArray(base.labels)) {
      rawLabels = base.labels
    } else if (Array.isArray(xAxisObj?.data)) {
      rawLabels = xAxisObj.data
    }

    const seriesEntries = base.series.filter(
      (entry): entry is Record<string, unknown> =>
        Boolean(entry && typeof entry === 'object')
    )
    const flattened: Array<Record<string, unknown>> = []
    const isLineLike = chartType === 'line' || chartType === 'scatter'
    const labelKey = isLineLike ? 'x' : 'category'
    const valueKey = isLineLike ? 'y' : 'value'

    for (let sIdx = 0; sIdx < seriesEntries.length; sIdx += 1) {
      const entry = seriesEntries[sIdx]
      const seriesName =
        typeof entry.name === 'string' && entry.name.trim()
          ? entry.name.trim()
          : `Series ${sIdx + 1}`
      const points = Array.isArray(entry.data) ? entry.data : []
      for (let i = 0; i < points.length; i += 1) {
        const rawPoint = points[i]
        const label =
          i < rawLabels.length && rawLabels[i] !== undefined
            ? String(rawLabels[i])
            : String(i + 1)
        const numVal =
          rawPoint && typeof rawPoint === 'object'
            ? Number((rawPoint as Record<string, unknown>).value ?? 0)
            : Number(rawPoint ?? 0)
        const row: Record<string, unknown> = {
          [labelKey]: label,
          [valueKey]: Number.isFinite(numVal) ? numVal : 0,
        }
        if (seriesEntries.length > 1) {
          row.series = seriesName
        }
        flattened.push(row)
      }
    }

    if (flattened.length > 0) {
      values = flattened
      if (seriesEntries.length > 1 && !base.seriesField) {
        base.seriesField = 'series'
      }
      if (chartType === 'horizontal_bar') {
        base.xField = base.xField ?? valueKey
        base.yField = base.yField ?? labelKey
      } else if (isLineLike) {
        base.xField = base.xField ?? 'x'
        base.yField = base.yField ?? 'y'
      } else {
        base.xField = base.xField ?? 'category'
        base.yField = base.yField ?? 'value'
      }
    }
    delete base.series
    delete base.x
    delete base.categories
    delete base.labels
    delete base.xAxis
    delete base.yAxis
  }

  if (!base.tooltip) {
    base.tooltip = { visible: true }
  }
  if (title && !base.title) {
    base.title = { visible: true, text: title }
  }

  // Handle Sankey early because its data schema is `[{ nodes, links }]` rather than flat rows
  if (chartType === 'sankey') {
    return normalizeSankeySpec(base, values)
  }

  // Handle Candlestick (K-Line) with concentric overlapping `rangeColumn` series and OHLC tooltip
  if (chartType === 'candlestick') {
    const klineRows = (values ?? extractRowsFromData(base.data)).filter(
      isPlainObject
    )
    const normalizedKline = klineRows.map((row, idx) => {
      const open = Number(row.open ?? row.o ?? 0)
      const close = Number(row.close ?? row.c ?? 0)
      const high = Number(row.high ?? row.h ?? Math.max(open, close))
      const low = Number(row.low ?? row.l ?? Math.min(open, close))
      return {
        ...row,
        date: String(row.date ?? row.time ?? row.x ?? row.label ?? idx + 1),
        open,
        close,
        high,
        low,
        bodyMin: Math.min(open, close),
        bodyMax: Math.max(open, close),
        trend: close >= open ? 'up' : 'down',
      }
    })

    const hasCustomSeries =
      Array.isArray(base.series) && base.series.some(isVChartSeriesSpec)
    const cleaned = { ...base }
    delete cleaned.values

    const ohlcContent = [
      {
        key: 'Open',
        value: (d: Record<string, unknown>) => formatOhlcValue(d?.open),
      },
      {
        key: 'High',
        value: (d: Record<string, unknown>) => formatOhlcValue(d?.high),
      },
      {
        key: 'Low',
        value: (d: Record<string, unknown>) => formatOhlcValue(d?.low),
      },
      {
        key: 'Close',
        value: (d: Record<string, unknown>) => formatOhlcValue(d?.close),
      },
    ]

    const defaultTooltip = {
      visible: true,
      mark: {
        title: {
          value: (d: Record<string, unknown>) => String(d?.date ?? ''),
        },
        content: ohlcContent,
      },
      dimension: {
        title: {
          value: (d: Record<string, unknown>) => String(d?.date ?? ''),
        },
        content: ohlcContent,
      },
    }

    return {
      ...cleaned,
      type: 'common',
      tooltip: rawSpec.tooltip ?? defaultTooltip,
      data:
        hasCustomSeries && Array.isArray(base.data) && !rawSpec.values
          ? base.data
          : [{ id: 'kline', values: normalizedKline }],
      series: hasCustomSeries
        ? base.series
        : [
            {
              type: 'rangeColumn',
              id: 'candlestick-wick',
              dataId: 'kline',
              xField: 'date',
              yField: ['low', 'high'],
              barWidth: 2,
              bar: {
                style: {
                  fill: (d: { trend?: string }) =>
                    d.trend === 'up' ? '#10b981' : '#ef4444',
                },
              },
              tooltip: { visible: false },
            },
            {
              type: 'rangeColumn',
              id: 'candlestick-body',
              dataId: 'kline',
              xField: 'date',
              yField: ['bodyMin', 'bodyMax'],
              barWidth: 12,
              barMinHeight: 2,
              bar: {
                style: {
                  fill: (d: { trend?: string }) =>
                    d.trend === 'up' ? '#10b981' : '#ef4444',
                  cornerRadius: 1,
                },
              },
            },
          ],
      axes: cleaned.axes ?? [
        { orient: 'bottom', type: 'band' },
        { orient: 'left', type: 'linear', zero: false },
      ],
      legends: cleaned.legends ?? { visible: false },
    }
  }

  const plainRows = (values ?? extractRowsFromData(base.data)).filter(
    isPlainObject
  )

  const cleanedBase = { ...base }
  delete cleanedBase.values

  let normalizedData: unknown = cleanedBase.data ?? []
  if (
    Array.isArray(cleanedBase.data) &&
    cleanedBase.data.length > 0 &&
    isPlainObject(cleanedBase.data[0]) &&
    'values' in cleanedBase.data[0] &&
    !Array.isArray(rawSpec.values)
  ) {
    normalizedData = cleanedBase.data
  } else if (values) {
    normalizedData = [{ id: 'data', values }]
  }

  const applyDefaultLegend = (
    specObj: Record<string, unknown>,
    showLegend: boolean
  ): Record<string, unknown> => {
    if (!specObj.legends && showLegend) {
      return {
        ...specObj,
        legends: { visible: true, orient: 'bottom', interactive: true },
      }
    }
    return specObj
  }

  if (chartType === 'horizontal_bar') {
    const inferred = inferFieldNames(plainRows, 'category', 'value')
    const xField = cleanedBase.xField ?? inferred.valueKey
    const yField = cleanedBase.yField ?? inferred.categoryKey
    const seriesField = cleanedBase.seriesField ?? inferred.seriesKey
    return applyDefaultLegend(
      {
        ...cleanedBase,
        type: 'bar',
        direction: 'horizontal',
        data: normalizedData,
        xField,
        yField,
        ...(seriesField ? { seriesField } : {}),
      },
      Boolean(seriesField)
    )
  }

  switch (chartType) {
    case 'pie': {
      const inferred = inferFieldNames(plainRows, 'category', 'value')
      return applyDefaultLegend(
        {
          ...cleanedBase,
          type: 'pie',
          data: normalizedData,
          valueField: cleanedBase.valueField ?? inferred.valueKey,
          categoryField: cleanedBase.categoryField ?? inferred.categoryKey,
        },
        true
      )
    }
    case 'radar': {
      const inferred = inferFieldNames(plainRows, 'category', 'value')
      const categoryField = String(
        cleanedBase.categoryField ?? inferred.categoryKey
      )
      const valueField = String(cleanedBase.valueField ?? inferred.valueKey)
      let seriesField: string | undefined =
        typeof cleanedBase.seriesField === 'string' && cleanedBase.seriesField
          ? cleanedBase.seriesField
          : undefined
      if (!seriesField && plainRows.length > 0) {
        const candidateKey = inferred.seriesKey
        if (
          candidateKey &&
          candidateKey !== categoryField &&
          candidateKey !== valueField
        ) {
          seriesField = candidateKey
        }
      }
      return applyDefaultLegend(
        {
          ...cleanedBase,
          type: 'radar',
          data: normalizedData,
          categoryField,
          valueField,
          ...(seriesField ? { seriesField } : {}),
        },
        Boolean(seriesField)
      )
    }
    case 'funnel': {
      const inferred = inferFieldNames(plainRows, 'stage', 'value')
      return applyDefaultLegend(
        {
          ...cleanedBase,
          type: 'funnel',
          data: normalizedData,
          categoryField: cleanedBase.categoryField ?? inferred.categoryKey,
          valueField: cleanedBase.valueField ?? inferred.valueKey,
        },
        true
      )
    }
    case 'gauge': {
      let gaugeRows = plainRows
      if (gaugeRows.length === 0 && isFiniteNumeric(cleanedBase.value)) {
        gaugeRows = [
          {
            name: title || 'Value',
            value: Number(cleanedBase.value),
          },
        ]
      }
      const inferred = inferFieldNames(gaugeRows, 'name', 'value')
      const categoryField = String(
        cleanedBase.categoryField ?? inferred.categoryKey
      )
      const valueField = String(cleanedBase.valueField ?? inferred.valueKey)
      const nums = gaugeRows
        .map((r) => Number(r[valueField]))
        .filter((n) => Number.isFinite(n))
      const maxVal = nums.length > 0 ? Math.max(...nums) : 0
      const minBound =
        typeof cleanedBase.min === 'number' && Number.isFinite(cleanedBase.min)
          ? cleanedBase.min
          : 0
      let defaultMax = 1
      if (maxVal > 1 && maxVal <= 100) {
        defaultMax = 100
      } else if (maxVal > 100) {
        defaultMax = Math.ceil(maxVal * 1.1)
      }
      const maxBound =
        typeof cleanedBase.max === 'number' && Number.isFinite(cleanedBase.max)
          ? cleanedBase.max
          : defaultMax

      const gaugeSpec = { ...cleanedBase }
      delete gaugeSpec.min
      delete gaugeSpec.max
      delete gaugeSpec.value

      return {
        ...gaugeSpec,
        type: 'gauge',
        data:
          gaugeRows.length > 0
            ? [{ id: 'data', values: gaugeRows }]
            : normalizedData,
        categoryField,
        valueField,
        outerRadius: gaugeSpec.outerRadius ?? 0.85,
        innerRadius: gaugeSpec.innerRadius ?? 0.65,
        startAngle: gaugeSpec.startAngle ?? -210,
        endAngle: gaugeSpec.endAngle ?? 30,
        axes: gaugeSpec.axes ?? [
          {
            type: 'linear',
            orient: 'angle',
            min: minBound,
            max: maxBound,
          },
        ],
      }
    }
    case 'heatmap': {
      const sample = plainRows[0] ?? {}
      const keys = Object.keys(sample)
      const xField = String(
        cleanedBase.xField ??
          (keys.includes('x') ? 'x' : keys[0] ?? 'x')
      )
      const yField = String(
        cleanedBase.yField ??
          (keys.includes('y')
            ? 'y'
            : keys.find((k) => k !== xField) ?? 'y')
      )
      const valueField = String(
        cleanedBase.valueField ??
          (keys.includes('value')
            ? 'value'
            : keys.find(
                (k) => k !== xField && k !== yField && isFiniteNumeric(sample[k])
              ) ?? 'value')
      )
      const numericVals = plainRows
        .map((r) => Number(r[valueField]))
        .filter((n) => Number.isFinite(n))
      const minVal = numericVals.length > 0 ? Math.min(...numericVals) : 0
      const rawMax = numericVals.length > 0 ? Math.max(...numericVals) : 100
      const maxVal = rawMax === minVal ? minVal + 1 : rawMax

      return {
        ...cleanedBase,
        type: 'heatmap',
        data: normalizedData,
        xField,
        yField,
        valueField,
        axes: cleanedBase.axes ?? [
          { orient: 'bottom', type: 'band' },
          { orient: 'left', type: 'band' },
        ],
        color: cleanedBase.color ?? {
          type: 'linear',
          domain: [minVal, maxVal],
          range: ['#1d4ed8', '#38bdf8', '#34d399', '#fbbf24', '#ef4444'],
        },
        cell: cleanedBase.cell ?? {
          style: {
            fill: {
              field: valueField,
              scale: 'color',
            },
          },
        },
      }
    }
    case 'treemap': {
      const inferred = inferFieldNames(plainRows, 'name', 'value')
      const categoryField = String(
        cleanedBase.categoryField ?? inferred.categoryKey
      )
      const valueField = String(cleanedBase.valueField ?? inferred.valueKey)
      const treeValues = normalizeTreemapValues(
        plainRows,
        categoryField,
        valueField,
        title
      )
      return {
        ...cleanedBase,
        type: 'treemap',
        data:
          treeValues.length > 0
            ? [{ id: 'data', values: treeValues }]
            : normalizedData,
        categoryField,
        valueField,
      }
    }
    case 'scatter': {
      const inferred = inferFieldNames(plainRows, 'x', 'y', true)
      const xField = cleanedBase.xField ?? inferred.categoryKey
      const yField = cleanedBase.yField ?? inferred.valueKey
      const seriesField = cleanedBase.seriesField ?? inferred.seriesKey
      return applyDefaultLegend(
        {
          ...cleanedBase,
          type: 'scatter',
          data: normalizedData,
          xField,
          yField,
          ...(seriesField ? { seriesField } : {}),
        },
        Boolean(seriesField)
      )
    }
    case 'line': {
      const inferred = inferFieldNames(plainRows, 'x', 'y')
      const xField = cleanedBase.xField ?? inferred.categoryKey
      const yField = cleanedBase.yField ?? inferred.valueKey
      const seriesField = cleanedBase.seriesField ?? inferred.seriesKey
      return applyDefaultLegend(
        {
          ...cleanedBase,
          type: 'line',
          data: normalizedData,
          xField,
          yField,
          ...(seriesField ? { seriesField } : {}),
        },
        Boolean(seriesField)
      )
    }
    default: {
      const inferred = inferFieldNames(plainRows, 'category', 'value')
      const xField = cleanedBase.xField ?? inferred.categoryKey
      const yField = cleanedBase.yField ?? inferred.valueKey
      const seriesField = cleanedBase.seriesField ?? inferred.seriesKey
      return applyDefaultLegend(
        {
          ...cleanedBase,
          type: 'bar',
          data: normalizedData,
          xField,
          yField,
          ...(seriesField ? { seriesField } : {}),
        },
        Boolean(seriesField)
      )
    }
  }
}
