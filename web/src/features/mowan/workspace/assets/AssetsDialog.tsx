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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  Download,
  Eye,
  FileText,
  Film,
  Image as ImageIcon,
  Lock,
  Pencil,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react'
import { useEffect, useState, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { hasMediaToolsHandler, openMediaTools } from '../chat/extensions'
import { PrototypeDialog as Dialog } from '../components/shared'
import {
  createWorkspaceTextAsset,
  deleteWorkspaceAsset,
  formatAssetBytes,
  inferAssetKindFromFile,
  listWorkspaceAssets,
  semanticTagLabelKey,
  updateWorkspaceAsset,
  uploadWorkspaceAsset,
} from './api'
import {
  AssetCardVisual,
  AssetRetentionBanner,
  AssetTextSubModal,
  AssetUploadSubModal,
  type UploadableAssetKind,
} from './asset-picker-ui'
import {
  ASSET_MAX_DESCRIPTION_LENGTH,
  ASSET_MAX_NAME_LENGTH,
  ASSET_MAX_TEXT_CONTENT_LENGTH,
  type AssetKindFilter,
  type AssetSemanticTag,
  type AssetSemanticTagFilter,
  type WorkspaceAssetItem,
} from './types'

export interface AssetsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelectAsset?: (asset: WorkspaceAssetItem) => void
}

const ASSET_TABS: ReadonlyArray<{ id: AssetKindFilter; labelKey: string }> = [
  { id: 'all', labelKey: 'workspace.assets.tabAll' },
  { id: 'image', labelKey: 'workspace.assets.tabImage' },
  { id: 'video', labelKey: 'workspace.assets.tabVideo' },
  { id: 'audio', labelKey: 'workspace.assets.tabAudio' },
  { id: 'document', labelKey: 'workspace.assets.tabDocument' },
  { id: 'text', labelKey: 'workspace.assets.tabText' },
]

const SEMANTIC_FILTERS: ReadonlyArray<{
  id: AssetSemanticTagFilter
  labelKey: string
}> = [
  { id: 'all', labelKey: 'workspace.assets.tagAll' },
  { id: 'character', labelKey: 'workspace.assets.tagCharacter' },
  { id: 'scene', labelKey: 'workspace.assets.tagScene' },
  { id: 'prop', labelKey: 'workspace.assets.tagProp' },
]

const ALL_UPLOAD_KINDS: UploadableAssetKind[] = [
  'image',
  'video',
  'audio',
  'document',
]

export function AssetsDialog(props: AssetsDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const [kindTab, setKindTab] = useState<AssetKindFilter>('all')
  const [semanticFilter, setSemanticFilter] =
    useState<AssetSemanticTagFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [selectedMap, setSelectedMap] = useState<
    Map<string, WorkspaceAssetItem>
  >(() => new Map())

  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadInitialKind, setUploadInitialKind] =
    useState<UploadableAssetKind>('image')
  const [uploadInitialFile, setUploadInitialFile] = useState<File | null>(null)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const [textModalOpen, setTextModalOpen] = useState(false)
  const [editingAsset, setEditingAsset] = useState<WorkspaceAssetItem | null>(
    null
  )
  const [editName, setEditName] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editTag, setEditTag] = useState<AssetSemanticTag>('')
  const [editTextContent, setEditTextContent] = useState('')

  const [previewAsset, setPreviewAsset] = useState<WorkspaceAssetItem | null>(
    null
  )
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceAssetItem | null>(
    null
  )

  useEffect(() => {
    if (!props.open) return
    setSelectedIds([])
    setSelectedMap(new Map())
    setUploadOpen(false)
    setUploadInitialFile(null)
    setTextModalOpen(false)
    setEditingAsset(null)
  }, [props.open])

  const assetsQuery = useQuery({
    queryKey: [
      'workspace',
      'assets',
      kindTab,
      kindTab === 'all' || kindTab === 'image' ? semanticFilter : 'all',
      searchQuery.trim(),
    ],
    queryFn: ({ signal }) =>
      listWorkspaceAssets(
        {
          kind: kindTab,
          semantic_tag:
            kindTab === 'all' || kindTab === 'image' ? semanticFilter : 'all',
          q: searchQuery.trim() || undefined,
        },
        signal
      ),
    enabled: props.open,
  })

  const invalidateAssets = () => {
    void queryClient.invalidateQueries({ queryKey: ['workspace', 'assets'] })
  }

  const uploadMutation = useMutation({
    mutationFn: (payload: {
      file: File
      name: string
      description: string
      semantic_tag: AssetSemanticTag
    }) =>
      uploadWorkspaceAsset(payload.file, {
        name: payload.name,
        description: payload.description,
        semantic_tag: payload.semantic_tag,
        onProgress: setUploadProgress,
      }),
    onSuccess: (created) => {
      setUploadProgress(null)
      setUploadOpen(false)
      setUploadInitialFile(null)
      invalidateAssets()
      if (props.onSelectAsset) {
        setSelectedMap((prev) => {
          const next = new Map(prev)
          next.set(created.id, created)
          return next
        })
        setSelectedIds((prev) =>
          prev.includes(created.id) ? prev : [...prev, created.id]
        )
      }
      toast.success(t('workspace.assets.uploadSuccess'))
    },
    onError: (err) => {
      setUploadProgress(null)
      handleServerError(err)
    },
  })

  const createTextMutation = useMutation({
    mutationFn: (payload: {
      name: string
      description: string
      text_content: string
    }) => createWorkspaceTextAsset(payload),
    onSuccess: () => {
      setTextModalOpen(false)
      invalidateAssets()
      toast.success(t('workspace.assets.textCreated'))
    },
    onError: (err) => handleServerError(err),
  })

  const updateMutation = useMutation({
    mutationFn: (payload: {
      id: string
      patch: Parameters<typeof updateWorkspaceAsset>[1]
    }) => updateWorkspaceAsset(payload.id, payload.patch),
    onSuccess: () => {
      setEditingAsset(null)
      invalidateAssets()
      toast.success(t('workspace.assets.updatedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteWorkspaceAsset(id),
    onSuccess: (_data, deletedId) => {
      setDeleteTarget(null)
      setSelectedIds((prev) => prev.filter((id) => id !== deletedId))
      invalidateAssets()
      toast.success(t('workspace.assets.deletedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const openUploadModal = (file?: File) => {
    if (file) {
      const inferred = inferAssetKindFromFile(file)
      const nextKind: UploadableAssetKind =
        inferred === 'text' ? 'document' : inferred
      setUploadInitialKind(nextKind)
      setUploadInitialFile(file)
    } else {
      const nextKind: UploadableAssetKind =
        kindTab === 'video' || kindTab === 'audio' || kindTab === 'document'
          ? kindTab
          : 'image'
      setUploadInitialKind(nextKind)
      setUploadInitialFile(null)
    }
    setUploadOpen(true)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped) openUploadModal(dropped)
  }

  const startEdit = (asset: WorkspaceAssetItem) => {
    setEditingAsset(asset)
    setEditName(asset.name)
    setEditDesc(asset.description)
    setEditTag(asset.semantic_tag)
    setEditTextContent(asset.text_content ?? '')
  }

  const toggleSelect = (asset: WorkspaceAssetItem) => {
    if (!props.onSelectAsset) {
      setPreviewAsset(asset)
      return
    }
    setSelectedIds((prev) => {
      if (prev.includes(asset.id)) {
        setSelectedMap((m) => {
          const next = new Map(m)
          next.delete(asset.id)
          return next
        })
        return prev.filter((id) => id !== asset.id)
      }
      setSelectedMap((m) => {
        const next = new Map(m)
        next.set(asset.id, asset)
        return next
      })
      return [...prev, asset.id]
    })
  }

  const handleConfirmSelected = () => {
    if (!props.onSelectAsset) return
    const byId = new Map(items.map((item) => [item.id, item]))
    for (const id of selectedIds) {
      const target = selectedMap.get(id) ?? byId.get(id)
      if (target) props.onSelectAsset(target)
    }
    props.onOpenChange(false)
  }

  const hasSubModal =
    uploadOpen || textModalOpen || editingAsset !== null || previewAsset !== null

  const handleDialogOpenChange = (next: boolean) => {
    if (!next && hasSubModal) {
      setUploadOpen(false)
      setTextModalOpen(false)
      setEditingAsset(null)
      setPreviewAsset(null)
      return
    }
    props.onOpenChange(next)
  }

  const items = assetsQuery.data?.items ?? []
  const mediaToolsReady = hasMediaToolsHandler()
  const isPickerMode = Boolean(props.onSelectAsset)

  let uploadButtonLabel = t('workspace.assets.uploadFileAction')
  if (kindTab === 'image') {
    uploadButtonLabel = t('workspace.assets.uploadImageAction')
  } else if (kindTab === 'video') {
    uploadButtonLabel = t('workspace.assets.uploadVideoAction')
  } else if (kindTab === 'audio') {
    uploadButtonLabel = t('workspace.assets.uploadAudioAction')
  } else if (kindTab === 'document') {
    uploadButtonLabel = t('workspace.assets.uploadDocAction')
  }

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={handleDialogOpenChange}
        initialFocus={false}
        title={
          isPickerMode
            ? t('workspace.assets.referencePickerTitle')
            : t('workspace.assets.dialogTitle')
        }
        contentClassName='zcxzq-modal'
        headerClassName='zcxzq-header'
        titleClassName='zcxzq-title'
        closeClassName='zcxzq-close'
        bodyClassName='zcxzq-dialog-inner'
        footerClassName='zcxzq-footer'
        footer={
          isPickerMode ? (
            <>
              <span className='zcxzq-selected-count'>
                {t('workspace.assets.selectedCount', {
                  count: formatNumber(selectedIds.length, locale),
                })}
              </span>
              <div className='zcxzq-footer-btns'>
                <button
                  type='button'
                  className='zcxzq-btn-secondary'
                  onClick={() => props.onOpenChange(false)}
                >
                  {t('workspace.common.cancel')}
                </button>
                <button
                  type='button'
                  className='zcxzq-btn-primary'
                  disabled={selectedIds.length === 0}
                  onClick={handleConfirmSelected}
                >
                  {selectedIds.length > 0
                    ? t('workspace.assets.confirmSelectionBtn', {
                        count: formatNumber(selectedIds.length, locale),
                      })
                    : t('workspace.assets.confirmSelectionEmptyBtn')}
                </button>
              </div>
            </>
          ) : (
            <>
              <span className='zcxzq-selected-count'>
                {t('workspace.assets.totalCount', {
                  count: formatNumber(items.length, locale),
                })}
              </span>
              <div className='zcxzq-footer-btns'>
                <button
                  type='button'
                  className='zcxzq-btn-secondary'
                  onClick={() => props.onOpenChange(false)}
                >
                  {t('workspace.common.close')}
                </button>
              </div>
            </>
          )
        }
      >
        <div className='zcxzq-shell'>
          <div className='zcxzq-toolbar'>
            <div className='zcxzq-toolbar-row'>
              <input
                type='text'
                className='zcxzq-search'
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('workspace.assets.searchPlaceholder')}
                aria-label={t('workspace.assets.searchPlaceholder')}
              />
              {kindTab === 'text' ? (
                <button
                  type='button'
                  className='zcxzq-create-btn'
                  onClick={() => setTextModalOpen(true)}
                >
                  {t('workspace.assets.newTextAction')}
                </button>
              ) : (
                <>
                  <button
                    type='button'
                    className='zcxzq-create-btn'
                    onClick={() => setTextModalOpen(true)}
                  >
                    {t('workspace.assets.newTextAction')}
                  </button>
                  <button
                    type='button'
                    className='zcxzq-create-btn'
                    disabled={uploadMutation.isPending}
                    onClick={() => openUploadModal()}
                  >
                    {uploadButtonLabel}
                  </button>
                </>
              )}
            </div>

            <div className='zcxzq-type-tabs'>
              {ASSET_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type='button'
                  className={
                    kindTab === tab.id
                      ? 'zcxzq-type-tab active'
                      : 'zcxzq-type-tab'
                  }
                  data-active={kindTab === tab.id}
                  onClick={() => {
                    setKindTab(tab.id)
                    if (tab.id !== 'all' && tab.id !== 'image') {
                      setSemanticFilter('all')
                    }
                  }}
                >
                  {t(tab.labelKey)}
                </button>
              ))}

              {kindTab === 'all' || kindTab === 'image' ? (
                <>
                  <span className='ws-zcxzq-tab-divider' aria-hidden='true' />
                  <div
                    className='ws-zcxzq-semantic-group'
                    role='group'
                    aria-label={t('workspace.assets.semanticFilterAria')}
                  >
                    {SEMANTIC_FILTERS.map((tag) => (
                      <button
                        key={tag.id}
                        type='button'
                        aria-pressed={semanticFilter === tag.id}
                        className={
                          semanticFilter === tag.id
                            ? 'zcxzq-type-tab ws-zcxzq-sub-tab active'
                            : 'zcxzq-type-tab ws-zcxzq-sub-tab'
                        }
                        onClick={() => setSemanticFilter(tag.id)}
                      >
                        {t(tag.labelKey)}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
            </div>

            <AssetRetentionBanner />
          </div>

          <div
            className={
              isDragging ? 'zcxzq-body ws-zcxzq-drop-active' : 'zcxzq-body'
            }
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            {items.length === 0 ? (
              <div className='zcxzq-empty'>
                <div className='zcxzq-empty-icon' aria-hidden='true'>
                  📦
                </div>
                <div className='zcxzq-empty-title'>
                  {t('workspace.assets.emptyPrototypeTitle')}
                </div>
              </div>
            ) : (
              <div className='zcxzq-grid'>
                {items.map((asset) => {
                  const selected =
                    isPickerMode && selectedIds.includes(asset.id)
                  return (
                    <div
                      key={asset.id}
                      data-testid={`asset-card-${asset.id}`}
                      role='button'
                      tabIndex={0}
                      aria-pressed={isPickerMode ? selected : undefined}
                      className={selected ? 'zcxzq-card selected' : 'zcxzq-card'}
                      onClick={() => toggleSelect(asset)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          toggleSelect(asset)
                        }
                      }}
                    >
                      <div className='zcxzq-card-media'>
                        <AssetCardVisual asset={asset} />

                        {isPickerMode ? (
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
                        {!isPickerMode && asset.locked ? (
                          <span
                            className='ws-zcxzq-lock-indicator'
                            title={t('workspace.assets.unlockBtn')}
                          >
                            <Lock size={10} aria-hidden='true' />
                          </span>
                        ) : null}

                        <div
                          className='zcxzq-card-actions'
                          onClick={(event) => event.stopPropagation()}
                        >
                          <button
                            type='button'
                            className='zcxzq-edit-btn'
                            aria-label={t('workspace.assets.previewBtn')}
                            title={t('workspace.assets.previewBtn')}
                            onClick={() => setPreviewAsset(asset)}
                          >
                            <Eye size={10} aria-hidden='true' />
                          </button>
                          <button
                            type='button'
                            className='zcxzq-edit-btn'
                            aria-label={t('workspace.assets.editBtn')}
                            title={t('workspace.assets.editBtn')}
                            onClick={() => startEdit(asset)}
                          >
                            <Pencil size={10} aria-hidden='true' />
                          </button>
                          {!asset.permanent ? (
                            <button
                              type='button'
                              className='zcxzq-edit-btn'
                              aria-label={
                                asset.locked
                                  ? t('workspace.assets.unlockBtn')
                                  : t('workspace.assets.lockBtn')
                              }
                              title={
                                asset.locked
                                  ? t('workspace.assets.unlockBtn')
                                  : t('workspace.assets.lockBtn')
                              }
                              onClick={() =>
                                updateMutation.mutate({
                                  id: asset.id,
                                  patch: { locked: !asset.locked },
                                })
                              }
                            >
                              {asset.locked ? (
                                <Lock size={10} aria-hidden='true' />
                              ) : (
                                <Unlock size={10} aria-hidden='true' />
                              )}
                            </button>
                          ) : null}
                          {asset.url ? (
                            <a
                              href={`${asset.url}?download=1`}
                              download={asset.name}
                              className='zcxzq-edit-btn'
                              aria-label={t('workspace.assets.downloadBtn')}
                              title={t('workspace.assets.downloadBtn')}
                            >
                              <Download size={10} aria-hidden='true' />
                            </a>
                          ) : null}
                          {mediaToolsReady &&
                          (asset.kind === 'image' ||
                            asset.kind === 'audio' ||
                            asset.kind === 'video') ? (
                            <button
                              type='button'
                              className='zcxzq-edit-btn'
                              aria-label={t('workspace.assets.openMediaTools')}
                              title={t('workspace.assets.openMediaTools')}
                              onClick={() =>
                                openMediaTools({
                                  assetId: asset.id,
                                  kind: asset.kind,
                                  url: asset.url,
                                  name: asset.name,
                                })
                              }
                            >
                              <Film size={10} aria-hidden='true' />
                            </button>
                          ) : null}
                          <button
                            type='button'
                            className='zcxzq-delete-btn'
                            aria-label={t('workspace.assets.deleteBtn')}
                            title={t('workspace.assets.deleteBtn')}
                            onClick={() => setDeleteTarget(asset)}
                          >
                            <Trash2 size={10} aria-hidden='true' />
                          </button>
                          {props.onSelectAsset ? (
                            <button
                              type='button'
                              className='ws-zcxzq-action-use'
                              onClick={() => {
                                props.onSelectAsset?.(asset)
                                props.onOpenChange(false)
                              }}
                            >
                              {t('workspace.assets.useAssetBtn')}
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <div className='zcxzq-meta'>
                        <div className='zcxzq-name' title={asset.name}>
                          {asset.name}
                        </div>
                        <div className='zcxzq-voice'>
                          <span>
                            {formatAssetBytes(asset.size_bytes, locale)}
                          </span>
                          {' · '}
                          <span
                            className={
                              asset.permanent
                                ? 'ws-zcxzq-ret-perm'
                                : 'ws-zcxzq-ret-temp'
                            }
                          >
                            {asset.permanent
                              ? t('workspace.assets.permanentBadge')
                              : t('workspace.assets.retention30dBadge')}
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Inline Upload Sub-Modal */}
        <AssetUploadSubModal
          open={uploadOpen}
          allowedKinds={ALL_UPLOAD_KINDS}
          initialKind={uploadInitialKind}
          initialRole={semanticFilter !== 'all' ? semanticFilter : ''}
          initialFile={uploadInitialFile}
          uploading={uploadMutation.isPending}
          uploadProgress={uploadProgress}
          onClose={() => {
            setUploadOpen(false)
            setUploadInitialFile(null)
          }}
          onSubmit={(payload) => uploadMutation.mutate(payload)}
        />

        {/* Inline New Text Asset Sub-Modal */}
        <AssetTextSubModal
          open={textModalOpen}
          title={t('workspace.assets.createTextTitle')}
          showDescription
          submitLabel={t('workspace.common.save')}
          submitting={createTextMutation.isPending}
          onClose={() => setTextModalOpen(false)}
          onSubmit={(payload) => createTextMutation.mutate(payload)}
        />

        {/* Inline Edit Asset Sub-Modal */}
        {editingAsset ? (
          <div
            className='zcxzq-sub-mask'
            onClick={() => setEditingAsset(null)}
          >
            <div
              className='zcxzq-sub-modal'
              role='dialog'
              aria-modal='true'
              aria-label={t('workspace.assets.editTitle')}
              onClick={(event) => event.stopPropagation()}
            >
              <div className='zcxzq-sub-header'>
                <h4>{t('workspace.assets.editTitle')}</h4>
                <button
                  type='button'
                  className='zcxzq-close'
                  aria-label={t('workspace.common.close')}
                  onClick={() => setEditingAsset(null)}
                >
                  <X size={16} aria-hidden='true' />
                </button>
              </div>
              <div className='zcxzq-sub-body'>
                <label className='zcxzq-sub-label' htmlFor='ws-edit-asset-name'>
                  {t('workspace.assets.nameLabel')} ({editName.length}/
                  {ASSET_MAX_NAME_LENGTH})
                </label>
                <input
                  id='ws-edit-asset-name'
                  type='text'
                  className='zcxzq-sub-input'
                  value={editName}
                  maxLength={ASSET_MAX_NAME_LENGTH}
                  onChange={(e) => setEditName(e.target.value)}
                />

                <label className='zcxzq-sub-label' htmlFor='ws-edit-asset-desc'>
                  {t('workspace.assets.descLabel')} ({editDesc.length}/
                  {ASSET_MAX_DESCRIPTION_LENGTH})
                </label>
                <input
                  id='ws-edit-asset-desc'
                  type='text'
                  className='zcxzq-sub-input'
                  value={editDesc}
                  maxLength={ASSET_MAX_DESCRIPTION_LENGTH}
                  onChange={(e) => setEditDesc(e.target.value)}
                />

                {editingAsset.kind === 'image' ? (
                  <>
                    <label className='zcxzq-sub-label'>
                      {t('workspace.assets.semanticTagLabel')}
                    </label>
                    <div className='zcxzq-upload-chip-row'>
                      {(['', 'character', 'scene', 'prop'] as const).map(
                        (tag) => (
                          <button
                            key={tag || 'none'}
                            type='button'
                            aria-pressed={editTag === tag}
                            onClick={() => setEditTag(tag)}
                            className={
                              editTag === tag
                                ? 'zcxzq-upload-chip active'
                                : 'zcxzq-upload-chip'
                            }
                          >
                            {t(semanticTagLabelKey(tag))}
                          </button>
                        )
                      )}
                    </div>
                  </>
                ) : null}

                {editingAsset.kind === 'text' ? (
                  <>
                    <label
                      className='zcxzq-sub-label'
                      htmlFor='ws-edit-asset-text'
                    >
                      {t('workspace.assets.textContentLabel')} (
                      {editTextContent.length}/{ASSET_MAX_TEXT_CONTENT_LENGTH})
                    </label>
                    <textarea
                      id='ws-edit-asset-text'
                      className='zcxzq-sub-textarea'
                      value={editTextContent}
                      maxLength={ASSET_MAX_TEXT_CONTENT_LENGTH}
                      onChange={(e) => setEditTextContent(e.target.value)}
                    />
                  </>
                ) : null}
              </div>
              <div className='zcxzq-sub-footer'>
                <button
                  type='button'
                  className='zcxzq-btn-secondary'
                  onClick={() => setEditingAsset(null)}
                >
                  {t('workspace.common.cancel')}
                </button>
                <button
                  type='button'
                  className='zcxzq-btn-primary'
                  disabled={updateMutation.isPending || !editName.trim()}
                  onClick={() =>
                    updateMutation.mutate({
                      id: editingAsset.id,
                      patch: {
                        name: editName.trim(),
                        description: editDesc.trim(),
                        semantic_tag:
                          editingAsset.kind === 'image' ? editTag : undefined,
                        text_content:
                          editingAsset.kind === 'text'
                            ? editTextContent.trim()
                            : undefined,
                      },
                    })
                  }
                >
                  {t('workspace.common.save')}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {/* Inline Preview Sub-Modal */}
        {previewAsset ? (
          <div
            className='zcxzq-sub-mask'
            onClick={() => setPreviewAsset(null)}
          >
            <div
              className='zcxzq-sub-modal ws-zcxzq-preview-modal'
              role='dialog'
              aria-modal='true'
              aria-label={previewAsset.name}
              onClick={(event) => event.stopPropagation()}
            >
              <div className='zcxzq-sub-header'>
                <h4 className='truncate pr-2'>{previewAsset.name}</h4>
                <button
                  type='button'
                  className='zcxzq-close'
                  aria-label={t('workspace.common.close')}
                  onClick={() => setPreviewAsset(null)}
                >
                  <X size={16} aria-hidden='true' />
                </button>
              </div>
              <div className='zcxzq-sub-body'>
                {previewAsset.kind === 'image' && previewAsset.url ? (
                  <img
                    src={previewAsset.url}
                    alt={previewAsset.name}
                    className='max-h-[24rem] w-full rounded-md bg-black/30 object-contain'
                  />
                ) : null}
                {previewAsset.kind === 'audio' && previewAsset.url ? (
                  <audio
                    controls
                    src={previewAsset.url}
                    className='w-full'
                    preload='metadata'
                  />
                ) : null}
                {previewAsset.kind === 'video' && previewAsset.url ? (
                  <video
                    controls
                    src={previewAsset.url}
                    className='max-h-[24rem] w-full rounded-md bg-black'
                    preload='metadata'
                  />
                ) : null}
                {previewAsset.kind === 'text' ? (
                  <div className='space-y-2'>
                    <div className='flex justify-end'>
                      <CopyButton
                        value={previewAsset.text_content ?? ''}
                        size='sm'
                        variant='outline'
                      >
                        <span className='ml-1 text-xs'>
                          {t('workspace.common.copy')}
                        </span>
                      </CopyButton>
                    </div>
                    <pre className='zcxzq-sub-textarea max-h-[20rem] whitespace-pre-wrap'>
                      {previewAsset.text_content}
                    </pre>
                  </div>
                ) : null}
                {previewAsset.kind === 'document' ? (
                  <div className='zcxzq-upload-preview'>
                    <div className='zcxzq-upload-meta'>
                      <FileText
                        size={18}
                        className='shrink-0 text-sky-400'
                        aria-hidden='true'
                      />
                      <span className='zcxzq-upload-fname'>
                        {previewAsset.name} ·{' '}
                        {formatAssetBytes(previewAsset.size_bytes, locale)}
                      </span>
                      <a
                        href={`${previewAsset.url}?download=1`}
                        download={previewAsset.name}
                        className='zcxzq-btn-primary inline-flex items-center gap-1'
                      >
                        <Download size={12} aria-hidden='true' />
                        <span>{t('workspace.assets.downloadBtn')}</span>
                      </a>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        destructive
        title={t('workspace.assets.deleteConfirmTitle')}
        desc={t('workspace.assets.deleteConfirmDesc', {
          name: deleteTarget?.name ?? '',
        })}
        isLoading={deleteMutation.isPending}
        handleConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
        }}
      />
    </>
  )
}

export { ImageIcon, Sparkles }
