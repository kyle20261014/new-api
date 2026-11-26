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
import { Check, Download, FileText, FolderPlus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { getFreshAuthHeaders } from '@/lib/auth-session'
import { handleServerError } from '@/lib/handle-server-error'

import type { ArtifactFileInfo } from '../agent/types'
import { formatAssetBytes, uploadWorkspaceAsset } from '../assets/api'

export interface DocumentArtifactCardProps {
  title: string
  file: ArtifactFileInfo
}

function base64ToBlob(b64: string, mimeType: string): Blob {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' })
}

/**
 * Generated Office Document Card (.xlsx / .docx / .pptx / .txt / .md) (A19):
 * Shows filename, format badge, file size, Download button, and 1-click "转存至资产库".
 */
export function DocumentArtifactCard(props: DocumentArtifactCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [savedAssetId, setSavedAssetId] = useState(props.file.asset_id || '')
  const [saving, setSaving] = useState(false)

  const handleDownload = () => {
    if (props.file.url) {
      const a = document.createElement('a')
      a.href = `${props.file.url}${props.file.url.includes('?') ? '&' : '?'}download=1`
      a.download = props.file.filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      return
    }
    if (props.file.data_base64) {
      const blob = base64ToBlob(props.file.data_base64, props.file.mime_type)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = props.file.filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    }
  }

  const handleSaveToAssets = async () => {
    if (savedAssetId || saving) return
    setSaving(true)
    try {
      let blob: Blob
      if (props.file.data_base64) {
        blob = base64ToBlob(props.file.data_base64, props.file.mime_type)
      } else if (props.file.url) {
        const authHeaders = await getFreshAuthHeaders()
        const headers: Record<string, string> = {}
        if (authHeaders.Authorization) {
          headers.Authorization = authHeaders.Authorization
        }
        const resp = await fetch(props.file.url, {
          credentials: 'include',
          headers,
        })
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
        blob = await resp.blob()
      } else {
        throw new Error('Document data unavailable')
      }
      const file = new File([blob], props.file.filename, {
        type: props.file.mime_type || 'application/octet-stream',
      })
      const asset = await uploadWorkspaceAsset(file, {
        name: props.file.filename,
      })
      setSavedAssetId(asset.id)
      toast.success(t('workspace.artifacts.docSavedToAssetsToast'))
    } catch (err) {
      handleServerError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section
      data-testid='document-artifact-card'
      className='border-border bg-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs shadow-sm'
    >
      <div className='flex min-w-0 items-center gap-2.5'>
        <div className='flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300'>
          <FileText className='size-4' aria-hidden='true' />
        </div>
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-1.5'>
            <span className='truncate font-semibold'>
              {props.file.filename || props.title}
            </span>
            <Badge
              variant='secondary'
              className='px-1.5 py-0 text-[10px] uppercase'
            >
              {props.file.format || 'doc'}
            </Badge>
          </div>
          <div className='text-muted-foreground text-[11px]'>
            {formatAssetBytes(props.file.size_bytes, locale)}
          </div>
        </div>
      </div>

      <div className='flex flex-wrap items-center gap-1.5'>
        <Button
          type='button'
          size='sm'
          variant='outline'
          data-testid='doc-artifact-save-asset-btn'
          disabled={Boolean(savedAssetId) || saving}
          onClick={() => void handleSaveToAssets()}
          className='h-7 gap-1 text-[11px]'
        >
          {savedAssetId ? (
            <Check className='size-3 text-emerald-500' aria-hidden='true' />
          ) : (
            <FolderPlus className='size-3' aria-hidden='true' />
          )}
          <span>
            {savedAssetId
              ? t('workspace.artifacts.docAlreadyInAssets')
              : t('workspace.artifacts.saveToAssetsBtn')}
          </span>
        </Button>
        <Button
          type='button'
          size='sm'
          data-testid='doc-artifact-download-btn'
          onClick={handleDownload}
          className='h-7 gap-1 text-[11px]'
        >
          <Download className='size-3' aria-hidden='true' />
          <span>{t('workspace.artifacts.downloadDocBtn')}</span>
        </Button>
      </div>
    </section>
  )
}
