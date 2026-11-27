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
  Clock,
  Download,
  Eye,
  FileAudio,
  FileText,
  FileVideo,
  Film,
  Image as ImageIcon,
  Infinity as InfinityIcon,
  Lock,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { EmptyState } from '@/components/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { hasMediaToolsHandler, openMediaTools } from '../chat/extensions'
import { PrototypeDialog as Dialog } from '../components/shared'
import {
  createWorkspaceTextAsset,
  deleteWorkspaceAsset,
  formatAssetBytes,
  listWorkspaceAssets,
  updateWorkspaceAsset,
  uploadWorkspaceAsset,
} from './api'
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

function semanticTagLabelKey(tag: AssetSemanticTag): string {
  switch (tag) {
    case 'character':
      return 'workspace.assets.tagCharacter'
    case 'scene':
      return 'workspace.assets.tagScene'
    case 'prop':
      return 'workspace.assets.tagProp'
    default:
      return 'workspace.assets.tagNone'
  }
}

function renderAssetThumb(asset: WorkspaceAssetItem) {
  if (asset.kind === 'image' && asset.url) {
    return (
      <img
        src={asset.url}
        alt={asset.name}
        className='size-full object-cover'
        loading='lazy'
      />
    )
  }
  if (asset.kind === 'video') {
    return (
      <FileVideo className='text-muted-foreground size-8' aria-hidden='true' />
    )
  }
  if (asset.kind === 'audio') {
    return (
      <FileAudio className='text-muted-foreground size-8' aria-hidden='true' />
    )
  }
  if (asset.kind === 'text') {
    return (
      <p className='text-muted-foreground line-clamp-4 p-2.5 text-[11px] leading-relaxed'>
        {asset.text_content}
      </p>
    )
  }
  return (
    <FileText className='text-muted-foreground size-8' aria-hidden='true' />
  )
}

export function AssetsDialog(props: AssetsDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [kindTab, setKindTab] = useState<AssetKindFilter>('all')
  const [semanticFilter, setSemanticFilter] =
    useState<AssetSemanticTagFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [uploadTag, setUploadTag] = useState<AssetSemanticTag>('')
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const [textModalOpen, setTextModalOpen] = useState(false)
  const [textName, setTextName] = useState('')
  const [textDesc, setTextDesc] = useState('')
  const [textContent, setTextContent] = useState('')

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
    mutationFn: (file: File) =>
      uploadWorkspaceAsset(file, {
        semantic_tag: uploadTag,
        onProgress: setUploadProgress,
      }),
    onSuccess: () => {
      setUploadProgress(null)
      invalidateAssets()
      toast.success(t('workspace.assets.uploadSuccess'))
    },
    onError: (err) => {
      setUploadProgress(null)
      handleServerError(err)
    },
  })

  const createTextMutation = useMutation({
    mutationFn: () =>
      createWorkspaceTextAsset({
        name: textName.trim(),
        description: textDesc.trim(),
        text_content: textContent.trim(),
      }),
    onSuccess: () => {
      setTextModalOpen(false)
      setTextName('')
      setTextDesc('')
      setTextContent('')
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
    onSuccess: () => {
      setDeleteTarget(null)
      invalidateAssets()
      toast.success(t('workspace.assets.deletedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    const first = files[0]
    if (!first) return
    uploadMutation.mutate(first)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    handleFiles(event.dataTransfer.files)
  }

  const startEdit = (asset: WorkspaceAssetItem) => {
    setEditingAsset(asset)
    setEditName(asset.name)
    setEditDesc(asset.description)
    setEditTag(asset.semantic_tag)
    setEditTextContent(asset.text_content ?? '')
  }

  const items = assetsQuery.data?.items ?? []
  const mediaToolsReady = hasMediaToolsHandler()

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title={t('workspace.assets.dialogTitle')}
        description={t('workspace.assets.dialogDesc')}
        contentClassName='sm:max-w-4xl'
      >
        <div className='space-y-4'>
          {/* Top toolbar: Tabs + Search + Actions */}
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <Tabs
              value={kindTab}
              onValueChange={(val) => {
                setKindTab(val as AssetKindFilter)
                if (val !== 'all' && val !== 'image') {
                  setSemanticFilter('all')
                }
              }}
            >
              <TabsList>
                {ASSET_TABS.map((tab) => (
                  <TabsTrigger key={tab.id} value={tab.id} className='text-xs'>
                    {t(tab.labelKey)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            <div className='flex flex-wrap items-center gap-2'>
              <div className='relative w-48'>
                <Search
                  className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
                  aria-hidden='true'
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('workspace.assets.searchPlaceholder')}
                  aria-label={t('workspace.assets.searchPlaceholder')}
                  className='h-8 pl-8 text-xs'
                />
              </div>

              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() => setTextModalOpen(true)}
                className='h-8 gap-1 text-xs'
              >
                <Plus className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.assets.newTextBtn')}</span>
              </Button>

              <Button
                type='button'
                size='sm'
                disabled={uploadMutation.isPending}
                onClick={() => fileInputRef.current?.click()}
                className='h-8 gap-1 text-xs'
              >
                <Upload className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.assets.uploadBtn')}</span>
              </Button>
              <input
                ref={fileInputRef}
                type='file'
                className='hidden'
                onChange={(e) => {
                  handleFiles(e.target.files)
                  e.target.value = ''
                }}
              />
            </div>
          </div>

          {/* Image semantic tag filters + Upload tag selector */}
          {kindTab === 'all' || kindTab === 'image' ? (
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div
                className='flex flex-wrap items-center gap-1.5'
                role='group'
                aria-label={t('workspace.assets.semanticFilterAria')}
              >
                {SEMANTIC_FILTERS.map((tag) => (
                  <button
                    key={tag.id}
                    type='button'
                    aria-pressed={semanticFilter === tag.id}
                    onClick={() => setSemanticFilter(tag.id)}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-xs transition-colors',
                      semanticFilter === tag.id
                        ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                        : 'border-border text-muted-foreground hover:bg-accent'
                    )}
                  >
                    {t(tag.labelKey)}
                  </button>
                ))}
              </div>

              <div className='text-muted-foreground flex items-center gap-1.5 text-xs'>
                <span>{t('workspace.assets.uploadImageTagLabel')}:</span>
                {(['', 'character', 'scene', 'prop'] as const).map((tag) => (
                  <button
                    key={tag || 'none'}
                    type='button'
                    aria-pressed={uploadTag === tag}
                    onClick={() => setUploadTag(tag)}
                    className={cn(
                      'rounded-md border px-2 py-0.5 text-[11px]',
                      uploadTag === tag
                        ? 'border-sky-500 bg-sky-500/15 text-foreground font-medium'
                        : 'border-border hover:bg-accent'
                    )}
                  >
                    {t(semanticTagLabelKey(tag))}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Drag-drop upload bar + retention notice */}
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={cn(
              'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-3.5 py-2.5 text-xs transition-colors',
              isDragging
                ? 'border-sky-500 bg-sky-500/10'
                : 'border-border/80 bg-muted/20 text-muted-foreground'
            )}
          >
            <span>{t('workspace.assets.dropHint')}</span>
            <span className='text-[11px]'>
              {t('workspace.assets.retentionNotice')}
            </span>
          </div>

          {uploadProgress !== null ? (
            <div className='space-y-1'>
              <div className='text-muted-foreground flex justify-between text-xs'>
                <span>{t('workspace.assets.uploading')}</span>
                <span>{formatNumber(uploadProgress, locale)}%</span>
              </div>
              <div className='bg-muted h-1.5 overflow-hidden rounded-full'>
                <div
                  className='h-full bg-sky-500 transition-all'
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          ) : null}

          {/* Asset Grid */}
          {items.length === 0 ? (
            <EmptyState
              title={t('workspace.assets.emptyTitle')}
              description={t('workspace.assets.emptyDesc')}
            />
          ) : (
            <div className='grid max-h-[420px] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3'>
              {items.map((asset) => (
                <div
                  key={asset.id}
                  data-testid={`asset-card-${asset.id}`}
                  className='border-border bg-card flex flex-col justify-between gap-2.5 rounded-xl border p-3 text-xs'
                >
                  <div className='space-y-2'>
                    <div className='bg-muted/40 relative flex h-28 items-center justify-center overflow-hidden rounded-lg'>
                      {renderAssetThumb(asset)}

                      <div className='absolute top-1.5 left-1.5 flex flex-wrap gap-1'>
                        <Badge
                          variant='secondary'
                          className='gap-1 px-1.5 py-0 text-[10px]'
                        >
                          {asset.permanent ? (
                            <>
                              <InfinityIcon
                                className='size-3 text-emerald-500'
                                aria-hidden='true'
                              />
                              <span>
                                {t('workspace.assets.permanentBadge')}
                              </span>
                            </>
                          ) : (
                            <>
                              <Clock
                                className='size-3 text-amber-500'
                                aria-hidden='true'
                              />
                              <span>
                                {t('workspace.assets.retention30dBadge')}
                              </span>
                            </>
                          )}
                        </Badge>

                        {asset.semantic_tag ? (
                          <Badge
                            variant='outline'
                            className='bg-background/85 px-1.5 py-0 text-[10px]'
                          >
                            {t(semanticTagLabelKey(asset.semantic_tag))}
                          </Badge>
                        ) : null}
                      </div>
                    </div>

                    <div>
                      <div className='text-foreground truncate font-medium'>
                        {asset.name}
                      </div>
                      {asset.description ? (
                        <p className='text-muted-foreground mt-0.5 line-clamp-2 text-[11px]'>
                          {asset.description}
                        </p>
                      ) : null}
                      <div className='text-muted-foreground mt-1 flex items-center justify-between text-[11px]'>
                        <span>
                          {formatAssetBytes(asset.size_bytes, locale)}
                        </span>
                        <span>
                          {asset.expires_at
                            ? new Date(asset.expires_at).toLocaleDateString(
                                locale
                              )
                            : t('workspace.assets.neverExpires')}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className='border-border/60 flex flex-wrap items-center justify-between gap-1 border-t pt-2'>
                    <div className='flex items-center gap-1'>
                      <Button
                        type='button'
                        size='icon'
                        variant='ghost'
                        className='size-7'
                        aria-label={t('workspace.assets.previewBtn')}
                        onClick={() => setPreviewAsset(asset)}
                      >
                        <Eye className='size-3.5' aria-hidden='true' />
                      </Button>
                      <Button
                        type='button'
                        size='icon'
                        variant='ghost'
                        className='size-7'
                        aria-label={t('workspace.assets.editBtn')}
                        onClick={() => startEdit(asset)}
                      >
                        <Pencil className='size-3.5' aria-hidden='true' />
                      </Button>
                      {!asset.permanent ? (
                        <Button
                          type='button'
                          size='icon'
                          variant='ghost'
                          className='size-7'
                          aria-label={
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
                            <Lock
                              className='size-3.5 text-amber-500'
                              aria-hidden='true'
                            />
                          ) : (
                            <Unlock className='size-3.5' aria-hidden='true' />
                          )}
                        </Button>
                      ) : null}
                      {asset.url ? (
                        <a
                          href={`${asset.url}?download=1`}
                          download={asset.name}
                          aria-label={t('workspace.assets.downloadBtn')}
                          className='hover:bg-accent inline-flex size-7 items-center justify-center rounded-md'
                        >
                          <Download className='size-3.5' aria-hidden='true' />
                        </a>
                      ) : null}
                      {mediaToolsReady &&
                      (asset.kind === 'image' ||
                        asset.kind === 'audio' ||
                        asset.kind === 'video') ? (
                        <Button
                          type='button'
                          size='icon'
                          variant='ghost'
                          className='size-7'
                          aria-label={t('workspace.assets.openMediaTools')}
                          onClick={() =>
                            openMediaTools({
                              assetId: asset.id,
                              kind: asset.kind,
                              url: asset.url,
                              name: asset.name,
                            })
                          }
                        >
                          <Film className='size-3.5' aria-hidden='true' />
                        </Button>
                      ) : null}
                      <Button
                        type='button'
                        size='icon'
                        variant='ghost'
                        className='text-destructive hover:text-destructive size-7'
                        aria-label={t('workspace.assets.deleteBtn')}
                        onClick={() => setDeleteTarget(asset)}
                      >
                        <Trash2 className='size-3.5' aria-hidden='true' />
                      </Button>
                    </div>

                    {props.onSelectAsset ? (
                      <Button
                        type='button'
                        size='sm'
                        variant='secondary'
                        className='h-7 px-2.5 text-[11px]'
                        onClick={() => {
                          props.onSelectAsset?.(asset)
                          props.onOpenChange(false)
                        }}
                      >
                        {t('workspace.assets.useAssetBtn')}
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Dialog>

      {/* Create Permanent Text Asset Sub-Dialog */}
      <Dialog
        open={textModalOpen}
        onOpenChange={setTextModalOpen}
        title={t('workspace.assets.createTextTitle')}
        description={t('workspace.assets.createTextDesc')}
        contentClassName='sm:max-w-lg'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setTextModalOpen(false)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              disabled={
                createTextMutation.isPending ||
                !textName.trim() ||
                !textContent.trim()
              }
              onClick={() => createTextMutation.mutate()}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
        <div className='space-y-3 text-xs'>
          <div className='space-y-1'>
            <label className='font-medium' htmlFor='ws-new-text-name'>
              {t('workspace.assets.nameLabel')} ({textName.length}/
              {ASSET_MAX_NAME_LENGTH})
            </label>
            <Input
              id='ws-new-text-name'
              value={textName}
              maxLength={ASSET_MAX_NAME_LENGTH}
              onChange={(e) => setTextName(e.target.value)}
              placeholder={t('workspace.assets.namePlaceholder')}
            />
          </div>
          <div className='space-y-1'>
            <label className='font-medium' htmlFor='ws-new-text-desc'>
              {t('workspace.assets.descLabel')} ({textDesc.length}/
              {ASSET_MAX_DESCRIPTION_LENGTH})
            </label>
            <Input
              id='ws-new-text-desc'
              value={textDesc}
              maxLength={ASSET_MAX_DESCRIPTION_LENGTH}
              onChange={(e) => setTextDesc(e.target.value)}
              placeholder={t('workspace.assets.descPlaceholder')}
            />
          </div>
          <div className='space-y-1'>
            <label className='font-medium' htmlFor='ws-new-text-content'>
              {t('workspace.assets.textContentLabel')} ({textContent.length}/
              {ASSET_MAX_TEXT_CONTENT_LENGTH})
            </label>
            <Textarea
              id='ws-new-text-content'
              value={textContent}
              maxLength={ASSET_MAX_TEXT_CONTENT_LENGTH}
              onChange={(e) => setTextContent(e.target.value)}
              placeholder={t('workspace.assets.textContentPlaceholder')}
              className='min-h-[160px]'
            />
          </div>
        </div>
      </Dialog>

      {/* Edit Asset Metadata / Text Sub-Dialog */}
      <Dialog
        open={editingAsset !== null}
        onOpenChange={(open) => {
          if (!open) setEditingAsset(null)
        }}
        title={t('workspace.assets.editTitle')}
        contentClassName='sm:max-w-lg'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setEditingAsset(null)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              disabled={updateMutation.isPending || !editName.trim()}
              onClick={() => {
                if (!editingAsset) return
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
              }}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
        <div className='space-y-3 text-xs'>
          <div className='space-y-1'>
            <label className='font-medium' htmlFor='ws-edit-asset-name'>
              {t('workspace.assets.nameLabel')} ({editName.length}/
              {ASSET_MAX_NAME_LENGTH})
            </label>
            <Input
              id='ws-edit-asset-name'
              value={editName}
              maxLength={ASSET_MAX_NAME_LENGTH}
              onChange={(e) => setEditName(e.target.value)}
            />
          </div>
          <div className='space-y-1'>
            <label className='font-medium' htmlFor='ws-edit-asset-desc'>
              {t('workspace.assets.descLabel')} ({editDesc.length}/
              {ASSET_MAX_DESCRIPTION_LENGTH})
            </label>
            <Input
              id='ws-edit-asset-desc'
              value={editDesc}
              maxLength={ASSET_MAX_DESCRIPTION_LENGTH}
              onChange={(e) => setEditDesc(e.target.value)}
            />
          </div>
          {editingAsset?.kind === 'image' ? (
            <div className='space-y-1'>
              <div className='font-medium'>
                {t('workspace.assets.semanticTagLabel')}
              </div>
              <div className='flex flex-wrap gap-1.5'>
                {(['', 'character', 'scene', 'prop'] as const).map((tag) => (
                  <button
                    key={tag || 'none'}
                    type='button'
                    aria-pressed={editTag === tag}
                    onClick={() => setEditTag(tag)}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-xs',
                      editTag === tag
                        ? 'border-sky-500 bg-sky-500/15 font-medium'
                        : 'border-border hover:bg-accent'
                    )}
                  >
                    {t(semanticTagLabelKey(tag))}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {editingAsset?.kind === 'text' ? (
            <div className='space-y-1'>
              <label className='font-medium' htmlFor='ws-edit-asset-text'>
                {t('workspace.assets.textContentLabel')} (
                {editTextContent.length}/{ASSET_MAX_TEXT_CONTENT_LENGTH})
              </label>
              <Textarea
                id='ws-edit-asset-text'
                value={editTextContent}
                maxLength={ASSET_MAX_TEXT_CONTENT_LENGTH}
                onChange={(e) => setEditTextContent(e.target.value)}
                className='min-h-[160px]'
              />
            </div>
          ) : null}
        </div>
      </Dialog>

      {/* Asset Preview Sub-Dialog */}
      <Dialog
        open={previewAsset !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewAsset(null)
        }}
        title={previewAsset?.name ?? ''}
        description={previewAsset?.description || previewAsset?.mime_type}
        contentClassName='sm:max-w-2xl'
      >
        {previewAsset ? (
          <div className='space-y-3'>
            {previewAsset.kind === 'image' && previewAsset.url ? (
              <div className='bg-muted/40 flex max-h-[60vh] items-center justify-center overflow-hidden rounded-xl p-2'>
                <img
                  src={previewAsset.url}
                  alt={previewAsset.name}
                  className='max-h-[56vh] max-w-full rounded-lg object-contain'
                />
              </div>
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
                className='max-h-[56vh] w-full rounded-xl bg-black'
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
                <pre className='bg-muted/40 max-h-[50vh] overflow-auto rounded-xl p-3 text-xs whitespace-pre-wrap'>
                  {previewAsset.text_content}
                </pre>
              </div>
            ) : null}
            {previewAsset.kind === 'document' ? (
              <div className='border-border bg-muted/30 flex items-center justify-between rounded-xl border p-4 text-xs'>
                <div className='flex items-center gap-3'>
                  <FileText
                    className='size-6 text-sky-500'
                    aria-hidden='true'
                  />
                  <div>
                    <div className='font-medium'>{previewAsset.name}</div>
                    <div className='text-muted-foreground'>
                      {previewAsset.mime_type} ·{' '}
                      {formatAssetBytes(previewAsset.size_bytes, locale)}
                    </div>
                  </div>
                </div>
                <a
                  href={`${previewAsset.url}?download=1`}
                  download={previewAsset.name}
                  className='bg-primary text-primary-foreground inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium'
                >
                  <Download className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.assets.downloadBtn')}</span>
                </a>
              </div>
            ) : null}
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

// Keep lucide icon references clean when needed by sub-components
export { ImageIcon, Sparkles }
