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
import { Music, Play, Upload, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'

import {
  formatAssetBytes,
  inferAssetKindFromFile,
  semanticTagLabelKey,
} from './api'
import {
  ASSET_MAX_DESCRIPTION_LENGTH,
  ASSET_MAX_NAME_LENGTH,
  ASSET_MAX_TEXT_CONTENT_LENGTH,
  type AssetKind,
  type AssetSemanticTag,
  type WorkspaceAssetItem,
} from './types'

export type UploadableAssetKind = 'image' | 'video' | 'audio' | 'document'

const UPLOAD_ACCEPT: Record<UploadableAssetKind, string> = {
  image: 'image/*',
  video: 'video/*',
  audio: 'audio/*',
  document: '.ppt,.pptx,.pdf,.doc,.docx,.xls,.xlsx,.txt,.md,.csv,.json',
}

const UPLOAD_LIMITS: Record<UploadableAssetKind, number> = {
  image: 20 * 1024 * 1024,
  video: 300 * 1024 * 1024,
  audio: 50 * 1024 * 1024,
  document: 100 * 1024 * 1024,
}

const SKELETON_SLOTS = ['s1', 's2', 's3', 's4', 's5', 's6'] as const

function uploadModalTitleKey(kind: UploadableAssetKind): string {
  switch (kind) {
    case 'image':
      return 'workspace.assets.uploadImageTitle'
    case 'video':
      return 'workspace.assets.uploadVideoTitle'
    case 'audio':
      return 'workspace.assets.uploadAudioTitle'
    case 'document':
      return 'workspace.assets.uploadDocTitle'
  }
}

export function AssetGridLoadingState() {
  const { t } = useTranslation()
  return (
    <div
      className='zcxzq-grid'
      role='status'
      aria-live='polite'
      aria-label={t('workspace.assets.loading')}
      data-testid='assets-loading-skeleton'
    >
      {SKELETON_SLOTS.map((slot) => (
        <div
          key={slot}
          className='zcxzq-card pointer-events-none animate-pulse'
        >
          <div className='zcxzq-card-media bg-muted/50' />
          <div className='zcxzq-meta space-y-1.5'>
            <div className='bg-muted/60 h-3 w-3/4 rounded' />
            <div className='bg-muted/40 h-2.5 w-1/2 rounded' />
          </div>
        </div>
      ))}
    </div>
  )
}

function assetKindLabelKey(kind: AssetKind): string {
  switch (kind) {
    case 'image':
      return 'workspace.assets.tabImage'
    case 'video':
      return 'workspace.assets.tabVideo'
    case 'audio':
      return 'workspace.assets.tabAudio'
    case 'document':
      return 'workspace.assets.tabDocument'
    case 'text':
      return 'workspace.assets.tabText'
  }
}

function docBadgeText(name: string, fileExt?: string): string {
  const raw =
    fileExt?.replace(/^\./, '').trim() ||
    /\.([a-zA-Z0-9]{1,5})$/.exec(name.trim())?.[1] ||
    'DOC'
  return raw.toUpperCase()
}

function assetTypeTagClass(asset: WorkspaceAssetItem): string {
  if (asset.kind === 'text') return 'zcxzq-type-tag type-text'
  if (asset.kind === 'document') return 'zcxzq-type-tag type-document'
  if (asset.kind === 'video') return 'zcxzq-type-tag type-video'
  if (asset.kind === 'audio') return 'zcxzq-type-tag type-audio'
  if (asset.semantic_tag === 'character') return 'zcxzq-type-tag type-character'
  if (asset.semantic_tag === 'scene') return 'zcxzq-type-tag type-scene'
  if (asset.semantic_tag === 'prop') return 'zcxzq-type-tag type-tool'
  return 'zcxzq-type-tag type-scene'
}

function renderRetentionHighlight(text: string) {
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

export function AssetRetentionBanner() {
  const { t } = useTranslation()
  const text = t('workspace.assets.retentionBanner')
  return (
    <div className='zcxzq-retention-hint' title={text}>
      <span className='zcxzq-retention-dot' aria-hidden='true' />
      <span>{renderRetentionHighlight(text)}</span>
    </div>
  )
}

export function AssetCardVisual(props: { asset: WorkspaceAssetItem }) {
  const { t } = useTranslation()
  const { asset } = props
  const [broken, setBroken] = useState(false)
  const tagLabel = asset.semantic_tag
    ? t(semanticTagLabelKey(asset.semantic_tag))
    : t(assetKindLabelKey(asset.kind))

  if (asset.kind === 'text') {
    return (
      <div className='zcxzq-text-body'>
        <span className={assetTypeTagClass(asset)}>{tagLabel}</span>
        <div className='zcxzq-text-snippet'>
          {asset.text_content?.trim() || asset.description || asset.name}
        </div>
      </div>
    )
  }

  if (asset.kind === 'document') {
    return (
      <div className='zcxzq-thumb zcxzq-thumb-document'>
        <span className={assetTypeTagClass(asset)}>{tagLabel}</span>
        <span className='zcxzq-document-icon'>
          {docBadgeText(asset.name, asset.file_ext)}
        </span>
      </div>
    )
  }

  if (asset.kind === 'audio') {
    return (
      <div className='zcxzq-thumb zcxzq-thumb-audio'>
        <span className={assetTypeTagClass(asset)}>{tagLabel}</span>
        <span className='zcxzq-audio-icon' aria-hidden='true'>
          <Music size={24} />
        </span>
      </div>
    )
  }

  if (asset.kind === 'video') {
    return (
      <div className='zcxzq-thumb is-video'>
        {asset.url && !broken ? (
          <video
            src={asset.url}
            muted
            preload='metadata'
            onError={() => setBroken(true)}
          />
        ) : (
          <div className='zcxzq-thumb-placeholder'>{tagLabel}</div>
        )}
        <span className={assetTypeTagClass(asset)}>{tagLabel}</span>
        <span className='zcxzq-video-badge' aria-hidden='true'>
          <Play size={10} fill='currentColor' />
        </span>
      </div>
    )
  }

  return (
    <div className='zcxzq-thumb'>
      {asset.url && !broken ? (
        <img
          src={asset.url}
          alt={asset.name}
          loading='lazy'
          onError={() => setBroken(true)}
        />
      ) : (
        <div className='zcxzq-thumb-placeholder'>{tagLabel}</div>
      )}
      <span className={assetTypeTagClass(asset)}>{tagLabel}</span>
    </div>
  )
}

export interface AssetUploadSubModalProps {
  open: boolean
  allowedKinds: UploadableAssetKind[]
  initialKind: UploadableAssetKind
  initialRole?: AssetSemanticTag
  initialFile?: File | null
  uploading: boolean
  uploadProgress: number | null
  onClose: () => void
  onSubmit: (payload: {
    file: File
    name: string
    description: string
    semantic_tag: AssetSemanticTag
  }) => void
}

export function AssetUploadSubModal(props: AssetUploadSubModalProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const fileRef = useRef<HTMLInputElement>(null)

  const [kind, setKind] = useState<UploadableAssetKind>(props.initialKind)
  const [file, setFile] = useState<File | null>(props.initialFile ?? null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [role, setRole] = useState<AssetSemanticTag>(props.initialRole ?? '')
  const [error, setError] = useState('')

  const validateFile = useCallback(
    (
      candidate: File
    ):
      | { ok: true; kind: UploadableAssetKind }
      | { ok: false; message: string } => {
      const inferred = inferAssetKindFromFile(candidate)
      if (
        inferred === 'text' ||
        !props.allowedKinds.includes(inferred as UploadableAssetKind)
      ) {
        return {
          ok: false,
          message: t('workspace.assets.unsupportedKindError', {
            kind: inferred,
          }),
        }
      }
      const targetKind = inferred as UploadableAssetKind
      const maxBytes = UPLOAD_LIMITS[targetKind]
      if (candidate.size > maxBytes) {
        return {
          ok: false,
          message: t('workspace.assets.fileSizeExceededError', {
            kind: t(assetKindLabelKey(targetKind)),
            limit: formatAssetBytes(maxBytes, locale),
            actual: formatAssetBytes(candidate.size, locale),
          }),
        }
      }
      return { ok: true, kind: targetKind }
    },
    [locale, props.allowedKinds, t]
  )

  useEffect(() => {
    if (!props.open) return
    setKind(props.initialKind)
    setDescription('')
    setRole(props.initialRole ?? '')
    const nextFile = props.initialFile ?? null
    if (nextFile) {
      const check = validateFile(nextFile)
      if (!check.ok) {
        setFile(null)
        setName('')
        setError(check.message)
        return
      }
      setKind(check.kind)
      setFile(nextFile)
      setName(
        nextFile.name.replace(/\.[^.]+$/, '').slice(0, ASSET_MAX_NAME_LENGTH)
      )
      setError('')
      return
    }
    setFile(null)
    setName('')
    setError('')
  }, [
    props.open,
    props.initialKind,
    props.initialFile,
    props.initialRole,
    validateFile,
  ])

  const previewUrl = useMemo(() => {
    if (!file || kind !== 'image') return ''
    return URL.createObjectURL(file)
  }, [file, kind])

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    },
    [previewUrl]
  )

  if (!props.open) return null

  const chooseFile = (candidate: File) => {
    const check = validateFile(candidate)
    if (!check.ok) {
      setFile(null)
      setError(check.message)
      return
    }
    setKind(check.kind)
    setFile(candidate)
    setError('')
    setName(
      (prev) =>
        prev ||
        candidate.name.replace(/\.[^.]+$/, '').slice(0, ASSET_MAX_NAME_LENGTH)
    )
  }

  const handleSave = () => {
    if (!file) {
      setError(t('workspace.assets.uploadFileRequired'))
      return
    }
    const check = validateFile(file)
    if (!check.ok) {
      setError(check.message)
      return
    }
    const trimmed = name.trim().slice(0, ASSET_MAX_NAME_LENGTH) || file.name
    props.onSubmit({
      file,
      name: trimmed,
      description: description.trim().slice(0, ASSET_MAX_DESCRIPTION_LENGTH),
      semantic_tag: check.kind === 'image' ? role : '',
    })
  }

  const modalTitle = t(uploadModalTitleKey(kind))

  return (
    <div className='zcxzq-sub-mask' onClick={props.onClose}>
      <div
        className='zcxzq-sub-modal zcxzq-upload-modal'
        role='dialog'
        aria-modal='true'
        aria-label={modalTitle}
        onClick={(event) => event.stopPropagation()}
      >
        <div className='zcxzq-sub-header'>
          <h4>{modalTitle}</h4>
          <button
            type='button'
            className='zcxzq-close'
            aria-label={t('workspace.common.close')}
            onClick={props.onClose}
          >
            <X size={16} aria-hidden='true' />
          </button>
        </div>

        <div className='zcxzq-sub-body'>
          {props.allowedKinds.length > 1 ? (
            <div className='zcxzq-upload-cat-row'>
              {props.allowedKinds.map((item) => (
                <button
                  key={item}
                  type='button'
                  className={
                    kind === item
                      ? 'zcxzq-upload-cat active'
                      : 'zcxzq-upload-cat'
                  }
                  disabled={props.uploading}
                  onClick={() => {
                    setKind(item)
                    setFile(null)
                    setError('')
                  }}
                >
                  {t(assetKindLabelKey(item))}
                </button>
              ))}
            </div>
          ) : null}

          <div className='zcxzq-upload-picker'>
            {file ? (
              <div className='zcxzq-upload-preview'>
                {previewUrl ? (
                  <img src={previewUrl} alt={file.name} />
                ) : (
                  <div className='zcxzq-upload-document'>
                    <span className='zcxzq-document-icon'>
                      {docBadgeText(file.name)}
                    </span>
                  </div>
                )}
                <div className='zcxzq-upload-meta'>
                  <span className='zcxzq-upload-fname'>
                    {file.name} · {formatAssetBytes(file.size, locale)}
                  </span>
                  <button
                    type='button'
                    className='zcxzq-upload-replace'
                    disabled={props.uploading}
                    onClick={() => fileRef.current?.click()}
                  >
                    {t('workspace.assets.replaceFileBtn')}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type='button'
                className='zcxzq-upload-dropzone'
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const dropped = e.dataTransfer.files?.[0]
                  if (dropped) chooseFile(dropped)
                }}
              >
                <span className='zcxzq-upload-icon' aria-hidden='true'>
                  <Upload size={18} />
                </span>
                <span className='zcxzq-upload-tips'>
                  <span className='zcxzq-upload-tip-main'>
                    {t('workspace.assets.chooseFileHint')}
                  </span>
                  <span className='zcxzq-upload-tip-sub'>
                    {t(assetKindLabelKey(kind))} ≤{' '}
                    {formatAssetBytes(UPLOAD_LIMITS[kind], locale)}
                  </span>
                </span>
              </button>
            )}
            <input
              ref={fileRef}
              type='file'
              className='zcxzq-upload-input'
              accept={UPLOAD_ACCEPT[kind]}
              onChange={(event) => {
                const picked = event.target.files?.[0]
                if (picked) chooseFile(picked)
                event.target.value = ''
              }}
            />
          </div>

          {kind === 'image' ? (
            <>
              <label className='zcxzq-sub-label'>
                {t('workspace.assets.semanticTagLabel')}
              </label>
              <div className='zcxzq-upload-chip-row'>
                {(['', 'character', 'scene', 'prop'] as const).map((tag) => (
                  <button
                    key={tag || 'none'}
                    type='button'
                    aria-pressed={role === tag}
                    className={
                      role === tag
                        ? 'zcxzq-upload-chip active'
                        : 'zcxzq-upload-chip'
                    }
                    disabled={props.uploading}
                    onClick={() => setRole(tag)}
                  >
                    {t(semanticTagLabelKey(tag))}
                  </button>
                ))}
              </div>
            </>
          ) : null}

          <label className='zcxzq-sub-label' htmlFor='ws-zcxzq-upload-name'>
            {t('workspace.assets.nameLabel')} (
            {formatNumber(name.length, locale)}/
            {formatNumber(ASSET_MAX_NAME_LENGTH, locale)})
          </label>
          <input
            id='ws-zcxzq-upload-name'
            type='text'
            className='zcxzq-sub-input'
            maxLength={ASSET_MAX_NAME_LENGTH}
            value={name}
            placeholder={t('workspace.assets.namePlaceholder')}
            onChange={(event) => setName(event.target.value)}
          />

          <label className='zcxzq-sub-label' htmlFor='ws-zcxzq-upload-desc'>
            {t('workspace.assets.descLabel')} (
            {formatNumber(description.length, locale)}/
            {formatNumber(ASSET_MAX_DESCRIPTION_LENGTH, locale)})
          </label>
          <textarea
            id='ws-zcxzq-upload-desc'
            className='zcxzq-sub-textarea zcxzq-upload-desc'
            maxLength={ASSET_MAX_DESCRIPTION_LENGTH}
            value={description}
            placeholder={t('workspace.assets.descPlaceholder')}
            onChange={(event) => setDescription(event.target.value)}
          />

          {props.uploadProgress !== null ? (
            <div className='ws-zcxzq-progress'>
              <div className='ws-zcxzq-progress-head'>
                <span>{t('workspace.assets.uploading')}</span>
                <span>{formatNumber(props.uploadProgress, locale)}%</span>
              </div>
              <div className='ws-zcxzq-progress-track'>
                <div
                  className='ws-zcxzq-progress-fill'
                  style={{ width: `${props.uploadProgress}%` }}
                />
              </div>
            </div>
          ) : null}

          {error ? (
            <p className='form-error' role='alert'>
              {error}
            </p>
          ) : null}
        </div>

        <div className='zcxzq-sub-footer'>
          <button
            type='button'
            className='zcxzq-btn-secondary'
            onClick={props.onClose}
          >
            {t('workspace.common.cancel')}
          </button>
          <button
            type='button'
            className='zcxzq-btn-primary'
            disabled={!file || props.uploading}
            onClick={handleSave}
          >
            {props.uploading
              ? t('workspace.assets.uploading')
              : t('workspace.assets.uploadSaveBtn')}
          </button>
        </div>
      </div>
    </div>
  )
}

export interface AssetTextSubModalProps {
  open: boolean
  title: string
  initialName?: string
  initialDesc?: string
  initialContent?: string
  showDescription?: boolean
  submitLabel: string
  submitting: boolean
  onClose: () => void
  onSubmit: (payload: {
    name: string
    description: string
    text_content: string
  }) => void
}

export function AssetTextSubModal(props: AssetTextSubModalProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [name, setName] = useState(props.initialName ?? '')
  const [desc, setDesc] = useState(props.initialDesc ?? '')
  const [content, setContent] = useState(props.initialContent ?? '')

  useEffect(() => {
    if (!props.open) return
    setName(props.initialName ?? '')
    setDesc(props.initialDesc ?? '')
    setContent(props.initialContent ?? '')
  }, [props.open, props.initialName, props.initialDesc, props.initialContent])

  if (!props.open) return null

  return (
    <div className='zcxzq-sub-mask' onClick={props.onClose}>
      <div
        className='zcxzq-sub-modal'
        role='dialog'
        aria-modal='true'
        aria-label={props.title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className='zcxzq-sub-header'>
          <h4>{props.title}</h4>
          <button
            type='button'
            className='zcxzq-close'
            aria-label={t('workspace.common.close')}
            onClick={props.onClose}
          >
            <X size={16} aria-hidden='true' />
          </button>
        </div>

        <div className='zcxzq-sub-body'>
          <label className='zcxzq-sub-label' htmlFor='ws-zcxzq-text-name'>
            {t('workspace.assets.nameLabel')} (
            {formatNumber(name.length, locale)}/
            {formatNumber(ASSET_MAX_NAME_LENGTH, locale)})
          </label>
          <input
            id='ws-zcxzq-text-name'
            type='text'
            className='zcxzq-sub-input'
            maxLength={ASSET_MAX_NAME_LENGTH}
            value={name}
            placeholder={t('workspace.assets.namePlaceholder')}
            onChange={(event) => setName(event.target.value)}
          />

          {props.showDescription ? (
            <>
              <label className='zcxzq-sub-label' htmlFor='ws-zcxzq-text-desc'>
                {t('workspace.assets.descLabel')} (
                {formatNumber(desc.length, locale)}/
                {formatNumber(ASSET_MAX_DESCRIPTION_LENGTH, locale)})
              </label>
              <input
                id='ws-zcxzq-text-desc'
                type='text'
                className='zcxzq-sub-input'
                maxLength={ASSET_MAX_DESCRIPTION_LENGTH}
                value={desc}
                placeholder={t('workspace.assets.descPlaceholder')}
                onChange={(event) => setDesc(event.target.value)}
              />
            </>
          ) : null}

          <label className='zcxzq-sub-label' htmlFor='ws-zcxzq-text-content'>
            {t('workspace.assets.textContentLabel')}
          </label>
          <textarea
            id='ws-zcxzq-text-content'
            className='zcxzq-sub-textarea'
            maxLength={ASSET_MAX_TEXT_CONTENT_LENGTH}
            value={content}
            placeholder={t('workspace.assets.textContentPlaceholder')}
            onChange={(event) => setContent(event.target.value)}
          />
          <div className='zcxzq-sub-counter'>
            {formatNumber(content.length, locale)} /{' '}
            {formatNumber(ASSET_MAX_TEXT_CONTENT_LENGTH, locale)} ·{' '}
            {t('workspace.assets.permanentBadge')}
          </div>
        </div>

        <div className='zcxzq-sub-footer'>
          <button
            type='button'
            className='zcxzq-btn-secondary'
            onClick={props.onClose}
          >
            {t('workspace.common.cancel')}
          </button>
          <button
            type='button'
            className='zcxzq-btn-primary'
            disabled={props.submitting || !name.trim() || !content.trim()}
            onClick={() =>
              props.onSubmit({
                name: name.trim(),
                description: desc.trim(),
                text_content: content.trim(),
              })
            }
          >
            {props.submitLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
