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
  Code2,
  Download,
  Globe,
  Maximize2,
  Play,
  Shield,
  Square,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

import { PrototypeDialog as Dialog } from '../components/shared'

export interface WebSandboxCardProps {
  title: string
  html: string
}

/**
 * Stoppable Isolated HTML Web Sandbox Card (A19):
 * - Preview NEVER auto-executes until user explicitly clicks `运行预览` (`Run Preview`)
 * - Strictly runs inside `<iframe sandbox="allow-scripts" srcDoc={html} />`
 *   (NO `allow-same-origin` — zero access to cookies, localStorage, or session tokens!)
 * - Prominent `停止预览` (`Stop Preview`) immediately unmounts & destroys the `<iframe>` DOM node!
 * - Supports Fullscreen preview (same strict sandbox) & 1-click `.html` download.
 */
export function WebSandboxCard(props: WebSandboxCardProps) {
  const { t } = useTranslation()
  const [running, setRunning] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [showSource, setShowSource] = useState(false)

  const handleDownloadHtml = () => {
    const blob = new Blob([props.html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${props.title || 'webpage'}.html`.replaceAll(
      /[\\/:*?"<>|]+/g,
      '_'
    )
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <section
        data-testid='web-sandbox-card'
        className='border-border bg-card space-y-2.5 rounded-2xl border p-3.5 text-xs shadow-sm'
      >
        <header className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex flex-wrap items-center gap-1.5'>
            <Globe className='size-4 text-sky-500' aria-hidden='true' />
            <span className='font-semibold'>
              {props.title || t('workspace.artifacts.webpageTitle')}
            </span>
            <Badge
              variant='outline'
              className='gap-0.5 px-1.5 py-0 text-[10px]'
            >
              <Shield
                className='size-2.5 text-emerald-500'
                aria-hidden='true'
              />
              <span>{t('workspace.artifacts.sandboxIsolatedBadge')}</span>
            </Badge>
          </div>

          <div className='flex flex-wrap items-center gap-1'>
            {running ? (
              <Button
                type='button'
                size='sm'
                variant='destructive'
                data-testid='web-sandbox-stop-btn'
                onClick={() => setRunning(false)}
                className='h-7 gap-1 px-2.5 text-[11px]'
              >
                <Square className='size-3 fill-current' aria-hidden='true' />
                <span>{t('workspace.artifacts.stopPreviewBtn')}</span>
              </Button>
            ) : (
              <Button
                type='button'
                size='sm'
                data-testid='web-sandbox-run-btn'
                onClick={() => setRunning(true)}
                className='h-7 gap-1 px-2.5 text-[11px]'
              >
                <Play className='size-3 fill-current' aria-hidden='true' />
                <span>{t('workspace.artifacts.runPreviewBtn')}</span>
              </Button>
            )}

            <Button
              type='button'
              size='sm'
              variant='ghost'
              onClick={() => setShowSource((v) => !v)}
              className='h-7 gap-1 px-2 text-[11px]'
            >
              <Code2 className='size-3' aria-hidden='true' />
              <span>{t('workspace.artifacts.toggleSourceBtn')}</span>
            </Button>

            <Button
              type='button'
              size='sm'
              variant='outline'
              data-testid='web-sandbox-download-btn'
              onClick={handleDownloadHtml}
              className='h-7 gap-1 px-2 text-[11px]'
            >
              <Download className='size-3' aria-hidden='true' />
              <span>{t('workspace.artifacts.downloadHtmlBtn')}</span>
            </Button>

            {running ? (
              <Button
                type='button'
                size='icon'
                variant='ghost'
                className='size-7'
                data-testid='web-sandbox-fullscreen-btn'
                aria-label={t('workspace.artifacts.fullscreenAria')}
                onClick={() => setFullscreen(true)}
              >
                <Maximize2 className='size-3.5' aria-hidden='true' />
              </Button>
            ) : null}
          </div>
        </header>

        {running ? (
          <div className='overflow-hidden rounded-xl border bg-white'>
            <iframe
              data-testid='web-sandbox-iframe'
              title={props.title || 'Sandboxed Webpage Preview'}
              sandbox='allow-scripts'
              srcDoc={props.html}
              className='h-80 w-full border-0'
            />
          </div>
        ) : (
          <div
            data-testid='web-sandbox-stopped-placeholder'
            className='border-border bg-muted/30 text-muted-foreground flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed py-8 text-center'
          >
            <Shield className='size-5 text-emerald-500/80' aria-hidden='true' />
            <p>{t('workspace.artifacts.sandboxClickToRunHint')}</p>
          </div>
        )}

        {showSource ? (
          <pre className='border-border bg-muted/40 max-h-60 overflow-auto rounded-xl border p-2.5 font-mono text-[11px] whitespace-pre-wrap'>
            {props.html}
          </pre>
        ) : null}
      </section>

      <Dialog
        open={fullscreen}
        onOpenChange={setFullscreen}
        title={props.title || t('workspace.artifacts.webpageTitle')}
        contentClassName='sm:max-w-6xl'
        contentHeight='80vh'
      >
        {fullscreen ? (
          <iframe
            data-testid='web-sandbox-fullscreen-iframe'
            title={props.title || 'Fullscreen Sandboxed Preview'}
            sandbox='allow-scripts'
            srcDoc={props.html}
            className='h-[72vh] w-full rounded-xl border bg-white'
          />
        ) : null}
      </Dialog>
    </>
  )
}
