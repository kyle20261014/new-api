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
import {
  Check,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Presentation,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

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
  const normalized = b64
    .replace(/^data:[^;]+;base64,/i, '')
    .replaceAll(/\s+/g, '')
  const binary = atob(normalized)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' })
}

type DocVisualMeta = {
  tone: 'pptx' | 'docx' | 'xlsx' | 'text'
  labelKey: string
  icon: typeof FileText
}

function resolveDocVisualMeta(format: string, filename: string): DocVisualMeta {
  const ext = (format || filename.split('.').pop() || '').toLowerCase().trim()
  if (ext === 'pptx' || ext === 'ppt') {
    return {
      tone: 'pptx',
      labelKey: 'workspace.artifacts.docFormatPptx',
      icon: Presentation,
    }
  }
  if (ext === 'docx' || ext === 'doc') {
    return {
      tone: 'docx',
      labelKey: 'workspace.artifacts.docFormatDocx',
      icon: FileText,
    }
  }
  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
    return {
      tone: 'xlsx',
      labelKey: 'workspace.artifacts.docFormatXlsx',
      icon: FileSpreadsheet,
    }
  }
  return {
    tone: 'text',
    labelKey: 'workspace.artifacts.docFormatText',
    icon: FileCode2,
  }
}

/**
 * Generated Office Document Card (.pptx / .docx / .xlsx / .txt / .md) (A19):
 * Sleek dark-workspace card aligned 1:1 with Xuelang AI `.wendang-ka` style,
 * featuring format-tinted icon badge, filename, slide/size summary, 1-click download,
 * and 1-click "转存至资产库".
 */
export function DocumentArtifactCard(props: DocumentArtifactCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [savedAssetId, setSavedAssetId] = useState(props.file.asset_id || '')
  const [saving, setSaving] = useState(false)

  const displayName = props.file.filename || props.title
  const visual = resolveDocVisualMeta(props.file.format, displayName)
  const FormatIcon = visual.icon

  const metaParts: string[] = [t(visual.labelKey)]
  if (typeof props.file.slide_count === 'number' && props.file.slide_count > 0) {
    metaParts.push(
      t('workspace.artifacts.docSlideCount', { count: props.file.slide_count })
    )
  }
  if (props.file.size_bytes > 0) {
    metaParts.push(formatAssetBytes(props.file.size_bytes, locale))
  }
  metaParts.push(t('workspace.artifacts.docReadyClickDownload'))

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
      try {
        const blob = base64ToBlob(props.file.data_base64, props.file.mime_type)
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = props.file.filename
        document.body.appendChild(a)
        a.click()
        a.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      } catch {
        toast.error(t('workspace.artifacts.docDownloadFailed'))
      }
      return
    }
    toast.error(t('workspace.artifacts.docDownloadUnavailable'))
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
      data-doc-format={visual.tone}
      className='ws-doc-card'
    >
      <button
        type='button'
        onClick={handleDownload}
        className='ws-doc-card-main'
        title={t('workspace.artifacts.downloadDocBtn')}
      >
        <span
          className={`ws-doc-card-icon ws-doc-card-icon--${visual.tone}`}
          aria-hidden='true'
        >
          <FormatIcon size={18} />
        </span>
        <span className='ws-doc-card-meta'>
          <span className='ws-doc-card-title'>{displayName}</span>
          <span className='ws-doc-card-sub'>{metaParts.join(' · ')}</span>
        </span>
      </button>

      <div className='ws-doc-card-actions'>
        <button
          type='button'
          data-testid='doc-artifact-save-asset-btn'
          disabled={Boolean(savedAssetId) || saving}
          onClick={() => void handleSaveToAssets()}
          className={`ws-doc-card-btn${savedAssetId ? ' is-saved' : ''}`}
          title={
            savedAssetId
              ? t('workspace.artifacts.docAlreadyInAssets')
              : t('workspace.artifacts.saveToAssetsBtn')
          }
          aria-label={
            savedAssetId
              ? t('workspace.artifacts.docAlreadyInAssets')
              : t('workspace.artifacts.saveToAssetsBtn')
          }
        >
          {savedAssetId ? (
            <Check size={14} aria-hidden='true' />
          ) : (
            <FolderPlus size={14} aria-hidden='true' />
          )}
        </button>

        <button
          type='button'
          data-testid='doc-artifact-download-btn'
          onClick={handleDownload}
          className='ws-doc-card-btn ws-doc-card-btn--download'
          title={t('workspace.artifacts.downloadDocBtn')}
          aria-label={t('workspace.artifacts.downloadDocBtn')}
        >
          <Download size={15} aria-hidden='true' />
        </button>
      </div>
    </section>
  )
}
