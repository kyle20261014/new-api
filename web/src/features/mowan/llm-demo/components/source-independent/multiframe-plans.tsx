import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

import type { IndependentNode } from '../../data/source-independent-state'
import { useT } from '../common'
import {
  MULTIFRAME_STAGES,
  multiframeBusy,
  multiframeScope,
  useMultiframeText,
  type MultiframeProps,
  type MultiframeStage,
} from './multiframe-model'

interface PlanProps extends MultiframeProps {
  view: MultiframeStage
  note?: IndependentNode
  shots: IndependentNode[]
  onUpdate: (node: IndependentNode, change: Partial<IndependentNode>) => void
}
export function MultiframePlans(props: PlanProps) {
  const st = useMultiframeText(),
    { t, n } = useT()
  const descriptor =
    MULTIFRAME_STAGES.find((stage) => stage[0] === props.view) ??
    MULTIFRAME_STAGES[0]
  const a = multiframeScope(descriptor[2]),
    note = props.note,
    busy = multiframeBusy(props)
  return (
    <section className={descriptor[3]} {...a} aria-label={st(props.view)}>
      {props.view === 'plan' && (
        <div className='fangxiang-grid' {...a}>
          {note ? (
            <article className='fangxiang-card' {...a}>
              <div className='card-top' {...a}>
                <span className='badge-letter' {...a}>
                  {note.params?.direction ?? ''}
                </span>
              </div>
              <div className='card-body' {...a}>
                <h3 className='card-title' {...a}>
                  {note.params?.title ?? ''}
                </h3>
                <p className='card-desc' {...a}>
                  {note.text}
                </p>
              </div>
            </article>
          ) : (
            <p>{st('empty')}</p>
          )}
        </div>
      )}
      {props.view === 'outline' && (
        <div className='dagang-content-area' {...a}>
          <header className='dagang-header' {...a}>
            <h3>{st('outline')}</h3>
          </header>
          <div className='dagang-body mf-prewrap' {...a}>
            {note?.text ?? st('empty')}
          </div>
        </div>
      )}
      {props.view === 'segments' && (
        <>
          <div className='summary-bar' {...a}>
            <span>{n(props.shots.length)}</span>
            <span>
              {st('duration')}{' '}
              {n(
                props.shots.reduce(
                  (sum, shot) => sum + (Number(shot.params?.duration) || 0),
                  0
                )
              )}
            </span>
          </div>
          <div className='timeline-bar' {...a}>
            {props.shots.map((shot, index) => (
              <div
                key={shot.id}
                className='timeline-segment'
                style={{ flex: Number(shot.params?.duration) || 1 }}
                {...a}
              >
                <span className='timeline-label' {...a}>
                  {n(index + 1)}
                </span>
              </div>
            ))}
          </div>
          <div className='segment-list' {...a}>
            {props.shots.map((shot, index) => (
              <article key={shot.id} className='segment-card' {...a}>
                <span className='segment-badge' {...a}>
                  {n(index + 1)}
                </span>
                <div className='segment-body' {...a}>
                  <h3 className='segment-title' {...a}>
                    {shot.text}
                  </h3>
                  <p className='segment-desc' {...a}>
                    {shot.params?.visual}
                  </p>
                  <span className='segment-duration' {...a}>
                    {shot.params?.duration}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {props.view === 'style' && (
        <div className='fengge-content-area' {...a}>
          <header className='fengge-header' {...a}>
            <h3>{st('style')}</h3>
          </header>
          <div className='fengge-body' {...a}>
            <p className='fengge-name-block' {...a}>
              {note?.params?.title}
            </p>
            <p className='fengge-desc-block' {...a}>
              {note?.text ?? st('empty')}
            </p>
            {note && (
              <label className='fengge-prompt-block' {...a}>
                {st('framePrompt')}
                <Textarea
                  className='fengge-textarea'
                  {...a}
                  readOnly={busy}
                  value={note.params?.visual ?? ''}
                  onChange={(e) =>
                    props.onUpdate(note, {
                      params: { ...note.params, visual: e.target.value },
                      status: 'waiting',
                    })
                  }
                />
              </label>
            )}
          </div>
        </div>
      )}
      {props.view === 'subjects' && (
        <div className='card-grid' {...a}>
          {props.materials
            .filter((m) => m.kind === 'image')
            .map((material) => (
              <article key={material.id} className='subject-card' {...a}>
                <div className='card-thumb-wrapper' {...a}>
                  <img src={material.url} alt={material.name} {...a} />
                </div>
                <div className='card-body' {...a}>
                  <h3 className='card-title' {...a}>
                    {material.name}
                  </h3>
                </div>
              </article>
            ))}
          {note && <p className='mf-prewrap'>{note.text}</p>}
        </div>
      )}
      {props.view === 'merge' && (
        <div className='merge-section' {...a}>
          <h3>{st('merge')}</h3>
          <p>{st('boundary')}</p>
          {note && <p>{note.text}</p>}
        </div>
      )}
      {note && props.view !== 'subjects' && props.view !== 'merge' && (
        <footer className='bottom-section' {...a}>
          <label className='modify-area' {...a}>
            {t('ind.nodeContent')}
            <Textarea
              className='modify-textarea'
              rows={2}
              readOnly={busy}
              value={note.text}
              onChange={(e) =>
                props.onUpdate(note, {
                  text: e.target.value,
                  status: 'waiting',
                })
              }
              {...a}
            />
          </label>
          <div className='button-group' {...a}>
            <Button
              disabled={busy || !note.text.trim()}
              className='action-btn confirm-btn'
              {...a}
              onClick={() => props.onUpdate(note, { status: 'confirmed' })}
            >
              {t('ind.confirm')}
            </Button>
          </div>
        </footer>
      )}
      {!note &&
        props.view !== 'plan' &&
        props.view !== 'outline' &&
        props.view !== 'style' &&
        props.view !== 'subjects' &&
        props.view !== 'merge' &&
        props.shots.length === 0 && <p>{st('empty')}</p>}
    </section>
  )
}
