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
import { Check } from 'lucide-react'
import { useMemo, useState, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { PrototypeDialog as Dialog } from '../components/shared'
import {
  formatAssetBytes,
  inferAssetKindFromFile,
  listWorkspaceAssets,
  uploadWorkspaceAsset,
} from './api'
import {
  AssetCardVisual,
  AssetRetentionBanner,
  AssetUploadSubModal,
  type UploadableAssetKind,
} from './asset-picker-ui'
import type {
  AssetKind,
  AssetSemanticTag,
  AssetSemanticTagFilter,
  WorkspaceAssetItem,
} from './types'

export interface ReferenceAssetPickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  allowedKinds?: AssetKind[]
  maxSelect: number
  initialSelectedIds?: string[]
  defaultSemanticTag?: AssetSemanticTagFilter
  title?: string
  onConfirm: (selectedAssets: WorkspaceAssetItem[]) => void
}

type RefPickerTab =
  | 'all'
  | 'character'
  | 'scene'
  | 'prop'
  | 'video'
  | 'audio'
  | 'document'

const ROLE_TABS = new Set<RefPickerTab>(['character', 'scene', 'prop'])

export function ReferenceAssetPickerDialog(
  props: ReferenceAssetPickerDialogProps
) {
  if (!props.open) return null
  return <ReferenceAssetPickerDialogContent {...props} />
}

function ReferenceAssetPickerDialogContent(
  props: ReferenceAssetPickerDialogProps
) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const allowedKinds = useMemo<AssetKind[]>(
    () =>
      props.allowedKinds && props.allowedKinds.length > 0
        ? props.allowedKinds
        : ['image', 'document', 'audio', 'video'],
    [props.allowedKinds]
  )
  const uploadableKinds = useMemo<UploadableAssetKind[]>(
    () =>
      allowedKinds.filter(
        (k): k is UploadableAssetKind =>
          k === 'image' || k === 'video' || k === 'audio' || k === 'document'
      ),
    [allowedKinds]
  )

  const allowsImages = allowedKinds.includes('image')
  const [activeTab, setActiveTab] = useState<RefPickerTab>(
    props.defaultSemanticTag && props.defaultSemanticTag !== 'all'
      ? props.defaultSemanticTag
      : 'all'
  )
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>(
    () => props.initialSelectedIds ?? []
  )
  const [selectedMap, setSelectedMap] = useState<
    Map<string, WorkspaceAssetItem>
  >(() => new Map())

  const [uploadOpen, setUploadOpen] = useState(false)
  const [uploadInitialFile, setUploadInitialFile] = useState<File | null>(null)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [isDragging, setIsDragging] = useState(false)

  const tabs = useMemo<Array<{ id: RefPickerTab; label: string }>>(() => {
    const next: Array<{ id: RefPickerTab; label: string }> = [
      { id: 'all', label: t('workspace.assets.tabAll') },
    ]
    if (allowsImages) {
      next.push(
        { id: 'character', label: t('workspace.assets.tagCharacter') },
        { id: 'scene', label: t('workspace.assets.tagScene') },
        { id: 'prop', label: t('workspace.assets.tagProp') }
      )
    }
    if (allowedKinds.includes('video')) {
      next.push({ id: 'video', label: t('workspace.assets.tabVideo') })
    }
    if (allowedKinds.includes('audio')) {
      next.push({ id: 'audio', label: t('workspace.assets.tabAudio') })
    }
    if (allowedKinds.includes('document')) {
      next.push({ id: 'document', label: t('workspace.assets.tabDocument') })
    }
    return next
  }, [allowedKinds, allowsImages, t])

  const isRoleTab = ROLE_TABS.has(activeTab)
  let queryKind: 'all' | AssetKind =
    allowedKinds.length === 1 ? allowedKinds[0] : 'all'
  if (isRoleTab) {
    queryKind = 'image'
  } else if (
    activeTab === 'video' ||
    activeTab === 'audio' ||
    activeTab === 'document'
  ) {
    queryKind = activeTab
  }
  const querySemantic: AssetSemanticTagFilter = isRoleTab
    ? (activeTab as AssetSemanticTagFilter)
    : 'all'

  const query = useQuery({
    queryKey: [
      'workspace',
      'assets',
      queryKind,
      querySemantic,
      search.trim(),
    ],
    queryFn: ({ signal }) =>
      listWorkspaceAssets(
        {
          kind: queryKind,
          semantic_tag: querySemantic,
          q: search.trim() || undefined,
        },
        signal
      ),
    enabled: props.open,
  })

  const filteredItems = useMemo(
    () =>
      (query.data?.items ?? []).filter((item) =>
        allowedKinds.includes(item.kind)
      ),
    [allowedKinds, query.data?.items]
  )

  const uploadMutation = useMutation({
    mutationFn: (payload: {
      file: File
      name: string
      description: string
      semantic_tag: AssetSemanticTag
    }) => {
      const kind = inferAssetKindFromFile(payload.file)
      if (!allowedKinds.includes(kind)) {
        return Promise.reject(
          new Error(
            t('workspace.assets.unsupportedKindError', {
              kind,
            })
          )
        )
      }
      return uploadWorkspaceAsset(payload.file, {
        name: payload.name,
        description: payload.description,
        semantic_tag: payload.semantic_tag,
        onProgress: setUploadProgress,
      })
    },
    onSuccess: (uploaded) => {
      setUploadProgress(null)
      setUploadOpen(false)
      setUploadInitialFile(null)
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'assets'] })
      setSelectedMap((prev) => {
        const next = new Map(prev)
        next.set(uploaded.id, uploaded)
        return next
      })
      setSelectedIds((prev) => {
        if (prev.includes(uploaded.id) || prev.length >= props.maxSelect) {
          return prev
        }
        return [...prev, uploaded.id]
      })
      toast.success(t('workspace.assets.uploadSuccess'))
    },
    onError: (err) => {
      setUploadProgress(null)
      handleServerError(err)
    },
  })

  const toggleSelect = (item: WorkspaceAssetItem) => {
    setSelectedIds((prev) => {
      if (prev.includes(item.id)) {
        setSelectedMap((m) => {
          const next = new Map(m)
          next.delete(item.id)
          return next
        })
        return prev.filter((existing) => existing !== item.id)
      }
      if (prev.length >= props.maxSelect) {
        toast.warning(
          t('workspace.assets.maxSelectWarning', {
            max: formatNumber(props.maxSelect, locale),
          })
        )
        return prev
      }
      setSelectedMap((m) => {
        const next = new Map(m)
        next.set(item.id, item)
        return next
      })
      return [...prev, item.id]
    })
  }

  const handleConfirm = () => {
    const byId = new Map(filteredItems.map((item) => [item.id, item]))
    const picked = selectedIds
      .map((id) => selectedMap.get(id) ?? byId.get(id))
      .filter((item): item is WorkspaceAssetItem => Boolean(item))
    props.onConfirm(picked)
    props.onOpenChange(false)
  }

  let defaultUploadKind: UploadableAssetKind = uploadableKinds[0] ?? 'image'
  if (activeTab === 'document' && uploadableKinds.includes('document')) {
    defaultUploadKind = 'document'
  } else if (activeTab === 'video' && uploadableKinds.includes('video')) {
    defaultUploadKind = 'video'
  } else if (activeTab === 'audio' && uploadableKinds.includes('audio')) {
    defaultUploadKind = 'audio'
  } else if (isRoleTab && uploadableKinds.includes('image')) {
    defaultUploadKind = 'image'
  }

  let uploadActionLabel = t('workspace.assets.uploadImageAction')
  if (defaultUploadKind === 'document') {
    uploadActionLabel = t('workspace.assets.uploadDocAction')
  } else if (defaultUploadKind === 'video') {
    uploadActionLabel = t('workspace.assets.uploadVideoAction')
  } else if (defaultUploadKind === 'audio') {
    uploadActionLabel = t('workspace.assets.uploadAudioAction')
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    const dropped = event.dataTransfer.files?.[0]
    if (dropped && uploadableKinds.length > 0) {
      setUploadInitialFile(dropped)
      setUploadOpen(true)
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (!next && uploadOpen) {
          setUploadOpen(false)
          setUploadInitialFile(null)
          return
        }
        props.onOpenChange(next)
      }}
      initialFocus={false}
      title={props.title ?? t('workspace.assets.referencePickerTitle')}
      contentClassName='zcxzq-modal'
      headerClassName='zcxzq-header'
      titleClassName='zcxzq-title'
      closeClassName='zcxzq-close'
      bodyClassName='zcxzq-dialog-inner'
      footerClassName='zcxzq-footer'
      footer={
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
              disabled={
                selectedIds.length === 0 &&
                (props.initialSelectedIds?.length ?? 0) === 0
              }
              onClick={handleConfirm}
            >
              {selectedIds.length > 0
                ? t('workspace.assets.confirmSelectionBtn', {
                    count: formatNumber(selectedIds.length, locale),
                  })
                : t('workspace.assets.confirmSelectionEmptyBtn')}
            </button>
          </div>
        </>
      }
    >
      <div className='zcxzq-shell'>
        <div className='zcxzq-toolbar'>
          <div className='zcxzq-toolbar-row'>
            <input
              type='text'
              className='zcxzq-search'
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('workspace.assets.searchPlaceholder')}
              aria-label={t('workspace.assets.searchPlaceholder')}
            />
            {uploadableKinds.length > 0 ? (
              <button
                type='button'
                className='zcxzq-create-btn'
                disabled={uploadMutation.isPending}
                onClick={() => {
                  setUploadInitialFile(null)
                  setUploadOpen(true)
                }}
              >
                {uploadActionLabel}
              </button>
            ) : null}
          </div>

          <div className='zcxzq-type-tabs'>
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type='button'
                aria-pressed={activeTab === tab.id}
                data-active={activeTab === tab.id}
                className={
                  activeTab === tab.id
                    ? 'zcxzq-type-tab active'
                    : 'zcxzq-type-tab'
                }
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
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
          {filteredItems.length === 0 ? (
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
              {filteredItems.map((item) => {
                const selected = selectedIds.includes(item.id)
                return (
                  <button
                    key={item.id}
                    type='button'
                    role='checkbox'
                    aria-checked={selected}
                    data-selected={selected}
                    className={selected ? 'zcxzq-card selected' : 'zcxzq-card'}
                    onClick={() => toggleSelect(item)}
                  >
                    <div className='zcxzq-card-media'>
                      <AssetCardVisual asset={item} />
                      <span
                        className={
                          selected
                            ? 'zcxzq-checkmark checked'
                            : 'zcxzq-checkmark'
                        }
                        aria-hidden='true'
                      >
                        {selected ? <Check size={11} strokeWidth={3} /> : null}
                      </span>
                    </div>
                    <div className='zcxzq-meta'>
                      <div className='zcxzq-name' title={item.name}>
                        {item.name}
                      </div>
                      <div className='zcxzq-voice'>
                        {formatAssetBytes(item.size_bytes, locale)}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <AssetUploadSubModal
        open={uploadOpen}
        allowedKinds={uploadableKinds}
        initialKind={defaultUploadKind}
        initialRole={isRoleTab ? (activeTab as AssetSemanticTag) : ''}
        initialFile={uploadInitialFile}
        uploading={uploadMutation.isPending}
        uploadProgress={uploadProgress}
        onClose={() => {
          setUploadOpen(false)
          setUploadInitialFile(null)
        }}
        onSubmit={(payload) => uploadMutation.mutate(payload)}
      />
    </Dialog>
  )
}
