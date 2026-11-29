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
import { Check, QrCode } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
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
  AssetGridLoadingState,
  AssetRetentionBanner,
  AssetUploadSubModal,
  type UploadableAssetKind,
} from './asset-picker-ui'
import { QrUploadDialog } from './QrUploadDialog'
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
  initialSelectedItems?: WorkspaceAssetItem[]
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
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const ids = new Set<string>(props.initialSelectedIds ?? [])
    for (const item of props.initialSelectedItems ?? []) {
      ids.add(item.id)
    }
    return [...ids]
  })
  const selectedIdsRef = useRef<string[]>(selectedIds)
  useEffect(() => {
    selectedIdsRef.current = selectedIds
  }, [selectedIds])

  const [selectedMap, setSelectedMap] = useState<
    Map<string, WorkspaceAssetItem>
  >(() => {
    const initial = new Map<string, WorkspaceAssetItem>()
    for (const item of props.initialSelectedItems ?? []) {
      initial.set(item.id, item)
    }
    const cachedQueries = queryClient.getQueriesData<{
      items?: WorkspaceAssetItem[]
    }>({
      queryKey: ['workspace', 'assets'],
    })
    const wantedIds = new Set(props.initialSelectedIds ?? [])
    for (const [, data] of cachedQueries) {
      for (const item of data?.items ?? []) {
        if (wantedIds.has(item.id) && !initial.has(item.id)) {
          initial.set(item.id, item)
        }
      }
    }
    return initial
  })

  const [uploadOpen, setUploadOpen] = useState(false)
  const [qrUploadOpen, setQrUploadOpen] = useState(false)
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

  // Hydrate selectedMap whenever any tab query loads items matching selectedIds (W-09)
  useEffect(() => {
    const loaded = query.data?.items
    if (!loaded || loaded.length === 0 || selectedIds.length === 0) return
    const wanted = new Set(selectedIds)
    setSelectedMap((prev) => {
      let next: Map<string, WorkspaceAssetItem> | null = null
      for (const item of loaded) {
        if (wanted.has(item.id) && !prev.has(item.id)) {
          if (!next) next = new Map(prev)
          next.set(item.id, item)
        }
      }
      return next ?? prev
    })
  }, [query.data?.items, selectedIds])

  const mergeUploadedAssets = (uploadedList: WorkspaceAssetItem[]) => {
    const valid = uploadedList.filter((item) => allowedKinds.includes(item.kind))
    if (valid.length === 0) return
    const currentIds = selectedIdsRef.current
    const toSelect: WorkspaceAssetItem[] = []
    let skippedByLimit = 0
    for (const item of valid) {
      if (currentIds.includes(item.id)) {
        toSelect.push(item)
      } else if (currentIds.length + toSelect.length < props.maxSelect) {
        toSelect.push(item)
      } else {
        skippedByLimit += 1
      }
    }
    if (toSelect.length > 0) {
      setSelectedMap((prev) => {
        const next = new Map(prev)
        for (const item of toSelect) {
          next.set(item.id, item)
        }
        return next
      })
      setSelectedIds((prev) => {
        const next = [...prev]
        for (const item of toSelect) {
          if (!next.includes(item.id) && next.length < props.maxSelect) {
            next.push(item.id)
          }
        }
        selectedIdsRef.current = next
        return next
      })
    }
    if (skippedByLimit > 0) {
      toast.info(
        t('workspace.assets.uploadedNotSelectedMaxToast', {
          max: formatNumber(props.maxSelect, locale),
        })
      )
    } else if (valid.length === 1) {
      toast.success(t('workspace.assets.uploadSuccess'))
    }
  }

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
      mergeUploadedAssets([uploaded])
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
        const nextIds = prev.filter((existing) => existing !== item.id)
        selectedIdsRef.current = nextIds
        return nextIds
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
      const nextIds = [...prev, item.id]
      selectedIdsRef.current = nextIds
      return nextIds
    })
  }

  const handleConfirm = () => {
    const byId = new Map(filteredItems.map((item) => [item.id, item]))
    const cachedById = new Map<string, WorkspaceAssetItem>()
    for (const [, data] of queryClient.getQueriesData<{
      items?: WorkspaceAssetItem[]
    }>({ queryKey: ['workspace', 'assets'] })) {
      for (const item of data?.items ?? []) {
        if (!cachedById.has(item.id)) {
          cachedById.set(item.id, item)
        }
      }
    }
    const picked = selectedIds
      .map(
        (id) => selectedMap.get(id) ?? byId.get(id) ?? cachedById.get(id)
      )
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

  let bodyContent = (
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
                  selected ? 'zcxzq-checkmark checked' : 'zcxzq-checkmark'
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
  )
  if (query.isPending && filteredItems.length === 0) {
    bodyContent = <AssetGridLoadingState />
  } else if (filteredItems.length === 0) {
    bodyContent = (
      <div className='zcxzq-empty'>
        <div className='zcxzq-empty-icon' aria-hidden='true'>
          📦
        </div>
        <div className='zcxzq-empty-title'>
          {t('workspace.assets.emptyPrototypeTitle')}
        </div>
      </div>
    )
  }

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={(next) => {
          if (!next && (uploadOpen || qrUploadOpen)) {
            setUploadOpen(false)
            setQrUploadOpen(false)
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
                <>
                  <button
                    type='button'
                    className='zcxzq-create-btn inline-flex items-center gap-1'
                    data-testid='ref-picker-qr-upload-btn'
                    onClick={() => setQrUploadOpen(true)}
                  >
                    <QrCode size={12} aria-hidden='true' />
                    <span>{t('workspace.assets.qrUploadBtn')}</span>
                  </button>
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
                </>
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
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) {
                return
              }
              setIsDragging(false)
            }}
            onDrop={handleDrop}
          >
            {bodyContent}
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

      <QrUploadDialog
        open={qrUploadOpen}
        onOpenChange={setQrUploadOpen}
        allowedKinds={uploadableKinds}
        maxCount={Math.max(1, props.maxSelect - selectedIds.length)}
        nested
        onUploaded={(uploadedAssets) => {
          void queryClient.invalidateQueries({
            queryKey: ['workspace', 'assets'],
          })
          mergeUploadedAssets(uploadedAssets)
        }}
      />
    </>
  )
}
