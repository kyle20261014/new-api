import { Camera, Check } from 'lucide-react'
/* oxlint-disable react/only-export-components -- camera presets are data used by the dialog */
import { useState } from 'react'

import { cameraPresetLabel } from '../lib/param-display'
import { useT } from './common'
import { Dialog } from './dialog'

export const CAMERA_PRESETS = [
  '推镜',
  '拉镜',
  '横摇',
  '纵摇',
  '移镜',
  '环绕',
  '跟随',
  '升降',
  '手持',
  '希区柯克变焦',
  '低角度',
  '俯拍',
]

export function CameraDialog({
  open,
  onOpenChange,
  value,
  onChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string[]
  onChange: (next: string[]) => void
}) {
  const { t, language } = useT()
  const [draft, setDraft] = useState<string[]>(value)
  const toggle = (preset: string) => {
    if (draft.includes(preset)) {
      setDraft(draft.filter((item) => item !== preset))
      return
    }
    if (draft.length >= 3) return
    setDraft([...draft, preset])
  }
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('video.cameraTitle')}
      description={t('video.cameraHint')}
      contentClassName='sm:max-w-lg'
      footer={
        <div className='stack-row'>
          <span className='settings-footer-note'>{draft.length}/3</span>
          <button
            type='button'
            className='secondary-button'
            style={{ marginLeft: 'auto' }}
            onClick={() => setDraft([])}
          >
            {t('common.clear')}
          </button>
          <button
            type='button'
            className='primary-button'
            onClick={() => {
              onChange(draft)
              onOpenChange(false)
            }}
          >
            {t('common.apply')}
          </button>
        </div>
      }
    >
      <div className='camera-grid'>
        {CAMERA_PRESETS.map((preset) => (
          <button
            key={preset}
            type='button'
            className='camera-card'
            data-active={draft.includes(preset)}
            onClick={() => toggle(preset)}
          >
            <Camera size={16} />
            <span>{cameraPresetLabel(preset, language)}</span>
            {draft.includes(preset) ? (
              <Check size={11} className='menu-check' />
            ) : null}
          </button>
        ))}
      </div>
      <p className='settings-footer-note'>{t('video.cameraHint')}</p>
    </Dialog>
  )
}
