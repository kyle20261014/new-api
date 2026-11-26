import { Check, Music, Pencil, Play, Trash2, Upload, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { MessageKey } from '../i18n/messages'
import { removeAssetBlob, saveAssetBlob } from '../lib/asset-store'
import { dispatchReuseAsset } from '../lib/asset-use'
import { fileKind, formatBytes, newId } from '../lib/format'
import { useDemoStore } from '../store'
import type { AssetRecord } from '../types'
import { useT } from './common'
import { Dialog } from './dialog'

type AssetRole = NonNullable<AssetRecord['assetRole']>
type PickerTab = 'all' | AssetRole | 'video' | 'document' | 'text'
type UploadKind = 'image' | 'video' | 'document'

const ROLE_TABS: AssetRole[] = ['character', 'scene', 'prop']
const ROLE_KEYS: Record<AssetRole, MessageKey> = {
  character: 'asset.roleCharacter',
  scene: 'asset.roleScene',
  prop: 'asset.roleProp',
}
const LIMITS: Record<UploadKind, number> = {
  image: 20 * 1024 * 1024,
  video: 300 * 1024 * 1024,
  document: 100 * 1024 * 1024,
}
const ACCEPT: Record<UploadKind, string> = {
  image: 'image/*',
  video: 'video/*',
  document: '.ppt,.pptx,.pdf,.doc,.docx,.xls,.xlsx,.txt,.md',
}
const UPLOAD_TITLE_KEY: Record<UploadKind, MessageKey> = {
  image: 'asset.uploadImageTitle',
  video: 'asset.uploadVideoTitle',
  document: 'asset.uploadDocumentTitle',
}
const TYPE_KEY: Record<UploadKind, MessageKey> = {
  image: 'nav.image',
  video: 'nav.video',
  document: 'asset.document',
}
const KIND_KEY: Record<AssetRecord['kind'], MessageKey> = {
  image: 'nav.image',
  video: 'nav.video',
  audio: 'nav.audio',
  document: 'asset.document',
  text: 'asset.textTab',
  other: 'common.unknown',
}

function docBadgeText(name: string): string {
  const match = /\.([a-zA-Z0-9]{1,5})$/.exec(name.trim())
  return (match?.[1] ?? 'DOC').toUpperCase()
}

function typeTagClass(asset: AssetRecord): string {
  if (asset.kind === 'text') return 'zcxzq-type-tag type-text'
  if (asset.kind === 'document') return 'zcxzq-type-tag type-document'
  if (asset.kind === 'video') return 'zcxzq-type-tag type-video'
  if (asset.kind === 'audio') return 'zcxzq-type-tag type-audio'
  if (asset.assetRole === 'character') return 'zcxzq-type-tag type-character'
  if (asset.assetRole === 'scene') return 'zcxzq-type-tag type-scene'
  if (asset.assetRole === 'prop') return 'zcxzq-type-tag type-tool'
  return 'zcxzq-type-tag type-scene'
}

function tabForUpload(kind: UploadKind, role: AssetRole): PickerTab {
  if (kind === 'document') return 'document'
  if (kind === 'video') return 'video'
  return role
}

function renderRetentionText(text: string) {
  const match = /(30\s*(?:天|days|jours|дней|日|ngày))/i.exec(text)
  if (!match || match.index === undefined) return text
  const before = text.slice(0, match.index)
  const hit = match[0]
  const after = text.slice(match.index + hit.length)
  return (
    <>
      {before}
      <b>{hit}</b>
      {after}
    </>
  )
}

function AssetCardVisual({
  asset,
  tagLabel,
  emptyTextLabel,
}: {
  asset: AssetRecord
  tagLabel: string
  emptyTextLabel: string
}) {
  if (asset.kind === 'text') {
    return (
      <div className='zcxzq-text-body'>
        <span className={typeTagClass(asset)}>{tagLabel}</span>
        <div className='zcxzq-text-snippet'>
          {asset.text?.trim() || emptyTextLabel}
        </div>
      </div>
    )
  }

  if (asset.kind === 'document') {
    return (
      <div className='zcxzq-thumb zcxzq-thumb-document'>
        <span className={typeTagClass(asset)}>{tagLabel}</span>
        <span className='zcxzq-document-icon'>{docBadgeText(asset.name)}</span>
      </div>
    )
  }

  if (asset.kind === 'audio') {
    return (
      <div className='zcxzq-thumb zcxzq-thumb-audio'>
        <span className={typeTagClass(asset)}>{tagLabel}</span>
        <span className='zcxzq-audio-icon' aria-hidden='true'>
          <Music size={24} />
        </span>
      </div>
    )
  }

  if (asset.kind === 'video') {
    return (
      <div className='zcxzq-thumb is-video'>
        {asset.url ? (
          <video src={asset.url} muted preload='metadata' />
        ) : (
          <div className='zcxzq-thumb-placeholder'>{tagLabel}</div>
        )}
        <span className={typeTagClass(asset)}>{tagLabel}</span>
        <span className='zcxzq-video-badge' aria-hidden='true'>
          <Play size={10} fill='currentColor' />
        </span>
      </div>
    )
  }

  return (
    <div className='zcxzq-thumb'>
      {asset.url ? (
        <img src={asset.url} alt='' />
      ) : (
        <div className='zcxzq-thumb-placeholder'>{tagLabel}</div>
      )}
      <span className={typeTagClass(asset)}>{tagLabel}</span>
    </div>
  )
}

export interface AssetPickerModalProps {
  mode: 'reference' | 'text'
  open: boolean
  onOpenChange: (open: boolean) => void
  limit?: number
  allowVideo?: boolean
  onConfirm?: (assets: AssetRecord[]) => void
}

export function AssetPickerModal({
  mode,
  open,
  onOpenChange,
  limit = 10,
  allowVideo = false,
  onConfirm,
}: AssetPickerModalProps) {
  const { t, language } = useT()
  const assets = useDemoStore((state) => state.assets)
  const addAsset = useDemoStore((state) => state.addAsset)
  const updateAssetText = useDemoStore((state) => state.updateAssetText)
  const removeAsset = useDemoStore((state) => state.removeAsset)
  const setToast = useDemoStore((state) => state.setToast)

  const defaultTab: PickerTab = mode === 'text' ? 'text' : 'all'
  const [tab, setTab] = useState<PickerTab>(defaultTab)
  const [query, setQuery] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])

  // Reference upload sub-modal state
  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadKind, setUploadKind] = useState<UploadKind>('image')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadName, setUploadName] = useState('')
  const [uploadDescription, setUploadDescription] = useState('')
  const [uploadRole, setUploadRole] = useState<AssetRole>('character')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  // Text create / edit sub-modal state
  const [editingText, setEditingText] = useState<AssetRecord | null>(null)
  const [isNewText, setIsNewText] = useState(false)
  const [textName, setTextName] = useState('')
  const [textContent, setTextContent] = useState('')
  const [textError, setTextError] = useState('')

  const previewUrl = useMemo(
    () =>
      uploadFile && uploadKind === 'image'
        ? URL.createObjectURL(uploadFile)
        : '',
    [uploadFile, uploadKind]
  )

  useEffect(() => {
    if (!open) return
    setTab(mode === 'text' ? 'text' : 'all')
    setQuery('')
    setSelectedIds([])
    setUploadOpen(false)
    setEditingText(null)
    setIsNewText(false)
    setUploadError('')
    setTextError('')
  }, [open, mode])

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    },
    [previewUrl]
  )

  const hasSubModal = uploadOpen || Boolean(editingText)

  const handleOpenChange = (next: boolean) => {
    if (!next && hasSubModal) {
      setUploadOpen(false)
      setEditingText(null)
      setIsNewText(false)
      setUploadError('')
      setTextError('')
      return
    }
    onOpenChange(next)
  }

  const tabs = useMemo<Array<{ id: PickerTab; label: string }>>(() => {
    if (mode === 'text') {
      return [
        { id: 'all', label: t('asset.roleAll') },
        { id: 'text', label: t('asset.textTab') },
      ]
    }
    const items: Array<{ id: PickerTab; label: string }> = [
      { id: 'all', label: t('asset.roleAll') },
      { id: 'character', label: t('asset.roleCharacter') },
      { id: 'scene', label: t('asset.roleScene') },
      { id: 'prop', label: t('asset.roleProp') },
    ]
    if (allowVideo) {
      items.push({ id: 'video', label: t('nav.video') })
    }
    items.push({ id: 'document', label: t('asset.document') })
    return items
  }, [allowVideo, mode, t])

  const uploadCategories = useMemo<UploadKind[]>(
    () => (allowVideo ? ['image', 'video', 'document'] : ['image', 'document']),
    [allowVideo]
  )

  const candidates = useMemo(() => {
    const term = query.trim().toLowerCase()
    return assets.filter((asset) => {
      if (mode === 'reference') {
        if (
          asset.kind === 'text' ||
          asset.kind === 'audio' ||
          asset.kind === 'other'
        ) {
          return false
        }
        if (tab === 'video' && asset.kind !== 'video') return false
        if (tab === 'document' && asset.kind !== 'document') return false
        if (ROLE_TABS.includes(tab as AssetRole) && asset.assetRole !== tab) {
          return false
        }
      } else if (tab === 'text' && asset.kind !== 'text') {
        return false
      }
      if (!term) return true
      return (
        asset.name.toLowerCase().includes(term) ||
        (asset.description ?? '').toLowerCase().includes(term) ||
        (asset.text ?? '').toLowerCase().includes(term)
      )
    })
  }, [assets, mode, query, tab])

  const selectedAssets = selectedIds
    .map((id) => assets.find((asset) => asset.id === id))
    .filter((asset): asset is AssetRecord => Boolean(asset))

  const toggleSelect = (asset: AssetRecord) => {
    if (selectedIds.includes(asset.id)) {
      setSelectedIds((current) => current.filter((id) => id !== asset.id))
      return
    }
    if (selectedIds.length >= limit) {
      setToast({
        id: newId('toast'),
        title: t('asset.maxReached', { count: limit }),
        variant: 'error',
      })
      return
    }
    setSelectedIds((current) => [...current, asset.id])
  }

  const startNewText = () => {
    setIsNewText(true)
    setEditingText({
      id: newId('asset'),
      name: '',
      mime: 'text/plain',
      size: 0,
      kind: 'text',
      createdAt: Date.now(),
      text: '',
      source: 'upload',
    })
    setTextName('')
    setTextContent('')
    setTextError('')
  }

  const startEditText = (asset: AssetRecord) => {
    setIsNewText(false)
    setEditingText(asset)
    setTextName(asset.name)
    setTextContent(asset.text ?? '')
    setTextError('')
  }

  const saveTextAsset = () => {
    if (!editingText) return
    const nextName = textName.trim().slice(0, 50)
    if (!nextName) {
      setTextError(t('asset.nameRequiredDesc'))
      return
    }
    if (textContent.length > 5000) {
      setTextError('5000')
      return
    }
    if (isNewText) {
      addAsset({
        ...editingText,
        name: nextName,
        text: textContent,
        size: new Blob([textContent]).size,
      })
    } else {
      updateAssetText(editingText.id, textContent, nextName)
    }
    setEditingText(null)
    setIsNewText(false)
    setTextError('')
  }

  const handleCardActivate = (asset: AssetRecord) => {
    if (mode === 'reference') {
      toggleSelect(asset)
      return
    }
    if (asset.kind === 'text' && !asset.text?.trim()) {
      startEditText(asset)
      return
    }
    dispatchReuseAsset(asset)
    onOpenChange(false)
  }

  const handleDeleteTextAsset = (asset: AssetRecord) => {
    void removeAssetBlob(asset.id)
    removeAsset(asset.id)
    setSelectedIds((current) => current.filter((id) => id !== asset.id))
  }

  const startUpload = (kind: UploadKind) => {
    setUploadKind(kind)
    setUploadFile(null)
    setUploadName('')
    setUploadDescription('')
    setUploadRole('character')
    setUploadError('')
    setUploadOpen(true)
  }

  const chooseUploadFile = (file: File) => {
    const detected = fileKind(file.type, file.name)
    const expected =
      uploadKind === 'document' && detected === 'text' ? 'document' : detected
    if (expected !== uploadKind) {
      setUploadError(t('asset.limit'))
      return
    }
    if (file.size > LIMITS[uploadKind]) {
      setUploadError(
        `${file.name} · ${formatBytes(LIMITS[uploadKind], language)}`
      )
      return
    }
    setUploadError('')
    setUploadFile(file)
    setUploadName(
      (current) => current || file.name.replace(/\.[^.]+$/, '').slice(0, 50)
    )
  }

  const saveUpload = async () => {
    if (!uploadFile) {
      setUploadError(t('asset.uploadFileRequired'))
      return
    }
    const trimmedName = uploadName.trim().slice(0, 50)
    if (!trimmedName) {
      setUploadError(t('asset.nameRequiredDesc'))
      return
    }
    if (uploadDescription.length > 200) {
      setUploadError('200')
      return
    }
    const id = newId('asset')
    setUploading(true)
    try {
      await saveAssetBlob(id, uploadFile)
      addAsset({
        id,
        name: trimmedName,
        mime: uploadFile.type || 'application/octet-stream',
        size: uploadFile.size,
        kind: uploadKind,
        createdAt: Date.now(),
        url: URL.createObjectURL(uploadFile),
        source: 'upload',
        assetRole: uploadKind === 'image' ? uploadRole : undefined,
        description: uploadDescription.trim() || undefined,
      })
      if (selectedIds.length < limit) {
        setSelectedIds((current) => [...current, id])
      }
      setTab(tabForUpload(uploadKind, uploadRole))
      setUploadOpen(false)
    } catch (reason) {
      setUploadError(
        reason instanceof Error ? reason.message : t('asset.saveFailed')
      )
    } finally {
      setUploading(false)
    }
  }

  const showRetentionHint = mode === 'reference' || tab === 'all'
  let referenceUploadKind: UploadKind = 'image'
  if (tab === 'document') {
    referenceUploadKind = 'document'
  } else if (tab === 'video' && allowVideo) {
    referenceUploadKind = 'video'
  }

  let createButtonLabel = t('asset.uploadImage')
  if (mode === 'text') {
    createButtonLabel = `+ ${t('asset.newText').replace(/^\+\s*/, '')}`
  } else if (referenceUploadKind === 'document') {
    createButtonLabel = t('asset.uploadDocument')
  } else if (referenceUploadKind === 'video') {
    createButtonLabel = t('asset.uploadVideo')
  }
  const kindLabel = t(TYPE_KEY[uploadKind])

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      initialFocus={false}
      title={
        mode === 'text' ? t('asset.textPickerTitle') : t('asset.referenceTitle')
      }
      contentClassName='zcxzq-modal'
      headerClassName='zcxzq-header'
      titleClassName='zcxzq-title'
      closeClassName='zcxzq-close'
      bodyClassName='zcxzq-dialog-inner'
      footerClassName={mode === 'reference' ? 'zcxzq-footer' : undefined}
      footer={
        mode === 'reference' ? (
          <>
            <span className='zcxzq-selected-count'>
              {t('asset.selectedCount', { count: selectedIds.length })}
            </span>
            <div className='zcxzq-footer-btns'>
              <button
                type='button'
                className='zcxzq-btn-secondary'
                onClick={() => onOpenChange(false)}
              >
                {t('common.cancel')}
              </button>
              <button
                type='button'
                className='zcxzq-btn-primary'
                disabled={selectedIds.length === 0}
                onClick={() => {
                  onConfirm?.(selectedAssets)
                  onOpenChange(false)
                }}
              >
                {t('asset.confirmSelection')}
              </button>
            </div>
          </>
        ) : undefined
      }
    >
      <div className='zcxzq-shell'>
        <div className='zcxzq-toolbar'>
          <div className='zcxzq-toolbar-row'>
            <input
              type='text'
              className='zcxzq-search'
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('asset.referenceSearch')}
              aria-label={t('asset.referenceSearch')}
            />
            <button
              type='button'
              className='zcxzq-create-btn'
              title={
                mode === 'reference'
                  ? t('asset.uploadFromLocalHint')
                  : undefined
              }
              onClick={() => {
                if (mode === 'text') startNewText()
                else startUpload(referenceUploadKind)
              }}
            >
              {createButtonLabel}
            </button>
          </div>
          <div className='zcxzq-type-tabs'>
            {tabs.map((item) => (
              <button
                type='button'
                key={item.id}
                className={
                  tab === item.id ? 'zcxzq-type-tab active' : 'zcxzq-type-tab'
                }
                data-active={tab === item.id}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {showRetentionHint ? (
            <div
              className='zcxzq-retention-hint'
              title={t('asset.retentionTitle')}
            >
              <span className='zcxzq-retention-dot' aria-hidden='true' />
              <span>{renderRetentionText(t('asset.retention'))}</span>
            </div>
          ) : null}
        </div>

        <div className='zcxzq-body'>
          {candidates.length === 0 ? (
            <div className='zcxzq-empty'>
              <div className='zcxzq-empty-icon' aria-hidden='true'>
                📦
              </div>
              <div className='zcxzq-empty-title'>
                {t('asset.textPickerEmpty')}
              </div>
            </div>
          ) : (
            <div className='zcxzq-grid'>
              {candidates.map((asset) => {
                const selected =
                  mode === 'reference' && selectedIds.includes(asset.id)
                const tagLabel = asset.assetRole
                  ? t(ROLE_KEYS[asset.assetRole])
                  : t(KIND_KEY[asset.kind])
                return (
                  <div
                    key={asset.id}
                    role='button'
                    tabIndex={0}
                    className={selected ? 'zcxzq-card selected' : 'zcxzq-card'}
                    data-selected={selected}
                    aria-pressed={mode === 'reference' ? selected : undefined}
                    onClick={() => handleCardActivate(asset)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        handleCardActivate(asset)
                      }
                    }}
                  >
                    <div className='zcxzq-card-media'>
                      <AssetCardVisual
                        asset={asset}
                        tagLabel={tagLabel}
                        emptyTextLabel={t('asset.textPickerEmptyText')}
                      />
                      {mode === 'reference' ? (
                        <span
                          className={
                            selected
                              ? 'zcxzq-checkmark checked'
                              : 'zcxzq-checkmark'
                          }
                          aria-hidden='true'
                        >
                          {selected ? (
                            <Check size={11} strokeWidth={3} />
                          ) : null}
                        </span>
                      ) : null}
                      {mode === 'text' && asset.kind === 'text' ? (
                        <div
                          className='zcxzq-card-actions'
                          onClick={(event) => event.stopPropagation()}
                        >
                          <button
                            type='button'
                            className='zcxzq-edit-btn'
                            aria-label={`${t('common.edit')} ${asset.name}`}
                            title={t('common.edit')}
                            onClick={() => startEditText(asset)}
                          >
                            <Pencil size={10} />
                          </button>
                          <button
                            type='button'
                            className='zcxzq-delete-btn'
                            aria-label={`${t('common.delete')} ${asset.name}`}
                            title={t('common.delete')}
                            onClick={() => handleDeleteTextAsset(asset)}
                          >
                            <Trash2 size={10} />
                          </button>
                        </div>
                      ) : null}
                    </div>
                    <div className='zcxzq-meta'>
                      <div className='zcxzq-name' title={asset.name}>
                        {asset.name}
                      </div>
                      <div className='zcxzq-voice'>
                        {formatBytes(asset.size, language)}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {uploadOpen ? (
        <div className='zcxzq-sub-mask' onClick={() => setUploadOpen(false)}>
          <div
            className='zcxzq-sub-modal zcxzq-upload-modal'
            role='dialog'
            aria-modal='true'
            aria-label={t(UPLOAD_TITLE_KEY[uploadKind])}
            onClick={(event) => event.stopPropagation()}
          >
            <div className='zcxzq-sub-header'>
              <h4>{t(UPLOAD_TITLE_KEY[uploadKind])}</h4>
              <button
                type='button'
                className='zcxzq-close'
                aria-label={t('common.close')}
                onClick={() => setUploadOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div className='zcxzq-sub-body'>
              <div className='zcxzq-upload-cat-row'>
                {uploadCategories.map((kind) => (
                  <button
                    type='button'
                    key={kind}
                    className={
                      uploadKind === kind
                        ? 'zcxzq-upload-cat active'
                        : 'zcxzq-upload-cat'
                    }
                    disabled={uploading}
                    onClick={() => startUpload(kind)}
                  >
                    {t(TYPE_KEY[kind])}
                  </button>
                ))}
              </div>

              <div className='zcxzq-upload-picker'>
                {uploadFile ? (
                  <div className='zcxzq-upload-preview'>
                    {previewUrl ? (
                      <img src={previewUrl} alt='' />
                    ) : (
                      <div className='zcxzq-upload-document'>
                        <span className='zcxzq-document-icon'>
                          {docBadgeText(uploadFile.name)}
                        </span>
                      </div>
                    )}
                    <div className='zcxzq-upload-meta'>
                      <span className='zcxzq-upload-fname'>
                        {uploadFile.name} ·{' '}
                        {formatBytes(uploadFile.size, language)}
                      </span>
                      <button
                        type='button'
                        className='zcxzq-upload-replace'
                        disabled={uploading}
                        onClick={() => fileRef.current?.click()}
                      >
                        {t('asset.replaceFile')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type='button'
                    className='zcxzq-upload-dropzone'
                    onClick={() => fileRef.current?.click()}
                  >
                    <span className='zcxzq-upload-icon' aria-hidden='true'>
                      <Upload size={18} />
                    </span>
                    <span className='zcxzq-upload-tips'>
                      <span className='zcxzq-upload-tip-main'>
                        {t('asset.chooseLocal', { kind: kindLabel })}
                      </span>
                      <span className='zcxzq-upload-tip-sub'>
                        {t('asset.sizeKeep', {
                          size: formatBytes(LIMITS[uploadKind], language),
                        })}
                      </span>
                    </span>
                  </button>
                )}
                <input
                  ref={fileRef}
                  type='file'
                  className='zcxzq-upload-input'
                  accept={ACCEPT[uploadKind]}
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) chooseUploadFile(file)
                    event.target.value = ''
                  }}
                />
              </div>

              {uploadKind === 'image' ? (
                <>
                  <label className='zcxzq-sub-label'>
                    {t('asset.assetType')}
                  </label>
                  <div className='zcxzq-upload-chip-row'>
                    {ROLE_TABS.map((role) => (
                      <button
                        type='button'
                        key={role}
                        className={
                          uploadRole === role
                            ? 'zcxzq-upload-chip active'
                            : 'zcxzq-upload-chip'
                        }
                        disabled={uploading}
                        onClick={() => setUploadRole(role)}
                      >
                        {t(ROLE_KEYS[role])}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}

              <label className='zcxzq-sub-label' htmlFor='zcxzq-upload-name'>
                {t('asset.nameLabel')}
              </label>
              <input
                id='zcxzq-upload-name'
                type='text'
                className='zcxzq-sub-input'
                maxLength={50}
                value={uploadName}
                placeholder={t('asset.nameExample')}
                onChange={(event) => setUploadName(event.target.value)}
              />

              <label className='zcxzq-sub-label' htmlFor='zcxzq-upload-desc'>
                {t('asset.descriptionLabel')}
              </label>
              <textarea
                id='zcxzq-upload-desc'
                className='zcxzq-sub-textarea zcxzq-upload-desc'
                maxLength={200}
                value={uploadDescription}
                placeholder={t('asset.descriptionPlaceholder')}
                onChange={(event) => setUploadDescription(event.target.value)}
              />

              {uploadError ? (
                <p className='form-error' role='alert'>
                  {uploadError}
                </p>
              ) : null}
            </div>
            <div className='zcxzq-sub-footer'>
              <button
                type='button'
                className='zcxzq-btn-secondary'
                onClick={() => setUploadOpen(false)}
              >
                {t('common.cancel')}
              </button>
              <button
                type='button'
                className='zcxzq-btn-primary'
                disabled={!uploadFile || uploading}
                onClick={() => void saveUpload()}
              >
                {t('asset.uploadSave')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {editingText ? (
        <div
          className='zcxzq-sub-mask'
          onClick={() => {
            setEditingText(null)
            setIsNewText(false)
            setTextError('')
          }}
        >
          <div
            className='zcxzq-sub-modal'
            role='dialog'
            aria-modal='true'
            aria-label={
              isNewText ? t('asset.newTextTitle') : t('asset.editTextTitle')
            }
            onClick={(event) => event.stopPropagation()}
          >
            <div className='zcxzq-sub-header'>
              <h4>
                {isNewText ? t('asset.newTextTitle') : t('asset.editTextTitle')}
              </h4>
              <button
                type='button'
                className='zcxzq-close'
                aria-label={t('common.close')}
                onClick={() => {
                  setEditingText(null)
                  setIsNewText(false)
                  setTextError('')
                }}
              >
                <X size={16} />
              </button>
            </div>
            <div className='zcxzq-sub-body'>
              <label className='zcxzq-sub-label' htmlFor='zcxzq-text-name'>
                {t('asset.nameLabel')}
              </label>
              <input
                id='zcxzq-text-name'
                type='text'
                className='zcxzq-sub-input'
                maxLength={50}
                value={textName}
                placeholder={t('asset.namePlaceholder')}
                onChange={(event) => {
                  setTextName(event.target.value)
                  if (textError) setTextError('')
                }}
              />

              <label className='zcxzq-sub-label' htmlFor='zcxzq-text-content'>
                {t('asset.contentLabel')}
              </label>
              <textarea
                id='zcxzq-text-content'
                className='zcxzq-sub-textarea'
                maxLength={5000}
                value={textContent}
                placeholder={t('asset.contentPlaceholder')}
                onChange={(event) => {
                  setTextContent(event.target.value)
                  if (textError) setTextError('')
                }}
              />
              <div className='zcxzq-sub-counter'>
                {textContent.length} / 5000
              </div>
              {textError ? (
                <p className='form-error' role='alert'>
                  {textError}
                </p>
              ) : null}
            </div>
            <div className='zcxzq-sub-footer'>
              <button
                type='button'
                className='zcxzq-btn-secondary'
                onClick={() => {
                  setEditingText(null)
                  setIsNewText(false)
                  setTextError('')
                }}
              >
                {t('common.cancel')}
              </button>
              <button
                type='button'
                className='zcxzq-btn-primary'
                onClick={saveTextAsset}
              >
                {t('common.save')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </Dialog>
  )
}
