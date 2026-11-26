import { Download, FileText, Search, Trash2, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'

import { removeAssetBlob, saveAssetBlob } from '../lib/asset-store'
import { dispatchReuseAsset } from '../lib/asset-use'
import { newId, fileKind, formatBytes } from '../lib/format'
import { useDemoStore } from '../store'
import type { AssetRecord } from '../types'
import { Tabs, useT } from './common'
import { Dialog } from './dialog'

function roleKey(
  role: NonNullable<AssetRecord['assetRole']>
): 'asset.roleCharacter' | 'asset.roleScene' | 'asset.roleProp' {
  if (role === 'character') return 'asset.roleCharacter'
  if (role === 'scene') return 'asset.roleScene'
  return 'asset.roleProp'
}

function AssetThumb({ asset }: { asset: AssetRecord }) {
  const { t } = useT()
  const [missing, setMissing] = useState(false)
  if (asset.kind === 'text') {
    return <FileText size={24} aria-label={asset.name} />
  }
  if (!asset.url || missing) {
    return (
      <span
        className='asset-missing'
        role='img'
        aria-label={t('asset.missingBlob')}
      >
        <FileText size={22} />
        <small>{t('asset.missingBlob')}</small>
      </span>
    )
  }
  if (asset.kind === 'image') {
    return (
      <img src={asset.url} alt={asset.name} onError={() => setMissing(true)} />
    )
  }
  if (asset.kind === 'video') {
    return (
      <video
        src={asset.url}
        muted
        preload='metadata'
        onError={() => setMissing(true)}
      />
    )
  }
  return <FileText size={24} />
}

const LIMITS: Record<string, number> = {
  image: 20 * 1024 * 1024,
  video: 300 * 1024 * 1024,
  audio: 50 * 1024 * 1024,
  document: 100 * 1024 * 1024,
  text: 5 * 1024 * 1024,
  other: 20 * 1024 * 1024,
}

export function AssetsDialog({
  open,
  onOpenChange,
  initialTab = 'all',
  onReuse,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialTab?: 'all' | AssetRecord['kind']
  onReuse?: (asset: AssetRecord) => void
}) {
  const { t, language } = useT()
  const assets = useDemoStore((state) => state.assets)
  const addAsset = useDemoStore((state) => state.addAsset)
  const removeAsset = useDemoStore((state) => state.removeAsset)
  const updateAssetText = useDemoStore((state) => state.updateAssetText)
  const setToast = useDemoStore((state) => state.setToast)
  const [tab, setTab] = useState<'all' | AssetRecord['kind']>(initialTab)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<AssetRecord | null>(null)
  const [isNewText, setIsNewText] = useState(false)
  const [text, setText] = useState('')
  const [textName, setTextName] = useState('')
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [preview, setPreview] = useState<AssetRecord | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (open) setTab(initialTab)
  }, [open, initialTab])
  const filtered = assets.filter((asset) => {
    if (tab !== 'all' && asset.kind !== tab) return false
    if (query.trim()) {
      const term = query.trim().toLowerCase()
      if (
        !asset.name.toLowerCase().includes(term) &&
        !(asset.description ?? '').toLowerCase().includes(term)
      ) {
        return false
      }
    }
    return true
  })

  const upload = async (file: File) => {
    const kind = fileKind(file.type, file.name)
    const limit = LIMITS[kind] ?? LIMITS.other
    if (file.size > limit) {
      setToast({
        id: newId('toast'),
        title: t('asset.limit'),
        description: `${file.name} · ${formatBytes(limit, language)}`,
        variant: 'error',
      })
      return
    }
    const id = newId('asset')
    try {
      await saveAssetBlob(id, file)
    } catch (cause) {
      setToast({
        id: newId('toast'),
        title: t('asset.saveFailed'),
        description: cause instanceof Error ? cause.message : t('asset.limit'),
        variant: 'error',
      })
      return
    }
    addAsset({
      id,
      name: file.name,
      mime: file.type || 'application/octet-stream',
      size: file.size,
      kind,
      createdAt: Date.now(),
      url: URL.createObjectURL(file),
      source: 'upload',
    })
  }

  const createText = () => {
    setIsNewText(true)
    setEditing({
      id: newId('asset'),
      name: t('asset.untitledText'),
      mime: 'text/markdown',
      size: 0,
      kind: 'text',
      createdAt: Date.now(),
      text: '',
      source: 'upload',
    })
    setText('')
    setTextName(t('asset.untitledText'))
  }

  const saveText = () => {
    if (!editing) return
    const name = textName.trim().slice(0, 50)
    if (!name) {
      setToast({
        id: newId('toast'),
        title: t('asset.nameRequired'),
        description: t('asset.nameRequiredDesc'),
        variant: 'error',
      })
      return
    }
    if (text.length > 5000) {
      setToast({
        id: newId('toast'),
        title: t('asset.textTooLong'),
        description: '5,000',
        variant: 'error',
      })
      return
    }
    if (isNewText) {
      addAsset({ ...editing, name, text, size: new Blob([text]).size })
    } else {
      updateAssetText(editing.id, text, name)
    }
    setEditing(null)
    setIsNewText(false)
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={t('asset.title')}
        description={t('asset.subtitle')}
        contentClassName='sm:max-w-5xl'
        footer={
          <div className='stack-row' style={{ width: '100%' }}>
            <span className='settings-footer-note'>
              {filtered.length} / {assets.length} · 300MB IndexedDB
            </span>
            <button
              type='button'
              className='secondary-button'
              style={{ marginLeft: 'auto' }}
              onClick={createText}
            >
              <FileText size={12} /> {t('asset.newText')}
            </button>
            <button
              type='button'
              className='primary-button'
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={12} /> {t('common.upload')}
            </button>
          </div>
        }
      >
        <div className='coverage-toolbar'>
          <Tabs
            value={tab}
            onChange={setTab}
            ariaLabel={t('asset.title')}
            options={[
              { value: 'all', label: t('common.all') },
              { value: 'image', label: t('nav.image') },
              { value: 'video', label: t('nav.video') },
              { value: 'audio', label: t('nav.audio') },
              { value: 'document', label: t('asset.document') },
              { value: 'text', label: t('asset.text') },
            ]}
          />
          <label className='model-search' style={{ maxWidth: 240 }}>
            <Search size={13} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('common.search')}
              aria-label={t('common.search')}
            />
          </label>
          <input
            ref={fileRef}
            type='file'
            hidden
            multiple
            onChange={(event) => {
              for (const file of event.target.files ?? []) void upload(file)
              event.target.value = ''
            }}
          />
        </div>
        <div className='asset-grid'>
          {filtered.map((asset) => (
            <div className='asset-card' key={asset.id}>
              <button
                type='button'
                className='asset-preview'
                onClick={() => setPreview(asset)}
                aria-label={t('common.preview')}
              >
                <AssetThumb asset={asset} />
              </button>
              <div className='asset-body'>
                <div className='asset-name'>{asset.name}</div>
                <div className='asset-meta'>
                  {asset.assetRole ? `${t(roleKey(asset.assetRole))} · ` : ''}
                  {asset.source} · {formatBytes(asset.size, language)}
                </div>
                <div className='asset-actions'>
                  <button
                    type='button'
                    className='text-button'
                    onClick={() => {
                      if (onReuse) onReuse(asset)
                      else dispatchReuseAsset(asset)
                    }}
                  >
                    {t('asset.reuse')}
                  </button>
                  {asset.kind === 'text' ? (
                    <button
                      type='button'
                      className='text-button'
                      onClick={() => {
                        setEditing(asset)
                        setIsNewText(false)
                        setText(asset.text ?? '')
                        setTextName(asset.name)
                      }}
                    >
                      {t('common.edit')}
                    </button>
                  ) : null}
                  {asset.url ? (
                    <a
                      className='mini-button'
                      href={asset.url}
                      download={asset.name}
                    >
                      <Download size={10} />
                    </a>
                  ) : null}
                  <button
                    type='button'
                    className='mini-button'
                    data-tone='danger'
                    aria-label={t('common.delete')}
                    onClick={() => setConfirmId(asset.id)}
                  >
                    <Trash2 size={10} />
                  </button>
                </div>
              </div>
            </div>
          ))}
          {filtered.length === 0 ? (
            <div className='empty-block'>
              <div className='empty-title'>{t('asset.empty')}</div>
              <div className='empty-desc'>{t('asset.limit')}</div>
            </div>
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(next) => {
          if (!next) {
            setEditing(null)
            setIsNewText(false)
          }
        }}
        title={t('asset.text')}
        description={t('asset.subtitle')}
        contentClassName='sm:max-w-3xl'
        footer={
          <div className='stack-row'>
            <button
              type='button'
              className='secondary-button'
              onClick={() => {
                setEditing(null)
                setIsNewText(false)
              }}
            >
              {t('common.cancel')}
            </button>
            <button type='button' className='primary-button' onClick={saveText}>
              {t('common.save')}
            </button>
          </div>
        }
      >
        <input
          className='form-input'
          value={textName}
          onChange={(event) => setTextName(event.target.value)}
          aria-label={t('asset.name')}
        />
        <textarea
          className='form-textarea'
          style={{ minHeight: 240 }}
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label={t('asset.text')}
        />
        <div className='settings-footer-note'>{text.length} / 5,000</div>
      </Dialog>

      <Dialog
        open={Boolean(preview)}
        onOpenChange={(next) => {
          if (!next) setPreview(null)
        }}
        title={preview?.name ?? ''}
        contentClassName='sm:max-w-4xl'
      >
        {preview?.kind === 'image' ? (
          <img src={preview.url} alt='' className='artifact-lightbox' />
        ) : null}
        {preview?.kind === 'video' ? (
          <video
            src={preview.url}
            controls
            autoPlay
            className='artifact-lightbox'
          />
        ) : null}
        {preview?.kind === 'audio' ? (
          <audio src={preview.url} controls />
        ) : null}
        {preview?.kind === 'text' ? (
          <pre className='skill-detail-content'>{preview.text}</pre>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmId)}
        onOpenChange={(next) => {
          if (!next) setConfirmId(null)
        }}
        title={t('common.delete')}
        desc={t('asset.deleteHint')}
        handleConfirm={() => {
          if (!confirmId) return
          const target = assets.find((item) => item.id === confirmId)
          void removeAssetBlob(confirmId)
            .then(() => {
              removeAsset(confirmId)
              if (target?.url?.startsWith('blob:')) {
                URL.revokeObjectURL(target.url)
              }
              setConfirmId(null)
            })
            .catch((reason: unknown) => {
              setToast({
                id: `asset-delete-failed-${Date.now()}`,
                title: t('asset.deleteFailed'),
                description:
                  reason instanceof Error ? reason.message : undefined,
                variant: 'error',
              })
              setConfirmId(null)
            })
        }}
        cancelBtnText={t('common.cancel')}
        confirmText={t('common.delete')}
        destructive
      />
    </>
  )
}
