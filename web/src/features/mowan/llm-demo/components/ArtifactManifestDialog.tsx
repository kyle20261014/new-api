import { Download, FileJson, QrCode } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useMemo, useState } from 'react'

import { FIXTURES, FIXTURE_GROUPS } from '../data/artifacts'
import { dispatchReuseAsset } from '../lib/asset-use'
import { downloadText, formatBytes, newId } from '../lib/format'
import { useDemoStore } from '../store'
import type { AssetRecord } from '../types'
import { useT } from './common'
import { Dialog } from './dialog'

function assetKindForMime(mime: string): AssetRecord['kind'] {
  if (mime.startsWith('image/')) return 'image'
  if (mime.startsWith('video/')) return 'video'
  if (mime.startsWith('audio/')) return 'audio'
  return 'document'
}

export function ArtifactManifestDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, language } = useT()
  const [group, setGroup] = useState('all')
  const [qrOpen, setQrOpen] = useState(false)
  const [qrSeconds, setQrSeconds] = useState(600)
  const [qrReceived, setQrReceived] = useState(0)
  const addAsset = useDemoStore((state) => state.addAsset)
  const setToast = useDemoStore((state) => state.setToast)
  const fixtures = useMemo(() => {
    if (group === 'all') return FIXTURES
    const ids = FIXTURE_GROUPS.find((item) => item.id === group)?.ids ?? []
    return FIXTURES.filter((item) => ids.includes(item.id))
  }, [group])

  useEffect(() => {
    if (!qrOpen) return
    setQrSeconds(600)
    setQrReceived(0)
    const timer = window.setInterval(
      () => setQrSeconds((value) => Math.max(0, value - 1)),
      1000
    )
    return () => window.clearInterval(timer)
  }, [qrOpen])

  const receiveTarget = fixtures[0] ?? FIXTURES[0]

  const simulateReceive = () => {
    if (!receiveTarget || qrSeconds === 0 || qrReceived >= 1) return
    const asset: AssetRecord = {
      id: newId('asset'),
      name: receiveTarget.url.split('/').at(-1) ?? receiveTarget.id,
      mime: receiveTarget.mime,
      size: receiveTarget.bytes,
      kind: assetKindForMime(receiveTarget.mime),
      createdAt: Date.now(),
      url: receiveTarget.url,
      source: 'sample',
    }
    addAsset(asset)
    dispatchReuseAsset(asset)
    setQrReceived(1)
    setToast({
      id: newId('toast'),
      title: t('artifact.qrReceived'),
      description: asset.name,
      variant: 'success',
    })
  }

  const downloadManifest = () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      note: t('artifact.manifestNote'),
      fixtures: FIXTURES.map((fixture) => ({
        id: fixture.id,
        url: fixture.url,
        mime: fixture.mime,
        bytes: fixture.bytes,
        sha256: fixture.sha256,
        role: fixture.role,
        demo: fixture.demo,
        features: fixture.features,
        media: fixture.media,
      })),
    }
    downloadText(
      JSON.stringify(payload, null, 2),
      'mowan-llm-demo-manifest.json',
      'application/json'
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('artifact.title')}
      description={t('artifact.subtitle')}
      contentClassName='sm:max-w-5xl'
      footer={
        <div className='stack-row' style={{ width: '100%' }}>
          <span className='settings-footer-note'>
            {FIXTURES.length} fixtures ·{' '}
            {formatBytes(
              FIXTURES.reduce((sum, item) => sum + item.bytes, 0),
              language
            )}
          </span>
          <button
            type='button'
            className='secondary-button'
            style={{ marginLeft: 'auto' }}
            onClick={() => setQrOpen((value) => !value)}
          >
            <QrCode size={12} /> QR
          </button>
          <a
            className='secondary-button'
            href='/llm-demo/feature-register.json'
            download='feature-register.json'
          >
            <FileJson size={12} /> feature-register.json
          </a>
          <button
            type='button'
            className='primary-button'
            onClick={downloadManifest}
          >
            <Download size={12} /> {t('artifact.title')}
          </button>
        </div>
      }
    >
      <div className='sil-group'>
        <button
          type='button'
          className='chip'
          aria-pressed={group === 'all'}
          onClick={() => setGroup('all')}
        >
          {t('common.all')}
        </button>
        {FIXTURE_GROUPS.map((item) => (
          <button
            key={item.id}
            type='button'
            className='chip'
            aria-pressed={group === item.id}
            onClick={() => setGroup(item.id)}
          >
            {t(item.labelKey as never)}
          </button>
        ))}
      </div>
      {qrOpen ? (
        <div className='qr-card'>
          <QRCodeSVG
            value={`${window.location.origin}${window.location.pathname}#artifact-manifest`}
            size={132}
            bgColor='#ffffff'
            fgColor='#071016'
          />
          <div>
            <strong>{t('artifact.qrTitle')}</strong>
            <p>{t('artifact.qrHint')}</p>
            <p className='settings-footer-note'>
              {Math.floor(qrSeconds / 60)}:
              {String(qrSeconds % 60).padStart(2, '0')} · {qrReceived}/1 ·{' '}
              {t('common.demoMode')}
            </p>
            <p className='settings-footer-note'>{t('artifact.qrScanHint')}</p>
            <div className='stack-row'>
              <button
                type='button'
                className='mini-button'
                disabled={qrSeconds === 0 || qrReceived >= 1}
                onClick={simulateReceive}
              >
                {t('artifact.qrReceive')}
              </button>
              <button
                type='button'
                className='mini-button'
                onClick={() => setQrSeconds(0)}
              >
                {t('artifact.qrExpire')}
              </button>
              <button
                type='button'
                className='mini-button'
                disabled={qrSeconds > 0 && qrReceived < 1}
                onClick={() => {
                  setQrSeconds(600)
                  setQrReceived(0)
                }}
              >
                {t('common.retry')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <div className='artifact-manifest-grid'>
        {fixtures.map((fixture) => (
          <div className='manifest-card' key={fixture.id}>
            <div className='manifest-preview'>
              {fixture.mime.startsWith('image/') ? (
                <img src={fixture.url} alt={fixture.title} />
              ) : null}
              {fixture.mime.startsWith('video/') ? (
                <video src={fixture.url} controls preload='metadata' />
              ) : null}
              {fixture.mime.startsWith('audio/') ? (
                <audio src={fixture.url} controls preload='metadata' />
              ) : null}
              {!fixture.mime.startsWith('image/') &&
              !fixture.mime.startsWith('video/') &&
              !fixture.mime.startsWith('audio/') ? (
                <div className='manifest-file'>
                  <FileJson size={22} />
                  <span>{fixture.url.split('.').at(-1)?.toUpperCase()}</span>
                </div>
              ) : null}
            </div>
            <div className='manifest-body'>
              <div className='manifest-name'>{fixture.title}</div>
              <div className='manifest-meta'>
                {fixture.mime} · {formatBytes(fixture.bytes, language)}
              </div>
              <div className='manifest-sha' title={fixture.sha256}>
                {fixture.sha256.slice(0, 18)}…
              </div>
              <div className='manifest-role'>
                {fixture.role} ·{' '}
                {fixture.demo ? t('artifact.demo') : t('artifact.source')}
              </div>
              {fixture.note ? (
                <p className='manifest-note'>{fixture.note}</p>
              ) : null}
              <a
                className='mini-button'
                href={fixture.url}
                download={fixture.url.split('/').at(-1)}
              >
                <Download size={10} /> {t('common.download')}
              </a>
            </div>
          </div>
        ))}
      </div>
    </Dialog>
  )
}
