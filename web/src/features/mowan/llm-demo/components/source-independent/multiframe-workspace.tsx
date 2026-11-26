import {
  Clock3,
  HelpCircle,
  History,
  ImagePlus,
  Plus,
  Sparkles,
} from 'lucide-react'
import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { MODELS } from '../../data/catalog'
import type { IndependentNode } from '../../data/source-independent-state'
import { independentKey } from '../../i18n/source-independent-messages'
import { newId } from '../../lib/format'
import { useDemoStore } from '../../store'
import { useT } from '../common'
import { Dialog } from '../dialog'
import { MultiframeFrames } from './multiframe-frames'
import { MultiframeLanding } from './multiframe-landing'
import {
  MULTIFRAME_STAGES,
  multiframeBusy,
  multiframeNote,
  multiframeOwns,
  multiframeScope,
  multiframeShots,
  useMultiframeText,
  validMultiframeDuration,
  type MultiframeProps,
  type MultiframeStage,
} from './multiframe-model'
import { MultiframePlans } from './multiframe-plans'

import '../../source-multiframe-original.css'
import '../../source-multiframe-adapter.css'

const rootScope = multiframeScope('3d5a96c7'),
  progressScope = multiframeScope('76993fcb')
export function MultiframeWorkspace(props: MultiframeProps) {
  return <MultiframeSession key={props.ownerKey ?? props.id} {...props} />
}
function MultiframeSession(raw: MultiframeProps) {
  const live = useRef(raw)
  live.current = raw
  const props: MultiframeProps = {
    ...raw,
    patch: (change) => {
      if (!multiframeBusy(live.current)) live.current.patch(change)
    },
    field: (key, value) => {
      if (!multiframeBusy(live.current)) live.current.field(key, value)
    },
    onRequestGenerate: (kind) => {
      if (!multiframeBusy(live.current)) live.current.onRequestGenerate(kind)
    },
    onOpenUpload: raw.onOpenUpload
      ? () => {
          if (!multiframeBusy(live.current)) live.current.onOpenUpload?.()
        }
      : undefined,
    onOpenAssets: raw.onOpenAssets
      ? () => {
          if (multiframeOwns(live.current.ownerKey)) {
            live.current.onOpenAssets?.()
          }
        }
      : undefined,
    onOpenHistory: raw.onOpenHistory
      ? () => {
          if (multiframeOwns(live.current.ownerKey)) {
            live.current.onOpenHistory?.()
          }
        }
      : undefined,
    onStartTask: raw.onStartTask
      ? () => {
          if (multiframeOwns(live.current.ownerKey)) {
            live.current.onStartTask?.()
          }
        }
      : undefined,
  }
  const st = useMultiframeText(),
    { t, n } = useT(),
    assets = useDemoStore((s) => s.assets)
  const [view, setView] = useState<MultiframeStage>(
      props.state.nodes.some((n) => n.stage === 'multiframe-shot')
        ? 'framePrompt'
        : 'plan'
    ),
    [dialog, setDialog] = useState<'duration' | 'help' | 'models' | ''>(''),
    [duration, setDuration] = useState('60'),
    [batch, setBatch] = useState<string[]>([])
  const owned = useDemoStore(
    (s) =>
      raw.ownerKey === undefined ||
      raw.ownerKey ===
        JSON.stringify([s.activeAgentId, s.activeAgentRunId, s.epoch])
  )
  const busy = multiframeBusy(raw) || !owned,
    f = props.state.form,
    shots = multiframeShots(props.state.nodes)
  const references = props.materials.filter((m) => m.kind === 'image')
  const savedDuration = Number(f.duration)
  const currentDuration = savedDuration
    ? Math.min(180, Math.max(10, Math.round(savedDuration)))
    : 60
  const content = props.state.nodes.length > 0 || props.state.outputs.length > 0
  const note = multiframeNote(props.state.nodes, view)
  const setNode = (node: IndependentNode, change: Partial<IndependentNode>) =>
    props.patch({
      nodes: props.state.nodes.map((n) =>
        n.id === node.id ? { ...n, ...change } : n
      ),
    })
  const request = (kind: 'image' | 'video', node?: IndependentNode) => {
    if (multiframeBusy(live.current)) return
    props.patch({
      form: {
        ...props.state.form,
        duration: currentDuration,
        activeStage: node?.id ?? '',
        multiframeBatchIds: '[]',
      },
    })
    props.onRequestGenerate(kind)
  }
  const create = () => {
    if (
      busy ||
      (!references.length && !String(f.prompt ?? '').trim()) ||
      references.length > 9
    ) {
      return
    }
    request('video')
  }
  const addSegment = () => {
    if (busy) return
    props.patch({
      nodes: [
        ...props.state.nodes,
        {
          id: newId('multiframe-shot'),
          stage: 'multiframe-shot',
          kind: 'image',
          text: '',
          x: 0,
          y: 0,
          params: {
            visual: '',
            videoPrompt: '',
            firstFrame: '',
            lastFrame: '',
            duration: String(currentDuration),
            assetIds: '[]',
          },
        },
      ],
    })
    setView('framePrompt')
  }
  const removeReference = (id: string) => {
    if (!busy) {
      props.patch({
        materials: props.state.materials.filter((m) => m.id !== id),
      })
    }
  }
  const generateBatch = () => {
    if (
      multiframeBusy(live.current) ||
      !props.supportsBatchGeneration ||
      !batch.length
    ) {
      return
    }
    props.patch({
      form: {
        ...props.state.form,
        duration: currentDuration,
        activeStage: '',
        multiframeBatchIds: JSON.stringify(batch),
      },
    })
    props.onRequestGenerate(view === 'images' ? 'image' : 'video')
  }
  const dialogTitle = st(dialog || 'help')
  const latestVideos = props.state.outputs
    .filter((output) => output.kind === 'video')
    .flatMap((output) => {
      const asset = assets.find((a) => a.id === output.assetId)
      const url =
        asset?.url ?? (output.url?.startsWith('blob:') ? undefined : output.url)
      return url ? [{ ...output, url }] : []
    })
  return (
    <section
      className='source-multiframe zhineng-duozhen'
      aria-label={st('title')}
      {...rootScope}
    >
      <div
        className='beijing-container'
        {...multiframeScope('105034bb')}
        aria-hidden='true'
      >
        <div className='gradient-flow' {...multiframeScope('105034bb')} />
        <div className='grid-lines' {...multiframeScope('105034bb')} />
      </div>
      <header className='mf-local-toolbar'>
        <Button variant='ghost' disabled={busy} onClick={addSegment}>
          <Plus size={15} />
          {st('addSegment')}
        </Button>
        <Button
          variant='ghost'
          onClick={props.onStartTask}
          disabled={!props.onStartTask || !multiframeOwns(props.ownerKey)}
        >
          <Plus size={15} />
          {st('newTask')}
        </Button>
        <Button
          variant='ghost'
          onClick={props.onOpenHistory}
          disabled={!props.onOpenHistory}
        >
          <History size={15} />
          {st('history')}
        </Button>
        <Button variant='ghost' onClick={() => setDialog('help')}>
          <HelpCircle size={15} />
          {st('help')}
        </Button>
      </header>
      <div
        className={`content-area ${content ? 'task-area' : ''}`}
        {...rootScope}
      >
        {!content ? (
          <MultiframeLanding />
        ) : (
          <div className='task-container' {...rootScope}>
            <div className='renwu-wrapper' {...rootScope}>
              <nav
                className='zndz20-progress'
                aria-label={t('ind.views')}
                {...progressScope}
              >
                <div className='step-rail' {...progressScope}>
                  {MULTIFRAME_STAGES.map(([key], i) => (
                    <Button
                      variant='ghost'
                      key={key}
                      className={`step-dot ${view === key ? 'active' : ''}`}
                      aria-pressed={view === key}
                      aria-label={`${n(i + 1)} ${st(key)}`}
                      onClick={() => setView(key)}
                      {...progressScope}
                    >
                      {n(i + 1)}
                      <span className='step-tip' {...progressScope}>
                        {st(key)}
                      </span>
                    </Button>
                  ))}
                </div>
              </nav>
              {(
                ['framePrompt', 'images', 'videoPrompt', 'video'] as string[]
              ).includes(view) ? (
                <MultiframeFrames
                  {...props}
                  shots={shots}
                  phase={
                    view as 'framePrompt' | 'images' | 'videoPrompt' | 'video'
                  }
                  onGenerate={request}
                />
              ) : (
                <MultiframePlans
                  {...props}
                  view={view}
                  note={note}
                  shots={shots}
                  onUpdate={setNode}
                />
              )}
              {(
                [
                  'segments',
                  'framePrompt',
                  'images',
                  'videoPrompt',
                  'video',
                ] as string[]
              ).includes(view) && (
                <Button disabled={busy} onClick={addSegment}>
                  <Plus size={14} />
                  {st('addSegment')}
                </Button>
              )}
              {(view === 'images' || view === 'video') && (
                <fieldset className='mf-local-batch'>
                  <legend>{st('segments')}</legend>
                  {shots.map((shot) => (
                    <Button
                      key={shot.id}
                      variant='outline'
                      disabled={busy}
                      aria-pressed={batch.includes(shot.id)}
                      onClick={() =>
                        setBatch((old) =>
                          old.includes(shot.id)
                            ? old.filter((id) => id !== shot.id)
                            : [...old, shot.id]
                        )
                      }
                    >
                      {shot.text || n(shots.indexOf(shot) + 1)}
                    </Button>
                  ))}
                  <Button
                    disabled={
                      busy || !props.supportsBatchGeneration || !batch.length
                    }
                    onClick={generateBatch}
                  >
                    {t('ind.generate')}
                  </Button>
                  {!props.supportsBatchGeneration && <p>{st('unsupported')}</p>}
                </fieldset>
              )}
              {view === 'merge' &&
                latestVideos.map((output) => (
                  <article key={output.id}>
                    <video controls preload='metadata' src={output.url} />
                    <a href={output.url} download>
                      {t('ind.download')}
                    </a>
                  </article>
                ))}
            </div>
          </div>
        )}
      </div>
      <div className='bottom-input-wrapper' {...rootScope}>
        <p className='mf-local-boundary'>{st('boundary')}</p>
        <div className='bottom-container' {...rootScope}>
          <div className='mf-references'>
            {references.map((material) => (
              <div key={material.id}>
                <img src={material.url} alt={material.name} />
                <Button
                  variant='ghost'
                  disabled={busy}
                  aria-label={`${t('ind.delete')} ${material.name}`}
                  onClick={() => removeReference(material.id)}
                >
                  ×
                </Button>
              </div>
            ))}
            <Button
              disabled={busy || references.length >= 9 || !props.onOpenUpload}
              onClick={props.onOpenUpload}
            >
              <ImagePlus size={16} />
              {st('upload')}
            </Button>
            <Button disabled={!props.onOpenAssets} onClick={props.onOpenAssets}>
              {t('ind.assets')}
            </Button>
            <span>{n(references.length)}/9</span>
          </div>
          <label className='mf-prompt'>
            {st('describe')}
            <Textarea
              className='modify-textarea'
              readOnly={busy}
              value={String(f.prompt ?? '')}
              onChange={(e) => props.field('prompt', e.target.value)}
              {...rootScope}
            />
          </label>
          <div className='bottom-actions' {...rootScope}>
            <div className='mode-switch' {...rootScope}>
              <Button
                className='mode-switch-option mode-cyan'
                aria-pressed
                disabled={busy}
                onClick={() => props.field('mode', 'step')}
                {...rootScope}
              >
                {st('step')}
              </Button>
              <Button
                className='mode-switch-option mode-purple'
                aria-pressed={false}
                disabled
                title={st('boundary')}
                {...rootScope}
              >
                {st('auto')}
              </Button>
            </div>
            <Button
              variant='outline'
              aria-label={st('duration')}
              onClick={() => {
                setDuration(String(currentDuration))
                setDialog('duration')
              }}
            >
              <Clock3 size={14} />
              {st('seconds', { value: n(currentDuration) })}
            </Button>
            <Button variant='outline' onClick={() => setDialog('models')}>
              {st('models')}
            </Button>
            <Button
              className='send-button'
              disabled={
                busy ||
                references.length > 9 ||
                (!references.length && !String(f.prompt ?? '').trim())
              }
              onClick={create}
              {...rootScope}
            >
              <Sparkles size={14} />
              {st('create')}
            </Button>
          </div>
        </div>
      </div>
      <Dialog
        open={dialog !== ''}
        onOpenChange={(open) => {
          if (!open) setDialog('')
        }}
        title={dialogTitle}
        contentClassName='source-multiframe-modal'
      >
        {dialog === 'duration' && (
          <div {...multiframeScope('6f3d7fa2')}>
            <div className='duration-options' {...multiframeScope('6f3d7fa2')}>
              {[30, 60, 90, 120, 150, 180].map((value) => (
                <Button
                  key={value}
                  variant='outline'
                  disabled={busy}
                  aria-pressed={Number(duration) === value}
                  onClick={() => setDuration(String(value))}
                >
                  {n(value)}
                </Button>
              ))}
            </div>
            <label>
              {st('duration')}
              <Input
                type='number'
                value={duration}
                min={10}
                max={180}
                step={1}
                disabled={busy}
                aria-invalid={!validMultiframeDuration(Number(duration))}
                onChange={(e) => setDuration(e.target.value)}
              />
            </label>
            {!validMultiframeDuration(Number(duration)) && (
              <p role='alert'>{st('durationError')}</p>
            )}
            <Button
              disabled={busy || !validMultiframeDuration(Number(duration))}
              onClick={() => {
                props.field('duration', Number(duration))
                setDialog('')
              }}
            >
              {t('ind.save')}
            </Button>
          </div>
        )}
        {dialog === 'help' && (
          <>
            <p>{st('boundary')}</p>
            <p>{st('modelBoundary')}</p>
            <p>{st('durationError')}</p>
            <ol>
              {MULTIFRAME_STAGES.map(([key]) => (
                <li key={key}>{st(key)}</li>
              ))}
            </ol>
          </>
        )}
        {dialog === 'models' && (
          <>
            <p>{st('modelBoundary')}</p>
            {(['chat', 'image', 'video'] as const).map((kind) => (
              <fieldset key={kind}>
                <legend>{t(independentKey(`ind.model.${kind}`))}</legend>
                {MODELS.filter((model) => model.category === kind).map(
                  (model) => (
                    <Button
                      key={model.id}
                      variant='outline'
                      disabled={busy}
                      aria-pressed={f[`model.${kind}`] === model.id}
                      onClick={() => props.field(`model.${kind}`, model.id)}
                    >
                      {model.name}
                    </Button>
                  )
                )}
              </fieldset>
            ))}
          </>
        )}
      </Dialog>
    </section>
  )
}
