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
import { Download, Maximize2, Network, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

import { PrototypeDialog as Dialog } from '../components/shared'

export interface MarkmapCardProps {
  title: string
  markdown: string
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
          ctx.fillStyle = '#ffffff'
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
    URL.revokeObjectURL(url)
  }
}

function MarkmapCanvas(props: {
  markdown: string
  heightClass: string
  svgRef?: React.RefObject<SVGSVGElement | null>
}) {
  const internalRef = useRef<SVGSVGElement | null>(null)
  const targetRef = props.svgRef ?? internalRef
  const mmInstanceRef = useRef<{
    fit: () => Promise<void>
    rescale: (scale: number) => Promise<void>
    destroy: () => void
  } | null>(null)
  const [renderFailed, setRenderFailed] = useState(false)

  useEffect(() => {
    let active = true
    setRenderFailed(false)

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
        targetRef.current.innerHTML = ''
        const mm = Markmap.create(
          targetRef.current,
          { autoFit: true, zoom: true, pan: true },
          root
        )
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

/**
 * Interactive Markmap Mind Map Artifact Card (A19):
 * - Dynamically imports `markmap-lib` + `markmap-view`
 * - Supports branch collapse/expand, wheel zoom, pan/drag, fullscreen modal, and PNG export.
 */
export function MarkmapCard(props: MarkmapCardProps) {
  const { t } = useTranslation()
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [zoomPercent, setZoomPercent] = useState(100)

  const handleExportPng = async () => {
    const svg = svgRef.current
    if (!svg) return
    try {
      await exportSvgElementAsPng(
        svg,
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
            <Network className='size-4 text-sky-500' aria-hidden='true' />
            <span className='font-semibold'>
              {props.title || t('workspace.artifacts.mindmapTitle')}
            </span>
            <Badge variant='secondary' className='px-1.5 py-0 text-[10px]'>
              Markmap
            </Badge>
          </div>
          <div className='flex items-center gap-1'>
            <Button
              type='button'
              size='icon'
              variant='ghost'
              className='size-7'
              aria-label={t('workspace.artifacts.zoomOutAria')}
              onClick={() => setZoomPercent((z) => Math.max(60, z - 15))}
            >
              <ZoomOut className='size-3.5' aria-hidden='true' />
            </Button>
            <Button
              type='button'
              size='icon'
              variant='ghost'
              className='size-7'
              aria-label={t('workspace.artifacts.zoomInAria')}
              onClick={() => setZoomPercent((z) => Math.min(200, z + 15))}
            >
              <ZoomIn className='size-3.5' aria-hidden='true' />
            </Button>
            <Button
              type='button'
              size='sm'
              variant='outline'
              data-testid='markmap-export-png-btn'
              onClick={() => void handleExportPng()}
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
              data-testid='markmap-fullscreen-btn'
              aria-label={t('workspace.artifacts.fullscreenAria')}
              onClick={() => setFullscreen(true)}
            >
              <Maximize2 className='size-3.5' aria-hidden='true' />
            </Button>
          </div>
        </header>

        <div
          className='overflow-hidden rounded-xl border'
          style={{
            transform:
              zoomPercent === 100 ? undefined : `scale(${zoomPercent / 100})`,
            transformOrigin: 'top left',
          }}
        >
          <MarkmapCanvas
            markdown={props.markdown}
            heightClass='h-72'
            svgRef={svgRef}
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
        contentHeight='76vh'
      >
        <MarkmapCanvas markdown={props.markdown} heightClass='h-[68vh]' />
      </Dialog>
    </>
  )
}
