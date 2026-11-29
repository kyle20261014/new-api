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
  ChevronsDownUp,
  ChevronsUpDown,
  Download,
  Maximize2,
  Network,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

import { PrototypeDialog as Dialog } from '../components/shared'

export interface MarkmapCardProps {
  title: string
  markdown: string
}

interface MarkmapTreeNode {
  content?: string
  children?: MarkmapTreeNode[]
  payload?: Record<string, unknown>
}

interface MarkmapInstanceLike {
  fit: () => Promise<void>
  rescale: (scale: number) => Promise<void>
  renderData?: () => Promise<void>
  destroy: () => void
}

interface MarkmapCanvasHandle {
  zoomIn: () => Promise<void>
  zoomOut: () => Promise<void>
  resetFit: () => Promise<void>
  expandAll: () => Promise<void>
  collapseAll: () => Promise<void>
}

const ZOOM_STEP_FACTOR = 1.2
const MIN_ZOOM_PERCENT = 40
const MAX_ZOOM_PERCENT = 260

function setFoldRecursive(
  node: MarkmapTreeNode,
  fold: number,
  depth = 0
): void {
  if (depth >= 1) {
    node.payload = { ...node.payload, fold }
  } else if (fold === 0) {
    node.payload = { ...node.payload, fold: 0 }
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      setFoldRecursive(child, fold, depth + 1)
    }
  }
}

function resolveMarkmapThemeStyles(svgEl: SVGSVGElement): {
  bgColor: string
  textColor: string
  linkColor: string
  codeBg: string
  codeColor: string
  circleOpenBg: string
} {
  const root = document.documentElement
  const isDark = root.getAttribute('data-theme') !== 'light'
  const tint = root.getAttribute('data-tint') || ''
  const svgStyles = window.getComputedStyle(svgEl)
  const shell = document.querySelector<HTMLElement>('.demo-shell')
  const shellStyles = window.getComputedStyle(shell ?? root)

  const read = (styles: CSSStyleDeclaration, prop: string) =>
    styles.getPropertyValue(prop).trim()

  const textColor =
    read(svgStyles, '--markmap-text-color') || (isDark ? '#f1f5f9' : '#1e293b')
  const linkColor =
    read(svgStyles, '--markmap-a-color') || (isDark ? '#38bdf8' : '#0284c7')
  const codeBg =
    read(svgStyles, '--markmap-code-bg') ||
    (isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)')
  const codeColor =
    read(svgStyles, '--markmap-code-color') || (isDark ? '#e2e8f0' : '#334155')
  const circleOpenBg =
    read(svgStyles, '--markmap-circle-open-bg') ||
    (isDark ? '#1e2433' : '#ffffff')

  let fallbackBg = '#0b1015'
  if (!isDark) {
    if (tint === 'green') {
      fallbackBg = '#f3faf5'
    } else if (tint === 'blue') {
      fallbackBg = '#f2f7fe'
    } else {
      fallbackBg = '#ffffff'
    }
  }
  const rawBg =
    read(shellStyles, '--bg-card-2') || read(shellStyles, '--bg-elevated')
  const bgColor =
    rawBg && rawBg !== 'transparent' && !rawBg.startsWith('rgba(')
      ? rawBg
      : fallbackBg

  return { bgColor, textColor, linkColor, codeBg, codeColor, circleOpenBg }
}

async function exportSvgElementAsPng(
  svgEl: SVGSVGElement,
  filename: string
): Promise<void> {
  const serializer = new XMLSerializer()
  const cloned = svgEl.cloneNode(true) as SVGSVGElement
  const rect = svgEl.getBoundingClientRect()
  const width = Math.max(800, Math.round(rect.width || 960))
  const height = Math.max(480, Math.round(rect.height || 540))
  cloned.setAttribute('width', String(width))
  cloned.setAttribute('height', String(height))
  cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  cloned.setAttribute('xmlns:xhtml', 'http://www.w3.org/1999/xhtml')

  const themeStyles = resolveMarkmapThemeStyles(svgEl)
  const styleEl = document.createElementNS(
    'http://www.w3.org/2000/svg',
    'style'
  )
  styleEl.textContent = `
    svg, .markmap {
      --markmap-text-color: ${themeStyles.textColor};
      --markmap-a-color: ${themeStyles.linkColor};
      --markmap-code-bg: ${themeStyles.codeBg};
      --markmap-code-color: ${themeStyles.codeColor};
      --markmap-circle-open-bg: ${themeStyles.circleOpenBg};
      color: ${themeStyles.textColor};
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .markmap-foreign, .markmap-foreign > div, .markmap-foreign span, .markmap-foreign strong {
      color: ${themeStyles.textColor} !important;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    text {
      fill: ${themeStyles.textColor};
    }
    a {
      color: ${themeStyles.linkColor};
    }
    code {
      background: ${themeStyles.codeBg};
      color: ${themeStyles.codeColor};
      border-radius: 3px;
      padding: 0 3px;
    }
    circle {
      fill: ${themeStyles.circleOpenBg};
    }
  `
  cloned.prepend(styleEl)

  const svgStr = serializer.serializeToString(cloned)
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  try {
    const canvas = document.createElement('canvas')
    canvas.width = width * 2
    canvas.height = height * 2
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context unavailable')

    await new Promise<void>((resolve, reject) => {
      const img = new Image()
      img.addEventListener(
        'load',
        () => {
          ctx.fillStyle = themeStyles.bgColor
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          ctx.scale(2, 2)
          ctx.drawImage(img, 0, 0, width, height)
          resolve()
        },
        { once: true }
      )
      img.addEventListener(
        'error',
        () => reject(new Error('Failed to rasterize SVG')),
        { once: true }
      )
      img.src = url
    })

    const pngUrl = canvas.toDataURL('image/png')
    const link = document.createElement('a')
    link.href = pngUrl
    link.download = filename.endsWith('.png') ? filename : `${filename}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

function MarkmapCanvas(props: {
  markdown: string
  heightClass: string
  svgRef?: RefObject<SVGSVGElement | null>
  controlRef?: RefObject<MarkmapCanvasHandle | null>
  onZoomChange?: (zoomPercent: number) => void
}) {
  const internalRef = useRef<SVGSVGElement | null>(null)
  const targetRef = props.svgRef ?? internalRef
  const mmInstanceRef = useRef<MarkmapInstanceLike | null>(null)
  const rootDataRef = useRef<MarkmapTreeNode | null>(null)
  const zoomRef = useRef(100)
  const onZoomChangeRef = useRef(props.onZoomChange)
  onZoomChangeRef.current = props.onZoomChange
  const [renderFailed, setRenderFailed] = useState(false)

  useImperativeHandle(props.controlRef, () => ({
    zoomIn: async () => {
      const mm = mmInstanceRef.current
      const next = Math.min(
        MAX_ZOOM_PERCENT,
        Math.round(zoomRef.current * ZOOM_STEP_FACTOR)
      )
      const factor = next / zoomRef.current
      zoomRef.current = next
      onZoomChangeRef.current?.(next)
      if (mm && factor !== 1) {
        try {
          await mm.rescale(factor)
        } catch {
          // ignore jsdom / transition interruption
        }
      }
    },
    zoomOut: async () => {
      const mm = mmInstanceRef.current
      const next = Math.max(
        MIN_ZOOM_PERCENT,
        Math.round(zoomRef.current / ZOOM_STEP_FACTOR)
      )
      const factor = next / zoomRef.current
      zoomRef.current = next
      onZoomChangeRef.current?.(next)
      if (mm && factor !== 1) {
        try {
          await mm.rescale(factor)
        } catch {
          // ignore jsdom / transition interruption
        }
      }
    },
    resetFit: async () => {
      const mm = mmInstanceRef.current
      zoomRef.current = 100
      onZoomChangeRef.current?.(100)
      if (mm) {
        try {
          await mm.fit()
        } catch {
          // ignore jsdom SVG without getBBox
        }
      }
    },
    expandAll: async () => {
      const mm = mmInstanceRef.current
      const root = rootDataRef.current
      if (!mm || !root) return
      setFoldRecursive(root, 0, 0)
      zoomRef.current = 100
      onZoomChangeRef.current?.(100)
      try {
        if (typeof mm.renderData === 'function') {
          await mm.renderData()
        }
        await mm.fit()
      } catch {
        // ignore jsdom / headless errors
      }
    },
    collapseAll: async () => {
      const mm = mmInstanceRef.current
      const root = rootDataRef.current
      if (!mm || !root) return
      setFoldRecursive(root, 1, 0)
      zoomRef.current = 100
      onZoomChangeRef.current?.(100)
      try {
        if (typeof mm.renderData === 'function') {
          await mm.renderData()
        }
        await mm.fit()
      } catch {
        // ignore jsdom / headless errors
      }
    },
  }))

  useEffect(() => {
    let active = true
    setRenderFailed(false)
    zoomRef.current = 100
    onZoomChangeRef.current?.(100)

    void (async () => {
      try {
        // Dynamic chunk import keeps main `/workspace` bundle lightweight (A19).
        const [{ Transformer }, { Markmap }] = await Promise.all([
          import('markmap-lib'),
          import('markmap-view'),
        ])
        if (!active || !targetRef.current) return
        const transformer = new Transformer()
        const { root } = transformer.transform(props.markdown)
        rootDataRef.current = root as MarkmapTreeNode
        targetRef.current.innerHTML = ''
        const mm = Markmap.create(
          targetRef.current,
          { autoFit: true, zoom: true, pan: true },
          root
        ) as unknown as MarkmapInstanceLike
        mmInstanceRef.current = mm
        try {
          await mm.fit()
        } catch {
          // jsdom / headless SVG environments without getBBox
        }
      } catch {
        if (active) setRenderFailed(true)
      }
    })()

    return () => {
      active = false
      try {
        mmInstanceRef.current?.destroy()
      } catch {
        // ignore cleanup error
      }
      mmInstanceRef.current = null
      rootDataRef.current = null
    }
  }, [props.markdown, targetRef])

  return (
    <div className='relative w-full'>
      <svg
        ref={targetRef}
        data-testid='markmap-svg'
        className={`ws-markmap-svg bg-background/70 w-full rounded-xl ${props.heightClass}`}
      />
      {renderFailed ? (
        <pre className='text-muted-foreground mt-2 max-h-48 overflow-auto rounded-lg p-2 font-mono text-[11px] whitespace-pre-wrap'>
          {props.markdown}
        </pre>
      ) : null}
    </div>
  )
}

function MarkmapToolbarActions(props: {
  zoomPercent: number
  onZoomOut: () => void
  onZoomIn: () => void
  onResetFit: () => void
  onExpandAll: () => void
  onCollapseAll: () => void
  onExportPng: () => void
  onFullscreen?: () => void
  testIdPrefix: string
}) {
  const { t } = useTranslation()
  return (
    <div className='flex flex-wrap items-center gap-1'>
      <Button
        type='button'
        size='icon'
        variant='ghost'
        className='size-7'
        data-testid={`${props.testIdPrefix}-expand-all-btn`}
        title={t('workspace.artifacts.expandAllBtn')}
        aria-label={t('workspace.artifacts.expandAllBtn')}
        onClick={props.onExpandAll}
      >
        <ChevronsUpDown className='size-3.5' aria-hidden='true' />
      </Button>
      <Button
        type='button'
        size='icon'
        variant='ghost'
        className='size-7'
        data-testid={`${props.testIdPrefix}-collapse-all-btn`}
        title={t('workspace.artifacts.collapseAllBtn')}
        aria-label={t('workspace.artifacts.collapseAllBtn')}
        onClick={props.onCollapseAll}
      >
        <ChevronsDownUp className='size-3.5' aria-hidden='true' />
      </Button>
      <Button
        type='button'
        size='icon'
        variant='ghost'
        className='size-7'
        data-testid={`${props.testIdPrefix}-zoom-out-btn`}
        title={t('workspace.artifacts.zoomOutAria')}
        aria-label={t('workspace.artifacts.zoomOutAria')}
        onClick={props.onZoomOut}
      >
        <ZoomOut className='size-3.5' aria-hidden='true' />
      </Button>
      <span
        data-testid={`${props.testIdPrefix}-zoom-percent`}
        className='text-muted-foreground min-w-[38px] text-center font-mono text-[11px] tabular-nums'
      >
        {props.zoomPercent}%
      </span>
      <Button
        type='button'
        size='icon'
        variant='ghost'
        className='size-7'
        data-testid={`${props.testIdPrefix}-zoom-in-btn`}
        title={t('workspace.artifacts.zoomInAria')}
        aria-label={t('workspace.artifacts.zoomInAria')}
        onClick={props.onZoomIn}
      >
        <ZoomIn className='size-3.5' aria-hidden='true' />
      </Button>
      <Button
        type='button'
        size='icon'
        variant='ghost'
        className='size-7'
        data-testid={`${props.testIdPrefix}-fit-btn`}
        title={t('workspace.artifacts.resetZoomAria')}
        aria-label={t('workspace.artifacts.resetZoomAria')}
        onClick={props.onResetFit}
      >
        <RotateCcw className='size-3.5' aria-hidden='true' />
      </Button>
      <Button
        type='button'
        size='sm'
        variant='outline'
        data-testid={`${props.testIdPrefix}-export-png-btn`}
        onClick={props.onExportPng}
        className='h-7 gap-1 px-2 text-[11px]'
      >
        <Download className='size-3' aria-hidden='true' />
        <span>{t('workspace.artifacts.exportPngBtn')}</span>
      </Button>
      {props.onFullscreen ? (
        <Button
          type='button'
          size='icon'
          variant='ghost'
          className='size-7'
          data-testid={`${props.testIdPrefix}-fullscreen-btn`}
          aria-label={t('workspace.artifacts.fullscreenAria')}
          onClick={props.onFullscreen}
        >
          <Maximize2 className='size-3.5' aria-hidden='true' />
        </Button>
      ) : null}
    </div>
  )
}

/**
 * Interactive Markmap Mind Map Artifact Card (A19, W-07, W-49):
 * - Dynamically imports `markmap-lib` + `markmap-view`
 * - Uses native D3 `rescale()` & `fit()` (zero CSS outer-container scaling distortion)
 * - Supports expand-all / collapse-all, zoom %, fullscreen modal with full toolbar, and themed PNG export.
 */
export function MarkmapCard(props: MarkmapCardProps) {
  const { t } = useTranslation()
  const svgRef = useRef<SVGSVGElement | null>(null)
  const controlRef = useRef<MarkmapCanvasHandle | null>(null)
  const fullscreenSvgRef = useRef<SVGSVGElement | null>(null)
  const fullscreenControlRef = useRef<MarkmapCanvasHandle | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [zoomPercent, setZoomPercent] = useState(100)
  const [fullscreenZoomPercent, setFullscreenZoomPercent] = useState(100)

  const handleExportPng = async (targetSvg: SVGSVGElement | null) => {
    if (!targetSvg) return
    try {
      await exportSvgElementAsPng(
        targetSvg,
        `${props.title || 'mindmap'}.png`.replaceAll(/[\\/:*?"<>|]+/g, '_')
      )
      toast.success(t('workspace.artifacts.exportPngSuccess'))
    } catch {
      toast.error(t('workspace.artifacts.exportPngFailed'))
    }
  }

  return (
    <>
      <section
        data-testid='markmap-artifact-card'
        className='border-border bg-card space-y-2 rounded-2xl border p-3.5 text-xs shadow-sm'
      >
        <header className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-1.5'>
            <Network
              className='size-4 text-sky-600 dark:text-sky-400'
              aria-hidden='true'
            />
            <span className='font-semibold'>
              {props.title || t('workspace.artifacts.mindmapTitle')}
            </span>
            <Badge variant='secondary' className='px-1.5 py-0 text-[10px]'>
              Markmap
            </Badge>
          </div>
          <MarkmapToolbarActions
            testIdPrefix='markmap'
            zoomPercent={zoomPercent}
            onZoomOut={() => void controlRef.current?.zoomOut()}
            onZoomIn={() => void controlRef.current?.zoomIn()}
            onResetFit={() => void controlRef.current?.resetFit()}
            onExpandAll={() => void controlRef.current?.expandAll()}
            onCollapseAll={() => void controlRef.current?.collapseAll()}
            onExportPng={() => void handleExportPng(svgRef.current)}
            onFullscreen={() => setFullscreen(true)}
          />
        </header>

        <div
          data-testid='markmap-canvas-container'
          className='border-border overflow-hidden rounded-xl border'
        >
          <MarkmapCanvas
            markdown={props.markdown}
            heightClass='h-72'
            svgRef={svgRef}
            controlRef={controlRef}
            onZoomChange={setZoomPercent}
          />
        </div>

        <p className='text-muted-foreground text-[11px]'>
          {t('workspace.artifacts.mindmapHint')}
        </p>
      </section>

      <Dialog
        open={fullscreen}
        onOpenChange={setFullscreen}
        title={props.title || t('workspace.artifacts.mindmapTitle')}
        contentClassName='sm:max-w-5xl'
        contentHeight='80vh'
      >
        <div className='flex h-full flex-col gap-2.5'>
          <div
            data-testid='markmap-fullscreen-toolbar'
            className='border-border flex flex-wrap items-center justify-between gap-2 border-b pb-2'
          >
            <Badge variant='secondary' className='px-2 py-0.5 text-[11px]'>
              Markmap
            </Badge>
            <MarkmapToolbarActions
              testIdPrefix='markmap-fullscreen'
              zoomPercent={fullscreenZoomPercent}
              onZoomOut={() => void fullscreenControlRef.current?.zoomOut()}
              onZoomIn={() => void fullscreenControlRef.current?.zoomIn()}
              onResetFit={() => void fullscreenControlRef.current?.resetFit()}
              onExpandAll={() => void fullscreenControlRef.current?.expandAll()}
              onCollapseAll={() =>
                void fullscreenControlRef.current?.collapseAll()
              }
              onExportPng={() =>
                void handleExportPng(fullscreenSvgRef.current ?? svgRef.current)
              }
            />
          </div>
          <div className='border-border min-h-0 flex-1 overflow-hidden rounded-xl border'>
            <MarkmapCanvas
              markdown={props.markdown}
              heightClass='h-[64vh]'
              svgRef={fullscreenSvgRef}
              controlRef={fullscreenControlRef}
              onZoomChange={setFullscreenZoomPercent}
            />
          </div>
        </div>
      </Dialog>
    </>
  )
}
