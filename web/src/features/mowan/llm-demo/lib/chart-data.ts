import { CHART_SAMPLES } from '../data/samples'
import type { ChartPayload, ChartType } from '../types'

const TYPE_HINTS: ReadonlyArray<readonly [ChartType, RegExp]> = [
  ['candlestick', /candlestick|\bohlc\b|k\s*线|蜡烛/i],
  ['scatter', /scatter|散点/i],
  ['sankey', /sankey|桑基/i],
  ['heatmap', /heat\s*map|热力|热图/i],
  ['treemap', /tree\s*map|矩形树|树图/i],
  ['hbar', /\bhbar\b|horizontal\s*bar|横向|水平条/i],
  ['radar', /radar|雷达/i],
  ['funnel', /funnel|漏斗/i],
  ['gauge', /gauge|仪表|仪盘/i],
  ['pie', /\bpie\b|donut|饼图|环图/i],
  ['bar', /\bbar\b|柱状|柱形|条形/i],
  ['line', /\bline\b|折线/i],
]

/** Local illustrative data, never inferred measurements or AI-generated results. */
export function createDemoChartPayload(
  prompt: string,
  chartType?: ChartType
): ChartPayload {
  const selected =
    chartType ?? TYPE_HINTS.find(([, hint]) => hint.test(prompt))?.[0] ?? 'line'
  const sample = CHART_SAMPLES[selected]
  const payload: ChartPayload = {
    ...sample,
    title: `本地样例 · ${sample.title}`,
    categories: [...sample.categories],
    series: sample.series.map((item) => ({
      ...item,
      values: [...item.values],
    })),
  }
  if (selected === 'sankey') {
    // Three source totals and three outcome totals; both sides contain 720 tasks.
    // ChartView illustrates an independent proportional allocation between them.
    payload.series[0].values = [320, 260, 140, 640, 60, 20]
  }
  return payload
}
