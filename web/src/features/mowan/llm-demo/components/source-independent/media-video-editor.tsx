import {
  ArrowLeftRight,
  Eraser,
  Pause,
  Play,
  Subtitles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react'

import { Checkbox } from '@/components/ui/checkbox'

import {
  roundTime,
  validRegion,
  type IndependentRegion,
} from '../../data/source-independent-state'
import { Dialog } from '../dialog'
import {
  MediaButton,
  MediaNumber,
  MediaSlider as Slider,
} from './media-edit-controls'
import {
  boundedPoint,
  mediaClock,
  mediaScope,
  regionStyle,
  selectionRegion,
  useMediaEditText,
  type MediaEditProps,
  type MediaPoint,
} from './media-edit-model'

type Gesture = {
  kind: 'create' | 'move' | 'resize'
  start: MediaPoint
  index: number
  region?: IndependentRegion
  corner?: string
  pointerId: number
}
function usePlayback(video: RefObject<HTMLVideoElement | null>) {
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState(false)
  const seek = (value: number, duration: number) => {
    if (video.current) {
      const next = Math.max(0, Math.min(duration, value))
      video.current.currentTime = next
      setTime(next)
    }
  }
  const toggle = () => {
    const media = video.current
    if (!media) return
    if (!media.paused) {
      media.pause()
      return
    }
    setError(false)
    void media.play().catch(() => setError(true))
  }
  return {
    time,
    setTime,
    playing,
    setPlaying,
    muted,
    setMuted,
    error,
    setError,
    seek,
    toggle,
  }
}

export function MediaVideoEditor(props: MediaEditProps) {
  const t = useMediaEditText()
  const s = (name: string) => mediaScope(props, name)
  const f = props.state.form
  const material = props.materials.find((item) => item.kind === 'video')
  const duration = material?.duration || Number(f.duration) || 0
  const [help, setHelp] = useState(false)
  const [selected, setSelected] = useState(0)
  const [drawing, setDrawing] = useState<IndependentRegion | null>(null)
  const [frame, setFrame] = useState({ width: 0, height: 0 })
  const [dimensions, setDimensions] = useState({ width: 16, height: 9 })
  const [showResult, setShowResult] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const playback = usePlayback(video)
  const active = props.state.regions[selected]
  const result = props.state.outputs.find(
    (output) => output.kind === 'video' && output.url
  )
  useEffect(() => {
    const element = stage.current
    if (!element) return
    const measure = () => {
      const box = element.getBoundingClientRect()
      if (!(box.width > 0 && box.height > 0)) return
      const scale = Math.min(
        (box.width - 32) / dimensions.width,
        (box.height - 32) / dimensions.height
      )
      if (scale > 0) {
        setFrame({
          width: dimensions.width * scale,
          height: dimensions.height * scale,
        })
      }
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [dimensions, showResult])
  const update = (index: number, patch: Partial<IndependentRegion>) => {
    if (props.readOnly) return
    const regions = props.state.regions.map((region, i) =>
      i === index ? { ...region, ...patch } : region
    )
    if (regions.every((region) => validRegion(region, duration, true))) {
      props.patch({ regions })
    }
  }
  const remove = (index: number) => {
    if (props.readOnly) return
    props.patch({ regions: props.state.regions.filter((_, i) => i !== index) })
    setSelected((value) =>
      Math.max(0, Math.min(value, props.state.regions.length - 2))
    )
  }
  const begin = (
    event: PointerEvent<HTMLDivElement>,
    kind: Gesture['kind'],
    index = props.state.regions.length,
    corner?: string
  ) => {
    event.stopPropagation()
    if (
      props.readOnly ||
      event.button !== 0 ||
      !overlay.current ||
      !material ||
      (kind === 'create' && props.state.regions.length >= 10)
    ) {
      return
    }
    const start = boundedPoint(
      event.clientX,
      event.clientY,
      overlay.current.getBoundingClientRect()
    )
    if (!start) return
    gesture.current = {
      kind,
      start,
      index,
      region: props.state.regions[index],
      corner,
      pointerId: event.pointerId,
    }
    if (kind !== 'create') setSelected(index)
    overlay.current.setPointerCapture(event.pointerId)
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current
    if (
      !current ||
      props.readOnly ||
      current.pointerId !== event.pointerId ||
      !overlay.current
    ) {
      return
    }
    const end = boundedPoint(
      event.clientX,
      event.clientY,
      overlay.current.getBoundingClientRect()
    )
    if (!end) return
    if (current.kind === 'create') {
      setDrawing(selectionRegion([current.start, end]))
    } else if (current.region) {
      const region = current.region
      if (current.kind === 'move') {
        update(current.index, {
          x: Math.max(
            0,
            Math.min(1 - region.width, region.x + end.x - current.start.x)
          ),
          y: Math.max(
            0,
            Math.min(1 - region.height, region.y + end.y - current.start.y)
          ),
        })
      } else {
        const opposite = {
          x: current.corner?.includes('w') ? region.x + region.width : region.x,
          y: current.corner?.includes('n')
            ? region.y + region.height
            : region.y,
        }
        const next = selectionRegion([opposite, end])
        if (next) {
          update(current.index, {
            x: next.x,
            y: next.y,
            width: next.width,
            height: next.height,
          })
        }
      }
    }
  }
  const end = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return
    if (!props.readOnly && current.kind === 'create' && overlay.current) {
      const point = boundedPoint(
        event.clientX,
        event.clientY,
        overlay.current.getBoundingClientRect()
      )
      const region = point && selectionRegion([current.start, point])
      if (region && props.state.regions.length < 10) {
        props.patch({
          regions: [
            ...props.state.regions,
            { ...region, id: `area-${Date.now()}` },
          ],
        })
        setSelected(props.state.regions.length)
      }
    }
    gesture.current = null
    setDrawing(null)
  }
  const setTime = (key: 'start' | 'end', value: number) => {
    if (!active || !Number.isFinite(value)) return
    let next = roundTime(value)
    if (key === 'start') {
      next = Math.max(0, Math.min(next, (active.end || duration) - 0.1))
    } else next = Math.min(duration, Math.max(next, active.start + 0.1))
    update(selected, { [key]: next })
  }
  const keyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (
      event.target instanceof HTMLElement &&
      (event.target.matches('input,textarea,button') ||
        event.target.isContentEditable)
    ) {
      return
    }
    if (event.code === 'Space') {
      event.preventDefault()
      playback.toggle()
    }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      playback.seek(
        playback.time + (event.key === 'ArrowRight' ? 1 : -1),
        duration
      )
    }
    if (
      ['Delete', 'Backspace'].includes(event.key) &&
      !props.readOnly &&
      active
    ) {
      event.preventDefault()
      remove(selected)
    }
  }
  return (
    <section
      className='ve-editor'
      {...s('EditorView')}
      aria-label={t('video.name')}
      onKeyDown={keyDown}
    >
      <header className='ve-topbar' {...s('EditorView')}>
        <div className='ve-topbar-title' {...s('EditorView')}>
          <span className='name' {...s('EditorView')}>
            {material?.name || t('video.name')}
          </span>
          <span className='meta' {...s('EditorView')}>
            {mediaClock(duration)}
          </span>
        </div>
        <div className='ve-topbar-spacer' {...s('EditorView')} />
        <MediaButton className='ie-btn' onClick={() => setHelp(true)}>
          {t('help')}
        </MediaButton>
        <MediaButton
          className='ie-btn'
          disabled={props.readOnly || !props.onUpload}
          onClick={props.onUpload}
        >
          {t('upload')}
        </MediaButton>
        <MediaButton
          className='ie-btn'
          disabled={props.readOnly || !props.onOpenAssets}
          onClick={props.onOpenAssets}
        >
          {t('assets')}
        </MediaButton>
        {result && (
          <MediaButton
            className='ie-btn'
            aria-pressed={showResult}
            onClick={() => setShowResult((value) => !value)}
          >
            {t(showResult ? 'editRegions' : 'compare')}
          </MediaButton>
        )}
      </header>
      <div className='ve-editor-body' {...s('EditorView')}>
        <div className='ve-editor-main' {...s('EditorView')}>
          {showResult && result?.url && material ? (
            <VideoComparison
              original={material.url}
              result={result.url}
              mime={result.mime}
              scope={s('ComparePlayer')}
            />
          ) : (
            <>
              <div ref={stage} className='ve-stage' {...s('AreaStage')}>
                {material ? (
                  <div
                    className='ve-frame'
                    {...s('AreaStage')}
                    style={{
                      width: frame.width || '100%',
                      height: frame.height || '100%',
                    }}
                  >
                    <video
                      ref={video}
                      className='ve-video'
                      {...s('AreaStage')}
                      src={material.url}
                      playsInline
                      preload='metadata'
                      muted={playback.muted}
                      onLoadedMetadata={(event) => {
                        const media = event.currentTarget
                        if (media.videoWidth && media.videoHeight) {
                          setDimensions({
                            width: media.videoWidth,
                            height: media.videoHeight,
                          })
                        }
                      }}
                      onTimeUpdate={(event) =>
                        playback.setTime(event.currentTarget.currentTime)
                      }
                      onPlay={() => playback.setPlaying(true)}
                      onPause={() => playback.setPlaying(false)}
                      onEnded={() => playback.setPlaying(false)}
                    />
                    <div
                      ref={overlay}
                      className={`ve-overlay ${props.readOnly ? 'readonly' : ''}`}
                      {...s('AreaStage')}
                      role='region'
                      tabIndex={0}
                      aria-label={t('selectionSurface')}
                      aria-disabled={!!props.readOnly}
                      onPointerDown={(event) => begin(event, 'create')}
                      onPointerMove={move}
                      onPointerUp={end}
                      onPointerCancel={() => {
                        gesture.current = null
                        setDrawing(null)
                      }}
                    >
                      {props.state.regions.map((region, index) => (
                        <div
                          key={region.id || index}
                          className={`ve-area ${selected === index ? 'active' : ''} ${playback.time < region.start || (region.end > 0 && playback.time > region.end) ? 'off' : ''}`}
                          {...s('AreaStage')}
                          style={regionStyle(region)}
                          onPointerDown={(event) => begin(event, 'move', index)}
                        >
                          <span className='ve-area-no' {...s('AreaStage')}>
                            {index + 1}
                          </span>
                          <MediaButton
                            className='ve-area-del'
                            {...s('AreaStage')}
                            aria-label={`${t('removeArea')} ${index + 1}`}
                            disabled={props.readOnly}
                            onPointerDown={(event) => event.stopPropagation()}
                            onClick={() => remove(index)}
                          >
                            <X size={12} />
                          </MediaButton>
                          {['nw', 'ne', 'sw', 'se'].map((corner) => (
                            <div
                              key={corner}
                              className={`ve-handle ${corner}`}
                              {...s('AreaStage')}
                              onPointerDown={(event) =>
                                begin(event, 'resize', index, corner)
                              }
                              aria-hidden='true'
                            />
                          ))}
                        </div>
                      ))}
                      {drawing && (
                        <div
                          className='ve-area active'
                          {...s('AreaStage')}
                          style={regionStyle(drawing)}
                          aria-hidden='true'
                        />
                      )}
                    </div>
                  </div>
                ) : (
                  <div className='ve-empty'>
                    {t('videoRequired')}
                    <MediaButton
                      className='ie-btn primary'
                      disabled={props.readOnly || !props.onUpload}
                      onClick={props.onUpload}
                    >
                      {t('upload')}
                    </MediaButton>
                  </div>
                )}
              </div>
              <div className='ve-timeline' {...s('Timeline')}>
                <div className='ve-tl-row' {...s('Timeline')}>
                  <MediaButton
                    className='ie-icon-btn'
                    {...s('Timeline')}
                    disabled={!material}
                    aria-label={t(playback.playing ? 'pause' : 'play')}
                    onClick={playback.toggle}
                  >
                    {playback.playing ? (
                      <Pause size={17} />
                    ) : (
                      <Play size={17} />
                    )}
                  </MediaButton>
                  <span className='ve-tl-time' {...s('Timeline')}>
                    {mediaClock(playback.time)} / {mediaClock(duration)}
                  </span>
                  <MediaButton
                    className='ie-icon-btn'
                    {...s('Timeline')}
                    aria-label={t(playback.muted ? 'unmute' : 'mute')}
                    aria-pressed={playback.muted}
                    onClick={() => playback.setMuted((value) => !value)}
                  >
                    {playback.muted ? (
                      <VolumeX size={16} />
                    ) : (
                      <Volume2 size={16} />
                    )}
                  </MediaButton>
                  <div className='ve-tl-spacer' {...s('Timeline')} />
                  <MediaButton
                    className='ie-btn ve-tl-btn'
                    {...s('Timeline')}
                    disabled={props.readOnly || !active}
                    onClick={() => setTime('start', playback.time)}
                  >
                    {t('setStart')}
                  </MediaButton>
                  <MediaButton
                    className='ie-btn ve-tl-btn'
                    {...s('Timeline')}
                    disabled={props.readOnly || !active}
                    onClick={() => setTime('end', playback.time)}
                  >
                    {t('setEnd')}
                  </MediaButton>
                </div>
                <div className='ve-tl-track' {...s('Timeline')}>
                  <div className='ve-tl-ranges' {...s('Timeline')}>
                    {props.state.regions.map((region, index) => (
                      <span
                        key={region.id || index}
                        className={`ve-tl-range ${selected === index ? 'active' : ''}`}
                        {...s('Timeline')}
                        style={{
                          left: `${(region.start / (duration || 1)) * 100}%`,
                          width: `${(((region.end || duration) - region.start) / (duration || 1)) * 100}%`,
                          top: `${(index % 3) * 4}px`,
                        }}
                      />
                    ))}
                  </div>
                  <Slider
                    aria-label={t('seek')}
                    value={[playback.time]}
                    min={0}
                    max={duration || 1}
                    step={0.1}
                    disabled={!material}
                    onValueChange={(value) =>
                      playback.seek(
                        Array.isArray(value) ? value[0] : value,
                        duration
                      )
                    }
                  />
                </div>
              </div>
            </>
          )}
          {playback.error && <p role='alert'>{t('playbackFailed')}</p>}
        </div>
        <aside className='ve-side' {...s('SidePanel')}>
          <div className='ve-side-body ie-scroll' {...s('SidePanel')}>
            <section className='ve-sec' {...s('SidePanel')}>
              <h3 {...s('SidePanel')}>{t('mode')}</h3>
              <div
                className='ve-modes'
                {...s('SidePanel')}
                role='group'
                aria-label={t('mode')}
              >
                {(['watermark', 'subtitle'] as const).map((mode) => (
                  <MediaButton
                    className={`ve-mode ${f.mode === mode ? 'on' : ''}`}
                    {...s('SidePanel')}
                    key={mode}
                    aria-pressed={f.mode === mode}
                    disabled={props.readOnly}
                    onClick={() => props.field('mode', mode)}
                  >
                    {mode === 'watermark' ? (
                      <Eraser size={18} />
                    ) : (
                      <Subtitles size={18} />
                    )}
                    <span className='ve-mode-name' {...s('SidePanel')}>
                      {t(`mode.${mode}`)}
                    </span>
                    <span className='ve-mode-desc' {...s('SidePanel')}>
                      {t(`mode.${mode}Desc`)}
                    </span>
                  </MediaButton>
                ))}
              </div>
            </section>
            <section className='ve-sec' {...s('SidePanel')}>
              <div className='ve-sec-head' {...s('SidePanel')}>
                <h3 {...s('SidePanel')}>
                  {t('areas')}{' '}
                  <span className='ve-count' {...s('SidePanel')}>
                    {props.state.regions.length}/10
                  </span>
                </h3>
                <MediaButton
                  className='ie-btn ghost ve-mini'
                  {...s('SidePanel')}
                  disabled={props.readOnly || !props.state.regions.length}
                  onClick={() => props.patch({ regions: [] })}
                >
                  {t('clearAreas')}
                </MediaButton>
              </div>
              <p className='ve-hint' {...s('SidePanel')}>
                {t('regionHelp')}
              </p>
              <MediaButton
                className='ie-btn'
                disabled={
                  props.readOnly ||
                  !material ||
                  props.state.regions.length >= 10
                }
                onClick={() => {
                  props.patch({
                    regions: [
                      ...props.state.regions,
                      {
                        id: `area-${Date.now()}`,
                        x: 0.1,
                        y: 0.1,
                        width: 0.3,
                        height: 0.3,
                        start: 0,
                        end: 0,
                      },
                    ],
                  })
                  setSelected(props.state.regions.length)
                }}
              >
                {t('addRegion')}
              </MediaButton>
              <div className='ve-areas' {...s('SidePanel')}>
                {props.state.regions.map((region, index) => (
                  <div
                    className={`ve-area-item ${selected === index ? 'active' : ''}`}
                    {...s('SidePanel')}
                    key={region.id || index}
                  >
                    <div className='ve-area-row' {...s('SidePanel')}>
                      <MediaButton
                        className='ve-area-name'
                        {...s('SidePanel')}
                        aria-pressed={selected === index}
                        onClick={() => {
                          setSelected(index)
                          if (
                            playback.time < region.start ||
                            (region.end > 0 && playback.time > region.end)
                          ) {
                            playback.seek(region.start, duration)
                          }
                        }}
                      >
                        <span className='ve-area-badge' {...s('SidePanel')}>
                          {index + 1}
                        </span>
                        {t('areaN', { n: index + 1 })}
                      </MediaButton>
                      <label className='ve-whole' {...s('SidePanel')}>
                        <Checkbox
                          className='ve-check'
                          checked={region.start === 0 && region.end === 0}
                          disabled={props.readOnly}
                          onCheckedChange={(checked) =>
                            update(
                              index,
                              checked
                                ? { start: 0, end: 0 }
                                : { start: 0, end: roundTime(duration) }
                            )
                          }
                        />
                        {t('wholeVideo')}
                      </label>
                      <MediaButton
                        className='ie-icon-btn ve-area-x'
                        {...s('SidePanel')}
                        aria-label={`${t('removeArea')} ${index + 1}`}
                        disabled={props.readOnly}
                        onClick={() => remove(index)}
                      >
                        <Trash2 size={14} />
                      </MediaButton>
                    </div>
                    {!(region.start === 0 && region.end === 0) && (
                      <div className='ve-area-time' {...s('SidePanel')}>
                        <MediaNumber
                          label={`${t('start')} ${index + 1}`}
                          value={region.start}
                          min={0}
                          max={Math.max(0, (region.end || duration) - 0.1)}
                          step={0.1}
                          disabled={props.readOnly}
                          onChange={(value) =>
                            update(index, { start: roundTime(value) })
                          }
                          scope={s('SidePanel')}
                        />
                        <span className='ve-dash' {...s('SidePanel')}>
                          —
                        </span>
                        <MediaNumber
                          label={`${t('end')} ${index + 1}`}
                          value={region.end}
                          min={region.start + 0.1}
                          max={duration}
                          step={0.1}
                          disabled={props.readOnly}
                          onChange={(value) =>
                            update(index, { end: roundTime(value) })
                          }
                          scope={s('SidePanel')}
                        />
                      </div>
                    )}
                    <div className='media-edit-region-geometry'>
                      {(['x', 'y', 'width', 'height'] as const).map((key) => (
                        <MediaNumber
                          key={key}
                          label={`${t(`geometry.${key}`)} ${index + 1}`}
                          value={Math.round(region[key] * 100)}
                          min={key === 'width' || key === 'height' ? 1 : 0}
                          max={100}
                          step={1}
                          disabled={props.readOnly}
                          onChange={(value) =>
                            update(index, { [key]: value / 100 })
                          }
                          scope={s('SidePanel')}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
            <section className='ve-sec' {...s('SidePanel')}>
              <label className='ve-confirm' {...s('SidePanel')}>
                <Checkbox
                  className='ve-check'
                  checked={!!f.consent}
                  disabled={props.readOnly}
                  onCheckedChange={(checked) => props.field('consent', checked)}
                />
                <span {...s('SidePanel')}>{t('consent')}</span>
              </label>
            </section>
          </div>
          <footer className='ve-side-foot' {...s('SidePanel')}>
            <p className='ve-note warn'>{t('videoLocal')}</p>
            <MediaButton
              className='ie-btn primary ve-submit'
              {...s('SidePanel')}
              disabled={
                props.readOnly ||
                !material ||
                !f.consent ||
                !props.state.regions.length ||
                !props.state.regions.every((region) =>
                  validRegion(region, duration, true)
                )
              }
              onClick={() => props.onRequestGenerate('video')}
            >
              {t('submitVideo')}
            </MediaButton>
          </footer>
        </aside>
      </div>
      <Dialog open={help} onOpenChange={setHelp} title={t('help')}>
        <p>{t('regionHelp')}</p>
        <p>{t('videoLocal')}</p>
        <p>{t('regionLimit')}</p>
      </Dialog>
    </section>
  )
}

function VideoComparison(props: {
  original: string
  result: string
  mime?: string
  scope: Record<string, string>
}) {
  const t = useMediaEditText()
  const original = useRef<HTMLVideoElement>(null)
  const result = useRef<HTMLVideoElement>(null)
  const playback = usePlayback(result)
  const [split, setSplit] = useState(50)
  const [compare, setCompare] = useState(true)
  const [duration, setDuration] = useState(0)
  const sync = () => {
    const a = original.current,
      b = result.current
    if (!a || !b) return
    if (
      Number.isFinite(a.duration) &&
      Math.abs(a.currentTime - b.currentTime) > 0.15
    ) {
      a.currentTime = Math.min(b.currentTime, a.duration)
    }
    playback.setTime(b.currentTime)
  }
  return (
    <div className='ve-compare' {...props.scope}>
      <p className='ve-note warn'>{t('videoLocal')}</p>
      <div className='ve-cmp-stage' {...props.scope}>
        <div className='ve-cmp-frame media-edit-compare-frame' {...props.scope}>
          <video
            ref={original}
            className='ve-cmp-video'
            {...props.scope}
            src={props.original}
            muted
            playsInline
            preload='metadata'
          />
          <video
            ref={result}
            className='ve-cmp-video top'
            {...props.scope}
            src={props.result}
            playsInline
            preload='metadata'
            muted={playback.muted}
            style={compare ? { clipPath: `inset(0 0 0 ${split}%)` } : undefined}
            onTimeUpdate={sync}
            onSeeked={sync}
            onLoadedMetadata={(event) => {
              const value = event.currentTarget.duration
              if (Number.isFinite(value) && value > 0) setDuration(value)
              sync()
            }}
            onPlay={() => {
              playback.setPlaying(true)
              sync()
              void original.current?.play().catch(() => playback.setError(true))
            }}
            onPause={() => {
              playback.setPlaying(false)
              original.current?.pause()
            }}
            onEnded={() => {
              playback.setPlaying(false)
              original.current?.pause()
            }}
          />
          {compare && (
            <>
              <div
                className='ve-cmp-line'
                {...props.scope}
                style={{ left: `${split}%` }}
              >
                <span className='ve-cmp-knob' {...props.scope}>
                  <ArrowLeftRight size={14} />
                </span>
              </div>
              <span className='ve-cmp-tag left' {...props.scope}>
                {t('originalVideo')}
              </span>
              <span className='ve-cmp-tag right' {...props.scope}>
                {t('fixedSample')}
              </span>
            </>
          )}
        </div>
      </div>
      <div className='ve-cmp-bar' {...props.scope}>
        <MediaButton
          className='ie-icon-btn'
          aria-label={t(playback.playing ? 'pause' : 'play')}
          onClick={playback.toggle}
        >
          {playback.playing ? <Pause size={17} /> : <Play size={17} />}
        </MediaButton>
        <Slider
          aria-label={t('seek')}
          min={0}
          max={duration || 1}
          step={0.1}
          value={[playback.time]}
          onValueChange={(value) => {
            playback.seek(Array.isArray(value) ? value[0] : value, duration)
            sync()
          }}
        />
        <MediaButton
          className='ie-btn'
          aria-pressed={compare}
          onClick={() => setCompare((value) => !value)}
        >
          {t(compare ? 'resultOnly' : 'compare')}
        </MediaButton>
        <a
          className='ie-btn'
          href={props.result}
          download={
            props.mime === 'video/mp4' || /\.mp4(?:[?#]|$)/i.test(props.result)
              ? 'video-demo.mp4'
              : 'video-demo.webm'
          }
        >
          {t('download')}
        </a>
      </div>
      {compare && (
        <Slider
          aria-label={t('comparisonSplit')}
          min={0}
          max={100}
          value={[split]}
          onValueChange={(value) =>
            setSplit(Array.isArray(value) ? value[0] : value)
          }
        />
      )}
      {playback.error && <p role='alert'>{t('playbackFailed')}</p>}
    </div>
  )
}
