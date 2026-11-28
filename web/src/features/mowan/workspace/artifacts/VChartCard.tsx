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
 * Interactive 12-Type VChart Card (A19):
 * Renders line, bar, horizontal_bar, pie, scatter, radar, funnel, gauge, heatmap,
 * treemap, sankey, and candlestick (K-line) charts with tooltips, legend toggle,
 * fullscreen modal, and PNG export.
 */
export function VChartCard(props: VChartCardProps) {
  const { t } = useTranslation()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [fullscreen, setFullscreen] = useState(false)

  const chartType = normalizeVChartType(props.chartType)
  const spec = useMemo(
    () => buildVChartSpec(chartType, props.spec, props.title),
    [chartType, props.spec, props.title]
  )
  const specResetKey = useMemo(() => {
    try {
      return `${chartType}:${JSON.stringify(spec)}`
    } catch {
      return `${chartType}:${props.title}`
    }
  }, [chartType, props.title, spec])

  const handleExportPng = () => {
    const canvas = containerRef.current?.querySelector('canvas')
    if (!canvas) {
      toast.error(t('workspace.artifacts.exportPngFailed'))
      return
    }
    try {
      const pngUrl = canvas.toDataURL('image/png')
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
        className='border-border bg-card space-y-2 rounded-2xl border p-3.5 text-xs shadow-sm'
      >
        <header className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-1.5'>
            <BarChart3 className='size-4 text-emerald-500' aria-hidden='true' />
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
              onClick={handleExportPng}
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
          className='bg-background/70 h-72 w-full overflow-hidden rounded-xl border p-2'
        >
          <VChartErrorBoundary
            key={specResetKey}
            fallbackText={t('workspace.artifacts.exportPngFailed')}
          >
            <Suspense fallback={null}>
              <LazyVChart spec={spec as never} />
            </Suspense>
          </VChartErrorBoundary>
        </div>
      </section>

      <Dialog
        open={fullscreen}
        onOpenChange={setFullscreen}
        title={props.title || t('workspace.artifacts.chartTitle')}
        contentClassName='sm:max-w-5xl'
        contentHeight='76vh'
      >
        <div className='h-[68vh] w-full'>
          <VChartErrorBoundary
            key={specResetKey}
            fallbackText={t('workspace.artifacts.exportPngFailed')}
          >
            <Suspense fallback={null}>
              <LazyVChart spec={spec as never} />
            </Suspense>
          </VChartErrorBoundary>
        </div>
      </Dialog>
    </>
  )
}
