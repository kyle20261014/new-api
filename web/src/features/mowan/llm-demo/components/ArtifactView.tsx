import { Download, Maximize2, RotateCcw, Trash2, Wand2 } from 'lucide-react'
/* oxlint-disable react/no-array-index-key -- loading skeleton cells are static */
import { useState } from 'react'

import { FIXTURES } from '../data/artifacts'
import { MINDMAP_SAMPLE } from '../data/samples'
import type { MessageKey } from '../i18n/messages'
import { formatBytes } from '../lib/format'
import type { ArtifactRef } from '../types'
import { ChartView } from './ChartView'
import { useT } from './common'
import { Dialog } from './dialog'
import { Mindmap } from './Mindmap'
import { WebPreview } from './WebPreview'

const KIND_LABEL: Record<ArtifactRef['kind'], MessageKey> = {
  image: 'artifact.image',
  video: 'artifact.video',
  audio: 'artifact.audio',
  document: 'artifact.document',
  mindmap: 'artifact.mindmap',
  chart: 'artifact.chart',
  web: 'artifact.web',
}

function fileName(url: string, fallback: string): string {
  const raw = url.split('/').at(-1)?.split('?')[0]
  return raw || fallback
}

export function ArtifactView({
  artifact,
  onDelete,
  onRetry,
  onProcess,
}: {
  artifact: ArtifactRef
  onDelete?: () => void
  onRetry?: () => void
  onProcess?: () => void
}) {
  const { t, language } = useT()
  const [preview, setPreview] = useState(false)
  const fixture = FIXTURES.find(
    (item) =>
      item.url === artifact.url ||
      item.url ===
        (artifact.payload?.type === 'document' ? artifact.payload.url : '')
  )
  const size = fixture?.bytes
  const payload = artifact.payload

  const copyLink = () => {
    const url =
      artifact.url ?? (payload?.type === 'document' ? payload.url : '')
    if (!url) return
    void navigator.clipboard?.writeText(
      new URL(url, window.location.origin).href
    )
  }

  let content = null
  if (artifact.kind === 'image' && artifact.url) {
    content = (
      <>
        <button
          type='button'
          className='artifact-image-button'
          onClick={() => setPreview(true)}
          aria-label={t('artifact.open')}
        >
          <img
            className='artifact-media'
            src={artifact.url}
            alt={artifact.title}
            loading='lazy'
          />
        </button>
        <Dialog
          open={preview}
          onOpenChange={setPreview}
          title={artifact.title}
          contentClassName='sm:max-w-6xl'
        >
          <img
            src={artifact.url}
            alt={artifact.title}
            className='artifact-lightbox'
          />
        </Dialog>
      </>
    )
  } else if (artifact.kind === 'video' && artifact.url) {
    content = (
      <video
        className='artifact-media'
        src={artifact.url}
        controls
        preload='metadata'
      />
    )
  } else if (artifact.kind === 'audio' && artifact.url) {
    content = (
      <div className='artifact-audio'>
        <div className='artifact-wave' aria-hidden='true'>
          {Array.from({ length: 36 }).map((_, index) => (
            <span
              key={index}
              style={{ height: `${18 + ((index * 13) % 56)}%` }}
            />
          ))}
        </div>
        <audio controls src={artifact.url} preload='metadata' />
        <p className='artifact-audio-note'>{t('artifact.audioNote')}</p>
      </div>
    )
  } else if (artifact.kind === 'mindmap') {
    content = (
      <Mindmap
        root={payload?.type === 'mindmap' ? payload.root : MINDMAP_SAMPLE}
      />
    )
  } else if (artifact.kind === 'chart') {
    content = payload?.type === 'chart' ? <ChartView payload={payload} /> : null
  } else if (artifact.kind === 'web') {
    content = (
      <WebPreview html={payload?.type === 'web' ? payload.html : undefined} />
    )
  } else if (artifact.kind === 'document') {
    const docUrl =
      artifact.url ?? (payload?.type === 'document' ? payload.url : '')
    const docName = fileName(docUrl, artifact.title)
    content = (
      <div className='document-card'>
        <div className='document-icon'>
          {docName.split('.').at(-1)?.toUpperCase() ?? 'DOC'}
        </div>
        <div className='document-info'>
          <strong>{artifact.title}</strong>
          <span>
            {docName}
            {size ? ` · ${formatBytes(size, language)}` : ''}
          </span>
        </div>
        {docUrl ? (
          <a className='mini-button' href={docUrl} download={docName}>
            <Download size={11} /> {t('artifact.download')}
          </a>
        ) : null}
      </div>
    )
  }

  return (
    <div className='artifact-card'>
      {content}
      <div className='artifact-body'>
        <div className='artifact-title'>
          <span>{artifact.title}</span>
          <span className='artifact-kind'>{t(KIND_LABEL[artifact.kind])}</span>
        </div>
        <div className='artifact-meta'>
          {size ? formatBytes(size, language) : t('artifact.local')} ·{' '}
          {new Date(artifact.createdAt).toLocaleTimeString('zh-CN', {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
        <div className='artifact-actions'>
          {artifact.url || payload?.type === 'document' ? (
            <button type='button' className='mini-button' onClick={copyLink}>
              {t('artifact.copyLink')}
            </button>
          ) : null}
          {artifact.kind === 'video' && onProcess ? (
            <button type='button' className='mini-button' onClick={onProcess}>
              <Wand2 size={11} /> {t('artifact.process')}
            </button>
          ) : null}
          {artifact.kind === 'image' && artifact.url ? (
            <button
              type='button'
              className='mini-button'
              onClick={() => setPreview(true)}
            >
              <Maximize2 size={11} /> {t('artifact.open')}
            </button>
          ) : null}
          {onRetry ? (
            <button type='button' className='mini-button' onClick={onRetry}>
              <RotateCcw size={11} /> {t('artifact.regenerate')}
            </button>
          ) : null}
          {onDelete ? (
            <button
              type='button'
              className='mini-button'
              data-tone='danger'
              onClick={onDelete}
            >
              <Trash2 size={11} /> {t('common.delete')}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
