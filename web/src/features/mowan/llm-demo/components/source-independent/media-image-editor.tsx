import {
  Brush,
  Eraser,
  Expand,
  Eye,
  EyeOff,
  Hand,
  Image,
  Layers,
  Lasso,
  MousePointer2,
  PenLine,
  Redo2,
  Scan,
  ScanSearch,
  SquareDashed,
  Trash2,
  Type,
  Undo2,
  UserRound,
  WandSparkles,
  X,
} from 'lucide-react'
import { useRef, useState, type PointerEvent } from 'react'

import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import {
  maskPoints,
  validRegion,
  type IndependentNode,
  type IndependentRegion,
} from '../../data/source-independent-state'
import type { AttachmentRef } from '../../types'
import { Dialog } from '../dialog'
import {
  MediaButton,
  MediaNumber,
  MediaSlider as Slider,
} from './media-edit-controls'
import {
  boundedPoint,
  mediaScope,
  regionStyle,
  selectionRegion,
  useMediaEditText,
  type MediaEditProps,
  type MediaPoint,
} from './media-edit-model'

type Selection = { regions: IndependentRegion[]; path: string }
const OPERATIONS = [
  ['edit', PenLine],
  ['remove', Eraser],
  ['expand', Expand],
  ['text', Type],
  ['cutout', UserRound],
  ['upscale', ScanSearch],
] as const
const TOOLS = [
  ['move', MousePointer2, 'V'],
  ['rect', SquareDashed, 'M'],
  ['lasso', Lasso, 'L'],
  ['brush', Brush, 'B'],
  ['subject', WandSparkles, 'W'],
  ['expand', Scan, 'C'],
  ['hand', Hand, 'H'],
] as const

export function MediaImageEditor(props: MediaEditProps) {
  const t = useMediaEditText()
  const s = (name: string) => mediaScope(props, name)
  const f = props.state.form
  const material = props.materials.find((item) => item.kind === 'image')
  const outputs = props.state.outputs.filter(
    (item) => item.kind === 'image' && item.url
  )
  const [preview, setPreview] = useState('')
  const [help, setHelp] = useState(false)
  const [rename, setRename] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [viewTool, setViewTool] = useState<string | null>(null)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [size, setSize] = useState({
    width: Number(f.imageWidth) || 640,
    height: Number(f.imageHeight) || 480,
  })
  const [draft, setDraft] = useState<MediaPoint[]>([])
  const [undo, setUndo] = useState<Selection[]>([])
  const [redo, setRedo] = useState<Selection[]>([])
  const drag = useRef<{
    points: MediaPoint[]
    pointerId: number
    pan?: MediaPoint
  } | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const world = useRef<HTMLDivElement>(null)
  const tool = viewTool || String(f.selection || 'rect')
  const operation = String(f.operation || 'edit')
  const selected = outputs.find((output) => output.id === preview)
  const imageUrl = selected?.url || material?.url
  const mask = draft.length ? draft : maskPoints(f.maskPath)
  const currentSelection = (): Selection => ({
    regions: props.state.regions,
    path: String(f.maskPath || ''),
  })
  const restore = (value: Selection) =>
    props.patch({
      regions: value.regions,
      form: { ...f, maskPath: value.path },
    })
  const commit = (value: Selection) => {
    if (props.readOnly) return
    setUndo((previous) => [...previous.slice(-19), currentSelection()])
    setRedo([])
    restore(value)
  }
  const undoMask = () => {
    if (props.readOnly || !undo.length) return
    setRedo((previous) => [...previous, currentSelection()])
    restore(undo.at(-1) ?? currentSelection())
    setUndo((previous) => previous.slice(0, -1))
  }
  const redoMask = () => {
    if (props.readOnly || !redo.length) return
    setUndo((previous) => [...previous, currentSelection()])
    restore(redo.at(-1) ?? currentSelection())
    setRedo((previous) => previous.slice(0, -1))
  }
  const fit = (width = size.width, height = size.height) => {
    const box = stage.current?.getBoundingClientRect()
    if (!box || !(width > 0 && height > 0)) return
    setZoom(
      Math.max(
        10,
        Math.min(
          100,
          Math.min((box.width - 32) / width, (box.height - 32) / height) * 100
        )
      )
    )
    setPan({ x: 0, y: 0 })
  }
  const setTool = (value: string) => {
    if (props.readOnly && !['move', 'hand'].includes(value)) return
    if (value === 'subject') return
    if (['move', 'hand'].includes(value)) {
      setViewTool(value)
      return
    }
    setViewTool(null)
    props.field('selection', value)
    if (value === 'expand') props.field('operation', 'expand')
  }
  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !material || !world.current) return
    if (['move', 'hand'].includes(tool)) {
      drag.current = {
        points: [{ x: event.clientX, y: event.clientY }],
        pointerId: event.pointerId,
        pan,
      }
    } else {
      if (props.readOnly || tool === 'expand' || tool === 'subject') return
      const point = boundedPoint(
        event.clientX,
        event.clientY,
        world.current.getBoundingClientRect()
      )
      if (!point) return
      drag.current = { points: [point], pointerId: event.pointerId }
      setDraft([point])
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId || !world.current) {
      return
    }
    if (current.pan) {
      setPan({
        x: current.pan.x + event.clientX - current.points[0].x,
        y: current.pan.y + event.clientY - current.points[0].y,
      })
      return
    }
    if (props.readOnly) return
    const point = boundedPoint(
      event.clientX,
      event.clientY,
      world.current.getBoundingClientRect()
    )
    if (!point) return
    if (['lasso', 'brush'].includes(tool)) {
      if (current.points.length < 4999) current.points.push(point)
    } else current.points = [current.points[0], point]
    setDraft([...current.points])
  }
  const pointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    pointerMove(event)
    drag.current = null
    if (!current.pan && !props.readOnly) {
      const region = selectionRegion(current.points)
      if (region) {
        commit({
          regions: [{ ...region, id: `selection-${Date.now()}` }],
          path: JSON.stringify(
            ['lasso', 'brush'].includes(tool) ? current.points : []
          ),
        })
      }
    }
    setDraft([])
  }
  const layers = props.state.nodes.filter(
    (node) => node.stage === 'media-layer'
  )
  const base = props.state.nodes.find((node) => node.stage === 'media-base')
  const attachment = (node: IndependentNode): AttachmentRef => ({
    id: node.params?.materialId || node.id,
    name: node.text,
    kind: 'image',
    mime: node.params?.mime || 'image/png',
    size: Number(node.params?.size) || 0,
    url: node.params?.url || '',
    assetId: node.params?.assetId || undefined,
  })
  const updateLayers = (nodes: IndependentNode[]) => {
    if (props.readOnly) return
    const active =
      [...nodes]
        .reverse()
        .find(
          (node) =>
            node.stage === 'media-layer' && node.params?.visible !== 'false'
        ) || nodes.find((node) => node.stage === 'media-base')
    props.patch({
      nodes,
      materials: active ? [attachment(active)] : props.state.materials,
    })
    setPreview('')
  }
  const apply = () => {
    if (props.readOnly || !selected?.url || !material) return
    const nodes = props.state.nodes.filter(
      (node) => node.id !== `layer-${selected.id}`
    )
    if (!base) {
      nodes.push({
        id: `base-${material.id}`,
        kind: 'image',
        stage: 'media-base',
        text: material.name,
        x: 0,
        y: 0,
        params: {
          materialId: material.id,
          url: material.url,
          assetId: material.assetId || '',
          mime: material.mime,
          size: String(material.size),
        },
      })
    }
    nodes.push({
      id: `layer-${selected.id}`,
      kind: 'image',
      stage: 'media-layer',
      text: t(`op.${operation}`),
      x: 0,
      y: 0,
      params: {
        url: selected.url,
        assetId: selected.assetId || '',
        mime: selected.mime || 'image/png',
        size: '0',
        visible: 'true',
        operation,
      },
    })
    updateLayers(nodes)
  }
  const draftRegion = selectionRegion(draft)
  const shownRegions = draftRegion ? [draftRegion] : props.state.regions
  return (
    <section
      className='ie-editor'
      {...s('EditorView')}
      aria-label={t('image.name')}
      onKeyDown={(event) => {
        if (
          event.target instanceof HTMLElement &&
          (event.target.matches('input,textarea') ||
            event.target.isContentEditable)
        ) {
          return
        }
        const key = event.key.toLowerCase()
        if ((event.ctrlKey || event.metaKey) && key === 'z') {
          event.preventDefault()
          if (event.shiftKey) redoMask()
          else undoMask()
        } else if ((event.ctrlKey || event.metaKey) && key === 'y') {
          event.preventDefault()
          redoMask()
        } else if (key === 'escape' && !props.readOnly) {
          commit({ regions: [], path: '' })
        } else if (!event.ctrlKey && !event.metaKey && !event.altKey) {
          const shortcut = TOOLS.find((entry) => entry[2].toLowerCase() === key)
          if (shortcut) setTool(shortcut[0])
        }
      }}
    >
      <header className='ie-top' {...s('TopBar')}>
        <div className='ie-top-left' {...s('TopBar')}>
          <span className='ie-top-brand' {...s('TopBar')}>
            <Image size={18} aria-hidden='true' />
            {t('image.name')}
          </span>
          <span className='ie-top-sep' {...s('TopBar')} />
          {rename ? (
            <Input
              className='ie-top-title-input'
              {...s('TopBar')}
              aria-label={t('rename')}
              maxLength={120}
              value={String(f.title || '')}
              disabled={props.readOnly}
              onChange={(event) => props.field('title', event.target.value)}
              onBlur={() => setRename(false)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === 'Escape') {
                  setRename(false)
                }
              }}
            />
          ) : (
            <MediaButton
              className='ie-top-title'
              {...s('TopBar')}
              disabled={props.readOnly}
              onDoubleClick={() => setRename(true)}
              onClick={() => setRename(true)}
            >
              {String(f.title || material?.name || t('untitled'))}
            </MediaButton>
          )}
        </div>
        <div className='ie-top-center' {...s('TopBar')}>
          <MediaButton
            className='ie-icon-btn'
            {...s('TopBar')}
            aria-label={t('undo')}
            disabled={props.readOnly || !undo.length}
            onClick={undoMask}
          >
            <Undo2 size={17} />
          </MediaButton>
          <MediaButton
            className='ie-icon-btn'
            {...s('TopBar')}
            aria-label={t('redo')}
            disabled={props.readOnly || !redo.length}
            onClick={redoMask}
          >
            <Redo2 size={17} />
          </MediaButton>
          <MediaButton
            className='ie-zoom-btn'
            {...s('TopBar')}
            aria-label={t('zoomOut')}
            onClick={() => setZoom((value) => Math.max(10, value - 25))}
          >
            −
          </MediaButton>
          <span>{Math.round(zoom)}%</span>
          <MediaButton
            className='ie-zoom-btn'
            {...s('TopBar')}
            aria-label={t('zoomIn')}
            onClick={() => setZoom((value) => Math.min(800, value + 25))}
          >
            +
          </MediaButton>
          <MediaButton
            className='ie-zoom-btn'
            {...s('TopBar')}
            onClick={() => fit()}
          >
            {t('fit')}
          </MediaButton>
        </div>
        <div className='ie-top-right' {...s('TopBar')}>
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
        </div>
      </header>
      <div className='ie-editor-body' {...s('EditorView')}>
        <nav className='ie-tools' {...s('ToolBar')} aria-label={t('tools')}>
          {TOOLS.map(([id, Icon, key]) => (
            <MediaButton
              key={id}
              className={`ie-tool ${tool === id ? 'on' : ''}`}
              {...s('ToolBar')}
              aria-label={t(`tool.${id}`)}
              aria-pressed={tool === id}
              disabled={
                id === 'subject' ||
                (props.readOnly && !['move', 'hand'].includes(id))
              }
              title={
                id === 'subject'
                  ? t('remoteUnknown')
                  : `${t(`tool.${id}`)} (${key})`
              }
              onClick={() => setTool(id)}
            >
              <Icon size={20} strokeWidth={1.6} />
              <span {...s('ToolBar')}>{t(`tool.${id}`)}</span>
            </MediaButton>
          ))}
          {tool === 'brush' && (
            <div className='ie-brush' {...s('ToolBar')}>
              <span {...s('ToolBar')}>{t('brushSize')}</span>
              <Slider
                aria-label={t('brushSize')}
                min={4}
                max={400}
                step={2}
                value={[Number(f.brushSize)]}
                disabled={props.readOnly}
                onValueChange={(value) =>
                  props.field(
                    'brushSize',
                    Array.isArray(value) ? value[0] : value
                  )
                }
              />
              <em {...s('ToolBar')}>{Number(f.brushSize)}</em>
            </div>
          )}
          <div className='ie-tools-foot' {...s('ToolBar')}>
            <MediaButton
              className='ie-tool small'
              {...s('ToolBar')}
              disabled={props.readOnly || !props.state.regions.length}
              onClick={() => commit({ regions: [], path: '' })}
            >
              <X size={18} />
              <span {...s('ToolBar')}>{t('clear')}</span>
            </MediaButton>
          </div>
        </nav>
        <div className='ie-editor-center' {...s('EditorView')}>
          <div
            ref={stage}
            className={`ie-stage tool-${tool}`}
            {...s('Stage')}
            tabIndex={0}
            role='region'
            aria-label={t('canvas')}
            onWheel={(event) => {
              if (event.ctrlKey || event.metaKey) {
                event.preventDefault()
                setZoom((value) =>
                  Math.min(800, Math.max(10, value - event.deltaY / 5))
                )
              }
            }}
          >
            {imageUrl ? (
              <div
                ref={world}
                className='ie-world media-edit-world'
                {...s('Stage')}
                style={{
                  width: size.width,
                  height: size.height,
                  transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) scale(${zoom / 100})`,
                }}
              >
                <div className='ie-world-bg ie-checker' {...s('Stage')} />
                <img
                  className='ie-base'
                  {...s('Stage')}
                  src={imageUrl}
                  alt={t(selected ? 'preview' : 'original')}
                  draggable={false}
                  onLoad={(event) => {
                    const width = event.currentTarget.naturalWidth,
                      height = event.currentTarget.naturalHeight
                    if (width && height) {
                      setSize({ width, height })
                      fit(width, height)
                    }
                  }}
                />
                <div
                  className='media-edit-selection'
                  role='region'
                  tabIndex={0}
                  aria-label={t('selectionSurface')}
                  aria-disabled={!!props.readOnly}
                  onPointerDown={pointerDown}
                  onPointerMove={pointerMove}
                  onPointerUp={pointerUp}
                  onPointerCancel={() => {
                    drag.current = null
                    setDraft([])
                  }}
                >
                  {shownRegions.map((region, index) => (
                    <div
                      key={region.id || index}
                      className='media-edit-rect'
                      style={regionStyle(region)}
                      aria-hidden='true'
                    />
                  ))}
                  {mask.length > 1 && ['brush', 'lasso'].includes(tool) && (
                    <svg
                      className='media-edit-mask'
                      viewBox={`0 0 ${size.width} ${size.height}`}
                      aria-hidden='true'
                    >
                      <path
                        d={
                          mask
                            .map(
                              (point, index) =>
                                `${index ? 'L' : 'M'}${point.x * size.width},${point.y * size.height}`
                            )
                            .join(' ') + (tool === 'lasso' ? ' Z' : '')
                        }
                        fill={tool === 'lasso' ? '#68e6ec33' : 'none'}
                        stroke='#68e6ec'
                        strokeWidth={tool === 'brush' ? Number(f.brushSize) : 2}
                        strokeLinecap='round'
                        strokeLinejoin='round'
                      />
                    </svg>
                  )}
                </div>
              </div>
            ) : (
              <div className='ie-empty' {...s('ResultPanel')}>
                <p>{t('imageRequired')}</p>
                <MediaButton
                  className='ie-btn primary'
                  disabled={props.readOnly || !props.onUpload}
                  onClick={props.onUpload}
                >
                  {t('upload')}
                </MediaButton>
              </div>
            )}
            {selected && (
              <p className='media-edit-preview-note'>{t('preview')}</p>
            )}
          </div>
          <div
            className='ie-funcs'
            {...s('FunctionBar')}
            role='tablist'
            aria-label={t('operations')}
          >
            {OPERATIONS.map(([id, Icon], index) => (
              <MediaButton
                key={id}
                className={`ie-func ${operation === id ? 'on' : ''}`}
                {...s('FunctionBar')}
                role='tab'
                aria-selected={operation === id}
                tabIndex={operation === id ? 0 : -1}
                disabled={props.readOnly}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
                    return
                  }
                  event.preventDefault()
                  const next =
                    OPERATIONS[
                      (index + (event.key === 'ArrowRight' ? 1 : 5)) % 6
                    ][0]
                  props.field('operation', next)
                  const list = event.currentTarget.parentElement
                  queueMicrotask(() =>
                    list
                      ?.querySelector<HTMLButtonElement>('[aria-selected=true]')
                      ?.focus()
                  )
                }}
                onClick={() => props.field('operation', id)}
              >
                <Icon size={17} strokeWidth={1.7} />
                <span {...s('FunctionBar')}>{t(`op.${id}`)}</span>
              </MediaButton>
            ))}
          </div>
          <section
            className='ie-bubble docked media-edit-prompt'
            {...s('PromptBubble')}
          >
            <h3 className='ie-bubble-title' {...s('PromptBubble')}>
              {t(`op.${operation}`)}
            </h3>
            <Textarea
              className='ie-bubble-input ie-scroll'
              {...s('PromptBubble')}
              aria-label={t('instruction')}
              value={String(f.prompt || '')}
              maxLength={2000}
              disabled={props.readOnly}
              onChange={(event) => props.field('prompt', event.target.value)}
            />
            <div className='ie-bubble-row' {...s('PromptBubble')}>
              <MediaNumber
                label={t('count')}
                value={Number(f.count)}
                min={1}
                max={4}
                disabled={props.readOnly}
                onChange={(value) => props.field('count', Math.round(value))}
                scope={s('PromptBubble')}
              />
              {operation === 'expand' && (
                <MediaNumber
                  label={t('uniformExpand')}
                  value={Number(f.expand)}
                  min={0}
                  max={1024}
                  disabled={props.readOnly}
                  onChange={(value) => props.field('expand', Math.round(value))}
                  scope={s('PromptBubble')}
                />
              )}
              {operation === 'upscale' && (
                <MediaNumber
                  label={t('upscale')}
                  value={Number(f.upscale)}
                  min={2}
                  max={4}
                  disabled={props.readOnly}
                  onChange={(value) =>
                    props.field('upscale', Math.round(value))
                  }
                  scope={s('PromptBubble')}
                />
              )}
              <MediaButton
                className='ie-btn primary ie-go'
                {...s('PromptBubble')}
                disabled={props.readOnly || !material}
                onClick={() => props.onRequestGenerate('image')}
              >
                {t('generate')}
              </MediaButton>
            </div>
            <p className='ie-bubble-desc' {...s('PromptBubble')}>
              {t('imageLocal')}
            </p>
            <div className='media-edit-region-geometry'>
              <MediaButton
                className='ie-btn'
                disabled={props.readOnly || !material}
                onClick={() => {
                  setTool('rect')
                  commit({
                    regions: [
                      {
                        x: 0.1,
                        y: 0.1,
                        width: 0.3,
                        height: 0.3,
                        start: 0,
                        end: 0,
                      },
                    ],
                    path: '',
                  })
                }}
              >
                {t('addRegion')}
              </MediaButton>
              {tool === 'rect' &&
                props.state.regions[0] &&
                (['x', 'y', 'width', 'height'] as const).map((key) => (
                  <MediaNumber
                    key={key}
                    label={t(`geometry.${key}`)}
                    value={Math.round(props.state.regions[0][key] * 100)}
                    min={key === 'width' || key === 'height' ? 1 : 0}
                    max={100}
                    disabled={props.readOnly}
                    onChange={(value) => {
                      const region = {
                        ...props.state.regions[0],
                        [key]: value / 100,
                      }
                      if (validRegion(region, 0, true)) {
                        commit({ regions: [region], path: '' })
                      }
                    }}
                  />
                ))}
            </div>
          </section>
        </div>
        <aside className='ie-side ie-scroll' {...s('EditorView')}>
          <section className='ie-panel' {...s('LayerPanel')}>
            <header className='ie-panel-head' {...s('LayerPanel')}>
              <Layers size={16} />
              <h3 {...s('LayerPanel')}>{t('layers')}</h3>
            </header>
            <ul className='ie-layers' {...s('LayerPanel')}>
              {[...layers].reverse().map((layer) => (
                <li className='ie-layer' {...s('LayerPanel')} key={layer.id}>
                  <div
                    className='ie-layer-thumb ie-checker'
                    {...s('LayerPanel')}
                  >
                    <img src={layer.params?.url} alt='' {...s('LayerPanel')} />
                  </div>
                  <div className='ie-layer-info' {...s('LayerPanel')}>
                    <div className='name' {...s('LayerPanel')}>
                      {layer.text}
                    </div>
                    <div className='sub' {...s('LayerPanel')}>
                      {t('flattenedLayer')}
                    </div>
                  </div>
                  <MediaButton
                    className='ie-icon-btn'
                    {...s('LayerPanel')}
                    aria-label={t(
                      layer.params?.visible === 'false'
                        ? 'showLayer'
                        : 'hideLayer'
                    )}
                    disabled={props.readOnly}
                    onClick={() =>
                      updateLayers(
                        props.state.nodes.map((node) =>
                          node.id === layer.id
                            ? {
                                ...node,
                                params: {
                                  ...node.params,
                                  visible:
                                    node.params?.visible === 'false'
                                      ? 'true'
                                      : 'false',
                                },
                              }
                            : node
                        )
                      )
                    }
                  >
                    {layer.params?.visible === 'false' ? (
                      <EyeOff size={16} />
                    ) : (
                      <Eye size={16} />
                    )}
                  </MediaButton>
                  <MediaButton
                    className='ie-icon-btn'
                    {...s('LayerPanel')}
                    aria-label={t('deleteLayer')}
                    disabled={props.readOnly}
                    onClick={() =>
                      updateLayers(
                        props.state.nodes.filter((node) => node.id !== layer.id)
                      )
                    }
                  >
                    <Trash2 size={16} />
                  </MediaButton>
                </li>
              ))}
              <li className='ie-layer base' {...s('LayerPanel')}>
                <div className='ie-layer-thumb ie-checker' {...s('LayerPanel')}>
                  {(base?.params?.url || material?.url) && (
                    <img
                      src={base?.params?.url || material?.url}
                      alt=''
                      {...s('LayerPanel')}
                    />
                  )}
                </div>
                <div className='ie-layer-info' {...s('LayerPanel')}>
                  <div className='name' {...s('LayerPanel')}>
                    {t('original')}
                  </div>
                </div>
              </li>
            </ul>
          </section>
          <section className='ie-panel' {...s('ResultPanel')}>
            <header className='ie-panel-head' {...s('ResultPanel')}>
              <Image size={16} />
              <h3 {...s('ResultPanel')}>{t('results')}</h3>
            </header>
            {outputs.length ? (
              <>
                <div
                  className={`ie-grid ${outputs.length === 1 ? 'single' : ''}`}
                  {...s('ResultPanel')}
                >
                  {outputs.map((output, index) => (
                    <MediaButton
                      className={`ie-cand ie-checker done ${selected?.id === output.id ? 'on' : ''}`}
                      {...s('ResultPanel')}
                      key={output.id}
                      aria-label={`${t('pick')} ${index + 1}`}
                      aria-pressed={selected?.id === output.id}
                      onClick={() => setPreview(output.id)}
                    >
                      <img src={output.url} alt='' {...s('ResultPanel')} />
                    </MediaButton>
                  ))}
                </div>
                <div className='ie-actions' {...s('ResultPanel')}>
                  <MediaButton
                    className='ie-btn primary grow'
                    {...s('ResultPanel')}
                    disabled={props.readOnly || !selected}
                    onClick={apply}
                  >
                    {t('apply')}
                  </MediaButton>
                  <MediaButton
                    className='ie-btn'
                    {...s('ResultPanel')}
                    onClick={() => setPreview('')}
                  >
                    {t('original')}
                  </MediaButton>
                </div>
                {selected && (
                  <a
                    className='ie-btn'
                    href={selected.url}
                    download='local-image.png'
                  >
                    {t('download')}
                  </a>
                )}
              </>
            ) : (
              <div className='ie-empty' {...s('ResultPanel')}>
                {t('resultsEmpty')}
              </div>
            )}
          </section>
        </aside>
      </div>
      <footer className='ie-status' {...s('StatusBar')}>
        <span {...s('StatusBar')}>
          {t('canvas')} {size.width}×{size.height}
        </span>
        <span {...s('StatusBar')}>{t('native')}</span>
        <MediaNumber
          label={t('feather')}
          value={Number(f.feather)}
          min={0}
          max={64}
          disabled={props.readOnly}
          onChange={(value) => props.field('feather', value)}
          scope={s('StatusBar')}
        />
      </footer>
      <Dialog open={help} onOpenChange={setHelp} title={t('help')}>
        <p>{t('selectionHelp')}</p>
        <p>{t('imageLocal')}</p>
        <p>{t('layerHelp')}</p>
        <p>{t('remoteUnknown')}</p>
      </Dialog>
    </section>
  )
}
