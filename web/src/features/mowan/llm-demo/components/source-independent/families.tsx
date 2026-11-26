import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { MODELS } from '../../data/catalog'
import {
  parseLrc,
  roundTime,
  maskPoints,
  type IndependentRegion,
  type IndependentMediaKind,
} from '../../data/source-independent-state'
import type { MessageKey } from '../../i18n/messages'
import { independentKey } from '../../i18n/source-independent-messages'
import { newId } from '../../lib/format'
import { useT } from '../common'
import { independentScope as scope } from './source-scope'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'
import { StageWorkspace } from './stage-workspace'

export function Choices(props: {
  label: MessageKey
  value: string
  values: readonly string[]
  onChange: (value: string) => void
  prefix?: string
  sourceProps?: Record<string, string>
  className?: string
}) {
  const { t } = useT()
  return (
    <fieldset
      className={`independent-choices ${props.className ?? ''}`}
      {...props.sourceProps}
    >
      <legend>{t(props.label)}</legend>
      {props.values.map((value) => (
        <Button
          key={value}
          variant='outline'
          aria-pressed={props.value === value}
          onClick={() => props.onChange(value)}
          {...props.sourceProps}
        >
          {props.prefix ? t(independentKey(`${props.prefix}${value}`)) : value}
        </Button>
      ))}
    </fieldset>
  )
}
export function FormText(props: {
  label: MessageKey
  value: string
  onChange: (value: string) => void
  max?: number
  multiline?: boolean
  sourceProps?: Record<string, string>
  className?: string
}) {
  const { t } = useT()
  return (
    <label
      className={`independent-field ${props.className ?? ''}`}
      {...props.sourceProps}
    >
      <span {...props.sourceProps}>{t(props.label)}</span>
      {props.multiline ? (
        <Textarea
          value={props.value}
          maxLength={props.max}
          onChange={(e) => props.onChange(e.target.value)}
          {...props.sourceProps}
        />
      ) : (
        <Input
          value={props.value}
          maxLength={props.max}
          onChange={(e) => props.onChange(e.target.value)}
          {...props.sourceProps}
        />
      )}
    </label>
  )
}
export function FormNumber(props: {
  label: MessageKey
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  step?: number
}) {
  const { t } = useT()
  return (
    <label className='independent-field'>
      <span>{t(props.label)}</span>
      <Input
        type='number'
        value={props.value}
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        onChange={(e) => {
          if (Number.isFinite(e.target.valueAsNumber)) {
            props.onChange(e.target.valueAsNumber)
          }
        }}
      />
    </label>
  )
}
function Toggle(props: {
  label: MessageKey
  checked: boolean
  onChange: (value: boolean) => void
}) {
  const { t } = useT()
  return (
    <Button
      variant='outline'
      role='checkbox'
      aria-checked={props.checked}
      onClick={() => props.onChange(!props.checked)}
    >
      {props.checked ? '☑ ' : '☐ '}
      {t(props.label)}
    </Button>
  )
}
export function MultiModel(props: IndependentFamilyProps) {
  const { t } = useT()
  const models = MODELS.filter((m) => m.category === 'chat').slice(0, 8)
  const s = scope(props.id, 'MoXingXuanZe')
  return (
    <div
      className='multi-model-container independent-multimodel'
      {...scope(props.id, 'Chat_Duo')}
    >
      <section className='new-chat-container' {...scope(props.id, 'XinDuiHua')}>
        <h2>{t('ind.multiTitle')}</h2>
        <svg aria-hidden='true' width='72' height='48' viewBox='0 0 24 24'>
          <circle cx='6' cy='6' r='3' fill='#FFD700' />
          <circle cx='18' cy='6' r='3' fill='#00D9FF' />
          <circle cx='6' cy='18' r='3' fill='#FF6B9D' />
          <circle cx='18' cy='18' r='3' fill='#A855F7' />
        </svg>
        <p>{t('ind.modelsLimit')}</p>
      </section>
      <fieldset className='model-select-content' {...s}>
        <legend>{t('ind.answerModels')}</legend>
        <div className='model-list' {...s}>
          {models.map((model) => {
            const selected = props.state.models.includes(model.id)
            return (
              <Button
                key={model.id}
                className='model-item'
                {...s}
                variant='outline'
                aria-pressed={selected}
                disabled={!selected && props.state.models.length >= 5}
                onClick={() =>
                  props.patch({
                    models: selected
                      ? props.state.models.filter((id) => id !== model.id)
                      : [...props.state.models, model.id],
                  })
                }
              >
                {model.name}
              </Button>
            )
          })}
        </div>
      </fieldset>
      <Toggle
        label='ind.summary'
        checked={!!props.state.form.summary}
        onChange={(value) => props.field('summary', value)}
      />
      {!!props.state.form.summary && (
        <div className='independent-choices'>
          {models.map((model) => (
            <Button
              key={model.id}
              variant='outline'
              aria-pressed={props.state.form.summaryModel === model.id}
              onClick={() => props.field('summaryModel', model.id)}
            >
              {model.name}
            </Button>
          ))}
        </div>
      )}
      <FormText
        label='ind.question'
        value={String(props.state.form.prompt)}
        multiline
        onChange={(value) => props.field('prompt', value)}
      />
      <div className='independent-answer-columns'>
        {props.state.models.map((id) => (
          <article
            className='model-answer-card'
            key={id}
            {...scope(props.id, 'DuiHuaItem')}
          >
            <h3>{models.find((m) => m.id === id)?.name ?? id}</h3>
            <p>
              {props.state.outputs.find((o) => o.modelId === id)?.text ??
                t('ind.waiting')}
            </p>
          </article>
        ))}
      </div>
      {!!props.state.form.summary && (
        <section
          className='summary-container'
          {...scope(props.id, 'ZongJieQu')}
        >
          <h3>{t('ind.summary')}</h3>
          <p>
            {props.state.outputs.find((o) => o.id === 'summary')?.text ??
              t('ind.waiting')}
          </p>
        </section>
      )}
    </div>
  )
}
export function CanvasWorkspace(props: IndependentFamilyProps) {
  const { t } = useT()
  const stage = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [directory, setDirectory] = useState(true)
  const s = scope(
    props.id,
    props.id === 'wuxianhuabu1' ? 'HuaBu' : 'wuxianhuabu'
  )
  const addNode = (kind: IndependentMediaKind) =>
    props.patch({
      nodes: [
        ...props.state.nodes,
        {
          id: newId('node'),
          kind,
          text: '',
          x: 40 + (props.state.nodes.length % 3) * 240,
          y: 40 + Math.floor(props.state.nodes.length / 3) * 150,
        },
      ],
    })
  const activate = (id: string) => {
    const from = String(props.state.form.linkFrom)
    if (
      from &&
      from !== id &&
      !props.state.edges.some((edge) => edge.from === from && edge.to === id)
    ) {
      props.patch({
        edges: [...props.state.edges, { from, to: id }],
        form: { ...props.state.form, linkFrom: '', selectedNode: id },
      })
    } else props.field('selectedNode', id)
  }
  return (
    <section className='wuxianhuabu-container independent-canvas' {...s}>
      <div className='independent-toolbar'>
        <Button variant='outline' onClick={() => setDirectory(!directory)}>
          {t('ind.directory')}
        </Button>
        <FormText
          label='ind.canvasName'
          max={100}
          value={String(props.state.form.title)}
          onChange={(value) => props.field('title', value)}
        />
        <FormNumber
          label='ind.zoom'
          min={25}
          max={200}
          step={5}
          value={Number(props.state.form.zoom)}
          onChange={(value) =>
            props.field('zoom', Math.min(200, Math.max(25, value || 100)))
          }
        />
      </div>
      {directory && (
        <aside
          className='renwu-guanli independent-directory'
          {...scope(props.id, 'RenWuGuanLi')}
        >
          <FormText label='ind.search' value={query} onChange={setQuery} />
          <Button
            onClick={() => {
              props.patch({ nodes: [], edges: [] })
              setDirectory(false)
            }}
          >
            {t('ind.blankCanvas')}
          </Button>
          {(['text', 'image', 'video', 'audio'] as const)
            .filter(
              (kind) =>
                !query ||
                t(independentKey(`ind.kind.${kind}`))
                  .toLowerCase()
                  .includes(query.toLowerCase())
            )
            .map((kind) => (
              <Button
                variant='outline'
                key={kind}
                onClick={() => {
                  addNode(kind)
                  setDirectory(false)
                }}
              >
                {t(independentKey(`ind.kind.${kind}`))} · {t('ind.template')}
              </Button>
            ))}
        </aside>
      )}
      <nav className='independent-toolbar' aria-label={t('ind.nodes')}>
        {(['text', 'image', 'video', 'audio'] as const).map((kind) => (
          <Button variant='outline' key={kind} onClick={() => addNode(kind)}>
            {t('ind.add')} {t(`ind.kind.${kind}`)}
          </Button>
        ))}
        <Button
          variant='outline'
          disabled={!props.state.form.selectedNode}
          onClick={() =>
            props.field('linkFrom', String(props.state.form.selectedNode))
          }
        >
          {t('ind.connect')}
        </Button>
        <Button variant='outline' onClick={() => props.patch({ edges: [] })}>
          {t('ind.clearLinks')}
        </Button>
      </nav>
      <p>
        {t(
          props.state.form.linkFrom
            ? 'ind.pickLinkTarget'
            : 'ind.canvasKeyboard'
        )}
      </p>
      <div className='independent-canvas-viewport'>
        <div
          ref={stage}
          className='independent-node-stage'
          {...s}
          style={{ transform: `scale(${Number(props.state.form.zoom) / 100})` }}
          onPointerMove={(event) => {
            if (!drag || !stage.current) return
            const bounds = stage.current.getBoundingClientRect()
            const zoom = Number(props.state.form.zoom) / 100
            props.patch({
              nodes: props.state.nodes.map((node) =>
                node.id === drag
                  ? {
                      ...node,
                      x: Math.max(
                        0,
                        Math.min(780, (event.clientX - bounds.left) / zoom - 90)
                      ),
                      y: Math.max(
                        0,
                        Math.min(650, (event.clientY - bounds.top) / zoom - 20)
                      ),
                    }
                  : node
              ),
            })
          }}
          onPointerUp={() => setDrag(null)}
          onPointerCancel={() => setDrag(null)}
        >
          <svg
            className='independent-edges'
            viewBox='0 0 1000 800'
            aria-hidden='true'
          >
            {props.state.edges.map((edge) => {
              const a = props.state.nodes.find((n) => n.id === edge.from)
              const b = props.state.nodes.find((n) => n.id === edge.to)
              return a && b ? (
                <path
                  key={`${edge.from}-${edge.to}`}
                  d={`M${a.x + 180},${a.y + 45} C${a.x + 250},${a.y + 45} ${b.x - 60},${b.y + 45} ${b.x},${b.y + 45}`}
                  stroke='#43cbd3'
                  fill='none'
                  strokeWidth='2'
                />
              ) : null
            })}
          </svg>
          {props.state.nodes.map((node) => (
            <article
              className='independent-node'
              data-selected={node.id === props.state.form.selectedNode}
              key={node.id}
              style={{ left: node.x, top: node.y }}
              {...scope(
                props.id,
                node.kind === 'text'
                  ? 'JieDian_WenBenShuRu'
                  : 'JieDian_TuPianShangChuan'
              )}
            >
              <Button
                className='independent-node-handle'
                variant='ghost'
                onClick={() => activate(node.id)}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId)
                  setDrag(node.id)
                }}
                onKeyDown={(event) => {
                  const delta: Record<string, [number, number]> = {
                    ArrowLeft: [-10, 0],
                    ArrowRight: [10, 0],
                    ArrowUp: [0, -10],
                    ArrowDown: [0, 10],
                  }
                  const movement = delta[event.key]
                  if (movement) {
                    event.preventDefault()
                    props.patch({
                      nodes: props.state.nodes.map((n) =>
                        n.id === node.id
                          ? {
                              ...n,
                              x: Math.min(780, Math.max(0, n.x + movement[0])),
                              y: Math.min(650, Math.max(0, n.y + movement[1])),
                            }
                          : n
                      ),
                    })
                  }
                  if (event.key === 'Escape') props.field('linkFrom', '')
                }}
              >
                {t(`ind.kind.${node.kind}`)}
              </Button>
              <Textarea
                aria-label={t('ind.nodeContent')}
                value={node.text}
                onChange={(e) =>
                  props.patch({
                    nodes: props.state.nodes.map((n) =>
                      n.id === node.id ? { ...n, text: e.target.value } : n
                    ),
                  })
                }
              />
              <Button
                variant='ghost'
                onClick={() =>
                  props.patch({
                    nodes: props.state.nodes.filter((n) => n.id !== node.id),
                    edges: props.state.edges.filter(
                      (e) => e.from !== node.id && e.to !== node.id
                    ),
                  })
                }
              >
                {t('ind.delete')}
              </Button>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
export function MediaEditor(props: IndependentFamilyProps) {
  const { t } = useT()
  const video = props.id === 'videoerase'
  const active = useRef<{ x: number; y: number } | null>(null)
  const points = useRef<Array<{ x: number; y: number }>>([])
  const [drawing, setDrawing] = useState<IndependentRegion | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const f = props.state.form
  const mask = maskPoints(f.maskPath)
  const sourceMaterial = props.materials[0]
  const selected = props.state.regions[Number(f.regionIndex)]
  const updateRegion = (value: Partial<IndependentRegion>) =>
    props.patch({
      regions: props.state.regions.map((r, i) =>
        i === Number(f.regionIndex) ? { ...r, ...value } : r
      ),
    })
  const point = (x: number, y: number) => {
    const rect = stage.current?.getBoundingClientRect()
    return {
      x: Math.min(1, Math.max(0, rect ? (x - rect.left) / rect.width : 0)),
      y: Math.min(1, Math.max(0, rect ? (y - rect.top) / rect.height : 0)),
    }
  }
  const ss = scope(props.id, video ? 'AreaStage' : 'EditorView')
  return (
    <div
      className={`${video ? 've-editor' : 'ie-editor'} independent-editor`}
      {...scope(props.id, 'EditorView')}
    >
      <div
        className='independent-toolbar'
        {...scope(props.id, video ? 'SidePanel' : 'ToolBar')}
      >
        {video ? (
          <Choices
            label='ind.mode'
            value={String(f.mode)}
            values={['watermark', 'subtitle']}
            prefix='ind.mode.'
            onChange={(value) => props.field('mode', value)}
          />
        ) : (
          <>
            <Choices
              label='ind.operation'
              value={String(f.operation)}
              values={['edit', 'remove', 'expand', 'text', 'cutout', 'upscale']}
              prefix='ind.operation.'
              onChange={(value) => props.field('operation', value)}
              sourceProps={scope(props.id, 'FunctionBar')}
            />
            <Choices
              label='ind.selection'
              value={String(f.selection)}
              values={['rect', 'lasso', 'brush', 'subject']}
              prefix='ind.selection.'
              onChange={(value) => {
                props.field('selection', value)
                if (value === 'subject') {
                  props.patch({
                    regions: [
                      {
                        id: newId('subject'),
                        x: 0.2,
                        y: 0.1,
                        width: 0.6,
                        height: 0.8,
                        start: 0,
                        end: 0,
                      },
                    ],
                  })
                }
              }}
              sourceProps={scope(props.id, 'ToolBar')}
              className='ie-tools'
            />
          </>
        )}
      </div>
      <div className='independent-editor-grid'>
        <div className='independent-stage-column'>
          <div
            ref={stage}
            className={`${video ? 've-stage' : 'ie-stage'} independent-media-stage`}
            {...ss}
            tabIndex={0}
            role='application'
            aria-label={t('ind.selectionStage')}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                props.patch({ regions: [], form: { ...f, maskPath: '' } })
              }
            }}
          >
            {sourceMaterial &&
              (video ? (
                <video
                  controls
                  src={sourceMaterial.url}
                  preload='metadata'
                  className='ve-video'
                  {...ss}
                />
              ) : (
                <img
                  src={sourceMaterial.url}
                  alt={t('ind.original')}
                  {...ss}
                  style={{ visibility: f.showOriginal ? 'visible' : 'hidden' }}
                />
              ))}
            {!sourceMaterial && (
              <p>{t(video ? 'ind.videoRequired' : 'ind.imageRequired')}</p>
            )}
            {sourceMaterial && (
              <div
                className='independent-selection-overlay'
                style={{
                  pointerEvents:
                    video && f.drawEnabled === false ? 'none' : 'auto',
                }}
                {...ss}
                onPointerDown={(event) => {
                  const p = point(event.clientX, event.clientY)
                  active.current = p
                  points.current = [p]
                  event.currentTarget.setPointerCapture(event.pointerId)
                }}
                onPointerMove={(event) => {
                  if (!active.current) return
                  const end = point(event.clientX, event.clientY)
                  if (points.current.length < 5000) points.current.push(end)
                  setDrawing({
                    x: Math.min(active.current.x, end.x),
                    y: Math.min(active.current.y, end.y),
                    width: Math.abs(end.x - active.current.x),
                    height: Math.abs(end.y - active.current.y),
                    start: 0,
                    end: 0,
                  })
                }}
                onPointerUp={(event) => {
                  if (!active.current) return
                  const p = point(event.clientX, event.clientY)
                  const start = active.current
                  active.current = null
                  const freehand =
                    !video && ['brush', 'lasso'].includes(String(f.selection))
                  if (points.current.length < 5000) points.current.push(p)
                  const path = freehand ? points.current : [start, p]
                  const xs = path.map((point) => point.x),
                    ys = path.map((point) => point.y)
                  const left = Math.min(...xs),
                    top = Math.min(...ys),
                    right = Math.max(...xs),
                    bottom = Math.max(...ys)
                  const region = {
                    id: newId('region'),
                    x: left,
                    y: top,
                    width: Math.max(0.006, right - left),
                    height: Math.max(0.006, bottom - top),
                    start: 0,
                    end: 0,
                  }
                  if (region.width > 0.005 && region.height > 0.005) {
                    props.patch({
                      regions: video
                        ? [...props.state.regions, region].slice(0, 10)
                        : [region],
                      form: {
                        ...props.state.form,
                        regionIndex: video
                          ? Math.min(props.state.regions.length, 9)
                          : 0,
                        maskPath: JSON.stringify(freehand ? path : []),
                      },
                    })
                  }
                  setDrawing(null)
                }}
                onPointerCancel={() => {
                  active.current = null
                  setDrawing(null)
                }}
              >
                {[...props.state.regions, ...(drawing ? [drawing] : [])].map(
                  (region, index) => (
                    <div
                      key={
                        region.id ??
                        `${region.x}:${region.y}:${region.width}:${region.height}`
                      }
                      className='ve-area independent-selection'
                      {...ss}
                      style={{
                        left: `${region.x * 100}%`,
                        top: `${region.y * 100}%`,
                        width: `${region.width * 100}%`,
                        height: `${region.height * 100}%`,
                      }}
                    >
                      <span>{index + 1}</span>
                    </div>
                  )
                )}
                {!video && mask.length > 1 && (
                  <svg
                    className='independent-mask-path'
                    viewBox='0 0 1000 1000'
                    preserveAspectRatio='none'
                    aria-hidden='true'
                  >
                    <path
                      d={
                        mask
                          .map(
                            (p, i) =>
                              `${i ? 'L' : 'M'}${p.x * 1000},${p.y * 1000}`
                          )
                          .join(' ') + (f.selection === 'lasso' ? ' Z' : '')
                      }
                      fill={f.selection === 'lasso' ? '#17c6d233' : 'none'}
                      stroke='#68e6ec'
                      strokeWidth={
                        f.selection === 'brush' ? Number(f.brushSize) : 3
                      }
                    />
                  </svg>
                )}
              </div>
            )}
          </div>
          <p>{t('ind.selectionHelp')}</p>
          <div className='independent-toolbar'>
            <Button
              variant='outline'
              disabled={
                !sourceMaterial || (video && props.state.regions.length >= 10)
              }
              onClick={() =>
                props.patch({
                  regions: [
                    ...(video ? props.state.regions : []),
                    {
                      id: newId('region'),
                      x: 0.1,
                      y: 0.1,
                      width: 0.3,
                      height: 0.3,
                      start: 0,
                      end: 0,
                    },
                  ],
                  form: {
                    ...f,
                    regionIndex: video ? props.state.regions.length : 0,
                  },
                })
              }
            >
              {t('ind.addRegion')}
            </Button>
            <Button
              variant='outline'
              onClick={() =>
                props.patch({ regions: [], form: { ...f, maskPath: '' } })
              }
            >
              {t('ind.clearSelection')}
            </Button>
          </div>
        </div>
        <aside
          className='independent-layer-panel'
          {...scope(props.id, video ? 'SidePanel' : 'LayerPanel')}
        >
          <h3>{t(video ? 'ind.regions' : 'ind.layers')}</h3>
          {!video && (
            <Toggle
              label='ind.original'
              checked={!!f.showOriginal}
              onChange={(value) => props.field('showOriginal', value)}
            />
          )}
          {props.state.regions.map((_region, index) => (
            <Button
              variant='outline'
              key={
                _region.id ??
                `${_region.x}:${_region.y}:${_region.width}:${_region.height}`
              }
              aria-pressed={index === Number(f.regionIndex)}
              onClick={() => props.field('regionIndex', index)}
            >
              {t('ind.region')} {index + 1}
            </Button>
          ))}
          {selected && (
            <>
              <div className='independent-region-fields'>
                {(['x', 'y', 'width', 'height'] as const).map((key) => (
                  <FormNumber
                    key={key}
                    label={`ind.${key}`}
                    value={Math.round(selected[key] * 1000) / 10}
                    min={0}
                    max={100}
                    step={0.1}
                    onChange={(value) => updateRegion({ [key]: value / 100 })}
                  />
                ))}
              </div>
              {video && (
                <div className='ve-timeline' {...scope(props.id, 'Timeline')}>
                  <p>{t('ind.wholeVideo')}</p>
                  <FormNumber
                    label='ind.start'
                    min={0}
                    max={Number(f.duration)}
                    step={0.1}
                    value={selected.start}
                    onChange={(value) =>
                      updateRegion({ start: roundTime(value) })
                    }
                  />
                  <FormNumber
                    label='ind.end'
                    min={0}
                    max={Number(f.duration)}
                    step={0.1}
                    value={selected.end}
                    onChange={(value) =>
                      updateRegion({ end: roundTime(value) })
                    }
                  />
                </div>
              )}
              <Button
                variant='outline'
                onClick={() =>
                  props.patch({
                    regions: props.state.regions.filter(
                      (_r, i) => i !== Number(f.regionIndex)
                    ),
                    form: { ...f, regionIndex: 0 },
                  })
                }
              >
                {t('ind.remove')}
              </Button>
            </>
          )}
          {!video && (
            <>
              <FormNumber
                label='ind.count'
                value={Number(f.count)}
                min={1}
                max={4}
                onChange={(value) => props.field('count', value)}
              />
              <FormNumber
                label='ind.feather'
                value={Number(f.feather)}
                min={0}
                max={100}
                onChange={(value) => props.field('feather', value)}
              />
              {f.selection === 'brush' && (
                <FormNumber
                  label='ind.brushSize'
                  value={Number(f.brushSize)}
                  min={4}
                  max={400}
                  step={2}
                  onChange={(value) => props.field('brushSize', value)}
                />
              )}
              {f.operation === 'upscale' && (
                <Choices
                  label='ind.upscale'
                  value={String(f.upscale)}
                  values={['2', '4']}
                  onChange={(value) => props.field('upscale', Number(value))}
                />
              )}
              {f.operation === 'expand' && (
                <FormNumber
                  label='ind.expandPixels'
                  value={Number(f.expand)}
                  min={0}
                  max={1024}
                  onChange={(value) => props.field('expand', value)}
                />
              )}
            </>
          )}
          {!video && f.selection === 'subject' && (
            <p>{t('ind.subjectLocal')}</p>
          )}
        </aside>
      </div>
      {video ? (
        <Toggle
          label='ind.copyright'
          checked={!!f.consent}
          onChange={(value) => props.field('consent', value)}
        />
      ) : (
        <FormText
          label='ind.instruction'
          value={String(f.prompt)}
          multiline
          onChange={(value) => props.field('prompt', value)}
          sourceProps={scope(props.id, 'PromptBubble')}
        />
      )}
      {video && (
        <Toggle
          label='ind.drawMode'
          checked={f.drawEnabled !== false}
          onChange={(value) => props.field('drawEnabled', value)}
        />
      )}
      <p>{t(video ? 'ind.videoLimits' : 'ind.imageLimits')}</p>
      {video &&
        sourceMaterial &&
        props.state.outputs.some(
          (output) => output.kind === 'video' && output.url
        ) && (
          <section
            className='independent-form-grid independent-comparison'
            aria-label={t('ind.results')}
          >
            <article>
              <h3>{t('ind.original')}</h3>
              <video controls src={sourceMaterial.url} preload='metadata' />
            </article>
            <article>
              <h3>{t('ind.results')}</h3>
              {props.state.outputs
                .filter((output) => output.kind === 'video' && output.url)
                .map((output) => (
                  <video
                    key={output.id}
                    controls
                    src={output.url}
                    preload='metadata'
                  />
                ))}
            </article>
          </section>
        )}
    </div>
  )
}
export function ProductionWorkspace(props: IndependentFamilyProps) {
  const { t } = useT()
  const f = props.state.form
  const mv = props.id === 'yinyuemv'
  const remix = props.id === 'baokuanfuke'
  const avatar = props.id === 'shuziren'
  const shop = props.id === 'shangpintugongfang'
  const drama = props.id.startsWith('manju')
  const s2 = props.id === 'dianshangshipins2'
  const multiFrame = props.id === 'zhineng-duozhen'
  const old = [
    'dianshang',
    'dianshangshipin',
    'tongyongyijianshengtu',
  ].includes(props.id)
  const s = scope(props.id, old ? 'ShuRuQu' : 'QiShiYe')
  const tabs: string[] = []
  if (mv) tabs.push('lyrics', 'visualBible', 'storyboard', 'timeline')
  if (remix) tabs.push('reference', 'replacement', 'voice', 'video')
  if (avatar) tabs.push('avatars', 'script', 'segments', 'video')
  if (shop) tabs.push('workspace', 'batch', 'compliance')
  if (drama) {
    tabs.push(
      'projects',
      'chapters',
      'script',
      'assets',
      'storyboard',
      'production'
    )
  }
  if (s2) tabs.push('questions', 'references', 'storyboard')
  if (multiFrame) tabs.push('direction', 'outline', 'firstLast', 'video')
  const selectedTab = tabs.includes(props.state.tab) ? props.state.tab : tabs[0]
  let max = mv ? 3000 : 5000
  if (avatar) max = f.scriptMode === 'manual' ? 6000 : 2000
  const limit = max
  return (
    <section
      className={`independent-production ${old ? 'shuruqu-container' : ''} ${s2 ? 'sps2-qishiye' : ''}`}
      {...s}
    >
      {tabs.length > 0 && (
        <>
          <nav className='independent-tabs' aria-label={t('ind.views')}>
            {tabs.map((tab) => (
              <Button
                variant='outline'
                key={tab}
                aria-pressed={selectedTab === tab}
                onClick={() => props.patch({ tab })}
              >
                {t(independentKey(`ind.tab.${tab}`))}
              </Button>
            ))}
          </nav>
          <section
            className='independent-tabs-view'
            aria-label={t(independentKey(`ind.tab.${selectedTab}`))}
          >
            <FormText
              label={independentKey(`ind.tab.${selectedTab}`)}
              multiline
              value={String(f[`view.${selectedTab}`] ?? '')}
              onChange={(value) => props.field(`view.${selectedTab}`, value)}
            />
            {[
              'characters',
              'assets',
              'references',
              'reference',
              'images',
              'firstLast',
            ].includes(selectedTab) &&
              props.materials.map((material) =>
                material.kind === 'image' ? (
                  <img
                    key={material.id}
                    src={material.url}
                    alt={material.name}
                  />
                ) : (
                  <span key={material.id}>{material.name}</span>
                )
              )}
            {selectedTab === 'video' &&
              props.state.outputs
                .filter((output) => output.kind === 'video' && output.url)
                .map((output) => (
                  <video
                    key={output.id}
                    src={output.url}
                    controls
                    preload='metadata'
                  />
                ))}
            {selectedTab === 'voice' &&
              props.state.outputs
                .filter((output) => output.kind === 'audio' && output.url)
                .map((output) => (
                  <audio
                    key={output.id}
                    src={output.url}
                    controls
                    preload='metadata'
                  />
                ))}
            {multiFrame && selectedTab === 'firstLast' && (
              <div className='independent-form-grid'>
                {(['firstFrame', 'lastFrame'] as const).map((key) => {
                  const assigned = props.materials.find(
                    (material) =>
                      material.kind === 'image' &&
                      (material.assetId ?? material.id) === f[key]
                  )
                  return (
                    <label key={key} className='independent-field'>
                      <span>{t(independentKey(`ind.${key}`))}</span>
                      <select
                        value={String(f[key] ?? '')}
                        onChange={(event) =>
                          props.field(key, event.target.value)
                        }
                      >
                        <option value=''>{t('ind.selectMaterial')}</option>
                        {props.materials
                          .filter((material) => material.kind === 'image')
                          .map((material) => (
                            <option
                              key={material.id}
                              value={material.assetId ?? material.id}
                            >
                              {material.name}
                            </option>
                          ))}
                      </select>
                      {assigned && (
                        <img src={assigned.url} alt={assigned.name} />
                      )}
                    </label>
                  )
                })}
              </div>
            )}
            {avatar && selectedTab === 'avatars' && (
              <div className='independent-thumbnails'>
                {props.materials
                  .filter((material) => material.kind === 'image')
                  .map((material) => (
                    <figure key={material.id}>
                      <img src={material.url} alt={material.name} />
                      <figcaption>{material.name}</figcaption>
                      <Button
                        aria-pressed={
                          f.avatarAssetId === (material.assetId ?? material.id)
                        }
                        onClick={() =>
                          props.field(
                            'avatarAssetId',
                            material.assetId ?? material.id
                          )
                        }
                      >
                        {t('ind.selectMaterial')}
                      </Button>
                    </figure>
                  ))}
              </div>
            )}
          </section>
        </>
      )}
      {(old || drama) && <StageWorkspace {...props} />}
      {drama && (
        <div
          className='independent-form-grid'
          {...scope(props.id, 'TanChuang_XiangMu')}
        >
          <FormText
            label='ind.project'
            value={String(f.project)}
            onChange={(value) => props.field('project', value)}
          />
          <FormNumber
            label='ind.chapter'
            min={1}
            max={9999}
            value={Number(f.chapter)}
            onChange={(value) => props.field('chapter', value)}
          />
          <FormText
            label='ind.chapterTitle'
            value={String(f.title)}
            onChange={(value) => props.field('title', value)}
          />
        </div>
      )}
      {shop && (
        <Choices
          label='ind.shopTool'
          value={String(f.tool)}
          values={['scene', 'whitebg', 'model', 'resize', 'enhance']}
          prefix='ind.tool.'
          onChange={(value) => props.field('tool', value)}
          sourceProps={scope(props.id, 'GongJuLie')}
          className='sptg-gjl'
        />
      )}
      {shop && f.tool === 'resize' && (
        <div className='independent-form-grid'>
          <FormNumber
            label='ind.outputWidth'
            value={Number(f.outputWidth ?? 1024)}
            min={1}
            max={8192}
            onChange={(value) => props.field('outputWidth', value)}
          />
          <FormNumber
            label='ind.outputHeight'
            value={Number(f.outputHeight ?? 1024)}
            min={1}
            max={8192}
            onChange={(value) => props.field('outputHeight', value)}
          />
        </div>
      )}
      {avatar && (
        <>
          <Choices
            label='ind.avatar'
            value={String(f.avatar)}
            values={['virtual', 'portrait']}
            prefix='ind.avatar.'
            onChange={(value) => props.field('avatar', value)}
          />
          <Choices
            label='ind.workType'
            value={String(f.type)}
            values={['speech', 'commerce', 'creative']}
            prefix='ind.workType.'
            onChange={(value) => props.field('type', value)}
          />
          <Choices
            label='ind.scriptMode'
            value={String(f.scriptMode)}
            values={['ai', 'manual']}
            prefix='ind.scriptMode.'
            onChange={(value) => props.field('scriptMode', value)}
          />
          <FormNumber
            label='ind.speed'
            min={0.5}
            max={2}
            step={0.05}
            value={Number(f.speed)}
            onChange={(value) => props.field('speed', value)}
          />
          <FormText
            label='ind.voice'
            value={String(f.voice)}
            onChange={(value) => props.field('voice', value)}
            max={30}
          />
          <Toggle
            label='ind.declaration'
            checked={!!f.consent}
            onChange={(value) => props.field('consent', value)}
          />
        </>
      )}
      {remix && (
        <>
          <div
            className='independent-form-grid'
            {...scope(props.id, 'QuJianXuanZe')}
          >
            <FormNumber
              label='ind.start'
              value={Number(f.start)}
              min={0}
              max={Number(f.duration)}
              step={0.1}
              onChange={(value) => props.field('start', roundTime(value))}
            />
            <FormNumber
              label='ind.end'
              value={Number(f.end)}
              min={0}
              max={Number(f.duration)}
              step={0.1}
              onChange={(value) => props.field('end', roundTime(value))}
            />
          </div>
          <FormText
            label='ind.replacement'
            value={String(f.replacement)}
            max={1000}
            multiline
            onChange={(value) => props.field('replacement', value)}
            sourceProps={scope(props.id, 'TiHuanBianJi')}
          />
          <Choices
            label='ind.audioMode'
            value={String(f.audioMode)}
            values={['original', 'replace', 'mute', 'clone']}
            prefix='ind.audioMode.'
            onChange={(value) => props.field('audioMode', value)}
            sourceProps={scope(props.id, 'YinPinXuanZe')}
          />
          {f.audioMode === 'clone' && <p>{t('ind.cloneUnavailable')}</p>}
        </>
      )}
      <FormText
        label='ind.instruction'
        value={String(f.prompt)}
        multiline
        max={remix ? 1000 : limit}
        onChange={(value) => props.field('prompt', value)}
        sourceProps={s}
      />
      <div className='independent-form-grid'>
        <Choices
          label='ind.ratio'
          value={String(f.ratio)}
          values={s2 || drama ? ['16:9', '9:16'] : ['16:9', '9:16', '1:1']}
          onChange={(value) => props.field('ratio', value)}
        />
        {!shop && !avatar && (
          <FormNumber
            label='ind.duration'
            value={Number(f.duration)}
            min={multiFrame ? 10 : 1}
            max={multiFrame ? 180 : 600}
            onChange={(value) => props.field('duration', value)}
          />
        )}{' '}
        {avatar && (
          <Choices
            label='ind.duration'
            value={String(f.duration)}
            values={['15', '30', '60', '90', '120']}
            onChange={(value) => props.field('duration', Number(value))}
          />
        )}
      </div>
      {avatar && (
        <div className='independent-form-grid'>
          <FormText
            label='ind.avatarName'
            value={String(f.avatarName ?? '')}
            max={30}
            onChange={(value) => props.field('avatarName', value)}
          />
          <FormText
            label='ind.workTitle'
            value={String(f.title ?? '')}
            max={50}
            onChange={(value) => props.field('title', value)}
          />
        </div>
      )}
      {multiFrame && (
        <Choices
          label='ind.duration'
          value={String(f.duration)}
          values={['30', '60', '90', '120', '150', '180']}
          onChange={(value) => props.field('duration', Number(value))}
        />
      )}
      {(mv || drama || s2 || multiFrame) && (
        <Choices
          label='ind.style'
          value={String(f.style)}
          values={
            s2
              ? [
                  'none',
                  'clean',
                  'luxury',
                  'lifestyle',
                  'sale',
                  'tech',
                  'custom',
                ]
              : [
                  'none',
                  'cinematic',
                  'neon',
                  'japanese',
                  'chinese',
                  'film',
                  'animation',
                  'custom',
                ]
          }
          prefix='ind.style.'
          onChange={(value) => props.field('style', value)}
          sourceProps={s}
          className={s2 ? 'sps2-chip-qu' : ''}
        />
      )}
      {f.style === 'custom' && (
        <FormText
          label='ind.customStyle'
          value={String(f.styleCustom)}
          max={30}
          onChange={(value) => props.field('styleCustom', value)}
        />
      )}
      {s2 && (
        <>
          <Choices
            label='ind.focus'
            value={String(f.focus)}
            values={[
              'none',
              'features',
              'lifestyle',
              'unboxing',
              'detail',
              'comparison',
              'custom',
            ]}
            prefix='ind.focus.'
            onChange={(value) => props.field('focus', value)}
            sourceProps={s}
            className='sps2-chip-qu'
          />
          {f.focus === 'custom' && (
            <FormText
              label='ind.customFocus'
              value={String(f.focusCustom)}
              max={30}
              onChange={(value) => props.field('focusCustom', value)}
            />
          )}
        </>
      )}
      {mv && (
        <>
          <FormText
            label='ind.lyrics'
            value={String(f.lyrics)}
            max={6000}
            multiline
            onChange={(value) => props.field('lyrics', value)}
            sourceProps={scope(props.id, 'XinJianTanChuang')}
          />
          <p>{t('ind.lrcHelp')}</p>
          <Choices
            label='ind.rhythm'
            value={String(f.rhythm)}
            values={['slow', 'medium', 'fast']}
            prefix='ind.rhythm.'
            onChange={(value) => props.field('rhythm', value)}
          />
          <ol
            className='independent-timeline'
            {...scope(props.id, 'ShiJianZhou')}
          >
            {parseLrc(String(f.lyrics)).map((line) => (
              <li key={`${line.time}:${line.text}`}>
                <time>{line.time}s</time>
                <span>{line.text}</span>
                <img
                  src={props.materials.find((m) => m.kind === 'image')?.url}
                  alt=''
                  hidden={!props.materials.some((m) => m.kind === 'image')}
                />
              </li>
            ))}
          </ol>
          <p>{t('ind.audioLimits')}</p>
        </>
      )}
      {shop && (
        <>
          <FormNumber
            label='ind.count'
            min={1}
            max={4}
            value={Number(f.count)}
            onChange={(value) => props.field('count', value)}
          />
          {props.state.tab === 'batch' && <p>{t('ind.batchExplanation')}</p>}
          {props.state.tab === 'compliance' && (
            <section className='sptg-hegui' {...scope(props.id, 'HeGuiShiTu')}>
              <h3>{t('ind.localCompliance')}</h3>
              <p>{t('ind.complianceBoundary')}</p>
              <dl>
                <dt>{t('ind.materials')}</dt>
                <dd>{props.materials.length}</dd>
                <dt>{t('ind.mimeCheck')}</dt>
                <dd>
                  {props.materials.every((m) => m.mime.startsWith('image/'))
                    ? t('ind.valid')
                    : t('ind.invalid')}
                </dd>
              </dl>
            </section>
          )}
        </>
      )}
      {(drama || avatar || multiFrame || s2) && (
        <section className='independent-script-editor'>
          <h3>{t('ind.editablePlan')}</h3>
          <p>{t('ind.localNodes')}</p>
          <Button
            variant='outline'
            disabled={avatar && props.state.nodes.length >= 20}
            onClick={() =>
              props.patch({
                nodes: [
                  ...props.state.nodes,
                  {
                    id: newId('segment'),
                    kind: 'text',
                    text: String(f.prompt).slice(0, avatar ? 300 : 500),
                    x: 0,
                    y: 0,
                  },
                ],
              })
            }
          >
            {t('ind.addSegment')}
          </Button>
          {props.state.nodes.map((node, index) => (
            <div
              className='independent-segment'
              key={node.id}
              {...scope(props.id, avatar ? 'FenDuanKa' : 'JingTouBiaoGe')}
            >
              <span>{index + 1}</span>
              <Textarea
                aria-label={t('ind.segment')}
                maxLength={avatar ? 300 : undefined}
                value={node.text}
                onChange={(event) =>
                  props.patch({
                    nodes: props.state.nodes.map((n) =>
                      n.id === node.id ? { ...n, text: event.target.value } : n
                    ),
                  })
                }
              />
              <Button
                variant='ghost'
                onClick={() =>
                  props.patch({
                    nodes: props.state.nodes.filter((n) => n.id !== node.id),
                  })
                }
              >
                {t('ind.delete')}
              </Button>
            </div>
          ))}
        </section>
      )}
      {(old || multiFrame || drama) && (
        <Toggle
          label='ind.automatic'
          checked={!!f.automatic}
          onChange={(value) => props.field('automatic', value)}
        />
      )}
      {old && <p>{t('ind.legacyLimits')}</p>}
      <div className='independent-form-grid'>
        {(['chat', 'image', 'video'] as const).map((category) => (
          <fieldset key={category} className='independent-choices'>
            <legend>{t(independentKey(`ind.model.${category}`))}</legend>
            {MODELS.filter((model) => model.category === category)
              .slice(0, 4)
              .map((model) => (
                <Button
                  key={model.id}
                  variant='outline'
                  aria-pressed={
                    (f[`model.${category}`] ??
                      MODELS.find((m) => m.category === category)?.id) ===
                    model.id
                  }
                  onClick={() => props.field(`model.${category}`, model.id)}
                >
                  {model.name}
                </Button>
              ))}
          </fieldset>
        ))}
      </div>
    </section>
  )
}
