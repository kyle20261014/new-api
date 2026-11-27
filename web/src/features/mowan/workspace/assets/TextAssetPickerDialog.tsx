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
import { Infinity as InfinityIcon, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { EmptyState } from '@/components/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { handleServerError } from '@/lib/handle-server-error'

import { PrototypeDialog as Dialog } from '../components/shared'
import { createWorkspaceTextAsset, listWorkspaceAssets } from './api'
import {
  ASSET_MAX_NAME_LENGTH,
  ASSET_MAX_TEXT_CONTENT_LENGTH,
  type WorkspaceAssetItem,
} from './types'

export interface TextAssetPickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onInsertText: (text: string, asset: WorkspaceAssetItem) => void
}

/**
 * Quick picker and creator for permanent text snippet assets (<= 5,000 chars) (A5).
 */
export function TextAssetPickerDialog(props: TextAssetPickerDialogProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newContent, setNewContent] = useState('')

  const query = useQuery({
    queryKey: ['workspace', 'assets', 'text', 'all', search.trim()],
    queryFn: ({ signal }) =>
      listWorkspaceAssets(
        { kind: 'text', q: search.trim() || undefined },
        signal
      ),
    enabled: props.open,
  })

  const createMutation = useMutation({
    mutationFn: () =>
      createWorkspaceTextAsset({
        name: newName.trim(),
        text_content: newContent.trim(),
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: ['workspace', 'assets'] })
      setCreating(false)
      setNewName('')
      setNewContent('')
      toast.success(t('workspace.assets.textCreated'))
      props.onInsertText(created.text_content ?? '', created)
      props.onOpenChange(false)
    },
    onError: (err) => handleServerError(err),
  })

  const items = query.data?.items ?? []

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.assets.textPickerTitle')}
      description={t('workspace.assets.textPickerDesc')}
      contentClassName='sm:max-w-xl'
    >
      <div className='space-y-3 text-xs'>
        <div className='flex items-center gap-2'>
          <div className='relative flex-1'>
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
            variant={creating ? 'secondary' : 'outline'}
            onClick={() => setCreating((v) => !v)}
            className='h-8 gap-1 text-xs'
          >
            <Plus className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.assets.newTextBtn')}</span>
          </Button>
        </div>

        {creating ? (
          <div className='border-border bg-muted/20 space-y-2.5 rounded-xl border p-3'>
            <Input
              value={newName}
              maxLength={ASSET_MAX_NAME_LENGTH}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('workspace.assets.namePlaceholder')}
              aria-label={t('workspace.assets.nameLabel')}
              className='h-8 text-xs'
            />
            <Textarea
              value={newContent}
              maxLength={ASSET_MAX_TEXT_CONTENT_LENGTH}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder={t('workspace.assets.textContentPlaceholder')}
              aria-label={t('workspace.assets.textContentLabel')}
              className='min-h-[110px] text-xs'
            />
            <div className='flex items-center justify-between'>
              <span className='text-muted-foreground text-[11px]'>
                {newContent.length}/{ASSET_MAX_TEXT_CONTENT_LENGTH} ·{' '}
                {t('workspace.assets.permanentBadge')}
              </span>
              <div className='flex items-center gap-1.5'>
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  onClick={() => setCreating(false)}
                >
                  {t('workspace.common.cancel')}
                </Button>
                <Button
                  type='button'
                  size='sm'
                  disabled={
                    createMutation.isPending ||
                    !newName.trim() ||
                    !newContent.trim()
                  }
                  onClick={() => createMutation.mutate()}
                >
                  {t('workspace.assets.createAndInsertBtn')}
                </Button>
              </div>
            </div>
          </div>
        ) : null}

        {items.length === 0 ? (
          <EmptyState
            title={t('workspace.assets.emptyTextTitle')}
            description={t('workspace.assets.emptyTextDesc')}
          />
        ) : (
          <div className='max-h-72 space-y-2 overflow-y-auto pr-1'>
            {items.map((item) => (
              <div
                key={item.id}
                className='border-border bg-card flex items-start justify-between gap-3 rounded-xl border p-3 transition-colors hover:border-sky-500/40'
              >
                <div className='min-w-0 flex-1 space-y-1'>
                  <div className='flex items-center gap-2'>
                    <span className='text-foreground truncate font-medium'>
                      {item.name}
                    </span>
                    <Badge
                      variant='secondary'
                      className='gap-1 px-1.5 py-0 text-[10px]'
                    >
                      <InfinityIcon
                        className='size-3 text-emerald-500'
                        aria-hidden='true'
                      />
                      <span>{t('workspace.assets.permanentBadge')}</span>
                    </Badge>
                  </div>
                  <p className='text-muted-foreground line-clamp-2 text-[11px] leading-relaxed'>
                    {item.text_content}
                  </p>
                </div>
                <Button
                  type='button'
                  size='sm'
                  variant='secondary'
                  className='h-7 shrink-0 text-xs'
                  onClick={() => {
                    props.onInsertText(item.text_content ?? '', item)
                    props.onOpenChange(false)
                  }}
                >
                  {t('workspace.assets.insertBtn')}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  )
}
