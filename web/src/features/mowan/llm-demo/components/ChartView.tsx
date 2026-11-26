import { Download, Maximize2, X } from 'lucide-react'
/* oxlint-disable react/no-array-index-key -- SVG points are positional and read-only */
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react'

import { exportSvgAsPng } from '../lib/export-image'
import type { ChartPayload } from '../types'
import { useT } from './common'

const COLORS = [
  '#35d3e4',
  '#f4b544',
  '#6ca8ff',
  '#f1768a',
  '#76d49c',
  '#d1a6ff',
]
const W = 760
const H = 380
const PAD = { left: 54, right: 24, top: 24, bottom: 42 }

interface Tooltip {
  x: number
  y: number
  label: string
  value: string
}

function fmt(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(
    value
  )
}

export function ChartView({ payload }: { payload: ChartPayload }) {
  const { t } = useT()
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(new Set())
  const [hiddenCategories, setHiddenCategories] = useState<Set<string>>(
    new Set()
  )
  const [fullscreen, setFullscreen] = useState(false)
  const [tip, setTip] = useState<Tooltip | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!fullscreen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen])

  const series = payload.series.filter((item) => !hiddenSeries.has(item.name))
  const allValues = payload.series.flatMap((item) => item.values)
  const maxValue = Math.max(...allValues, 1) * 1.12
  const plotW = W - PAD.left - PAD.right
  const plotH = H - PAD.top - PAD.bottom
  const plotX = PAD.left
  const plotY = PAD.top
  const useCategoryLegend = [
    'pie',
    'funnel',
    'gauge',
    'treemap',
    'scatter',
    'heatmap',
    'sankey',
    'candlestick',
  ].includes(payload.chartType)
  const legend = useCategoryLegend
    ? payload.categories.map((label) => ({
        name: label,
        color: COLORS[payload.categories.indexOf(label) % COLORS.length],
      }))
    : payload.series.map((item, index) => ({
        name: item.name,
        color: item.color ?? COLORS[index % COLORS.length],
      }))
  const toggleLegend = (name: string) => {
    if (useCategoryLegend) {
      setHiddenCategories((current) => {
        const next = new Set(current)
        if (next.has(name)) next.delete(name)
        else next.add(name)
        return next
      })
      return
    }
    setHiddenSeries((current) => {
      const next = new Set(current)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }
  const showTip = (event: ReactMouseEvent, label: string, value: string) => {
    const box = wrapRef.current?.getBoundingClientRect()
    setTip({
      x: event.clientX - (box?.left ?? 0),
      y: event.clientY - (box?.top ?? 0),
      label,
      value,
    })
  }
  const x = (index: number, count = payload.categories.length) =>
    count <= 1 ? plotX + plotW / 2 : plotX + (index / (count - 1)) * plotW
  const y = (value: number) => plotY + plotH - (value / maxValue) * plotH
  const bandX = (index: number) =>
    plotX +
    (index / Math.max(payload.categories.length, 1)) * plotW +
    plotW / Math.max(payload.categories.length, 1) / 2

  const axes = (
    <g aria-hidden='true'>
      {[0.25, 0.5, 0.75, 1].map((ratio) => (
        <line
          key={`grid-${ratio}`}
          x1={plotX}
          y1={plotY + plotH * (1 - ratio)}
          x2={plotX + plotW}
          y2={plotY + plotH * (1 - ratio)}
          stroke='#1a232c'
          strokeWidth={1}
        />
      ))}
      <line
        x1={plotX}
        y1={plotY + plotH}
        x2={plotX + plotW}
        y2={plotY + plotH}
        stroke='#2a3742'
      />
      {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
        <text
          key={`y-${ratio}`}
          x={plotX - 9}
          y={plotY + plotH * (1 - ratio) + 3}
          fill='#627080'
          fontSize={9}
          textAnchor='end'
        >
          {fmt(maxValue * ratio)}
        </text>
      ))}
      {payload.categories.map((label, index) => (
        <text
          key={`x-${label}`}
          x={payload.chartType === 'bar' ? bandX(index) : x(index)}
          y={H - 17}
          fill='#627080'
          fontSize={9}
          textAnchor='middle'
        >
          {label.length > 8 ? `${label.slice(0, 8)}…` : label}
        </text>
      ))}
    </g>
  )

  const lineSeries = series.map((item, seriesIndex) => {
    const points = item.values
      .map((value, index) => `${x(index)},${y(value)}`)
      .join(' ')
    return (
      <g key={item.name}>
        <polyline
          points={points}
          fill='none'
          stroke={item.color ?? COLORS[seriesIndex % COLORS.length]}
          strokeWidth={2}
          strokeLinejoin='round'
          strokeLinecap='round'
        />
        {item.values.map((value, index) => (
          <circle
            key={`${item.name}-${index}`}
            cx={x(index)}
            cy={y(value)}
            r={3.2}
            fill='#0b1015'
            stroke={item.color ?? COLORS[seriesIndex % COLORS.length]}
            strokeWidth={1.6}
            onMouseEnter={(event) =>
              showTip(
                event,
                `${payload.categories[index]} · ${item.name}`,
                fmt(value)
              )
            }
            onMouseLeave={() => setTip(null)}
          />
        ))}
      </g>
    )
  })

  const barSeries = series.map((item, seriesIndex) => {
    const band = plotW / Math.max(payload.categories.length, 1)
    const width = Math.max(5, (band * 0.66) / Math.max(series.length, 1))
    return (
      <g key={item.name}>
        {item.values.map((value, index) => {
          const height = Math.max(1, plotY + plotH - y(value))
          return (
            <rect
              key={`${item.name}-${index}`}
              x={plotX + index * band + band * 0.17 + seriesIndex * width}
              y={y(value)}
              width={width - 1}
              height={height}
              rx={2}
              fill={item.color ?? COLORS[seriesIndex % COLORS.length]}
              opacity={0.9}
              onMouseEnter={(event) =>
                showTip(
                  event,
                  `${payload.categories[index]} · ${item.name}`,
                  fmt(value)
                )
              }
              onMouseLeave={() => setTip(null)}
            />
          )
        })}
      </g>
    )
  })

  const hbar = series[0] ? (
    <g>
      {payload.categories.map((label, index) => {
        const value = series[0].values[index] ?? 0
        const width = Math.max(2, (value / maxValue) * (plotW - 110))
        return (
          <g key={label}>
            <text
              x={plotX}
              y={plotY + 30 + index * 34}
              fill='#8d99a7'
              fontSize={10}
            >
              {label}
            </text>
            <rect
              x={plotX + 102}
              y={plotY + 19 + index * 34}
              width={width}
              height={13}
              rx={3}
              fill={COLORS[index % COLORS.length]}
              opacity={0.86}
              onMouseEnter={(event) => showTip(event, label, fmt(value))}
              onMouseLeave={() => setTip(null)}
            />
            <text
              x={plotX + 108 + width}
              y={plotY + 29 + index * 34}
              fill='#7d8997'
              fontSize={9}
            >
              {fmt(value)}
            </text>
          </g>
        )
      })}
    </g>
  ) : null

  const pieData = payload.categories
    .map((label, index) => ({
      label,
      value: payload.series[0]?.values[index] ?? 0,
      color: COLORS[index % COLORS.length],
    }))
    .filter((item) => !hiddenCategories.has(item.label))
  const pieTotal = pieData.reduce((sum, item) => sum + item.value, 0) || 1
  let pieAngle = -Math.PI / 2
  const pie = (
    <g transform={`translate(${plotX + plotW / 2 - 20} ${plotY + plotH / 2})`}>
      {pieData.map((item) => {
        const slice = (item.value / pieTotal) * Math.PI * 2
        const start = pieAngle
        pieAngle += slice
        const large = slice > Math.PI ? 1 : 0
        const r = Math.min(plotH * 0.38, 120)
        const x1 = Math.cos(start) * r
        const y1 = Math.sin(start) * r
        const x2 = Math.cos(pieAngle) * r
        const y2 = Math.sin(pieAngle) * r
        return (
          <path
            key={item.label}
            d={`M 0 0 L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`}
            fill={item.color}
            stroke='#0b1015'
            strokeWidth={2}
            onMouseEnter={(event) =>
              showTip(
                event,
                item.label,
                `${fmt(item.value)} · ${Math.round((item.value / pieTotal) * 100)}%`
              )
            }
            onMouseLeave={() => setTip(null)}
          />
        )
      })}
      <circle r={Math.min(plotH * 0.2, 62)} fill='#0b1015' />
      <text
        textAnchor='middle'
        y={-3}
        fill='#dbe4ee'
        fontSize={22}
        fontWeight={600}
      >
        {fmt(pieTotal)}
      </text>
      <text textAnchor='middle' y={16} fill='#6c7887' fontSize={9}>
        {t('chart.title')}
      </text>
    </g>
  )

  const scatter = (() => {
    const xs = payload.series[0]?.values ?? []
    const ys = payload.series[1]?.values ?? []
    const maxX = Math.max(...xs, 1)
    const maxY = Math.max(...ys, 1)
    return (
      <g>
        {payload.categories.map((label, index) => {
          if (hiddenCategories.has(label)) return null
          const xv = xs[index]
          const yv = ys[index]
          if (!Number.isFinite(xv) || !Number.isFinite(yv)) return null
          const px = plotX + (xv / maxX) * plotW
          const py = plotY + plotH - (yv / maxY) * plotH
          return (
            <g key={label}>
              <circle
                cx={px}
                cy={py}
                r={6}
                fill={COLORS[index % COLORS.length]}
                opacity={0.78}
                onMouseEnter={(event) =>
                  showTip(event, label, `${fmt(xv)} / ${fmt(yv)}`)
                }
                onMouseLeave={() => setTip(null)}
              />
              <text x={px + 9} y={py + 3} fill='#7f8c9b' fontSize={8}>
                {label}
              </text>
            </g>
          )
        })}
      </g>
    )
  })()

  const radar = (() => {
    const centerX = plotX + plotW / 2
    const centerY = plotY + plotH / 2
    const radius = Math.min(plotH * 0.38, 124)
    const pointsFor = (values: number[]) =>
      values
        .map((value, index) => {
          const angle = (Math.PI * 2 * index) / values.length - Math.PI / 2
          const r = (value / 100) * radius
          return `${centerX + Math.cos(angle) * r},${centerY + Math.sin(angle) * r}`
        })
        .join(' ')
    return (
      <g>
        {[0.25, 0.5, 0.75, 1].map((ratio) => (
          <polygon
            key={ratio}
            points={payload.categories
              .map((_, index) => {
                const angle =
                  (Math.PI * 2 * index) / payload.categories.length -
                  Math.PI / 2
                return `${centerX + Math.cos(angle) * radius * ratio},${centerY + Math.sin(angle) * radius * ratio}`
              })
              .join(' ')}
            fill='none'
            stroke='#1e2831'
          />
        ))}
        {payload.categories.map((label, index) => {
          const angle =
            (Math.PI * 2 * index) / payload.categories.length - Math.PI / 2
          return (
            <g key={label}>
              <line
                x1={centerX}
                y1={centerY}
                x2={centerX + Math.cos(angle) * radius}
                y2={centerY + Math.sin(angle) * radius}
                stroke='#1e2831'
              />
              <text
                x={centerX + Math.cos(angle) * (radius + 16)}
                y={centerY + Math.sin(angle) * (radius + 16) + 3}
                fill='#7b8795'
                fontSize={9}
                textAnchor='middle'
              >
                {label}
              </text>
            </g>
          )
        })}
        {series.map((item, seriesIndex) => (
          <polygon
            key={item.name}
            points={pointsFor(item.values)}
            fill={COLORS[seriesIndex % COLORS.length]}
            fillOpacity={0.12}
            stroke={COLORS[seriesIndex % COLORS.length]}
            strokeWidth={1.8}
          />
        ))}
        {series.flatMap((item, seriesIndex) =>
          item.values.map((value, index) => {
            const angle =
              (Math.PI * 2 * index) / payload.categories.length - Math.PI / 2
            const r = (value / 100) * radius
            return (
              <circle
                key={`${item.name}-${index}`}
                cx={centerX + Math.cos(angle) * r}
                cy={centerY + Math.sin(angle) * r}
                r={3.4}
                fill={COLORS[seriesIndex % COLORS.length]}
                onMouseEnter={(event) =>
                  showTip(
                    event,
                    `${payload.categories[index]} · ${item.name}`,
                    fmt(value)
                  )
                }
                onMouseLeave={() => setTip(null)}
              />
            )
          })
        )}
      </g>
    )
  })()

  const funnel = (() => {
    const values = payload.series[0]?.values ?? []
    const rows = payload.categories
      .map((label, index) => ({ label, value: values[index] ?? 0 }))
      .filter((row) => !hiddenCategories.has(row.label))
    const max = Math.max(...rows.map((row) => row.value), 1)
    return (
      <g>
        {rows.map(({ label, value }, index) => {
          const topWidth = (value / max) * (plotW * 0.7)
          const next = rows[index + 1]?.value ?? value
          const bottomWidth = (next / max) * (plotW * 0.7)
          const center = plotX + plotW / 2
          const top = plotY + index * (plotH / rows.length)
          const height = plotH / rows.length - 7
          return (
            <g
              key={label}
              onMouseEnter={(event) => showTip(event, label, fmt(value))}
              onMouseLeave={() => setTip(null)}
            >
              <polygon
                points={`${center - topWidth / 2},${top} ${center + topWidth / 2},${top} ${center + bottomWidth / 2},${top + height} ${center - bottomWidth / 2},${top + height}`}
                fill={COLORS[index % COLORS.length]}
                opacity={0.7}
              />
              <text
                x={center}
                y={top + height / 2 + 3}
                fill='#061014'
                fontSize={10}
                textAnchor='middle'
                fontWeight={600}
              >
                {label} · {fmt(value)}
              </text>
            </g>
          )
        })}
      </g>
    )
  })()

  const gaugeValue = hiddenCategories.has(payload.categories[0] ?? '')
    ? 0
    : (payload.series[0]?.values[0] ?? 0)
  const gauge = (() => {
    const cx = plotX + plotW / 2
    const cy = plotY + plotH * 0.72
    const radius = Math.min(plotH * 0.52, 148)
    const start = Math.PI
    const end = Math.PI * 2
    const ratio = Math.min(1, Math.max(0, gaugeValue / 100))
    const angle = start + (end - start) * ratio
    const arc = (from: number, to: number, color: string) => {
      const x1 = cx + Math.cos(from) * radius
      const y1 = cy + Math.sin(from) * radius
      const x2 = cx + Math.cos(to) * radius
      const y2 = cy + Math.sin(to) * radius
      return (
        <path
          d={`M ${x1} ${y1} A ${radius} ${radius} 0 0 1 ${x2} ${y2}`}
          stroke={color}
          strokeWidth={18}
          fill='none'
          strokeLinecap='round'
        />
      )
    }
    return (
      <g
        onMouseEnter={(event) =>
          showTip(
            event,
            payload.title,
            `${fmt(gaugeValue)}${payload.valueSuffix ?? ''}`
          )
        }
        onMouseLeave={() => setTip(null)}
      >
        {arc(start, end, '#1b2630')}
        {arc(start, angle, '#35d3e4')}
        <text
          x={cx}
          y={cy - 20}
          textAnchor='middle'
          fill='#e7eef6'
          fontSize={40}
          fontWeight={600}
        >
          {fmt(gaugeValue)}
          <tspan fontSize={16} fill='#7b8795'>
            {payload.valueSuffix ?? ''}
          </tspan>
        </text>
        <text
          x={cx}
          y={cy + 6}
          textAnchor='middle'
          fill='#6b7786'
          fontSize={10}
        >
          {payload.title}
        </text>
      </g>
    )
  })()

  const heatmap = (() => {
    const columns = payload.categories
      .map((label, index) => ({ label, index }))
      .filter((column) => !hiddenCategories.has(column.label))
    const cellW = plotW / Math.max(columns.length, 1)
    const cellH = Math.min(54, plotH / Math.max(series.length, 1))
    const all = payload.series.flatMap((item) => item.values)
    const max = Math.max(...all, 1)
    return (
      <g>
        {payload.series.map((item, row) =>
          columns.map((column, columnIndex) => {
            const value = item.values[column.index] ?? 0
            return (
              <g
                key={`${item.name}-${column.label}`}
                onMouseEnter={(event) =>
                  showTip(event, `${column.label} · ${item.name}`, fmt(value))
                }
                onMouseLeave={() => setTip(null)}
              >
                <rect
                  x={plotX + columnIndex * cellW + 2}
                  y={plotY + row * cellH + 2}
                  width={cellW - 4}
                  height={cellH - 4}
                  rx={3}
                  fill='#1b9fb0'
                  opacity={0.12 + (value / max) * 0.82}
                />
                <text
                  x={plotX + columnIndex * cellW + cellW / 2}
                  y={plotY + row * cellH + cellH / 2 + 3}
                  fill='#d7eef2'
                  fontSize={9}
                  textAnchor='middle'
                >
                  {value}
                </text>
              </g>
            )
          })
        )}
        {columns.map((column, index) => (
          <text
            key={column.label}
            x={plotX + index * cellW + cellW / 2}
            y={H - 17}
            fill='#627080'
            fontSize={9}
            textAnchor='middle'
          >
            {column.label}
          </text>
        ))}
      </g>
    )
  })()

  const treemap = (() => {
    const items = payload.categories
      .map((label, index) => ({
        label,
        value: payload.series[0]?.values[index] ?? 1,
      }))
      .filter((item) => !hiddenCategories.has(item.label))
    const total = items.reduce((sum, item) => sum + item.value, 0) || 1
    let cursor = plotX
    return (
      <g>
        {items.map((item, index) => {
          const width = (item.value / total) * plotW
          const rect = (
            <g
              key={item.label}
              onMouseEnter={(event) =>
                showTip(event, item.label, fmt(item.value))
              }
              onMouseLeave={() => setTip(null)}
            >
              <rect
                x={cursor}
                y={plotY}
                width={Math.max(1, width - 3)}
                height={plotH}
                rx={4}
                fill={COLORS[index % COLORS.length]}
                opacity={0.72}
              />
              <text
                x={cursor + 10}
                y={plotY + 22}
                fill='#061014'
                fontSize={10}
                fontWeight={700}
              >
                {item.label}
              </text>
              <text
                x={cursor + 10}
                y={plotY + 38}
                fill='#082026'
                fontSize={12}
                fontWeight={700}
              >
                {fmt(item.value)}
              </text>
            </g>
          )
          cursor += width
          return rect
        })}
      </g>
    )
  })()

  const sankey = (() => {
    const values = payload.series[0]?.values ?? []
    const sources = payload.categories
      .slice(0, 3)
      .map((label, index) => ({ label, value: values[index] ?? 0 }))
      .filter((item) => !hiddenCategories.has(item.label))
    const targets = payload.categories
      .slice(3, 6)
      .map((label, index) => ({ label, value: values[index + 3] ?? 0 }))
      .filter((item) => !hiddenCategories.has(item.label))
    const sourceX = plotX + 30
    const targetX = plotX + plotW - 30
    const flows = sources
    const total = flows.reduce((sum, item) => sum + item.value, 0) || 1
    const targetTotal =
      values.slice(3, 6).reduce((sum, value) => sum + value, 0) || 1
    let sourceY = plotY + 20
    let targetY = plotY + 20
    const sourcesPos = flows.map((item) => {
      const height = (item.value / total) * (plotH - 80)
      const pos = { ...item, y: sourceY, height }
      sourceY += height + 9
      return pos
    })
    const targetsPos = targets.map((target) => {
      const height = (target.value / total) * (plotH - 80)
      const pos = {
        label: target.label,
        value: target.value,
        y: targetY,
        height,
      }
      targetY += height + 9
      return pos
    })
    const paths = sourcesPos.flatMap((source, sourceIndex) =>
      targetsPos.map((target, targetIndex) => {
        const width = Math.max(2, Math.min(source.height, target.height) / 2.4)
        const value = (source.value * target.value) / targetTotal
        const sy = source.y + source.height / 2 + (targetIndex - 1) * width
        const ty = target.y + target.height / 2 + (sourceIndex - 1) * width
        return (
          <path
            key={`${source.label}-${target.label}`}
            d={`M ${sourceX + 12} ${sy} C ${plotX + plotW * 0.45} ${sy}, ${plotX + plotW * 0.55} ${ty}, ${targetX - 12} ${ty}`}
            fill='none'
            stroke={COLORS[(sourceIndex + targetIndex) % COLORS.length]}
            strokeWidth={Math.max(2, width / 2)}
            opacity={0.26}
            onMouseEnter={(event) =>
              showTip(event, `${source.label} → ${target.label}`, fmt(value))
            }
            onMouseLeave={() => setTip(null)}
          />
        )
      })
    )
    return (
      <g>
        {paths}
        {sourcesPos.map((item, index) => (
          <g
            key={item.label}
            onMouseEnter={(event) =>
              showTip(event, item.label, fmt(item.value))
            }
            onMouseLeave={() => setTip(null)}
          >
            <rect
              x={sourceX - 12}
              y={item.y}
              width={14}
              height={Math.max(8, item.height)}
              rx={3}
              fill={COLORS[index % COLORS.length]}
            />
            <text x={sourceX + 8} y={item.y + 12} fill='#aab6c4' fontSize={9}>
              {item.label} {fmt(item.value)}
            </text>
          </g>
        ))}
        {targetsPos.map((item, index) => (
          <g
            key={item.label}
            onMouseEnter={(event) =>
              showTip(event, item.label, fmt(item.value))
            }
            onMouseLeave={() => setTip(null)}
          >
            <rect
              x={targetX - 2}
              y={item.y}
              width={14}
              height={Math.max(8, item.height)}
              rx={3}
              fill={COLORS[(index + 3) % COLORS.length]}
            />
            <text
              x={targetX - 8}
              y={item.y + 12}
              fill='#aab6c4'
              fontSize={9}
              textAnchor='end'
            >
              {item.label} {fmt(item.value)}
            </text>
          </g>
        ))}
      </g>
    )
  })()

  const candlestick = (() => {
    const open = payload.series[0]?.values ?? []
    const high = payload.series[1]?.values ?? []
    const low = payload.series[2]?.values ?? []
    const close = payload.series[3]?.values ?? []
    const max = Math.max(...high, 1) * 1.08
    const min = Math.min(...low, 0)
    const scale = (value: number) =>
      plotY + plotH - ((value - min) / (max - min)) * plotH
    const band = plotW / Math.max(payload.categories.length, 1)
    return (
      <g>
        {payload.categories.map((label, index) => {
          if (hiddenCategories.has(label)) return null
          if (
            ![open[index], high[index], low[index], close[index]].every(
              Number.isFinite
            )
          ) {
            return null
          }
          const up = (close[index] ?? 0) >= (open[index] ?? 0)
          const color = up ? '#4fd89a' : '#f07480'
          const cx = plotX + band * index + band / 2
          return (
            <g
              key={label}
              onMouseEnter={(event) =>
                showTip(
                  event,
                  label,
                  `O ${open[index]} H ${high[index]} L ${low[index]} C ${close[index]}`
                )
              }
              onMouseLeave={() => setTip(null)}
            >
              <line
                x1={cx}
                y1={scale(high[index] ?? 0)}
                x2={cx}
                y2={scale(low[index] ?? 0)}
                stroke={color}
                strokeWidth={1.4}
              />
              <rect
                x={cx - Math.min(12, band * 0.24)}
                y={Math.min(scale(open[index] ?? 0), scale(close[index] ?? 0))}
                width={Math.min(24, band * 0.48)}
                height={Math.max(
                  2,
                  Math.abs(scale(open[index] ?? 0) - scale(close[index] ?? 0))
                )}
                rx={1}
                fill={color}
              />
            </g>
          )
        })}
      </g>
    )
  })()

  const body = (() => {
    switch (payload.chartType) {
      case 'line':
        return (
          <g>
            {axes}
            {lineSeries}
          </g>
        )
      case 'bar':
        return (
          <g>
            {axes}
            {barSeries}
          </g>
        )
      case 'hbar':
        return hbar
      case 'pie':
        return pie
      case 'scatter':
        return (
          <g>
            {axes}
            {scatter}
          </g>
        )
      case 'radar':
        return radar
      case 'funnel':
        return funnel
      case 'gauge':
        return gauge
      case 'heatmap':
        return heatmap
      case 'treemap':
        return treemap
      case 'sankey':
        return sankey
      case 'candlestick':
        return (
          <g>
            {axes}
            {candlestick}
          </g>
        )
      default:
        return null
    }
  })()

  const exportPng = async () => {
    if (svgRef.current) {
      await exportSvgAsPng(
        svgRef.current,
        `mowan-chart-${payload.chartType}.png`
      )
    }
  }

  return (
    <div className='chart-shell' data-fullscreen={fullscreen} ref={wrapRef}>
      <div className='chart-toolbar'>
        <strong className='chart-title'>{payload.title}</strong>
        <span className='chart-kind'>{payload.chartType}</span>
        <div className='chart-legend'>
          {legend.map((item) => {
            const hidden = useCategoryLegend
              ? hiddenCategories.has(item.name)
              : hiddenSeries.has(item.name)
            return (
              <button
                key={item.name}
                type='button'
                className='chart-legend-item'
                data-hidden={hidden}
                onClick={() => toggleLegend(item.name)}
              >
                <i style={{ background: item.color }} /> {item.name}
              </button>
            )
          })}
        </div>
        <button
          className='mini-button'
          type='button'
          aria-label={t('chart.fullscreen')}
          onClick={() => setFullscreen((value) => !value)}
        >
          {fullscreen ? <X size={11} /> : <Maximize2 size={11} />}
        </button>
        <button
          className='mini-button'
          type='button'
          aria-label={t('chart.exportPng')}
          onClick={() => void exportPng()}
        >
          <Download size={11} /> PNG
        </button>
      </div>
      <div className='chart-canvas'>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          width='100%'
          height='100%'
          role='img'
          aria-label={payload.title}
        >
          <rect width={W} height={H} fill='#0b1015' />
          {body}
        </svg>
        {tip ? (
          <div className='chart-tooltip' style={{ left: tip.x, top: tip.y }}>
            <div>{tip.label}</div>
            <strong>{tip.value}</strong>
          </div>
        ) : null}
      </div>
    </div>
  )
}
