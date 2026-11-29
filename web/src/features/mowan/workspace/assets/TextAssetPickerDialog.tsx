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
import { Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { handleServerError } from '@/lib/handle-server-error'

import { PrototypeDialog as Dialog } from '../components/shared'
import {
  createWorkspaceTextAsset,
  deleteWorkspaceAsset,
  listWorkspaceAssets,
  updateWorkspaceAsset,
} from './api'
import {
  AssetCardVisual,
  AssetGridLoadingState,
  AssetTextSubModal,
} from './asset-picker-ui'
import type { WorkspaceAssetItem } from './types'

export interface TextAssetPickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onInsertText: (text: string, asset: WorkspaceAssetItem) => void
}

/**
 * Prototype-exact permanent text snippet asset picker (<= 5,000 chars) (A5).
 */
export function TextAssetPickerDialog(props: TextAssetPickerDialogProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'all' | 'text'>('text')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<WorkspaceAssetItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<WorkspaceAssetItem | null>(
    null
  )

  useEffect(() => {
    if (!props.open) {
      setTab('text')
      setSearch('')
      setCreating(false)
      setEditing(null)
      setDeleteTarget(null)
    }
  }, [props.open])

  const query = useQuery({
    queryKey: ['workspace', 'assets', 'text', tab, search.trim()],
    queryFn: ({ signal }) =>
      listWorkspaceAssets(
        { kind: 'text', q: search.trim() || undefined },
        signal
      ),
    enabled: props.open,
  })

  const createMutation = useMutation({
    mutationFn: (payload: {
      name: string
      description: string
      text_content: string
    }) => createWorkspaceTextAsset(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'assets'] })
      setCreating(false)
      toast.success(t('workspace.assets.textCreated'))
      props.onInsertText(created.text_content ?? '', created)
      props.onOpenChange(false)
    },
    onError: (err) => handleServerError(err),
  })

  const updateMutation = useMutation({
    mutationFn: (payload: {
      id: string
      name: string
      text_content: string
    }) =>
      updateWorkspaceAsset(payload.id, {
        name: payload.name,
        text_content: payload.text_content,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'assets'] })
      setEditing(null)
      toast.success(t('workspace.assets.updatedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteWorkspaceAsset(id),
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'assets'] })
      toast.success(t('workspace.assets.deletedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const items = query.data?.items ?? []
  const hasSubModal = creating || editing !== null

  let bodyContent = (
    <div className='zcxzq-grid'>
      {items.map((item) => (
        <div
          key={item.id}
          role='button'
          tabIndex={0}
          className='zcxzq-card'
          onClick={() => {
            props.onInsertText(item.text_content ?? '', item)
            props.onOpenChange(false)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              props.onInsertText(item.text_content ?? '', item)
              props.onOpenChange(false)
            }
          }}
        >
          <div className='zcxzq-card-media'>
            <AssetCardVisual asset={item} />
            <div
              className='zcxzq-card-actions'
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type='button'
                className='ws-zcxzq-action-use'
                onClick={() => {
                  props.onInsertText(item.text_content ?? '', item)
                  props.onOpenChange(false)
                }}
              >
                {t('workspace.assets.insertBtn')}
              </button>
              <button
                type='button'
                className='zcxzq-edit-btn'
                aria-label={t('workspace.assets.editBtn')}
                title={t('workspace.assets.editBtn')}
                onClick={() => setEditing(item)}
              >
                <Pencil size={10} aria-hidden='true' />
              </button>
              <button
                type='button'
                className='zcxzq-delete-btn'
                data-testid={`text-asset-delete-btn-${item.id}`}
                aria-label={t('workspace.assets.deleteBtn')}
                title={t('workspace.assets.deleteBtn')}
                disabled={deleteMutation.isPending}
                onClick={() => setDeleteTarget(item)}
              >
                <Trash2 size={10} aria-hidden='true' />
              </button>
            </div>
          </div>
          <div className='zcxzq-meta'>
            <div className='zcxzq-name' title={item.name}>
              {item.name}
            </div>
            <div className='zcxzq-voice'>
              <span className='ws-zcxzq-ret-perm'>
                {t('workspace.assets.permanentBadge')}
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  )
  if (query.isPending && items.length === 0) {
    bodyContent = <AssetGridLoadingState />
  } else if (items.length === 0) {
    bodyContent = (
      <div className='zcxzq-empty'>
        <div className='zcxzq-empty-icon' aria-hidden='true'>
          📦
        </div>
        <div className='zcxzq-empty-title'>
          {t('workspace.assets.emptyTextTitle')}
        </div>
      </div>
    )
  }

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={(next) => {
          if (!next && hasSubModal) {
            setCreating(false)
            setEditing(null)
            return
          }
          props.onOpenChange(next)
        }}
        initialFocus={false}
        title={t('workspace.assets.textPickerTitle')}
        contentClassName='zcxzq-modal'
        headerClassName='zcxzq-header'
        titleClassName='zcxzq-title'
        closeClassName='zcxzq-close'
        bodyClassName='zcxzq-dialog-inner'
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
              <button
                type='button'
                className='zcxzq-create-btn'
                onClick={() => setCreating(true)}
              >
                {t('workspace.assets.newTextAction')}
              </button>
            </div>

            <div className='zcxzq-type-tabs'>
              <button
                type='button'
                className={
                  tab === 'all' ? 'zcxzq-type-tab active' : 'zcxzq-type-tab'
                }
                onClick={() => setTab('all')}
              >
                {t('workspace.assets.tabAll')}
              </button>
              <button
                type='button'
                className={
                  tab === 'text' ? 'zcxzq-type-tab active' : 'zcxzq-type-tab'
                }
                onClick={() => setTab('text')}
              >
                {t('workspace.assets.tabText')}
              </button>
            </div>
          </div>

          <div className='zcxzq-body'>{bodyContent}</div>
        </div>

        <AssetTextSubModal
          open={creating}
          title={t('workspace.assets.createTextTitle')}
          submitLabel={t('workspace.assets.createAndInsertBtn')}
          submitting={createMutation.isPending}
          onClose={() => setCreating(false)}
          onSubmit={(payload) => createMutation.mutate(payload)}
        />

        <AssetTextSubModal
          open={editing !== null}
          title={t('workspace.assets.editTitle')}
          initialName={editing?.name}
          initialContent={editing?.text_content}
          submitLabel={t('workspace.common.save')}
          submitting={updateMutation.isPending}
          onClose={() => setEditing(null)}
          onSubmit={(payload) => {
            if (!editing) return
            updateMutation.mutate({
              id: editing.id,
              name: payload.name,
              text_content: payload.text_content,
            })
          }}
        />
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(next) => {
          if (!next) setDeleteTarget(null)
        }}
        className='ws-nested-dialog'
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
