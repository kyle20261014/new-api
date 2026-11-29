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
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n, { resources } from '@/i18n/config'

import type { WorkspaceMessageItem } from '../../chat/types'
import { MessageArtifactRenderer } from '../ArtifactRenderer'
import { DocumentArtifactCard } from '../DocumentArtifactCard'
import { MarkmapCard } from '../MarkmapCard'
import {
  extractMessageArtifacts,
  stripRenderedArtifactFences,
} from '../parser'
import { buildVChartSpec, SUPPORTED_VCHART_TYPES } from '../vchart-spec'
import { VChartCard } from '../VChartCard'
import { WebSandboxCard } from '../WebSandboxCard'

let shouldThrowInVChart = false
const capturedVChartProps: Array<{
  spec: Record<string, unknown>
  options?: Record<string, unknown>
}> = []

vi.mock('@visactor/react-vchart', () => ({
  VChart: (props: {
    spec: Record<string, unknown>
    options?: Record<string, unknown>
  }) => {
    if (shouldThrowInVChart) {
      throw new Error('Synthetic VChart failure')
    }
    capturedVChartProps.push(props)
    return (
      <div data-testid='mock-vchart-wrap'>
        <canvas data-testid='mock-vchart-canvas' width={320} height={200} />
      </div>
    )
  },
}))

const mockMarkmapFit = vi.fn(async () => {})
const mockMarkmapRescale = vi.fn(async () => {})
const mockMarkmapRenderData = vi.fn(async () => {})
const mockMarkmapDestroy = vi.fn()
let lastTransformedRoot: Record<string, unknown> | null = null

vi.mock('markmap-lib', () => ({
  Transformer: class MockTransformer {
    transform(md: string) {
      lastTransformedRoot = {
        content: md,
        children: [
          {
            content: 'Branch 1',
            children: [{ content: 'Leaf 1' }],
          },
        ],
      }
      return { root: lastTransformedRoot }
    }
  },
}))

vi.mock('markmap-view', () => ({
  Markmap: {
    create: (svg: SVGSVGElement) => {
      svg.innerHTML = '<g><text>Root</text></g>'
      return {
        fit: mockMarkmapFit,
        rescale: mockMarkmapRescale,
        renderData: mockMarkmapRenderData,
        destroy: mockMarkmapDestroy,
      }
    },
  },
}))

function makeMessage(
  overrides: Partial<WorkspaceMessageItem> = {}
): WorkspaceMessageItem {
  return {
    id: 'msg_art_1',
    conversation_id: 'conv_1',
    user_id: 1,
    turn_index: 1,
    role: 'assistant',
    status: 'complete',
    origin_message_id: 'msg_art_1',
    content: '',
    reasoning_content: '',
    attachments: [],
    meta: {},
    prompt_tokens: 0,
    completion_tokens: 0,
    reasoning_tokens: 0,
    total_tokens: 0,
    quota_cost: 0,
    channel_id: 0,
    channel_name: '',
    model_name: 'gpt-4o',
    latency_ms: 0,
    created_at: 1700000000,
    updated_at: 1700000000,
    ...overrides,
  }
}

beforeEach(async () => {
  shouldThrowInVChart = false
  capturedVChartProps.length = 0
  mockMarkmapFit.mockClear()
  mockMarkmapRescale.mockClear()
  mockMarkmapRenderData.mockClear()
  mockMarkmapDestroy.mockClear()
  lastTransformedRoot = null
  document.documentElement.setAttribute('data-theme', 'dark')
  document.documentElement.removeAttribute('data-tint')
  i18n.addResourceBundle(
    'en',
    'translation',
    resources.en.translation,
    true,
    true
  )
  await i18n.changeLanguage('en')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('W-06 VChart 12-type spec normalization', () => {
  it('normalizes sankey flat edges and top-level nodes/links with nodeKey', () => {
    const fromFlatEdges = buildVChartSpec('sankey', {
      values: [
        { source: 'Search', target: 'Landing', value: 120 },
        { source: 'Landing', target: 'Signup', value: 45 },
      ],
    })
    const dataArr = fromFlatEdges.data as Array<{
      id: string
      values: Array<{ nodes: unknown[]; links: unknown[] }>
    }>
    expect(dataArr[0]?.values[0]?.nodes).toHaveLength(3)
    expect(dataArr[0]?.values[0]?.links).toHaveLength(2)
    expect(typeof fromFlatEdges.nodeKey).toBe('function')
    expect(
      (fromFlatEdges.nodeKey as (d: { name: string }) => string)({
        name: 'Search',
      })
    ).toBe('Search')

    const fromTopLevel = buildVChartSpec('sankey', {
      nodes: [{ name: 'A' }, { name: 'B' }],
      links: [{ source: 'A', target: 'B', value: 30 }],
    })
    const topData = fromTopLevel.data as Array<{
      values: Array<{ nodes: unknown[]; links: unknown[] }>
    }>
    expect(fromTopLevel.nodes).toBeUndefined()
    expect(fromTopLevel.links).toBeUndefined()
    expect(topData[0]?.values[0]?.nodes).toHaveLength(2)
    expect(topData[0]?.values[0]?.links).toHaveLength(1)
  })

  it('uses concentric rangeColumn series without grouping and formats OHLC tooltip on candlestick', () => {
    const spec = buildVChartSpec('candlestick', {
      values: [
        { date: '2026-05-01', open: 100, high: 120, low: 92, close: 115 },
      ],
    })
    expect(spec.type).toBe('common')
    const series = spec.series as Array<Record<string, unknown>>
    expect(series).toHaveLength(2)
    expect(series[0].type).toBe('rangeColumn')
    expect(series[1].type).toBe('rangeColumn')
    expect(series[0].seriesField).toBeUndefined()
    expect(series[1].seriesField).toBeUndefined()
    const tooltip = spec.tooltip as {
      mark: { content: Array<{ key: string }> }
    }
    expect(tooltip.mark.content.map((c) => c.key)).toEqual([
      'Open',
      'High',
      'Low',
      'Close',
    ])
  })

  it('normalizes heatmap, treemap, gauge (0-100), radar single/multi-series, and infers custom field names', () => {
    const heatmap = buildVChartSpec('heatmap', {
      values: [
        { day: 'Mon', slot: 'AM', hits: 10 },
        { day: 'Tue', slot: 'PM', hits: 40 },
      ],
    })
    expect(heatmap.xField).toBe('day')
    expect(heatmap.yField).toBe('slot')
    expect(heatmap.valueField).toBe('hits')
    expect(heatmap.axes).toEqual([
      { orient: 'bottom', type: 'band' },
      { orient: 'left', type: 'band' },
    ])
    expect((heatmap.color as { type: string }).type).toBe('linear')

    const treemap = buildVChartSpec(
      'treemap',
      {
        values: [
          { name: 'Go', value: 60 },
          { name: 'TS', value: 40 },
        ],
      },
      'Languages'
    )
    const treeData = (
      treemap.data as Array<{
        values: Array<{ name: string; children?: unknown[] }>
      }>
    )[0].values
    expect(treeData[0].children).toHaveLength(2)

    const gaugePct = buildVChartSpec('gauge', {
      values: [{ name: 'CPU', value: 78 }],
    })
    const gaugeAxes = gaugePct.axes as Array<{ min: number; max: number }>
    expect(gaugeAxes[0].min).toBe(0)
    expect(gaugeAxes[0].max).toBe(100)

    const singleRadar = buildVChartSpec('radar', {
      values: [
        { category: 'Speed', value: 90 },
        { category: 'Quality', value: 85 },
      ],
    })
    expect(singleRadar.seriesField).toBeUndefined()

    const multiRadar = buildVChartSpec('radar', {
      values: [
        { category: 'Speed', value: 90, series: 'Model A' },
        { category: 'Speed', value: 80, series: 'Model B' },
      ],
    })
    expect(multiRadar.seriesField).toBe('series')

    const customLine = buildVChartSpec('line', {
      values: [
        { month: 'Jan', revenue: 120 },
        { month: 'Feb', revenue: 155 },
      ],
    })
    expect(customLine.xField).toBe('month')
    expect(customLine.yField).toBe('revenue')

    const customHBar = buildVChartSpec('horizontal_bar', {
      values: [{ region: 'APAC', sales: 320 }],
    })
    expect(customHBar.yField).toBe('region')
    expect(customHBar.xField).toBe('sales')

    const customScatter = buildVChartSpec('scatter', {
      values: [{ latency: 120, accuracy: 95.5 }],
    })
    expect(customScatter.xField).toBe('latency')
    expect(customScatter.yField).toBe('accuracy')

    expect(SUPPORTED_VCHART_TYPES).toHaveLength(12)
  })
})

describe('W-05 & W-49 VChartCard dynamic theme, error boundary, and fullscreen toolbar', () => {
  it('injects dark and light/mint theme objects and updates on data-theme/data-tint changes', async () => {
    render(
      <VChartCard
        title='Revenue'
        chartType='bar'
        spec={{ values: [{ category: 'Q1', value: 100 }] }}
      />
    )

    await waitFor(() => {
      expect(capturedVChartProps.length).toBeGreaterThan(0)
    })
    const darkTheme = capturedVChartProps.at(-1)?.options?.theme as {
      type: string
      background: string
    }
    expect(darkTheme.type).toBe('dark')
    expect(darkTheme.background).toBe('#0b1015')

    document.documentElement.setAttribute('data-theme', 'light')
    document.documentElement.setAttribute('data-tint', 'green')

    await waitFor(() => {
      const latest = capturedVChartProps.at(-1)?.options?.theme as {
        type: string
        background: string
      }
      expect(latest.type).toBe('light')
      expect(latest.background).toBe('#f3faf5')
    })

    // Fullscreen modal exposes export PNG toolbar
    fireEvent.click(screen.getByTestId('vchart-fullscreen-btn'))
    expect(
      await screen.findByTestId('vchart-fullscreen-toolbar')
    ).toBeInTheDocument()
    expect(
      screen.getByTestId('vchart-fullscreen-export-png-btn')
    ).toBeInTheDocument()
  })

  it('uses workspace.artifacts.chartRenderFailed on VChartErrorBoundary instead of exportPngFailed', async () => {
    shouldThrowInVChart = true
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <VChartCard
        title='Broken'
        chartType='bar'
        spec={{ values: [{ category: 'A', value: 1 }] }}
      />
    )

    const fallback = await screen.findByTestId('vchart-render-fallback')
    expect(fallback.textContent).toBe(
      i18n.t('workspace.artifacts.chartRenderFailed')
    )
    expect(fallback.textContent).not.toBe(
      i18n.t('workspace.artifacts.exportPngFailed')
    )
    errSpy.mockRestore()
  })
})

describe('W-07 & W-49 MarkmapCard native zoom/fit/fold controls and fullscreen toolbar', () => {
  it('uses mm.rescale and mm.fit without CSS transform scaling on container and renders fullscreen toolbar', async () => {
    render(<MarkmapCard title='Arch' markdown={'# Arch\n## API\n### REST'} />)

    await waitFor(() => {
      expect(mockMarkmapFit).toHaveBeenCalled()
    })

    const container = screen.getByTestId('markmap-canvas-container')
    expect(container.style.transform).toBe('')

    fireEvent.click(screen.getByTestId('markmap-zoom-in-btn'))
    await waitFor(() => {
      expect(mockMarkmapRescale).toHaveBeenCalledWith(1.2)
    })
    expect(container.style.transform).toBe('')
    expect(screen.getByTestId('markmap-zoom-percent')).toHaveTextContent('120%')

    fireEvent.click(screen.getByTestId('markmap-fit-btn'))
    expect(screen.getByTestId('markmap-zoom-percent')).toHaveTextContent('100%')

    fireEvent.click(screen.getByTestId('markmap-collapse-all-btn'))
    await waitFor(() => {
      expect(mockMarkmapRenderData).toHaveBeenCalled()
    })
    const children = (lastTransformedRoot?.children ?? []) as Array<{
      payload?: { fold?: number }
    }>
    expect(children[0]?.payload?.fold).toBe(1)

    fireEvent.click(screen.getByTestId('markmap-expand-all-btn'))
    expect(children[0]?.payload?.fold).toBe(0)

    fireEvent.click(screen.getByTestId('markmap-fullscreen-btn'))
    expect(
      await screen.findByTestId('markmap-fullscreen-toolbar')
    ).toBeInTheDocument()
    expect(
      screen.getByTestId('markmap-fullscreen-export-png-btn')
    ).toBeInTheDocument()
  })
})

describe('W-29 & W-30 parser gating, fingerprinting, fence stripping, WebSandboxCard & DocumentArtifactCard', () => {
  it('respects artifact toggles, avoids same-title collisions, deduplicates tool+fenced, supports 4-backtick/tilde fences, and strips rendered fences', () => {
    const content = [
      'Intro paragraph.',
      '````vchart title="Same"',
      '{"type":"bar","title":"Sales","values":[{"category":"A","value":10}]}',
      '````',
      '~~~vchart',
      '{"type":"bar","title":"Sales","values":[{"category":"B","value":20}]}',
      '~~~',
      '```markmap collapsed',
      '# Map\n## Branch',
      '```',
    ].join('\n')

    const msg = makeMessage({
      content,
      meta: {
        artifacts: [
          {
            id: 'tool_vc_1',
            kind: 'vchart',
            title: 'Sales',
            chart_type: 'bar',
            spec: {
              type: 'bar',
              values: [{ category: 'A', value: 10 }],
            },
          },
        ],
      },
    })

    // Default all enabled: tool_vc_1 dedupes with first fence, second distinct chart kept, markmap kept
    const allArts = extractMessageArtifacts(msg)
    expect(allArts.filter((a) => a.kind === 'vchart')).toHaveLength(2)
    expect(allArts.filter((a) => a.kind === 'markmap')).toHaveLength(1)

    // Disable chart & mindmap via settings -> 0 artifacts extracted and fences NOT stripped
    const disabledArts = extractMessageArtifacts(msg, {
      chart: false,
      mindmap: false,
      webpage: false,
    })
    expect(disabledArts).toHaveLength(0)

    const strippedEnabled = stripRenderedArtifactFences(content, {
      chart: true,
      mindmap: true,
    })
    expect(strippedEnabled.strippedCount).toBe(3)
    expect(strippedEnabled.cleanedContent).toBe('Intro paragraph.')

    const strippedDisabled = stripRenderedArtifactFences(content, {
      chart: false,
      mindmap: false,
    })
    expect(strippedDisabled.strippedCount).toBe(0)
    expect(strippedDisabled.cleanedContent).toBe(content)

    // MessageArtifactRenderer honors artifactSettings
    const { container } = render(
      <MessageArtifactRenderer
        message={msg}
        isStreaming={false}
        artifactSettings={{ chart: false, mindmap: false, webpage: false }}
      />
    )
    expect(container.firstChild).toBeNull()
  })

  it('supports Preview/Source tabs, copy source, inline reload in WebSandboxCard and guards DocumentArtifactCard downloads', () => {
    const toastErrSpy = vi.spyOn(toast, 'error').mockImplementation(() => '')

    render(
      <div>
        <WebSandboxCard
          title='Demo App'
          html='<!doctype html><html><body>Hello</body></html>'
        />
        <DocumentArtifactCard
          title='Empty Doc'
          file={{
            filename: 'empty.docx',
            format: 'docx',
            mime_type: 'application/octet-stream',
            size_bytes: 0,
          }}
        />
        <DocumentArtifactCard
          title='Corrupt Doc'
          file={{
            filename: 'bad.docx',
            format: 'docx',
            mime_type: 'application/octet-stream',
            size_bytes: 10,
            data_base64: '!!!invalid-base64!!!',
          }}
        />
      </div>
    )

    // WebSandboxCard: switch to Source tab -> shows HTML source and Copy button
    fireEvent.click(screen.getByTestId('web-sandbox-tab-source'))
    expect(screen.getByTestId('web-sandbox-source-view')).toHaveTextContent(
      '<!doctype html>'
    )
    expect(
      screen.getByTestId('web-sandbox-copy-source-btn')
    ).toBeInTheDocument()

    // Switch back to Preview -> run -> inline reload button appears
    fireEvent.click(screen.getByTestId('web-sandbox-tab-preview'))
    fireEvent.click(screen.getByTestId('web-sandbox-run-btn'))
    expect(screen.getByTestId('web-sandbox-reload-btn')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('web-sandbox-reload-btn'))
    expect(screen.getByTestId('web-sandbox-iframe')).toBeInTheDocument()

    // DocumentArtifactCard empty & malformed base64 download show error toast without crashing
    const downloadBtns = screen.getAllByTestId('doc-artifact-download-btn')
    fireEvent.click(downloadBtns[0])
    expect(toastErrSpy).toHaveBeenCalledWith(
      i18n.t('workspace.artifacts.docDownloadUnavailable')
    )
    fireEvent.click(downloadBtns[1])
    expect(toastErrSpy).toHaveBeenCalledWith(
      i18n.t('workspace.artifacts.docDownloadFailed')
    )
  })
})
