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
  Download,
  Globe,
  Maximize2,
  Play,
  RotateCcw,
  Square,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'

import { formatAssetBytes } from '../assets/api'

export interface WebSandboxCardProps {
  title: string
  html: string
}

function getUtf8ByteLength(text: string): number {
  if (!text) return 0
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length
  }
  return text.length
}

/**
 * Stoppable Isolated HTML Web Sandbox Card (A19, aligned 1:1 with 雪狼AI):
 * - Preview NEVER auto-executes until user explicitly clicks the play button or preview body
 * - Strictly runs inside `<iframe sandbox="allow-scripts" srcDoc={html} />`
 *   (NO `allow-same-origin` — zero access to cookies, localStorage, or session tokens!)
 * - Stop immediately unmounts & destroys the inline `<iframe>` DOM node
 * - Fullscreen overlay works from both idle and running states (with reload, download, Escape close)
 */
export function WebSandboxCard(props: WebSandboxCardProps) {
  const { t, i18n } = useTranslation()
  const [running, setRunning] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [reloadNonce, setReloadNonce] = useState(0)

  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const resolvedTitle = props.title || t('workspace.artifacts.webpageTitle')

  const htmlSizeLabel = useMemo(() => {
    const bytes = getUtf8ByteLength(props.html)
    return formatAssetBytes(bytes, locale)
  }, [props.html, locale])

  useEffect(() => {
    if (!fullscreen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setFullscreen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [fullscreen])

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

  const fullscreenOverlay =
    fullscreen && typeof document !== 'undefined'
      ? createPortal(
          <div
            data-testid='web-sandbox-fullscreen-overlay'
            className='ws-web-preview-overlay'
            role='dialog'
            aria-modal='true'
            aria-label={resolvedTitle}
          >
            <header className='ws-web-preview-overlay-bar'>
              <span
                className='ws-web-preview-overlay-title'
                title={resolvedTitle}
              >
                {resolvedTitle}
              </span>
              <div className='ws-web-preview-overlay-actions'>
                <button
                  type='button'
                  className='ws-web-preview-overlay-btn'
                  data-testid='web-sandbox-fullscreen-reload-btn'
                  title={t('workspace.artifacts.reloadPreviewBtn')}
                  aria-label={t('workspace.artifacts.reloadPreviewBtn')}
                  onClick={() => setReloadNonce((n) => n + 1)}
                >
                  <RotateCcw size={15} strokeWidth={2} aria-hidden='true' />
                </button>
                <button
                  type='button'
                  className='ws-web-preview-overlay-btn'
                  data-testid='web-sandbox-fullscreen-download-btn'
                  title={t('workspace.artifacts.downloadHtmlTooltip')}
                  aria-label={t('workspace.artifacts.downloadHtmlTooltip')}
                  onClick={handleDownloadHtml}
                >
                  <Download size={15} strokeWidth={2} aria-hidden='true' />
                </button>
                <button
                  type='button'
                  className='ws-web-preview-overlay-btn'
                  data-testid='web-sandbox-fullscreen-close-btn'
                  aria-label={t('workspace.artifacts.closeFullscreenAria')}
                  onClick={() => setFullscreen(false)}
                >
                  <X size={15} strokeWidth={2} aria-hidden='true' />
                </button>
              </div>
            </header>

            <div className='ws-web-preview-overlay-body'>
              <iframe
                key={reloadNonce}
                data-testid='web-sandbox-fullscreen-iframe'
                title={resolvedTitle}
                sandbox='allow-scripts'
                srcDoc={props.html}
                className='ws-web-preview-overlay-frame'
              />
            </div>
          </div>,
          document.body
        )
      : null

  return (
    <>
      <section
        data-testid='web-sandbox-card'
        data-running={running ? 'true' : 'false'}
        className='ws-web-preview'
      >
        <header className='ws-web-preview-header'>
          <div className='ws-web-preview-meta'>
            <span className='ws-web-preview-icon' aria-hidden='true'>
              <Globe size={13.5} strokeWidth={2.2} />
            </span>
            <span className='ws-web-preview-title' title={resolvedTitle}>
              {resolvedTitle}
            </span>
            <span
              className='ws-web-preview-size'
              data-testid='web-sandbox-size'
            >
              {htmlSizeLabel}
            </span>
          </div>

          <div className='ws-web-preview-actions'>
            {running ? (
              <button
                type='button'
                className='ws-web-preview-icon-btn'
                data-testid='web-sandbox-stop-btn'
                title={t('workspace.artifacts.stopPreviewShort')}
                aria-label={t('workspace.artifacts.stopPreviewBtn')}
                onClick={() => setRunning(false)}
              >
                <Square size={12.5} strokeWidth={2.1} aria-hidden='true' />
              </button>
            ) : (
              <button
                type='button'
                className='ws-web-preview-icon-btn'
                data-testid='web-sandbox-run-btn'
                title={t('workspace.artifacts.runPreviewBtn')}
                aria-label={t('workspace.artifacts.runPreviewBtn')}
                onClick={() => setRunning(true)}
              >
                <Play size={13} strokeWidth={2.1} aria-hidden='true' />
              </button>
            )}

            <button
              type='button'
              className='ws-web-preview-icon-btn'
              data-testid='web-sandbox-download-btn'
              title={t('workspace.artifacts.downloadHtmlTooltip')}
              aria-label={t('workspace.artifacts.downloadHtmlTooltip')}
              onClick={handleDownloadHtml}
            >
              <Download size={13.5} strokeWidth={2} aria-hidden='true' />
            </button>

            <button
              type='button'
              className='ws-web-preview-icon-btn'
              data-testid='web-sandbox-fullscreen-btn'
              title={t('workspace.artifacts.fullscreenAria')}
              aria-label={t('workspace.artifacts.fullscreenAria')}
              onClick={() => setFullscreen(true)}
            >
              <Maximize2 size={13.5} strokeWidth={2} aria-hidden='true' />
            </button>
          </div>
        </header>

        <div className='ws-web-preview-body'>
          {running ? (
            <iframe
              data-testid='web-sandbox-iframe'
              title={resolvedTitle}
              sandbox='allow-scripts'
              srcDoc={props.html}
              className='ws-web-preview-frame'
            />
          ) : (
            <button
              type='button'
              data-testid='web-sandbox-stopped-placeholder'
              className='ws-web-preview-placeholder'
              onClick={() => setRunning(true)}
            >
              <span className='ws-web-preview-play-circle' aria-hidden='true'>
                <Play
                  size={18}
                  strokeWidth={2.2}
                  className='ws-web-preview-play-icon'
                />
              </span>
              <span className='ws-web-preview-placeholder-title'>
                {t('workspace.artifacts.clickToRunWebPreview')}
              </span>
              <span className='ws-web-preview-placeholder-note'>
                {t('workspace.artifacts.sandboxRunNote')}
              </span>
            </button>
          )}
        </div>
      </section>

      {fullscreenOverlay}
    </>
  )
}
