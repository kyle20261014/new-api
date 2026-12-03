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
import { Image as ImageIcon, Loader2, Upload, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { adminUploadWorkspaceAsset } from '@/features/mowan/workspace/api'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { isAssetImageUrl } from './constants'

const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
])

export interface AdminImageUploadFieldProps {
  id: string
  label: string
  value: string
  onChange: (url: string) => void
  previewUrl?: string
  onPreviewUrlChange?: (url: string) => void
  aspect?: 'square' | 'video'
  placeholder?: string
  hint?: string
  allowClear?: boolean
  clearLabel?: string
  uploadTestId?: string
  inputTestId?: string
  headerAction?: ReactNode
  children?: ReactNode
}

/**
 * Shared local image direct-upload + URL input + live preview control for Workspace Admin.
 * Uses `/api/mowan/admin/workspace/uploads/asset` (`purpose="catalog_asset"`) with magic-byte validation.
 */
export function AdminImageUploadField(props: AdminImageUploadFieldProps) {
  const { t } = useTranslation()
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const displayUrl = props.previewUrl || props.value
  const showImage = isAssetImageUrl(displayUrl)

  let previewContent: ReactNode
  if (showImage) {
    previewContent = (
      <img
        src={displayUrl}
        alt={props.label}
        className='size-full object-cover'
      />
    )
  } else if (props.value.trim()) {
    previewContent = <span className='text-lg'>{props.value.trim()}</span>
  } else {
    previewContent = (
      <ImageIcon className='size-4 opacity-50' aria-hidden='true' />
    )
  }

  const handleFileChange = async (file: File) => {
    if (file.type && !ALLOWED_IMAGE_MIMES.has(file.type.toLowerCase())) {
      toast.error(t('workspace.admin.uploadInvalidImageToast'))
      return
    }
    setUploading(true)
    try {
      const uploaded = await adminUploadWorkspaceAsset(file)
      props.onChange(uploaded.url)
      props.onPreviewUrlChange?.(uploaded.preview_url || uploaded.url)
      toast.success(t('workspace.admin.uploadImageSuccessToast'))
    } catch (err) {
      handleServerError(err)
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className='space-y-2'>
      <div className='flex items-center justify-between gap-2'>
        <Label htmlFor={props.id}>{props.label}</Label>
        <div className='flex items-center gap-1.5'>
          {props.headerAction}
          {props.allowClear !== false && props.value.trim() ? (
            <Button
              type='button'
              size='xs'
              variant='ghost'
              onClick={() => {
                props.onChange('')
                props.onPreviewUrlChange?.('')
              }}
              className='text-muted-foreground h-6 gap-1 px-1.5 text-[11px]'
            >
              <X className='size-3' aria-hidden='true' />
              <span>{props.clearLabel ?? t('workspace.common.clear')}</span>
            </Button>
          ) : null}
        </div>
      </div>

      <div className='flex flex-wrap items-start gap-3'>
        {props.aspect ? (
          <div
            className={cn(
              'border-border bg-muted/30 text-muted-foreground relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border',
              props.aspect === 'video' ? 'h-16 w-28' : 'size-12'
            )}
          >
            {previewContent}
          </div>
        ) : null}

        <div className='min-w-[200px] flex-1 space-y-2'>
          <div className='flex items-center gap-2'>
            <Input
              id={props.id}
              data-testid={props.inputTestId}
              autoCorrect='off'
              autoCapitalize='none'
              spellCheck={false}
              value={props.value}
              onChange={(e) => {
                props.onChange(e.target.value)
                props.onPreviewUrlChange?.(e.target.value)
              }}
              placeholder={props.placeholder ?? 'https://...'}
              className='h-8 flex-1 text-xs'
            />
            <input
              ref={fileInputRef}
              data-testid={
                props.uploadTestId ? `${props.uploadTestId}-input` : undefined
              }
              type='file'
              accept='image/png,image/jpeg,image/webp,image/gif'
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void handleFileChange(file)
                e.target.value = ''
              }}
            />
            <Button
              type='button'
              size='sm'
              variant='outline'
              data-testid={props.uploadTestId}
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className='h-8 shrink-0 gap-1.5 text-xs'
            >
              {uploading ? (
                <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
              ) : (
                <Upload className='size-3.5' aria-hidden='true' />
              )}
              <span>{t('workspace.admin.uploadImageBtn')}</span>
            </Button>
          </div>
          {props.hint ? (
            <p className='text-muted-foreground text-[11px]'>{props.hint}</p>
          ) : null}
          {props.children}
        </div>
      </div>
    </div>
  )
}
