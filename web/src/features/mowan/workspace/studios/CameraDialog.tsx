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
import { Check, Film, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { PrototypeDialog as Dialog } from '../components/shared'
import {
  CAMERA_CATEGORY_TABS,
  CAMERA_MAX_SELECT,
  CAMERA_PRESETS,
  CAMERA_PRESET_MAP,
  toggleCameraSelection,
  type CameraCategoryId,
} from './camera-presets'

export interface CameraDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  selectedCameras: string[]
  onConfirm: (cameras: string[]) => void
}

/**
 * 1:1 Camera Plaza (`运镜广场`, A14):
 * - 6 category tabs + 23 presets backed by 46 local `.webp` assets under `/images/mowan/workspace/yunjing/`
 * - Static thumbnail by default; switches to `-anim.webp` on hover or when selected
 * - `固定镜头` (`fixed`) mutually exclusive with all dynamic movements (with Toast)
 * - Max 3 movements combined (with Toast)
 * - Whole-clip footer disclaimer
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
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)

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

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.cameraPlaza.title')}
      description={t('workspace.cameraPlaza.subtitle', {
        selected: formatNumber(draft.length, locale),
        max: formatNumber(CAMERA_MAX_SELECT, locale),
      })}
      contentClassName='sm:max-w-4xl'
      footer={
        <div className='flex w-full flex-wrap items-center justify-between gap-2'>
          <p
            data-testid='camera-plaza-whole-clip-note'
            className='text-muted-foreground flex items-center gap-1.5 text-xs'
          >
            <Film
              className='size-3.5 shrink-0 text-sky-500'
              aria-hidden='true'
            />
            <span>{t('workspace.cameraPlaza.wholeClipDisclaimer')}</span>
          </p>
          <div className='flex items-center gap-2'>
            {draft.length > 0 ? (
              <Button
                type='button'
                variant='ghost'
                size='sm'
                onClick={() => setDraft([])}
                className='gap-1 text-xs'
              >
                <Trash2 className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.cameraPlaza.clearAll')}</span>
              </Button>
            ) : null}
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => props.onOpenChange(false)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              size='sm'
              data-testid='camera-plaza-confirm-btn'
              onClick={() => {
                props.onConfirm(draft)
                props.onOpenChange(false)
              }}
            >
              {t('workspace.cameraPlaza.confirmBtn', {
                count: formatNumber(draft.length, locale),
              })}
            </Button>
          </div>
        </div>
      }
    >
      <div className='space-y-3 text-xs'>
        {/* Category Tabs (6 tabs) */}
        <div
          role='tablist'
          aria-label={t('workspace.cameraPlaza.tabsAria')}
          className='flex flex-wrap items-center gap-1.5'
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
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  active
                    ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                    : 'border-border text-muted-foreground hover:bg-accent'
                )}
              >
                {t(tab.labelKey)}
              </button>
            )
          })}
        </div>

        {/* Selected Chips */}
        {draft.length > 0 ? (
          <div className='bg-muted/30 border-border/60 flex flex-wrap items-center gap-1.5 rounded-xl border px-3 py-2'>
            <span className='text-muted-foreground mr-1 text-[11px]'>
              {t('workspace.cameraPlaza.selectedLabel')}
            </span>
            {draft.map((key) => {
              const preset = CAMERA_PRESET_MAP.get(key)
              return (
                <Badge
                  key={key}
                  variant='secondary'
                  className='gap-1 rounded-full pr-1.5 text-[11px]'
                >
                  <span>{preset ? t(preset.labelKey) : key}</span>
                  <button
                    type='button'
                    aria-label={t('workspace.cameraPlaza.removePresetAria', {
                      name: preset ? t(preset.labelKey) : key,
                    })}
                    onClick={() => handleToggle(key)}
                    className='hover:text-foreground rounded-full p-0.5'
                  >
                    <X className='size-3' aria-hidden='true' />
                  </button>
                </Badge>
              )
            })}
          </div>
        ) : null}

        {/* 23 Camera Cards */}
        <div className='grid max-h-[420px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4'>
          {visiblePresets.map((preset) => {
            const selected = draft.includes(preset.key)
            const hovered = hoveredKey === preset.key
            const imgSrc =
              selected || hovered ? preset.animSrc : preset.staticSrc
            return (
              <button
                key={preset.key}
                type='button'
                data-testid={`camera-card-${preset.key}`}
                aria-pressed={selected}
                onMouseEnter={() => setHoveredKey(preset.key)}
                onMouseLeave={() =>
                  setHoveredKey((prev) => (prev === preset.key ? null : prev))
                }
                onClick={() => handleToggle(preset.key)}
                className={cn(
                  'group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all',
                  selected
                    ? 'border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/40'
                    : 'border-border bg-card hover:border-sky-500/50'
                )}
              >
                <div className='bg-muted/40 relative aspect-[16/10] w-full overflow-hidden'>
                  <img
                    src={imgSrc}
                    alt={t(preset.labelKey)}
                    loading='lazy'
                    className='size-full object-cover transition-transform duration-300 group-hover:scale-105'
                  />
                  {selected ? (
                    <span className='absolute top-1.5 right-1.5 inline-flex size-5 items-center justify-center rounded-full bg-sky-500 text-white shadow'>
                      <Check className='size-3' aria-hidden='true' />
                    </span>
                  ) : null}
                  {preset.isFixed ? (
                    <span className='absolute bottom-1.5 left-1.5 rounded-full bg-amber-500/90 px-1.5 py-0.5 text-[10px] font-semibold text-white'>
                      {t('workspace.cameraPlaza.exclusiveTag')}
                    </span>
                  ) : null}
                </div>
                <div className='space-y-0.5 p-2'>
                  <div className='text-foreground truncate font-semibold'>
                    {t(preset.labelKey)}
                  </div>
                  <div className='text-muted-foreground line-clamp-2 text-[11px] leading-snug'>
                    {t(preset.descKey)}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </Dialog>
  )
}
