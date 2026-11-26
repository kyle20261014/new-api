import { useRef, useState, type CSSProperties, type ReactNode } from 'react'

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from '@/components/ui/dialog'

import type { SourceIndependentSnapshot } from '../../data/source-independent-state'
import type { RemixMessageKey } from '../../i18n/source-remix-messages'
import type { AttachmentRef } from '../../types'
import { useT } from '../common'
import {
  remixScope,
  remixDuration,
  remixOwner,
  remixOwnerLive,
} from './remix-helper'

export function RemixPopup({
  title,
  open,
  onClose,
  children,
  scope,
  footer,
}: {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
  scope: string
  footer?: ReactNode
}) {
  const { t } = useT()
  const s = remixScope(scope)
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
    >
      <DialogContent
        {...s}
        className='remix-popup source-agent-host bk-yemian'
        showCloseButton={false}
      >
        <DialogHeader {...s} className='remix-popup-header'>
          <DialogTitle {...s}>{title}</DialogTitle>
          <DialogClose
            {...s}
            aria-label={t('remix.liShi.guanBi')}
            className='gs-anniu gs-anniu--wei'
          >
            ×
          </DialogClose>
        </DialogHeader>
        <div {...s} className='remix-popup-body gs-gundong'>
          {children}
        </div>
        {footer && (
          <footer {...s} className='remix-popup-footer'>
            {footer}
          </footer>
        )}
      </DialogContent>
    </Dialog>
  )
}
export function RemixIcon({
  name = 'play',
  size = 16,
}: {
  name?:
    | 'play'
    | 'plus'
    | 'upload'
    | 'scissors'
    | 'arrow'
    | 'film'
    | 'trash'
    | 'history'
    | 'download'
    | 'volume'
  size?: number
}) {
  const paths = {
    play: 'm9 18 9-6-9-6v12Z',
    plus: 'M12 5v14M5 12h14',
    upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
    scissors:
      'M6 6m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M6 18m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M8.12 8.12 21 21M14 10l7-7M8.12 15.88 12 12',
    arrow: 'M5 12h14m-6-6 6 6-6 6',
    film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 8h4m-4 8h4m8-8h4m-4 8h4',
    trash: 'M3 6h18M19 6l-1 14H6L5 6m4 0V3h6v3M10 10v6m4-6v6',
    history: 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4-1v5l3 2',
    download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
    volume: 'm11 5-6 4H2v6h3l6 4V5Zm4 3a5 5 0 0 1 0 8m3-11a9 9 0 0 1 0 14',
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.8'
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
    >
      <path d={paths[name]} />
    </svg>
  )
}
export function RemixRange({
  state,
  reference,
  change,
  disabled,
}: {
  state: SourceIndependentSnapshot
  reference: AttachmentRef
  change: (key: string, value: number) => void
  disabled: boolean
}) {
  const { t } = useT(),
    s = remixScope('d04512a5'),
    video = useRef<HTMLVideoElement>(null),
    [error, setError] = useState(false)
  const duration = remixDuration(state),
    start = Number(state.form.start) || 0,
    end = Number(state.form.end) || 0
  const [playing, setPlaying] = useState(false)
  const play = async () => {
    const element = video.current
    if (!element) return
    if (!element.paused) {
      element.pause()
      return
    }
    if (element.currentTime < start || element.currentTime >= end) {
      element.currentTime = start
    }
    try {
      await element.play()
      setError(false)
    } catch {
      setError(true)
    }
  }
  const seek = (key: 'start' | 'end', value: number) => {
    if (!Number.isFinite(value) || !duration) return
    const n =
      key === 'start'
        ? Math.min(Math.max(0, value), Math.max(0, end - 0.1))
        : Math.max(Math.min(duration, value), start + 0.1)
    change(key, n)
    if (video.current?.paused) video.current.currentTime = n
  }
  return (
    <div {...s} className='bk-qj'>
      <div
        {...s}
        className={`bk-qj-shipin is-${['16:9', '4:3'].includes(String(state.form.ratio)) ? 'heng' : 'shu'}`}
      >
        <video
          {...s}
          ref={video}
          src={reference.url}
          muted
          playsInline
          preload='metadata'
          onPause={() => setPlaying(false)}
          onPlay={() => setPlaying(true)}
          onTimeUpdate={(e) => {
            if (e.currentTarget.currentTime >= end) e.currentTarget.pause()
          }}
          onClick={() => void play()}
        />
        <button
          {...s}
          type='button'
          className='bk-qj-bofang'
          aria-label={t(
            playing ? 'remix.quJian.zanTing' : 'remix.quJian.yuLanQuJian'
          )}
          onClick={() => void play()}
        >
          <RemixIcon />
        </button>
      </div>
      <div {...s} className='bk-qj-kongzhi'>
        <div {...s} className='bk-qj-tou'>
          <span {...s} className='bk-qj-biaoqian'>
            <RemixIcon name='scissors' />
            {t('remix.quJian.biaoTi')}
          </span>
          <button
            {...s}
            type='button'
            disabled={disabled || !duration}
            className='gs-anniu gs-anniu--wei gs-anniu--xiao'
            onClick={() => {
              change('start', 0)
              change('end', duration)
            }}
          >
            {t('remix.quJian.quanBu')}
          </button>
        </div>
        <div
          {...s}
          className='bk-qj-gui'
          style={
            {
              '--a': `${(start / (duration || 1)) * 100}%`,
              '--b': `${(end / (duration || 1)) * 100}%`,
            } as CSSProperties
          }
        >
          <span {...s} className='bk-qj-xuan' />
          <span {...s} className='bk-qj-zhen' />
          {(['start', 'end'] as const).map((key) => (
            <input
              {...s}
              key={key}
              type='range'
              min={0}
              max={duration || 0}
              step='.1'
              value={key === 'start' ? start : end}
              disabled={disabled || !duration}
              aria-label={t(
                key === 'start' ? 'remix.quJian.kaiShi' : 'remix.quJian.jieShu'
              )}
              onChange={(e) => seek(key, Number(e.target.value))}
            />
          ))}
        </div>
        <div {...s} className='bk-qj-shuzi'>
          <span {...s}>{start.toFixed(1)}</span>
          <strong {...s}>
            {t('remix.quJian.xuanZhong', { n: (end - start).toFixed(1) })}
          </strong>
          <span {...s}>{end.toFixed(1)}</span>
        </div>
        {error && (
          <p {...s} role='status'>
            {t('remix.local.playFail')}
          </p>
        )}
      </div>
    </div>
  )
}
export interface RemixBox {
  x: number
  y: number
  width: number
  height: number
  time: number
}
export function RemixCrop({
  url,
  onClose,
  onSave,
  onImportFile,
}: {
  url: string
  onClose: () => void
  onSave: (box: RemixBox) => void
  onImportFile?: (file: File, slot?: 'remix-screenshot') => void
}) {
  const { t } = useT(),
    s = remixScope('cd926319'),
    video = useRef<HTMLVideoElement>(null),
    area = useRef<HTMLDivElement>(null),
    anchor = useRef<{ x: number; y: number } | null>(null),
    owner = useRef(remixOwner())
  const [box, setBox] = useState<RemixBox | null>(null),
    [duration, setDuration] = useState(0),
    [time, setTime] = useState(0),
    [preview, setPreview] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false)
  const rect = () => {
    const el = area.current,
      v = video.current
    if (!el || !v) return null
    const r = el.getBoundingClientRect()
    const w = v.videoWidth || r.width,
      h = v.videoHeight || r.height,
      scale = Math.min(r.width / w, r.height / h)
    return {
      left: r.left + (r.width - w * scale) / 2,
      top: r.top + (r.height - h * scale) / 2,
      width: w * scale,
      height: h * scale,
    }
  }
  const point = (x: number, y: number) => {
    const r = rect()
    if (!r || !r.width || !r.height) return null
    return {
      x: Math.min(1, Math.max(0, (x - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (y - r.top) / r.height)),
    }
  }
  const save = () => {
    const v = video.current
    if (
      !v ||
      !box ||
      box.width < 0.01 ||
      box.height < 0.01 ||
      !remixOwnerLive(owner.current)
    ) {
      return
    }
    setBusy(true)
    setError(false)
    const capturedBox = { ...box, time: v.currentTime }
    try {
      const c = document.createElement('canvas'),
        w = box.width * v.videoWidth,
        h = box.height * v.videoHeight,
        scale = Math.min(1, 1024 / Math.max(w, h))
      c.width = Math.max(1, Math.round(w * scale))
      c.height = Math.max(1, Math.round(h * scale))
      const context = c.getContext('2d')
      if (!context) throw new Error('2d')
      context.drawImage(
        v,
        box.x * v.videoWidth,
        box.y * v.videoHeight,
        w,
        h,
        0,
        0,
        c.width,
        c.height
      )
      setPreview(c.toDataURL('image/jpeg', 0.92))
      if (onImportFile) {
        c.toBlob(
          (blob) => {
            if (!remixOwnerLive(owner.current)) return
            if (!blob) {
              setBusy(false)
              setError(true)
              return
            }
            onImportFile(
              new File([blob], 'remix-region.jpg', { type: 'image/jpeg' }),
              'remix-screenshot'
            )
            onSave(capturedBox)
            setBusy(false)
          },
          'image/jpeg',
          0.92
        )
      } else {
        onSave(capturedBox)
        setBusy(false)
      }
    } catch {
      setBusy(false)
      setError(true)
    }
  }
  const r = rect(),
    a = area.current?.getBoundingClientRect()
  let style: CSSProperties = {}
  if (box && r && a) {
    style = {
      left: r.left - a.left + box.x * r.width,
      top: r.top - a.top + box.y * r.height,
      width: box.width * r.width,
      height: box.height * r.height,
    }
  }
  return (
    <RemixPopup
      scope='cd926319'
      title={t('remix.kuangXuan.biaoTi')}
      open
      onClose={onClose}
      footer={
        <>
          <button
            {...s}
            type='button'
            className='gs-anniu gs-anniu--wei'
            onClick={() => {
              setBox(null)
              setPreview('')
            }}
          >
            {t('remix.kuangXuan.chongKuang')}
          </button>
          <button
            {...s}
            type='button'
            className='gs-anniu gs-anniu--zhu'
            disabled={!box || busy}
            onClick={save}
          >
            {t('remix.kuangXuan.queDing')}
          </button>
        </>
      }
    >
      <div {...s} className='bk-kx'>
        <div
          {...s}
          className='bk-kx-huabu'
          ref={area}
          onPointerDown={(e) => {
            if (e.button !== 0 || !duration) return
            video.current?.pause()
            const p = point(e.clientX, e.clientY)
            if (!p) return
            anchor.current = p
            e.currentTarget.setPointerCapture?.(e.pointerId)
            setBox({ ...p, width: 0, height: 0, time })
          }}
          onPointerMove={(e) => {
            const p = point(e.clientX, e.clientY),
              from = anchor.current
            if (!p || !from) return
            setBox({
              x: Math.min(p.x, from.x),
              y: Math.min(p.y, from.y),
              width: Math.abs(p.x - from.x),
              height: Math.abs(p.y - from.y),
              time,
            })
          }}
          onPointerUp={() => {
            anchor.current = null
            if (box && (box.width < 0.01 || box.height < 0.01)) setBox(null)
          }}
          onPointerCancel={() => {
            anchor.current = null
            setBox(null)
          }}
        >
          <video
            {...s}
            ref={video}
            src={url}
            preload='metadata'
            muted
            playsInline
            onLoadedMetadata={(e) => {
              if (Number.isFinite(e.currentTarget.duration)) {
                setDuration(e.currentTarget.duration)
              }
            }}
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          />
          {box && <div {...s} className='bk-kx-kuang' style={style} />}
          <div {...s} className='bk-kx-yindao'>
            {t('remix.kuangXuan.yinDao')}
          </div>
        </div>
        <div {...s} className='bk-kx-kongzhi'>
          <button
            {...s}
            type='button'
            className='bk-kx-bo'
            aria-label={t('remix.quJian.yuLanQuJian')}
            onClick={() => {
              const v = video.current
              if (!v) return
              if (v.paused) void v.play().catch(() => setError(true))
              else v.pause()
            }}
          >
            <RemixIcon />
          </button>
          <input
            {...s}
            type='range'
            className='bk-kx-jindu'
            min={0}
            max={duration}
            step='.04'
            value={time}
            aria-label={t('remix.quJian.biaoTi')}
            onChange={(e) => {
              if (video.current) {
                video.current.currentTime = Number(e.target.value)
              }
              setTime(Number(e.target.value))
              setBox(null)
            }}
          />
          <span {...s}>
            {time.toFixed(1)} / {duration.toFixed(1)}
          </span>
        </div>
        {preview && (
          <img
            {...s}
            className='remix-crop-preview'
            src={preview}
            alt={t('remix.tiHuan.canKaoTu')}
          />
        )}
        <p {...s} role='status'>
          {t(
            (error
              ? 'remix.local.playFail'
              : 'remix.local.crop') as RemixMessageKey
          )}
        </p>
      </div>
    </RemixPopup>
  )
}
