import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

import type { IndependentNode } from '../../data/source-independent-state'
import { useDemoStore } from '../../store'
import { useT } from '../common'
import { Dialog } from '../dialog'
import {
  multiframeBusy,
  multiframeScope,
  useMultiframeText,
  type MultiframeProps,
} from './multiframe-model'

const frameScope = multiframeScope('828f505d'),
  videoScope = multiframeScope('8bb53fc3')
interface FrameProps extends MultiframeProps {
  shots: IndependentNode[]
  phase: 'framePrompt' | 'images' | 'videoPrompt' | 'video'
  onGenerate: (kind: 'image' | 'video', node: IndependentNode) => void
}
export function MultiframeFrames(props: FrameProps) {
  const st = useMultiframeText(),
    { t } = useT(),
    assets = useDemoStore((s) => s.assets)
  const [assign, setAssign] = useState<{
    nodeId: string
    key: 'firstFrame' | 'lastFrame'
  }>()
  const [preview, setPreview] = useState('')
  const busy = multiframeBusy(props),
    video = props.phase === 'videoPrompt' || props.phase === 'video',
    a = video ? videoScope : frameScope
  const imageFor = (id?: string) =>
    props.materials.find(
      (m) => m.kind === 'image' && (m.assetId ?? m.id) === id
    )
  const update = (node: IndependentNode, key: string, value: string) => {
    if (!multiframeBusy(props)) {
      props.patch({
        nodes: props.state.nodes.map((n) =>
          n.id === node.id ? { ...n, params: { ...n.params, [key]: value } } : n
        ),
      })
    }
  }
  const outputFor = (node: IndependentNode, kind: 'image' | 'video') =>
    props.state.outputs
      .filter((o) => o.nodeId === node.id && o.kind === kind)
      .map((o) => {
        const asset = assets.find((item) => item.id === o.assetId)
        return asset?.url ?? (o.url?.startsWith('blob:') ? undefined : o.url)
      })
      .filter((url): url is string => !!url)
  return (
    <section
      aria-label={st(props.phase)}
      className={video ? 'shipin-pianduan' : 'guanjian-zhen'}
      {...a}
    >
      <header className='section-header' {...a}>
        <div className='section-body' {...a}>
          <h3 className='section-title' {...a}>
            {st(props.phase)}
          </h3>
          <p className='section-desc' {...a}>
            {st('boundary')}
          </p>
        </div>
      </header>
      <div className={video ? 'card-grid' : 'timeline'} {...a}>
        {props.shots.map((node, index) => (
          <article
            key={node.id}
            className={video ? 'pianduan-card' : 'frame-card'}
            {...a}
          >
            <div className='frame-header' {...a}>
              <span className='frame-badge' {...a}>
                {index + 1}
              </span>
              <span className='frame-label' {...a}>
                {node.text}
              </span>
            </div>
            <div className='frame-row' {...videoScope}>
              {(['firstFrame', 'lastFrame'] as const).map((key) => {
                const material = imageFor(node.params?.[key])
                return (
                  <div key={key} className='frame-box' {...videoScope}>
                    <span className='frame-label' {...videoScope}>
                      {st(key === 'firstFrame' ? 'first' : 'last')}
                    </span>
                    <div className='frame-image-wrapper' {...videoScope}>
                      {material ? (
                        <Button
                          variant='ghost'
                          onClick={() => setPreview(material.url)}
                        >
                          <img
                            src={material.url}
                            alt={material.name}
                            {...videoScope}
                          />
                        </Button>
                      ) : (
                        <div className='frame-placeholder' {...videoScope}>
                          {st(key === 'firstFrame' ? 'first' : 'last')}
                        </div>
                      )}
                    </div>
                    <Button
                      disabled={busy}
                      variant='outline'
                      onClick={() => setAssign({ nodeId: node.id, key })}
                    >
                      {st('assign')}
                    </Button>
                  </div>
                )
              })}
            </div>
            <label className='frame-desc' {...a}>
              {t('ind.instruction')}
              <Textarea
                disabled={busy}
                value={node.text}
                onChange={(e) => {
                  if (!multiframeBusy(props)) {
                    props.patch({
                      nodes: props.state.nodes.map((n) =>
                        n.id === node.id ? { ...n, text: e.target.value } : n
                      ),
                    })
                  }
                }}
                {...a}
              />
            </label>
            <label className='frame-prompt' {...a}>
              {st(video ? 'videoPrompt' : 'framePrompt')}
              <Textarea
                className='prompt-textarea'
                readOnly={busy}
                value={node.params?.[video ? 'videoPrompt' : 'visual'] ?? ''}
                onChange={(e) =>
                  update(node, video ? 'videoPrompt' : 'visual', e.target.value)
                }
                {...a}
              />
            </label>
            <p {...a}>
              {st('duration')} {node.params?.duration ?? ''}
            </p>
            <div className='card-actions' {...a}>
              <Button
                className='action-btn gen-video-btn'
                disabled={
                  busy ||
                  !(
                    node.params?.[video ? 'videoPrompt' : 'visual'] ?? node.text
                  ).trim()
                }
                onClick={() =>
                  props.onGenerate(video ? 'video' : 'image', node)
                }
              >
                {t('ind.generate')}
              </Button>
            </div>
            {outputFor(node, video ? 'video' : 'image').map((url) => (
              <div className='card-thumb-wrapper' key={url} {...a}>
                {video ? (
                  <video controls preload='metadata' src={url} {...a} />
                ) : (
                  <Button variant='ghost' onClick={() => setPreview(url)}>
                    <img src={url} alt={node.text} {...a} />
                  </Button>
                )}
                <a download href={url} rel='noreferrer'>
                  {t('ind.download')}
                </a>
              </div>
            ))}
          </article>
        ))}
      </div>
      {!props.shots.length && <p {...a}>{st('empty')}</p>}
      <Dialog
        open={!!assign}
        onOpenChange={(open) => {
          if (!open) setAssign(undefined)
        }}
        title={st('assign')}
        contentClassName='source-multiframe-modal'
      >
        <div className='card-grid' {...frameScope}>
          {props.materials
            .filter((m) => m.kind === 'image')
            .map((material) => (
              <Button
                key={material.id}
                disabled={busy}
                variant='outline'
                onClick={() => {
                  const node = props.shots.find((n) => n.id === assign?.nodeId)
                  if (assign && node && !multiframeBusy(props)) {
                    update(node, assign.key, material.assetId ?? material.id)
                    setAssign(undefined)
                  }
                }}
              >
                <img src={material.url} alt='' width={80} />
                {material.name}
              </Button>
            ))}
        </div>
        <Button
          disabled={busy || !props.onOpenUpload}
          onClick={props.onOpenUpload}
        >
          {st('upload')}
        </Button>
        <Button disabled={!props.onOpenAssets} onClick={props.onOpenAssets}>
          {t('ind.assets')}
        </Button>
      </Dialog>
      <Dialog
        open={!!preview}
        onOpenChange={(open) => {
          if (!open) setPreview('')
        }}
        title={t('common.preview')}
        contentClassName='source-multiframe-modal'
      >
        <img src={preview || undefined} alt={t('common.preview')} />
      </Dialog>
    </section>
  )
}
