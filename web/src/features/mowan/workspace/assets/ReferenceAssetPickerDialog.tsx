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
  FileAudio,
  FileText,
  FileVideo,
  Search,
  Upload,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { PrototypeDialog as Dialog } from '../components/shared'
import {
  formatAssetBytes,
  inferAssetKindFromFile,
  listWorkspaceAssets,
  uploadWorkspaceAsset,
} from './api'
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

const SEMANTIC_OPTIONS: ReadonlyArray<{
  id: AssetSemanticTagFilter
  labelKey: string
}> = [
  { id: 'all', labelKey: 'workspace.assets.tagAll' },
  { id: 'character', labelKey: 'workspace.assets.tagCharacter' },
  { id: 'scene', labelKey: 'workspace.assets.tagScene' },
  { id: 'prop', labelKey: 'workspace.assets.tagProp' },
]

/**
 * Reusable reference asset picker exported for Chat (A5/A7) and Wave 3 Multimodal Studios.
 * Enforces caller-specified `allowedKinds` and `maxSelect`, supports semantic tag filtering
 * (`character/scene/prop`) and in-dialog instant upload.
 */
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

function renderReferencePreview(item: WorkspaceAssetItem) {
  if (item.kind === 'image' && item.url) {
    return (
      <img src={item.url} alt={item.name} className='size-full object-cover' />
    )
  }
  if (item.kind === 'video') {
    return (
      <FileVideo className='text-muted-foreground size-7' aria-hidden='true' />
    )
  }
  if (item.kind === 'audio') {
    return (
      <FileAudio className='text-muted-foreground size-7' aria-hidden='true' />
    )
  }
  return (
    <FileText className='text-muted-foreground size-7' aria-hidden='true' />
  )
}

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
  const fileInputRef = useRef<HTMLInputElement>(null)

  const allowedKinds = useMemo<AssetKind[]>(
    () =>
      props.allowedKinds && props.allowedKinds.length > 0
        ? props.allowedKinds
        : ['image', 'document', 'audio', 'video', 'text'],
    [props.allowedKinds]
  )
  const allowsImages = allowedKinds.includes('image')

  const [kindFilter] = useState<'all' | AssetKind>(
    allowedKinds.length === 1 ? allowedKinds[0] : 'all'
  )
  const [semanticFilter, setSemanticFilter] = useState<AssetSemanticTagFilter>(
    props.defaultSemanticTag ?? 'all'
  )
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>(
    () => props.initialSelectedIds ?? []
  )
  const [selectedMap, setSelectedMap] = useState<
    Map<string, WorkspaceAssetItem>
  >(() => new Map())

  const query = useQuery({
    queryKey: [
      'workspace',
      'assets',
      kindFilter,
      allowsImages ? semanticFilter : 'all',
      search.trim(),
    ],
    queryFn: ({ signal }) =>
      listWorkspaceAssets(
        {
          kind: kindFilter,
          semantic_tag: allowsImages ? semanticFilter : 'all',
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
    mutationFn: (file: File) => {
      const kind = inferAssetKindFromFile(file)
      if (!allowedKinds.includes(kind)) {
        return Promise.reject(
          new Error(
            t('workspace.assets.unsupportedKindError', {
              kind,
            })
          )
        )
      }
      const tag: AssetSemanticTag =
        kind === 'image' && semanticFilter !== 'all' ? semanticFilter : ''
      return uploadWorkspaceAsset(file, { semantic_tag: tag })
    },
    onSuccess: (uploaded) => {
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
    onError: (err) => handleServerError(err),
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

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.title ?? t('workspace.assets.referencePickerTitle')}
      description={t('workspace.assets.referencePickerDesc', {
        selected: formatNumber(selectedIds.length, locale),
        max: formatNumber(props.maxSelect, locale),
      })}
      contentClassName='sm:max-w-3xl'
      footer={
        <>
          <Button
            type='button'
            variant='outline'
            onClick={() => props.onOpenChange(false)}
          >
            {t('workspace.common.cancel')}
          </Button>
          <Button type='button' onClick={handleConfirm}>
            {t('workspace.assets.confirmSelectionBtn', {
              count: formatNumber(selectedIds.length, locale),
            })}
          </Button>
        </>
      }
    >
      <div className='space-y-3 text-xs'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='relative min-w-[200px] flex-1'>
            <Search
              className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
              aria-hidden='true'
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('workspace.assets.searchPlaceholder')}
              aria-label={t('workspace.assets.searchPlaceholder')}
              className='h-8 pl-8 text-xs'
            />
          </div>

          <Button
            type='button'
            size='sm'
            variant='outline'
            disabled={uploadMutation.isPending}
            onClick={() => fileInputRef.current?.click()}
            className='h-8 gap-1 text-xs'
          >
            <Upload className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.assets.instantUploadBtn')}</span>
          </Button>
          <input
            ref={fileInputRef}
            type='file'
            className='hidden'
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) uploadMutation.mutate(file)
              e.target.value = ''
            }}
          />
        </div>

        {allowsImages ? (
          <div className='flex flex-wrap items-center gap-1.5'>
            {SEMANTIC_OPTIONS.map((tag) => (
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
        ) : null}

        {filteredItems.length === 0 ? (
          <EmptyState
            title={t('workspace.assets.emptyTitle')}
            description={t('workspace.assets.emptyDesc')}
          />
        ) : (
          <div className='grid max-h-[360px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3'>
            {filteredItems.map((item) => {
              const selected = selectedIds.includes(item.id)
              return (
                <button
                  key={item.id}
                  type='button'
                  role='checkbox'
                  aria-checked={selected}
                  onClick={() => toggleSelect(item)}
                  className={cn(
                    'relative flex flex-col gap-1.5 rounded-xl border p-2 text-left transition-colors',
                    selected
                      ? 'border-sky-500 bg-sky-500/10'
                      : 'border-border bg-card hover:bg-accent/40'
                  )}
                >
                  <div className='bg-muted/40 relative flex h-24 w-full items-center justify-center overflow-hidden rounded-lg'>
                    {renderReferencePreview(item)}
                    {selected ? (
                      <span className='absolute top-1.5 right-1.5 inline-flex size-5 items-center justify-center rounded-full bg-sky-500 text-white'>
                        <Check className='size-3' aria-hidden='true' />
                      </span>
                    ) : null}
                  </div>
                  <div className='flex items-center justify-between gap-1'>
                    <span className='text-foreground truncate font-medium'>
                      {item.name}
                    </span>
                    {item.semantic_tag ? (
                      <Badge
                        variant='secondary'
                        className='shrink-0 px-1 py-0 text-[10px]'
                      >
                        {t(semanticTagLabelKey(item.semantic_tag))}
                      </Badge>
                    ) : null}
                  </div>
                  <span className='text-muted-foreground text-[11px]'>
                    {formatAssetBytes(item.size_bytes, locale)}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </Dialog>
  )
}
