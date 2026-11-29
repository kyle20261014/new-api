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
import { BarChart3, Download, Maximize2 } from 'lucide-react'
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

import { PrototypeDialog as Dialog } from '../components/shared'
import { buildVChartSpec, normalizeVChartType } from './vchart-spec'

const LazyVChart = lazy(() =>
  import('@visactor/react-vchart').then((mod) => ({ default: mod.VChart }))
)

interface ResolvedVChartPalette {
  signature: string
  isDark: boolean
  canvasBg: string
  popupBg: string
  textPrimary: string
  textMuted: string
  gridColor: string
  axisDomainColor: string
}

function readCssVar(styles: CSSStyleDeclaration | null, name: string): string {
  if (!styles) return ''
  return styles.getPropertyValue(name).trim()
}

function isOpaqueColor(color: string): boolean {
  if (!color) return false
  if (color === 'transparent') return false
  const rgbaMatch = color.match(
    /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)$/i
  )
  if (rgbaMatch) {
    return Number(rgbaMatch[1]) >= 0.92
  }
  return true
}

function resolveWorkspaceVChartPalette(): ResolvedVChartPalette {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return {
      signature: 'dark:default',
      isDark: true,
      canvasBg: '#0b1015',
      popupBg: '#181b22',
      textPrimary: '#f1f5f9',
      textMuted: '#94a3b8',
      gridColor: 'rgba(255, 255, 255, 0.12)',
      axisDomainColor: 'rgba(255, 255, 255, 0.24)',
    }
  }

  const root = document.documentElement
  const shell = document.querySelector<HTMLElement>('.demo-shell')
  const themeAttr = root.getAttribute('data-theme') || 'dark'
  const tintAttr = root.getAttribute('data-tint') || ''
  const presetAttr = root.getAttribute('data-workspace-preset') || ''
  const isDark = themeAttr !== 'light'

  const shellStyle = shell ? window.getComputedStyle(shell) : null
  const rootStyle = window.getComputedStyle(root)

  const bgCard2 =
    readCssVar(shellStyle, '--bg-card-2') || readCssVar(rootStyle, '--bg-card-2')
  const bgElevated =
    readCssVar(shellStyle, '--bg-elevated') ||
    readCssVar(rootStyle, '--bg-elevated')
  const bgPanel =
    readCssVar(shellStyle, '--bg-panel') || readCssVar(rootStyle, '--bg-panel')
  const textPrimaryVar =
    readCssVar(shellStyle, '--text-primary') ||
    readCssVar(rootStyle, '--text-primary')
  const textMutedVar =
    readCssVar(shellStyle, '--text-muted') ||
    readCssVar(rootStyle, '--text-muted')
  const borderVar =
    readCssVar(shellStyle, '--w-12') || readCssVar(rootStyle, '--w-12')

  let fallbackCanvas = '#0b1015'
  let fallbackPopup = '#181b22'
  let fallbackText = '#f1f5f9'
  let fallbackMuted = '#94a3b8'
  let fallbackGrid = 'rgba(255, 255, 255, 0.12)'
  let fallbackDomain = 'rgba(255, 255, 255, 0.24)'

  if (!isDark) {
    if (tintAttr === 'green') {
      fallbackCanvas = '#f3faf5'
      fallbackPopup = '#ffffff'
      fallbackText = '#16281c'
      fallbackMuted = '#4b6855'
      fallbackGrid = 'rgba(22, 40, 28, 0.12)'
      fallbackDomain = 'rgba(22, 40, 28, 0.24)'
    } else if (tintAttr === 'blue') {
      fallbackCanvas = '#f2f7fe'
      fallbackPopup = '#ffffff'
      fallbackText = '#152338'
      fallbackMuted = '#4a6280'
      fallbackGrid = 'rgba(21, 35, 56, 0.12)'
      fallbackDomain = 'rgba(21, 35, 56, 0.24)'
    } else {
      fallbackCanvas = '#feffff'
      fallbackPopup = '#ffffff'
      fallbackText = '#1e2332'
      fallbackMuted = '#64748b'
      fallbackGrid = 'rgba(15, 23, 42, 0.12)'
      fallbackDomain = 'rgba(15, 23, 42, 0.24)'
    }
  }

  let canvasBg = fallbackCanvas
  if (isOpaqueColor(bgCard2)) {
    canvasBg = bgCard2
  } else if (isOpaqueColor(bgElevated)) {
    canvasBg = bgElevated
  }

  let popupBg = fallbackPopup
  if (isOpaqueColor(bgElevated)) {
    popupBg = bgElevated
  } else if (isOpaqueColor(bgPanel)) {
    popupBg = bgPanel
  }

  const textPrimary = textPrimaryVar || fallbackText
  const textMuted = textMutedVar || fallbackMuted
  const gridColor = borderVar || fallbackGrid
  const axisDomainColor = borderVar || fallbackDomain

  return {
    signature: `${themeAttr}|${tintAttr}|${presetAttr}|${canvasBg}|${textPrimary}|${textMuted}|${gridColor}`,
    isDark,
    canvasBg,
    popupBg,
    textPrimary,
    textMuted,
    gridColor,
    axisDomainColor,
  }
}

function buildVChartThemeObject(
  palette: ResolvedVChartPalette
): Record<string, unknown> {
  return {
    type: palette.isDark ? 'dark' : 'light',
    background: palette.canvasBg,
    colorScheme: {
      default: {
        palette: {
          backgroundColor: palette.canvasBg,
          popupBackgroundColor: palette.popupBg,
          borderColor: palette.gridColor,
          primaryFontColor: palette.textPrimary,
          secondaryFontColor: palette.textMuted,
          tertiaryFontColor: palette.textMuted,
          axisLabelFontColor: palette.textMuted,
          axisGridColor: palette.gridColor,
          axisDomainColor: palette.axisDomainColor,
          discreteLegendPagerTextColor: palette.textMuted,
          discreteLegendPagerHandlerColor: palette.textMuted,
        },
      },
    },
    component: {
      title: {
        textStyle: { fill: palette.textPrimary },
        subtextStyle: { fill: palette.textMuted },
      },
      axis: {
        label: { style: { fill: palette.textMuted } },
        title: { style: { fill: palette.textMuted } },
        grid: { style: { stroke: palette.gridColor } },
        domainLine: { style: { stroke: palette.axisDomainColor } },
        tick: { style: { stroke: palette.axisDomainColor } },
      },
      legend: {
        item: {
          label: { style: { fill: palette.textPrimary } },
        },
      },
      tooltip: {
        panel: {
          backgroundColor: palette.popupBg,
          border: { color: palette.gridColor, width: 1, radius: 8 },
        },
        titleLabel: { fontColor: palette.textPrimary },
        keyLabel: { fontColor: palette.textMuted },
        valueLabel: { fontColor: palette.textPrimary },
      },
    },
  }
}

function useWorkspaceVChartTheme(): {
  palette: ResolvedVChartPalette
  vchartTheme: Record<string, unknown>
} {
  const [palette, setPalette] = useState<ResolvedVChartPalette>(() =>
    resolveWorkspaceVChartPalette()
  )

  useEffect(() => {
    if (typeof document === 'undefined') return
    const sync = () => {
      const next = resolveWorkspaceVChartPalette()
      setPalette((prev) => (prev.signature === next.signature ? prev : next))
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        'data-theme',
        'data-tint',
        'data-workspace-preset',
        'style',
        'class',
      ],
    })
    const shell = document.querySelector<HTMLElement>('.demo-shell')
    if (shell) {
      observer.observe(shell, {
        attributes: true,
        attributeFilter: ['data-theme', 'data-tint', 'style', 'class'],
      })
    }
    return () => observer.disconnect()
  }, [])

  const vchartTheme = useMemo(() => buildVChartThemeObject(palette), [palette])
  return { palette, vchartTheme }
}

class VChartErrorBoundary extends Component<
  { fallbackText: string; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          data-testid='vchart-render-fallback'
          className='text-muted-foreground flex h-full w-full items-center justify-center p-4 text-center text-xs'
        >
          {this.props.fallbackText}
        </div>
      )
    }
    return this.props.children
  }
}

export interface VChartCardProps {
  title: string
  chartType: string
  spec: Record<string, unknown>
}

/**
 * Interactive 12-Type VChart Card (A19, W-05, W-49):
 * Renders line, bar, horizontal_bar, pie, scatter, radar, funnel, gauge, heatmap,
 * treemap, sankey, and candlestick (K-line) charts with dynamic 5-theme styling,
 * tooltips, legend toggle, fullscreen modal with toolbar, and opaque themed PNG export.
 */
export function VChartCard(props: VChartCardProps) {
  const { t } = useTranslation()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const fullscreenContainerRef = useRef<HTMLDivElement | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const { palette, vchartTheme } = useWorkspaceVChartTheme()

  const chartType = normalizeVChartType(props.chartType)
  const baseSpec = useMemo(
    () => buildVChartSpec(chartType, props.spec, props.title),
    [chartType, props.spec, props.title]
  )
  const spec = useMemo(
    () => ({
      ...baseSpec,
      background: palette.canvasBg,
      theme: vchartTheme,
    }),
    [baseSpec, palette.canvasBg, vchartTheme]
  )
  const chartOptions = useMemo(() => ({ theme: vchartTheme }), [vchartTheme])

  const specResetKey = useMemo(() => {
    try {
      return `${chartType}:${palette.signature}:${JSON.stringify(baseSpec)}`
    } catch {
      return `${chartType}:${palette.signature}:${props.title}`
    }
  }, [baseSpec, chartType, palette.signature, props.title])

  const handleExportPng = (targetEl?: HTMLDivElement | null) => {
    const sourceRoot = targetEl ?? containerRef.current
    const canvas = sourceRoot?.querySelector('canvas')
    if (!canvas) {
      toast.error(t('workspace.artifacts.exportPngFailed'))
      return
    }
    try {
      let pngUrl: string
      const exportCanvas = document.createElement('canvas')
      exportCanvas.width = canvas.width || 640
      exportCanvas.height = canvas.height || 360
      const ctx = exportCanvas.getContext('2d')
      if (ctx && canvas.width > 0 && canvas.height > 0) {
        ctx.fillStyle = palette.canvasBg
        ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height)
        ctx.drawImage(canvas, 0, 0)
        pngUrl = exportCanvas.toDataURL('image/png')
      } else {
        pngUrl = canvas.toDataURL('image/png')
      }
      const link = document.createElement('a')
      link.href = pngUrl
      link.download = `${props.title || chartType}-chart.png`.replaceAll(
        /[\\/:*?"<>|]+/g,
        '_'
      )
      document.body.appendChild(link)
      link.click()
      link.remove()
      toast.success(t('workspace.artifacts.exportPngSuccess'))
    } catch {
      toast.error(t('workspace.artifacts.exportPngFailed'))
    }
  }

  return (
    <>
      <section
        data-testid='vchart-artifact-card'
        data-chart-type={chartType}
        data-theme-mode={palette.isDark ? 'dark' : 'light'}
        className='border-border bg-card space-y-2 rounded-2xl border p-3.5 text-xs shadow-sm'
      >
        <header className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-1.5'>
            <BarChart3
              className='size-4 text-emerald-600 dark:text-emerald-400'
              aria-hidden='true'
            />
            <span className='font-semibold'>
              {props.title || t('workspace.artifacts.chartTitle')}
            </span>
            <Badge
              variant='secondary'
              data-testid='vchart-type-badge'
              className='px-1.5 py-0 text-[10px]'
            >
              {t(`workspace.artifacts.chartTypes.${chartType}`)}
            </Badge>
          </div>
          <div className='flex items-center gap-1'>
            <Button
              type='button'
              size='sm'
              variant='outline'
              data-testid='vchart-export-png-btn'
              onClick={() => handleExportPng(containerRef.current)}
              className='h-7 gap-1 px-2 text-[11px]'
            >
              <Download className='size-3' aria-hidden='true' />
              <span>{t('workspace.artifacts.exportPngBtn')}</span>
            </Button>
            <Button
              type='button'
              size='icon'
              variant='ghost'
              className='size-7'
              data-testid='vchart-fullscreen-btn'
              aria-label={t('workspace.artifacts.fullscreenAria')}
              onClick={() => setFullscreen(true)}
            >
              <Maximize2 className='size-3.5' aria-hidden='true' />
            </Button>
          </div>
        </header>

        <div
          ref={containerRef}
          className='border-border h-72 w-full overflow-hidden rounded-xl border p-2'
          style={{ backgroundColor: palette.canvasBg }}
        >
          <VChartErrorBoundary
            key={specResetKey}
            fallbackText={t('workspace.artifacts.chartRenderFailed')}
          >
            <Suspense fallback={null}>
              <LazyVChart spec={spec as never} options={chartOptions as never} />
            </Suspense>
          </VChartErrorBoundary>
        </div>
      </section>

      <Dialog
        open={fullscreen}
        onOpenChange={setFullscreen}
        title={props.title || t('workspace.artifacts.chartTitle')}
        contentClassName='sm:max-w-5xl'
        contentHeight='80vh'
      >
        <div className='flex h-full flex-col gap-2.5'>
          <div
            data-testid='vchart-fullscreen-toolbar'
            className='border-border flex flex-wrap items-center justify-between gap-2 border-b pb-2'
          >
            <Badge variant='secondary' className='px-2 py-0.5 text-[11px]'>
              {t(`workspace.artifacts.chartTypes.${chartType}`)}
            </Badge>
            <Button
              type='button'
              size='sm'
              variant='outline'
              data-testid='vchart-fullscreen-export-png-btn'
              onClick={() =>
                handleExportPng(
                  fullscreenContainerRef.current ?? containerRef.current
                )
              }
              className='h-7 gap-1 px-2.5 text-[11px]'
            >
              <Download className='size-3' aria-hidden='true' />
              <span>{t('workspace.artifacts.exportPngBtn')}</span>
            </Button>
          </div>
          <div
            ref={fullscreenContainerRef}
            className='border-border min-h-0 flex-1 overflow-hidden rounded-xl border p-2'
            style={{ backgroundColor: palette.canvasBg }}
          >
            <VChartErrorBoundary
              key={`fs:${specResetKey}`}
              fallbackText={t('workspace.artifacts.chartRenderFailed')}
            >
              <Suspense fallback={null}>
                <LazyVChart
                  spec={spec as never}
                  options={chartOptions as never}
                />
              </Suspense>
            </VChartErrorBoundary>
          </div>
        </div>
      </Dialog>
    </>
  )
}
