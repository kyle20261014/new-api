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
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'

import { FALLBACK_PRESET_VOICES } from '../studios/voice-presets'
import type { MediaOperationId, MediaOperationParams } from './types'

export interface MediaParamControlsProps {
  operation: MediaOperationId
  params: MediaOperationParams
  onChange: (patch: Partial<MediaOperationParams>) => void
}

const CROP_RATIO_PRESETS: ReadonlyArray<{
  id: string
  ratio: [number, number] | null
  labelKey?: string
}> = [
  { id: 'free', ratio: null, labelKey: 'workspace.mediaTools.params.cropFree' },
  { id: '1:1', ratio: [1, 1] },
  { id: '16:9', ratio: [16, 9] },
  { id: '9:16', ratio: [9, 16] },
  { id: '4:3', ratio: [4, 3] },
  { id: '3:4', ratio: [3, 4] },
]

const DUB_VOICE_NONE = '__uploaded__'

function parseOptionalNumber(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (trimmed === '') return undefined
  const n = Number(trimmed)
  return Number.isFinite(n) ? n : undefined
}

export function MediaParamControls(props: MediaParamControlsProps) {
  const { t } = useTranslation()
  const op = props.operation
  const p = props.params

  if (op === 'query' || op === 'mute' || op === 'join' || op === 'reverse') {
    return (
      <p className='text-muted-foreground text-xs'>
        {t('workspace.mediaTools.params.noExtraParams')}
      </p>
    )
  }

  const handleApplyCropPreset = (
    presetId: string,
    ratio: [number, number] | null
  ) => {
    if (!ratio) {
      props.onChange({ crop_aspect: 'free' })
      return
    }
    const baseWidth = Math.max(16, Math.min(8192, p.width ?? 512))
    const nextHeight = Math.max(
      16,
      Math.min(8192, Math.round((baseWidth * ratio[1]) / ratio[0]))
    )
    props.onChange({
      crop_aspect: presetId,
      width: baseWidth,
      height: nextHeight,
    })
  }

  return (
    <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
      {op === 'convert' ||
      op === 'compress' ||
      op === 'resize' ||
      op === 'crop' ||
      op === 'rotate' ||
      op === 'flip' ? (
        <div className='space-y-1'>
          <Label className='text-xs'>
            {t('workspace.mediaTools.params.format')}
          </Label>
          <Select
            value={p.format ?? (op === 'compress' ? 'jpeg' : 'png')}
            onValueChange={(val) => {
              if (val) props.onChange({ format: val })
            }}
          >
            <SelectTrigger className='w-full text-xs'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='png'>PNG</SelectItem>
              <SelectItem value='jpeg'>JPEG</SelectItem>
              <SelectItem value='webp'>WebP</SelectItem>
              {op === 'convert' ? (
                <SelectItem value='gif'>GIF</SelectItem>
              ) : null}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {op === 'convert' || op === 'compress' ? (
        <div className='space-y-1'>
          <Label htmlFor='media-param-quality' className='text-xs'>
            {t('workspace.mediaTools.params.quality')}
          </Label>
          <Input
            id='media-param-quality'
            type='number'
            min={1}
            max={100}
            value={p.quality ?? (op === 'compress' ? 75 : 90)}
            onChange={(e) =>
              props.onChange({ quality: parseOptionalNumber(e.target.value) })
            }
          />
        </div>
      ) : null}

      {op === 'compress' ? (
        <div className='space-y-1'>
          <Label htmlFor='media-param-max-width' className='text-xs'>
            {t('workspace.mediaTools.params.maxWidth')}
          </Label>
          <Input
            id='media-param-max-width'
            type='number'
            min={16}
            max={8192}
            placeholder='1920'
            value={p.max_width ?? ''}
            onChange={(e) =>
              props.onChange({ max_width: parseOptionalNumber(e.target.value) })
            }
          />
        </div>
      ) : null}

      {op === 'resize' ? (
        <>
          <div className='space-y-1'>
            <Label htmlFor='media-param-width' className='text-xs'>
              {t('workspace.mediaTools.params.width')}
            </Label>
            <Input
              id='media-param-width'
              type='number'
              min={16}
              max={8192}
              value={p.width ?? ''}
              onChange={(e) =>
                props.onChange({ width: parseOptionalNumber(e.target.value) })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-height' className='text-xs'>
              {t('workspace.mediaTools.params.height')}
            </Label>
            <Input
              id='media-param-height'
              type='number'
              min={16}
              max={8192}
              value={p.height ?? ''}
              onChange={(e) =>
                props.onChange({ height: parseOptionalNumber(e.target.value) })
              }
            />
          </div>
          <div className='flex items-center justify-between gap-2 pt-2 sm:col-span-2'>
            <Label htmlFor='media-param-keep-aspect' className='text-xs'>
              {t('workspace.mediaTools.params.keepAspect')}
            </Label>
            <Switch
              id='media-param-keep-aspect'
              checked={p.keep_aspect !== false}
              onCheckedChange={(checked) =>
                props.onChange({ keep_aspect: checked })
              }
            />
          </div>
        </>
      ) : null}

      {op === 'crop' ? (
        <>
          <div className='space-y-1.5 sm:col-span-2'>
            <Label className='text-xs'>
              {t('workspace.mediaTools.params.cropPresetLabel')}
            </Label>
            <div className='flex flex-wrap gap-1.5'>
              {CROP_RATIO_PRESETS.map((preset) => {
                const active = (p.crop_aspect ?? 'free') === preset.id
                return (
                  <Button
                    key={preset.id}
                    type='button'
                    size='sm'
                    variant={active ? 'default' : 'outline'}
                    data-testid={`media-crop-preset-${preset.id}`}
                    aria-pressed={active}
                    onClick={() =>
                      handleApplyCropPreset(preset.id, preset.ratio)
                    }
                    className='h-7 rounded-md px-2.5 text-[11px]'
                  >
                    {preset.labelKey ? t(preset.labelKey) : preset.id}
                  </Button>
                )
              })}
            </div>
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-x' className='text-xs'>
              {t('workspace.mediaTools.params.cropX')}
            </Label>
            <Input
              id='media-param-x'
              type='number'
              min={0}
              max={8192}
              value={p.x ?? 0}
              onChange={(e) =>
                props.onChange({ x: parseOptionalNumber(e.target.value) ?? 0 })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-y' className='text-xs'>
              {t('workspace.mediaTools.params.cropY')}
            </Label>
            <Input
              id='media-param-y'
              type='number'
              min={0}
              max={8192}
              value={p.y ?? 0}
              onChange={(e) =>
                props.onChange({ y: parseOptionalNumber(e.target.value) ?? 0 })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-crop-w' className='text-xs'>
              {t('workspace.mediaTools.params.width')}
            </Label>
            <Input
              id='media-param-crop-w'
              type='number'
              min={1}
              max={8192}
              value={p.width ?? 512}
              onChange={(e) =>
                props.onChange({ width: parseOptionalNumber(e.target.value) })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-crop-h' className='text-xs'>
              {t('workspace.mediaTools.params.height')}
            </Label>
            <Input
              id='media-param-crop-h'
              type='number'
              min={1}
              max={8192}
              value={p.height ?? 512}
              onChange={(e) =>
                props.onChange({ height: parseOptionalNumber(e.target.value) })
              }
            />
          </div>
        </>
      ) : null}

      {op === 'rotate' ? (
        <div className='space-y-1'>
          <Label htmlFor='media-param-degrees' className='text-xs'>
            {t('workspace.mediaTools.params.degrees')}
          </Label>
          <Input
            id='media-param-degrees'
            type='number'
            min={-360}
            max={360}
            step={15}
            value={p.degrees ?? 90}
            onChange={(e) =>
              props.onChange({ degrees: parseOptionalNumber(e.target.value) })
            }
          />
        </div>
      ) : null}

      {op === 'flip' ? (
        <div className='space-y-1'>
          <Label className='text-xs'>
            {t('workspace.mediaTools.params.direction')}
          </Label>
          <Select
            value={p.direction ?? 'horizontal'}
            onValueChange={(val) => {
              if (
                val === 'horizontal' ||
                val === 'vertical' ||
                val === 'both'
              ) {
                props.onChange({ direction: val })
              }
            }}
          >
            <SelectTrigger className='w-full text-xs'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='horizontal'>
                {t('workspace.mediaTools.params.flipHorizontal')}
              </SelectItem>
              <SelectItem value='vertical'>
                {t('workspace.mediaTools.params.flipVertical')}
              </SelectItem>
              <SelectItem value='both'>
                {t('workspace.mediaTools.params.flipBoth')}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {op === 'trim' ? (
        <>
          <div className='space-y-1'>
            <Label htmlFor='media-param-start' className='text-xs'>
              {t('workspace.mediaTools.params.startSec')}
            </Label>
            <Input
              id='media-param-start'
              type='number'
              min={0}
              max={3600}
              step={0.1}
              value={p.start_sec ?? 0}
              onChange={(e) =>
                props.onChange({
                  start_sec: parseOptionalNumber(e.target.value) ?? 0,
                })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-end' className='text-xs'>
              {t('workspace.mediaTools.params.endSec')}
            </Label>
            <Input
              id='media-param-end'
              type='number'
              min={0.1}
              max={3600}
              step={0.1}
              value={p.end_sec ?? 5}
              onChange={(e) =>
                props.onChange({ end_sec: parseOptionalNumber(e.target.value) })
              }
            />
          </div>
        </>
      ) : null}

      {op === 'gif' ? (
        <>
          <div className='space-y-1'>
            <Label htmlFor='media-param-gif-start' className='text-xs'>
              {t('workspace.mediaTools.params.startSec')}
            </Label>
            <Input
              id='media-param-gif-start'
              type='number'
              min={0}
              max={3600}
              step={0.1}
              value={p.start_sec ?? 0}
              onChange={(e) =>
                props.onChange({
                  start_sec: parseOptionalNumber(e.target.value) ?? 0,
                })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-gif-dur' className='text-xs'>
              {t('workspace.mediaTools.params.durationSec')}
            </Label>
            <Input
              id='media-param-gif-dur'
              type='number'
              min={0.2}
              max={60}
              step={0.5}
              value={p.duration_sec ?? 5}
              onChange={(e) =>
                props.onChange({
                  duration_sec: parseOptionalNumber(e.target.value),
                })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-gif-fps' className='text-xs'>
              {t('workspace.mediaTools.params.gifFps')}
            </Label>
            <Input
              id='media-param-gif-fps'
              type='number'
              min={5}
              max={24}
              value={p.fps ?? 12}
              onChange={(e) =>
                props.onChange({ fps: parseOptionalNumber(e.target.value) })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-gif-w' className='text-xs'>
              {t('workspace.mediaTools.params.width')}
            </Label>
            <Input
              id='media-param-gif-w'
              type='number'
              min={16}
              max={1280}
              value={p.width ?? 480}
              onChange={(e) =>
                props.onChange({ width: parseOptionalNumber(e.target.value) })
              }
            />
          </div>
        </>
      ) : null}

      {op === 'extract' ? (
        <div className='space-y-1'>
          <Label className='text-xs'>
            {t('workspace.mediaTools.params.audioFormat')}
          </Label>
          <Select
            value={p.format ?? 'mp3'}
            onValueChange={(val) => {
              if (val) props.onChange({ format: val })
            }}
          >
            <SelectTrigger className='w-full text-xs'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='mp3'>MP3</SelectItem>
              <SelectItem value='wav'>WAV</SelectItem>
              <SelectItem value='aac'>AAC (M4A)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {op === 'dub' ? (
        <>
          <div className='space-y-1'>
            <Label className='text-xs'>
              {t('workspace.mediaTools.params.dubMode')}
            </Label>
            <Select
              value={p.mode ?? 'replace'}
              onValueChange={(val) => {
                if (val === 'replace' || val === 'mix') {
                  props.onChange({ mode: val })
                }
              }}
            >
              <SelectTrigger className='w-full text-xs'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='replace'>
                  {t('workspace.mediaTools.params.dubReplace')}
                </SelectItem>
                <SelectItem value='mix'>
                  {t('workspace.mediaTools.params.dubMix')}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-1'>
            <Label className='text-xs'>
              {t('workspace.mediaTools.params.dubVoiceLabel')}
            </Label>
            <Select
              value={p.dub_voice_id || DUB_VOICE_NONE}
              onValueChange={(val) => {
                props.onChange({
                  dub_voice_id:
                    !val || val === DUB_VOICE_NONE ? undefined : val,
                })
              }}
            >
              <SelectTrigger
                data-testid='media-param-dub-voice'
                className='w-full text-xs'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DUB_VOICE_NONE}>
                  {t('workspace.mediaTools.params.dubVoiceUploaded')}
                </SelectItem>
                {FALLBACK_PRESET_VOICES.map((voice) => (
                  <SelectItem key={voice.id} value={voice.id}>
                    {voice.name} · {voice.style}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-dub-vol' className='text-xs'>
              {t('workspace.mediaTools.params.dubVolume')}
            </Label>
            <Input
              id='media-param-dub-vol'
              type='number'
              min={0}
              max={5}
              step={0.1}
              value={p.dub_volume ?? 1.0}
              onChange={(e) =>
                props.onChange({
                  dub_volume: parseOptionalNumber(e.target.value),
                })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-dub-orig-vol' className='text-xs'>
              {t('workspace.mediaTools.params.originalVolume')}
            </Label>
            <Input
              id='media-param-dub-orig-vol'
              type='number'
              min={0}
              max={5}
              step={0.1}
              value={p.original_volume ?? 0.3}
              onChange={(e) =>
                props.onChange({
                  original_volume: parseOptionalNumber(e.target.value),
                })
              }
            />
          </div>
        </>
      ) : null}

      {op === 'bgm' ? (
        <>
          <div className='space-y-1'>
            <Label htmlFor='media-param-bgm-vol' className='text-xs'>
              {t('workspace.mediaTools.params.bgmVolume')}
            </Label>
            <Input
              id='media-param-bgm-vol'
              type='number'
              min={0}
              max={5}
              step={0.1}
              value={p.bgm_volume ?? 0.3}
              onChange={(e) =>
                props.onChange({
                  bgm_volume: parseOptionalNumber(e.target.value),
                })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label htmlFor='media-param-orig-vol' className='text-xs'>
              {t('workspace.mediaTools.params.originalVolume')}
            </Label>
            <Input
              id='media-param-orig-vol'
              type='number'
              min={0}
              max={5}
              step={0.1}
              value={p.original_volume ?? 1.0}
              onChange={(e) =>
                props.onChange({
                  original_volume: parseOptionalNumber(e.target.value),
                })
              }
            />
          </div>
        </>
      ) : null}

      {op === 'speed' ? (
        <div className='space-y-1'>
          <Label htmlFor='media-param-speed' className='text-xs'>
            {t('workspace.mediaTools.params.speedFactor')}
          </Label>
          <Input
            id='media-param-speed'
            type='number'
            min={0.25}
            max={4}
            step={0.25}
            value={p.speed ?? 1.5}
            onChange={(e) =>
              props.onChange({ speed: parseOptionalNumber(e.target.value) })
            }
          />
        </div>
      ) : null}

      {op === 'screenshot' ? (
        <>
          <div className='space-y-1'>
            <Label htmlFor='media-param-ts' className='text-xs'>
              {t('workspace.mediaTools.params.timestampSec')}
            </Label>
            <Input
              id='media-param-ts'
              type='number'
              min={0}
              max={3600}
              step={0.1}
              value={p.timestamp_sec ?? 0}
              onChange={(e) =>
                props.onChange({
                  timestamp_sec: parseOptionalNumber(e.target.value) ?? 0,
                })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label className='text-xs'>
              {t('workspace.mediaTools.params.format')}
            </Label>
            <Select
              value={p.format ?? 'png'}
              onValueChange={(val) => {
                if (val) props.onChange({ format: val })
              }}
            >
              <SelectTrigger className='w-full text-xs'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='png'>PNG</SelectItem>
                <SelectItem value='jpeg'>JPEG</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </>
      ) : null}

      {op === 'volume' ? (
        <>
          <div className='space-y-1'>
            <Label htmlFor='media-param-vol' className='text-xs'>
              {t('workspace.mediaTools.params.volumeFactor')}
            </Label>
            <Input
              id='media-param-vol'
              type='number'
              min={0}
              max={5}
              step={0.1}
              value={p.volume ?? 1.2}
              onChange={(e) =>
                props.onChange({ volume: parseOptionalNumber(e.target.value) })
              }
            />
          </div>
          <div className='space-y-1'>
            <Label className='text-xs'>
              {t('workspace.mediaTools.params.audioFormat')}
            </Label>
            <Select
              value={p.format ?? 'mp3'}
              onValueChange={(val) => {
                if (val) props.onChange({ format: val })
              }}
            >
              <SelectTrigger className='w-full text-xs'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='mp3'>MP3</SelectItem>
                <SelectItem value='wav'>WAV</SelectItem>
                <SelectItem value='ogg'>OGG</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </>
      ) : null}
    </div>
  )
}
