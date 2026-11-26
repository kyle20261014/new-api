import { Download, LoaderCircle, Play, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import type { MessageKey } from '../i18n/messages'
import {
  downloadText,
  downloadUrl,
  extensionForMime,
  formatBytes,
  newId,
} from '../lib/format'
import { encodeCanvasImage, imageScale } from '../lib/media-image'
import { useDemoStore } from '../store'
import type { AssetRecord } from '../types'
import { useT } from './common'

type MediaType = 'image' | 'video' | 'audio'
type OutputType = MediaType | 'info'
type ParamKey =
  | 'crop'
  | 'rotate'
  | 'scale'
  | 'brightness'
  | 'contrast'
  | 'saturation'
  | 'blur'
  | 'format'
  | 'quality'
  | 'start'
  | 'end'
  | 'volume'
  | 'speed'
  | 'pitch'
  | 'flip'
  | 'voice'
  | 'join'

interface Operation {
  id: string
  media: MediaType | 'any'
  output: OutputType
  params: ParamKey[]
  fixture?: string
  noteKey: MessageKey
}

// Exactly the 18 operations from S20 / A20, each with a distinct output contract.
// oxlint-disable-next-line react-refresh/only-export-components -- tests reuse this operation contract.
export const OPERATIONS: Operation[] = [
  {
    id: 'query',
    media: 'any',
    output: 'info',
    params: [],
    noteKey: 'processing.note.query',
  },
  {
    id: 'trim',
    media: 'video',
    output: 'video',
    params: ['start', 'end'],
    fixture: 'trimmed.mp4',
    noteKey: 'processing.note.trim',
  },
  {
    id: 'convert',
    media: 'image',
    output: 'image',
    params: ['format', 'quality'],
    noteKey: 'processing.note.convert',
  },
  {
    id: 'gif',
    media: 'video',
    output: 'image',
    params: ['start', 'end'],
    fixture: 'gif-result.gif',
    noteKey: 'processing.note.gif',
  },
  {
    id: 'extract',
    media: 'video',
    output: 'audio',
    params: [],
    fixture: 'extracted-audio.mp3',
    noteKey: 'processing.note.extract',
  },
  {
    id: 'mute',
    media: 'video',
    output: 'video',
    params: [],
    fixture: 'processed.mp4',
    noteKey: 'processing.note.mute',
  },
  {
    id: 'dub',
    media: 'video',
    output: 'video',
    params: ['voice', 'volume'],
    fixture: 'operation-dub.mp4',
    noteKey: 'processing.note.dub',
  },
  {
    id: 'bgm',
    media: 'video',
    output: 'video',
    params: ['volume'],
    fixture: 'operation-bgm.mp4',
    noteKey: 'processing.note.bgm',
  },
  {
    id: 'compress',
    media: 'image',
    output: 'image',
    params: ['scale', 'quality', 'format'],
    noteKey: 'processing.note.compress',
  },
  {
    id: 'speed',
    media: 'video',
    output: 'video',
    params: ['speed'],
    fixture: 'processed.mp4',
    noteKey: 'processing.note.speed',
  },
  {
    id: 'volume',
    media: 'audio',
    output: 'audio',
    params: ['volume'],
    fixture: 'voice.mp3',
    noteKey: 'processing.note.volume',
  },
  {
    id: 'join',
    media: 'video',
    output: 'video',
    params: ['join'],
    fixture: 'operation-join.mp4',
    noteKey: 'processing.note.join',
  },
  {
    id: 'screenshot',
    media: 'video',
    output: 'image',
    params: ['start'],
    fixture: 'frame.jpg',
    noteKey: 'processing.note.screenshot',
  },
  {
    id: 'resize',
    media: 'image',
    output: 'image',
    params: ['scale', 'format', 'quality'],
    noteKey: 'processing.note.resize',
  },
  {
    id: 'crop',
    media: 'image',
    output: 'image',
    params: ['crop', 'format', 'quality'],
    noteKey: 'processing.note.crop',
  },
  {
    id: 'rotate',
    media: 'image',
    output: 'image',
    params: ['rotate', 'format', 'quality'],
    noteKey: 'processing.note.rotate',
  },
  {
    id: 'flip',
    media: 'image',
    output: 'image',
    params: ['flip', 'format', 'quality'],
    noteKey: 'processing.note.flip',
  },
  {
    id: 'reverse',
    media: 'video',
    output: 'video',
    params: [],
    fixture: 'trimmed.mp4',
    noteKey: 'processing.note.reverse',
  },
]

const FIXTURE_BASE = '/llm-demo/fixtures/'

export interface ProcessParams {
  crop: number
  rotate: number
  scale: number
  brightness: number
  contrast: number
  saturation: number
  blur: number
  format: string
  quality: number
  start: number
  end: number
  volume: number
  speed: number
  pitch: number
  flip: 'horizontal' | 'vertical'
  voice: string
  join: number
}

export interface MediaProcessPlan {
  operationId: string
  title: string
  url: string
  mime: string
  inputName: string
  params: Record<string, string | number>
}

interface ProcessOutput {
  url?: string
  mime?: string
  label: string
  bytes?: number
  info?: Array<[string, string]>
}

interface HistoryEntry {
  id: string
  operationId: string
  assetName: string
  params: string
  output: string
  createdAt: number
}

const DEFAULT_PARAMS: ProcessParams = {
  crop: 86,
  rotate: 0,
  scale: 100,
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blur: 0,
  format: 'image/png',
  quality: 88,
  start: 0,
  end: 5,
  volume: 100,
  speed: 1,
  pitch: 0,
  flip: 'horizontal',
  voice: '默认音色',
  join: 2,
}

function mimeOf(operation: Operation, params: ProcessParams): string {
  if (operation.output === 'info') return 'application/json'
  if (operation.output === 'video') return 'video/mp4'
  if (operation.output === 'audio') {
    return operation.fixture?.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg'
  }
  if (operation.fixture?.endsWith('.gif')) return 'image/gif'
  if (
    operation.fixture?.endsWith('.jpg') ||
    operation.fixture?.endsWith('.jpeg')
  ) {
    return 'image/jpeg'
  }
  if (operation.fixture?.endsWith('.webp')) return 'image/webp'
  if (operation.fixture?.endsWith('.png')) return 'image/png'
  return params.format
}

function paramsLabel(operation: Operation, params: ProcessParams): string {
  if (operation.params.length === 0) return '默认参数'
  return operation.params
    .map((key) => `${key}=${String(params[key])}`)
    .join(' · ')
}

export function MediaProcessing({
  initialAssetId,
  mode = 'standalone',
  initialOperationId,
  initialParams,
  onConfirm,
}: {
  initialAssetId?: string
  mode?: 'standalone' | 'confirm'
  initialOperationId?: string
  initialParams?: Partial<ProcessParams>
  onConfirm?: (plan: MediaProcessPlan) => void
}) {
  const { t, language } = useT()
  const assets = useDemoStore((state) => state.assets)
  const mediaAssets = assets.filter(
    (asset) =>
      asset.kind === 'image' || asset.kind === 'video' || asset.kind === 'audio'
  )
  const firstAsset =
    mediaAssets.find((item) => item.id === initialAssetId) ?? mediaAssets[0]
  const firstKind: MediaType =
    firstAsset?.kind === 'video' || firstAsset?.kind === 'audio'
      ? firstAsset.kind
      : 'image'
  const [assetId, setAssetId] = useState(firstAsset?.id ?? '')
  const [operationId, setOperationId] = useState(
    () =>
      initialOperationId ??
      OPERATIONS.find((item) => item.media === firstKind)?.id ??
      'query'
  )
  const [params, setParams] = useState<ProcessParams>({
    ...DEFAULT_PARAMS,
    ...initialParams,
  })
  const [output, setOutput] = useState<ProcessOutput | null>(null)
  const [progress, setProgress] = useState(0)
  const [running, setRunning] = useState(false)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [error, setError] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const timerRef = useRef<number | null>(null)
  const generationRef = useRef(0)
  const operation =
    OPERATIONS.find((item) => item.id === operationId) ?? OPERATIONS[0]
  const asset = mediaAssets.find((item) => item.id === assetId)
  const inputUrl = asset?.url ?? ''
  const isImage = asset?.kind === 'image'

  useEffect(
    () => () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
      generationRef.current += 1
    },
    []
  )

  useEffect(() => {
    generationRef.current += 1
    if (timerRef.current) window.clearInterval(timerRef.current)
    timerRef.current = null
    setRunning(false)
    setProgress(0)
    setOutput(null)
    setError('')
  }, [assetId, operationId])

  useEffect(() => {
    const url = output?.url
    return () => {
      if (url?.startsWith('blob:')) URL.revokeObjectURL(url)
    }
  }, [output])

  useEffect(() => {
    if (!isImage || !inputUrl || !canvasRef.current) return
    const canvas = canvasRef.current
    const image = new Image()
    image.onload = () => {
      const crop = operation.id === 'crop' ? params.crop / 100 : 1
      const sourceWidth = image.naturalWidth * crop
      const sourceHeight = image.naturalHeight * crop
      const sourceX = (image.naturalWidth - sourceWidth) / 2
      const sourceY = (image.naturalHeight - sourceHeight) / 2
      const scale = imageScale(operation.id, params.scale)
      const rotation =
        ((operation.id === 'rotate' ? params.rotate : 0) * Math.PI) / 180
      const rotated =
        operation.id === 'rotate' &&
        (params.rotate === 90 || params.rotate === 270)
      const targetWidth = Math.max(
        1,
        Math.round((rotated ? sourceHeight : sourceWidth) * scale)
      )
      const targetHeight = Math.max(
        1,
        Math.round((rotated ? sourceWidth : sourceHeight) * scale)
      )
      canvas.width = targetWidth
      canvas.height = targetHeight
      const context = canvas.getContext('2d')
      if (!context) return
      context.clearRect(0, 0, targetWidth, targetHeight)
      context.save()
      context.translate(targetWidth / 2, targetHeight / 2)
      context.rotate(rotation)
      const flipX =
        operation.id === 'flip' && params.flip === 'horizontal' ? -1 : 1
      const flipY =
        operation.id === 'flip' && params.flip === 'vertical' ? -1 : 1
      context.scale(flipX, flipY)
      context.filter = `brightness(${params.brightness}%) contrast(${params.contrast}%) saturate(${params.saturation}%) blur(${params.blur}px)`
      const drawWidth = sourceWidth * scale
      const drawHeight = sourceHeight * scale
      context.drawImage(
        image,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        -drawWidth / 2,
        -drawHeight / 2,
        drawWidth,
        drawHeight
      )
      context.restore()
    }
    image.src = inputUrl
  }, [
    inputUrl,
    isImage,
    operation.id,
    params.crop,
    params.rotate,
    params.scale,
    params.brightness,
    params.contrast,
    params.saturation,
    params.blur,
    params.flip,
  ])

  const pushHistory = (next: ProcessOutput, chosen: Operation) => {
    setHistory((items) =>
      [
        {
          id: newId('process'),
          operationId: chosen.id,
          assetName: asset?.name ?? t('processing.localSample'),
          params: paramsLabel(chosen, params),
          output: next.label,
          createdAt: Date.now(),
        },
        ...items,
      ].slice(0, 8)
    )
  }

  const finish = (generation: number) => {
    if (generation !== generationRef.current) return
    const chosen = operation
    if (chosen.output === 'info') {
      const rows: Array<[string, string]> = [
        [t('processing.infoName'), asset?.name ?? '—'],
        [t('processing.infoKind'), asset?.kind ?? '—'],
        ['MIME', asset?.mime ?? '—'],
        [
          t('processing.infoSize'),
          asset ? formatBytes(asset.size, language) : '—',
        ],
        [
          t('processing.infoSource'),
          asset?.source ?? t('processing.localSample'),
        ],
        [t('processing.infoParams'), paramsLabel(chosen, params)],
      ]
      const next: ProcessOutput = {
        label: t('processing.infoTitle'),
        info: rows,
        mime: 'application/json',
      }
      setOutput(next)
      pushHistory(next, chosen)
      return
    }
    if (
      chosen.output === 'image' &&
      chosen.id !== 'screenshot' &&
      canvasRef.current
    ) {
      const canvas = canvasRef.current
      void (async () => {
        try {
          const { blob, mime } = await encodeCanvasImage(
            canvas,
            params.format,
            params.quality
          )
          if (generation !== generationRef.current) return
          const next: ProcessOutput = {
            url: URL.createObjectURL(blob),
            mime,
            label: `${chosen.id}-${Date.now()}.${extensionForMime(mime, 'bin')}`,
            bytes: blob.size,
          }
          setOutput(next)
          pushHistory(next, chosen)
        } catch (reason) {
          if (generation !== generationRef.current) return
          setError(
            reason instanceof Error
              ? reason.message
              : t('processing.encodeFailed')
          )
        }
      })()
      return
    }
    if (chosen.fixture) {
      const mime = mimeOf(chosen, params)
      const next: ProcessOutput = {
        url: `${FIXTURE_BASE}${chosen.fixture}`,
        mime,
        label: `${chosen.id}-${Date.now()}.${extensionForMime(mime, 'bin')}`,
      }
      setOutput(next)
      pushHistory(next, chosen)
      return
    }
    if (inputUrl) {
      const next: ProcessOutput = {
        url: inputUrl,
        mime: asset?.mime ?? 'application/octet-stream',
        label: `${chosen.id}-output`,
      }
      setOutput(next)
      pushHistory(next, chosen)
    }
  }

  const run = () => {
    if (running) return
    if (params.end <= params.start) {
      setError(t('processing.invalidRange'))
      return
    }
    if (timerRef.current) window.clearInterval(timerRef.current)
    const generation = generationRef.current + 1
    generationRef.current = generation
    setOutput(null)
    setError('')
    setProgress(0)
    setRunning(true)
    let nextProgress = 0
    timerRef.current = window.setInterval(() => {
      nextProgress = Math.min(
        100,
        nextProgress + (operation.output === 'info' ? 34 : 12)
      )
      setProgress(nextProgress)
      if (nextProgress >= 100) {
        if (timerRef.current) window.clearInterval(timerRef.current)
        timerRef.current = null
        if (generation !== generationRef.current) return
        setRunning(false)
        finish(generation)
      }
    }, 160)
  }

  const cancel = () => {
    generationRef.current += 1
    if (timerRef.current) window.clearInterval(timerRef.current)
    timerRef.current = null
    setRunning(false)
    setProgress(0)
    setOutput(null)
    setError('')
  }

  const confirmPlan = () => {
    if (!asset || !onConfirm || !operation.fixture) return
    const numericParams = Object.fromEntries(
      Object.entries(params).filter(
        ([, value]) => typeof value === 'string' || typeof value === 'number'
      )
    ) as Record<string, string | number>
    onConfirm({
      operationId: operation.id,
      title: t(`process.${operation.id}` as MessageKey),
      url: `${FIXTURE_BASE}${operation.fixture}`,
      mime: mimeOf(operation, params),
      inputName: asset.name,
      params: numericParams,
    })
  }

  const runLabel = () => {
    if (mode === 'confirm') return t('processing.confirmApply')
    if (running) return t('processing.running')
    return t('processing.apply')
  }

  const inputPreview = (() => {
    if (!asset) {
      return <div className='process-empty'>{t('processing.noInput')}</div>
    }
    if (asset.kind === 'image') return <img src={asset.url} alt={asset.name} />
    if (asset.kind === 'video') {
      return (
        <video
          key={asset.id}
          ref={videoRef}
          src={asset.url}
          controls
          preload='metadata'
          muted={operationId === 'mute'}
          style={{
            filter: `brightness(${params.brightness}%) contrast(${params.contrast}%) saturate(${params.saturation}%)`,
          }}
          onTimeUpdate={(event) => {
            if (operationId !== 'trim') return
            if (event.currentTarget.currentTime > params.end) {
              event.currentTarget.pause()
            }
          }}
        />
      )
    }
    return (
      <audio
        key={asset.id}
        ref={audioRef}
        src={asset.url}
        controls
        onTimeUpdate={(event) => {
          if (operationId !== 'trim') return
          if (event.currentTarget.currentTime > params.end) {
            event.currentTarget.pause()
          }
        }}
      />
    )
  })()

  const outputPreview = (() => {
    if (!output) return null
    if (output.info) {
      return (
        <ul className='process-info-list'>
          {output.info.map(([label, value]) => (
            <li key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </li>
          ))}
        </ul>
      )
    }
    if (!output.url) return null
    if (operation.output === 'image') {
      return <img src={output.url} alt={output.label} />
    }
    if (operation.output === 'video') {
      return <video src={output.url} controls autoPlay muted loop />
    }
    return <audio src={output.url} controls />
  })()

  return (
    <div className='process-shell'>
      <div className='process-toolbar'>
        <span className='process-count'>{t('processing.localOnly')}</span>
        <span className='process-count-badge'>
          {t('processing.operationCount', { count: OPERATIONS.length })}
        </span>
      </div>
      <div className='process-grid' data-confirm={mode === 'confirm'}>
        <div className='process-pane'>
          <div className='process-pane-title'>{t('processing.input')}</div>
          <select
            className='filter-select'
            value={assetId}
            onChange={(event) => {
              const nextId = event.target.value
              const nextAsset = mediaAssets.find((item) => item.id === nextId)
              setAssetId(nextId)
              const nextKind =
                nextAsset?.kind === 'video' || nextAsset?.kind === 'audio'
                  ? nextAsset.kind
                  : 'image'
              const nextOperation =
                OPERATIONS.find((item) => item.media === nextKind) ??
                OPERATIONS.find((item) => item.media === 'any')
              if (nextOperation) setOperationId(nextOperation.id)
              setOutput(null)
              setProgress(0)
            }}
            aria-label={t('processing.input')}
          >
            {mediaAssets.map((item: AssetRecord) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.kind}
              </option>
            ))}
          </select>
          <div className='process-options' style={{ marginTop: 8 }}>
            {OPERATIONS.filter(
              (item) =>
                item.media === 'any' || item.media === (asset?.kind ?? 'image')
            ).map((item) => (
              <button
                key={item.id}
                type='button'
                className='option-button'
                data-active={item.id === operationId}
                onClick={() => {
                  setOperationId(item.id)
                  setOutput(null)
                  setProgress(0)
                }}
              >
                {t(`process.${item.id}` as MessageKey)}
              </button>
            ))}
          </div>
          <div className='divider' />
          <div className='process-pane-title'>
            {t('processing.operation')} ·{' '}
            {t(`process.${operation.id}` as MessageKey)}
          </div>
          <div className='process-params'>
            {operation.params.includes('crop') ? (
              <label className='process-field'>
                <span>
                  {t('processing.crop')} {params.crop}%
                </span>
                <input
                  type='range'
                  min={40}
                  max={100}
                  value={params.crop}
                  onChange={(event) =>
                    setParams({ ...params, crop: Number(event.target.value) })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('scale') ? (
              <label className='process-field'>
                <span>
                  {t('processing.scale')} {params.scale}%
                </span>
                <input
                  type='range'
                  min={25}
                  max={200}
                  value={params.scale}
                  onChange={(event) =>
                    setParams({ ...params, scale: Number(event.target.value) })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('rotate') ? (
              <label className='process-field'>
                <span>{t('processing.rotate')}</span>
                <select
                  className='filter-select'
                  value={params.rotate}
                  onChange={(event) =>
                    setParams({ ...params, rotate: Number(event.target.value) })
                  }
                >
                  {[0, 90, 180, 270].map((value) => (
                    <option key={value} value={value}>
                      {value}°
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {operation.params.includes('flip') ? (
              <label className='process-field'>
                <span>{t('processing.flip')}</span>
                <select
                  className='filter-select'
                  value={params.flip}
                  onChange={(event) =>
                    setParams({
                      ...params,
                      flip: event.target.value as ProcessParams['flip'],
                    })
                  }
                >
                  <option value='horizontal'>
                    {t('processing.flipHorizontal')}
                  </option>
                  <option value='vertical'>
                    {t('processing.flipVertical')}
                  </option>
                </select>
              </label>
            ) : null}
            {operation.params.includes('brightness') ? (
              <label className='process-field'>
                <span>
                  {t('processing.brightness')} {params.brightness}%
                </span>
                <input
                  type='range'
                  min={30}
                  max={180}
                  value={params.brightness}
                  onChange={(event) =>
                    setParams({
                      ...params,
                      brightness: Number(event.target.value),
                    })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('contrast') ? (
              <label className='process-field'>
                <span>
                  {t('processing.contrast')} {params.contrast}%
                </span>
                <input
                  type='range'
                  min={30}
                  max={180}
                  value={params.contrast}
                  onChange={(event) =>
                    setParams({
                      ...params,
                      contrast: Number(event.target.value),
                    })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('saturation') ? (
              <label className='process-field'>
                <span>
                  {t('processing.saturation')} {params.saturation}%
                </span>
                <input
                  type='range'
                  min={0}
                  max={220}
                  value={params.saturation}
                  onChange={(event) =>
                    setParams({
                      ...params,
                      saturation: Number(event.target.value),
                    })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('blur') ? (
              <label className='process-field'>
                <span>
                  {t('processing.blur')} {params.blur}px
                </span>
                <input
                  type='range'
                  min={0}
                  max={14}
                  value={params.blur}
                  onChange={(event) =>
                    setParams({ ...params, blur: Number(event.target.value) })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('format') ? (
              <label className='process-field'>
                <span>{t('processing.format')}</span>
                <select
                  className='filter-select'
                  value={params.format}
                  onChange={(event) =>
                    setParams({ ...params, format: event.target.value })
                  }
                >
                  <option value='image/png'>PNG</option>
                  <option value='image/jpeg'>JPEG</option>
                  <option value='image/webp'>WebP</option>
                </select>
              </label>
            ) : null}
            {operation.params.includes('quality') ? (
              <label className='process-field'>
                <span>
                  {t('processing.quality')} {params.quality}%
                </span>
                <input
                  type='range'
                  min={20}
                  max={100}
                  value={params.quality}
                  onChange={(event) =>
                    setParams({
                      ...params,
                      quality: Number(event.target.value),
                    })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('start') ? (
              <label className='process-field'>
                <span>
                  {t('processing.start')} {params.start.toFixed(1)}s
                </span>
                <input
                  type='range'
                  min={0}
                  max={5}
                  step={0.1}
                  value={params.start}
                  onChange={(event) =>
                    setParams({ ...params, start: Number(event.target.value) })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('end') ? (
              <label className='process-field'>
                <span>
                  {t('processing.end')} {params.end.toFixed(1)}s
                </span>
                <input
                  type='range'
                  min={1}
                  max={6}
                  step={0.1}
                  value={params.end}
                  onChange={(event) =>
                    setParams({ ...params, end: Number(event.target.value) })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('volume') ? (
              <label className='process-field'>
                <span>
                  {t('processing.volume')} {params.volume}%
                </span>
                <input
                  type='range'
                  min={0}
                  max={100}
                  value={params.volume}
                  onChange={(event) =>
                    setParams({ ...params, volume: Number(event.target.value) })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('speed') ? (
              <label className='process-field'>
                <span>
                  {t('processing.speed')} {params.speed}×
                </span>
                <input
                  type='range'
                  min={0.5}
                  max={2}
                  step={0.25}
                  value={params.speed}
                  onChange={(event) =>
                    setParams({ ...params, speed: Number(event.target.value) })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('pitch') ? (
              <label className='process-field'>
                <span>
                  {t('processing.pitch')} {params.pitch > 0 ? '+' : ''}
                  {params.pitch}
                </span>
                <input
                  type='range'
                  min={-6}
                  max={6}
                  step={1}
                  value={params.pitch}
                  onChange={(event) =>
                    setParams({ ...params, pitch: Number(event.target.value) })
                  }
                />
              </label>
            ) : null}
            {operation.params.includes('voice') ? (
              <label className='process-field'>
                <span>{t('processing.voice')}</span>
                <select
                  className='filter-select'
                  value={params.voice}
                  onChange={(event) =>
                    setParams({ ...params, voice: event.target.value })
                  }
                >
                  <option value='默认音色'>
                    {t('processing.voiceDefault')}
                  </option>
                  <option value='沉稳男声'>
                    {t('processing.voiceSteadyMale')}
                  </option>
                  <option value='明亮女声'>
                    {t('processing.voiceBrightFemale')}
                  </option>
                </select>
              </label>
            ) : null}
            {operation.params.includes('join') ? (
              <label className='process-field'>
                <span>
                  {t('processing.joinCount')} {params.join}
                </span>
                <input
                  type='range'
                  min={2}
                  max={5}
                  value={params.join}
                  onChange={(event) =>
                    setParams({ ...params, join: Number(event.target.value) })
                  }
                />
              </label>
            ) : null}
          </div>
          <p className='process-note'>{t(operation.noteKey)}</p>
          <div className='stack-row'>
            <button
              type='button'
              className='primary-button'
              onClick={mode === 'confirm' ? confirmPlan : run}
              disabled={mode === 'confirm' ? !asset : running || !asset}
            >
              {running ? (
                <LoaderCircle size={12} className='spin' />
              ) : (
                <Sparkles size={12} />
              )}
              {runLabel()}
            </button>
            {running ? (
              <button
                type='button'
                className='secondary-button'
                onClick={cancel}
              >
                <X size={12} /> {t('common.cancel')}
              </button>
            ) : null}
            <button
              type='button'
              className='secondary-button'
              onClick={() => {
                if (videoRef.current) {
                  videoRef.current.currentTime = params.start
                  videoRef.current.playbackRate = params.speed
                  videoRef.current.muted = operationId === 'mute'
                  void videoRef.current.play()
                }
                if (audioRef.current) {
                  audioRef.current.currentTime = params.start
                  audioRef.current.volume = Math.max(
                    0,
                    Math.min(1, params.volume / 100)
                  )
                  audioRef.current.playbackRate = params.speed
                  void audioRef.current.play()
                }
              }}
            >
              <Play size={12} /> {t('common.preview')}
            </button>
          </div>
        </div>
        <div className='process-pane'>
          <div className='process-pane-title'>{t('processing.output')}</div>
          <div className='process-preview' data-applied={Boolean(output)}>
            {isImage && !output?.info ? (
              <canvas
                ref={canvasRef}
                className='process-canvas'
                aria-label={t('processing.preview')}
              />
            ) : (
              inputPreview
            )}
            {output?.url ? (
              <div className='process-output-overlay'>{outputPreview}</div>
            ) : null}
          </div>
          {running ? (
            <div
              className='process-progress'
              role='progressbar'
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span style={{ width: `${progress}%` }} />
              <small>
                {progress}% · {t('processing.running')}
              </small>
            </div>
          ) : null}
          {error ? (
            <div className='error-card' role='alert'>
              {error}
            </div>
          ) : null}
          {output ? (
            <div className='process-output-meta'>
              <div>
                <span>{t('processing.output')}</span>
                <strong>{output.label}</strong>
                {output.bytes ? (
                  <small>{formatBytes(output.bytes, language)}</small>
                ) : null}
              </div>
              {output.url ? (
                <button
                  type='button'
                  className='mini-button'
                  onClick={() => downloadUrl(output.url ?? '', output.label)}
                >
                  <Download size={11} /> {t('common.download')}
                </button>
              ) : null}
              {!output.url && output.info ? (
                <button
                  type='button'
                  className='mini-button'
                  onClick={() =>
                    downloadText(
                      JSON.stringify(output.info, null, 2),
                      `${operationId}-metadata.json`,
                      'application/json'
                    )
                  }
                >
                  <Download size={11} /> JSON
                </button>
              ) : null}
            </div>
          ) : null}
          {output ? (
            <p className='process-note'>
              {t('processing.ready', {
                op: t(`process.${operation.id}` as MessageKey),
              })}
            </p>
          ) : null}
          {output?.info ? (
            <div className='process-info'>{outputPreview}</div>
          ) : null}
          <div className='process-contract'>
            <span>{t('processing.localOnly')}</span>
          </div>
          <div className='process-history'>
            <div className='process-pane-title'>
              {t('processing.localHistory')}
            </div>
            {history.length === 0 ? (
              <p className='process-note'>{t('processing.emptyHistory')}</p>
            ) : null}
            {history.map((entry) => (
              <div key={entry.id} className='process-history-row'>
                <strong>
                  {t(`process.${entry.operationId}` as MessageKey)}
                </strong>
                <span>{entry.assetName}</span>
                <small>{entry.params}</small>
                <small>{entry.output}</small>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
