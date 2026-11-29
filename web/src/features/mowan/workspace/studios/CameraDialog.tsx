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
import { Check, Film, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  CAMERA_CATEGORY_TABS,
  CAMERA_MAX_SELECT,
  CAMERA_PRESETS,
  CAMERA_PRESET_MAP,
  toggleCameraSelection,
  type CameraCategoryId,
} from './camera-presets'

import './camera-plaza.css'

export interface CameraDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  selectedCameras: string[]
  onConfirm: (cameras: string[]) => void
}

const CATEGORY_LABEL_KEY_MAP: Record<Exclude<CameraCategoryId, 'all'>, string> =
  {
    basic: 'workspace.cameraPlaza.tabs.basic',
    push_pull: 'workspace.cameraPlaza.tabs.pushPull',
    pan_tilt: 'workspace.cameraPlaza.tabs.panTilt',
    orbit: 'workspace.cameraPlaza.tabs.orbit',
    special: 'workspace.cameraPlaza.tabs.special',
  }

/**
 * 1:1 Camera Plaza (`运镜广场`, W-38 / A14):
 * - Uses transplanted `camera-plaza.css` (`.yjgc-*` warm orange `#f97316` system, 3:2 cards, single-line header)
 * - 6 category tabs (basic: 3, push_pull: 5, pan_tilt: 8, orbit: 4, special: 3) backed by 46 local WebP assets
 * - Poster `backgroundImage` backdrop prevents flicker when swapping to `-anim.webp`
 * - Hover, keyboard focus (`onFocus`/`onBlur`), or selection activates animated preview
 * - `固定镜头` (`fixed`) mutually exclusive with dynamic movements; max 3 dynamic movements
 */
export function CameraDialog(props: CameraDialogProps) {
  if (!props.open) return null
  return <CameraDialogContent {...props} />
}

function CameraDialogContent(props: CameraDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const [activeTab, setActiveTab] = useState<CameraCategoryId>('all')
  const [draft, setDraft] = useState<string[]>(() => props.selectedCameras)
  const [previewKey, setPreviewKey] = useState<string | null>(null)

  const { onOpenChange } = props

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onOpenChange(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onOpenChange])

  const visiblePresets = useMemo(() => {
    if (activeTab === 'all') return CAMERA_PRESETS
    return CAMERA_PRESETS.filter((item) => item.category === activeTab)
  }, [activeTab])

  const handleToggle = (key: string) => {
    const res = toggleCameraSelection(draft, key)
    if (res.reason === 'max_limit_reached') {
      toast.warning(
        t('workspace.cameraPlaza.maxLimitToast', {
          max: formatNumber(CAMERA_MAX_SELECT, locale),
        })
      )
      return
    }
    if (res.reason === 'fixed_replaced_others') {
      toast.info(t('workspace.cameraPlaza.fixedExclusiveToast'))
    } else if (res.reason === 'other_replaced_fixed') {
      toast.info(t('workspace.cameraPlaza.fixedClearedToast'))
    }
    setDraft(res.next)
  }

  const content = (
    <div
      className='yjgc-overlay'
      data-testid='camera-plaza-overlay'
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onOpenChange(false)
        }
      }}
    >
      <div
        role='dialog'
        aria-modal='true'
        aria-label={t('workspace.cameraPlaza.title')}
        className='yjgc-dialog'
      >
        {/* Single-line header: title + count pill + 6 category tabs + close */}
        <header className='yjgc-header'>
          <div className='yjgc-title'>
            <Film size={16} aria-hidden='true' />
            <span>{t('workspace.cameraPlaza.title')}</span>
            <span className='yjgc-max'>
              {formatNumber(draft.length, locale)}/
              {formatNumber(CAMERA_MAX_SELECT, locale)}
            </span>
          </div>

          <div
            role='tablist'
            aria-label={t('workspace.cameraPlaza.tabsAria')}
            className='yjgc-tabs'
          >
            {CAMERA_CATEGORY_TABS.map((tab) => {
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type='button'
                  role='tab'
                  aria-selected={active}
                  data-testid={`camera-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn('yjgc-tab', active && 'active')}
                >
                  {t(tab.labelKey)}
                </button>
              )
            })}
          </div>

          <button
            type='button'
            className='yjgc-close'
            aria-label={t('workspace.common.close')}
            onClick={() => onOpenChange(false)}
          >
            <X size={16} aria-hidden='true' />
          </button>
        </header>

        {/* 23 Camera Cards (3:2 aspect ratio, poster backgroundImage backdrop) */}
        <div className='yjgc-body'>
          <div className='yjgc-grid'>
            {visiblePresets.map((preset) => {
              const selected = draft.includes(preset.key)
              const activePreview = previewKey === preset.key
              const imgSrc =
                selected || activePreview ? preset.animSrc : preset.staticSrc
              const badgeText = preset.isFixed
                ? t('workspace.cameraPlaza.exclusiveTag')
                : t(CATEGORY_LABEL_KEY_MAP[preset.category])

              return (
                <button
                  key={preset.key}
                  type='button'
                  data-testid={`camera-card-${preset.key}`}
                  aria-pressed={selected}
                  onMouseEnter={() => setPreviewKey(preset.key)}
                  onMouseLeave={() =>
                    setPreviewKey((prev) =>
                      prev === preset.key ? null : prev
                    )
                  }
                  onFocus={() => setPreviewKey(preset.key)}
                  onBlur={() =>
                    setPreviewKey((prev) =>
                      prev === preset.key ? null : prev
                    )
                  }
                  onClick={() => handleToggle(preset.key)}
                  className={cn('yjgc-card', selected && 'is-selected')}
                >
                  <div
                    className='yjgc-card-media'
                    style={{ backgroundImage: `url(${preset.staticSrc})` }}
                  >
                    <img
                      src={imgSrc}
                      alt={t(preset.labelKey)}
                      loading='lazy'
                      className='yjgc-gif'
                    />
                    {selected ? (
                      <span className='yjgc-check' aria-hidden='true'>
                        <Check size={12} strokeWidth={2.6} />
                      </span>
                    ) : null}
                    <span className='yjgc-group-badge'>{badgeText}</span>
                  </div>
                  <div className='yjgc-card-name'>{t(preset.labelKey)}</div>
                  <div className='yjgc-card-phrase'>{t(preset.descKey)}</div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Footer: selected orange chips, whole-clip note, clear/cancel/orange confirm */}
        <footer className='yjgc-footer'>
          <div className='yjgc-selected'>
            <span className='yjgc-selected-label'>
              {t('workspace.cameraPlaza.selectedLabel')}
            </span>
            {draft.length === 0 ? (
              <span className='yjgc-selected-empty'>
                {t('workspace.cameraPlaza.subtitle', {
                  selected: formatNumber(draft.length, locale),
                  max: formatNumber(CAMERA_MAX_SELECT, locale),
                })}
              </span>
            ) : (
              draft.map((key) => {
                const preset = CAMERA_PRESET_MAP.get(key)
                const label = preset ? t(preset.labelKey) : key
                return (
                  <span key={key} className='yjgc-chip'>
                    <span>{label}</span>
                    <button
                      type='button'
                      className='yjgc-chip-x'
                      aria-label={t('workspace.cameraPlaza.removePresetAria', {
                        name: label,
                      })}
                      onClick={() => handleToggle(key)}
                    >
                      <X size={11} aria-hidden='true' />
                    </button>
                  </span>
                )
              })
            )}
          </div>

          <p
            data-testid='camera-plaza-whole-clip-note'
            className='yjgc-note'
          >
            {t('workspace.cameraPlaza.wholeClipDisclaimer')}
          </p>

          <div className='yjgc-actions'>
            {draft.length > 0 ? (
              <button
                type='button'
                className='yjgc-btn yjgc-btn-ghost'
                onClick={() => setDraft([])}
              >
                {t('workspace.cameraPlaza.clearAll')}
              </button>
            ) : null}
            <button
              type='button'
              className='yjgc-btn yjgc-btn-ghost'
              onClick={() => onOpenChange(false)}
            >
              {t('workspace.common.cancel')}
            </button>
            <button
              type='button'
              data-testid='camera-plaza-confirm-btn'
              className='yjgc-btn yjgc-btn-primary'
              onClick={() => {
                props.onConfirm(draft)
                onOpenChange(false)
              }}
            >
              {t('workspace.cameraPlaza.confirmBtn', {
                count: formatNumber(draft.length, locale),
              })}
            </button>
          </div>
        </footer>
      </div>
    </div>
  )

  if (typeof document === 'undefined') {
    return content
  }
  return createPortal(content, document.body)
}
