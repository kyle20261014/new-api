import { useState } from 'react'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { MODELS } from '../../data/catalog'
import {
  rollbackIndependentStage,
  type IndependentNode,
  type IndependentMediaKind,
} from '../../data/source-independent-state'
import { independentKey } from '../../i18n/source-independent-messages'
import { newId } from '../../lib/format'
import { useT } from '../common'
import { independentScope as scope } from './source-scope'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

const COMMERCE = [
  ['platform', 'JieDian_XiaoShouPingTai', 'text'],
  ['product', 'JieDian_ShangPinFenXi', 'text'],
  ['supplement', 'JieDian_BuChongZiLiao', 'text'],
  ['imageAnalysis', 'JieDian_TuPianFenXi', 'text'],
  ['videoPlan', 'JieDian_ShiPinFangAn', 'text'],
  ['models', 'JieDian_MoXingXuanZe', 'text'],
  ['firstFrame', 'JieDian_ShouZhenShengCheng', 'image'],
  ['video', 'JieDian_ShiPinShengCheng', 'video'],
  ['referencePlan', 'JieDian_CanKaoGuiHua', 'text'],
  ['referenceImage', 'JieDian_CanKaoShengCheng', 'image'],
  ['referenceAnalysis', 'JieDian_CanKaoFenXi', 'text'],
  ['referenceVideo', 'JieDian_CanKaoShiPin', 'video'],
] as const
const DRAMA = [
  ['intent', 'JieDian_YiTuFenXi', 'text'],
  ['novel', 'JieDian_XiaoShuoChuangZuo', 'text'],
  ['direction', 'JieDian_ChuangYiFangXiang', 'text'],
  ['extractDirection', 'JieDian_TiLianFangXiang', 'text'],
  ['refineDirection', 'JieDian_WeiTiaoFangXiang', 'text'],
  ['outline', 'JieDian_ChuangYiDaGang', 'text'],
  ['script', 'JieDian_JuBenZhuanHuan', 'text'],
  ['assets', 'JieDian_ZiChanTiQu', 'image'],
  ['storyboard', 'JieDian_FenJingJiaoBen', 'text'],
  ['production', 'JieDian_ShiPinZhiZuo', 'video'],
] as const
export function StageWorkspace(props: IndependentFamilyProps) {
  const { t, n } = useT()
  const [menu, setMenu] = useState(true)
  const drama = props.id.startsWith('manju')
  const definitions = drama ? DRAMA : COMMERCE
  const [selected, setSelected] = useState<string>(definitions[0][0])
  const sourceId = props.id.startsWith('manju') ? 'manju-s2' : props.id
  const s = scope(sourceId, 'JieDianMianBan')
  const nodes = props.state.nodes.filter((node) => node.stage)
  const add = () => {
    const definition = definitions.find((item) => item[0] === selected)
    if (!definition) return
    const node: IndependentNode = {
      id: newId('stage'),
      kind: definition[2],
      stage: definition[0],
      status: 'waiting',
      text: String(props.state.form.prompt),
      x: 0,
      y: 0,
      params: {},
    }
    props.patch({ nodes: [...props.state.nodes, node] })
  }
  const update = (id: string, change: Partial<IndependentNode>) =>
    props.patch({
      nodes: props.state.nodes.map((node) =>
        node.id === id ? { ...node, ...change } : node
      ),
    })
  const parameter = (node: IndependentNode, key: string, value: string) =>
    update(node.id, {
      params: { ...node.params, [key]: value },
      status: 'waiting',
    })
  return (
    <section className='jiedian-mianban independent-pipeline' {...s}>
      <div className='independent-toolbar' {...s}>
        <Button variant='outline' onClick={() => setMenu(!menu)}>
          {t('ind.stageMenu')}
        </Button>
      </div>
      {menu && (
        <div className='independent-stage-menu' {...s}>
          <label {...s}>
            <span {...s}>{t('ind.stageMenu')}</span>
            <select
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
              {...s}
            >
              {definitions.map(([key]) => (
                <option key={key} value={key}>
                  {t(independentKey(`ind.stage.${key}`))}
                </option>
              ))}
            </select>
          </label>
          <Button onClick={add}>{t('ind.add')}</Button>
          <p {...s}>{t('ind.stageLocal')}</p>
        </div>
      )}
      <div className='jieDian-list' {...s}>
        {nodes.map((node, index) => {
          const definition = definitions.find((item) => item[0] === node.stage)
          const body = scope(sourceId, definition?.[1] ?? 'JieDianMianBan')
          const title = t(independentKey(`ind.stage.${node.stage}`))
          const category: IndependentMediaKind =
            node.kind === 'text' ? 'text' : node.kind
          const models = MODELS.filter(
            (model) =>
              model.category === (category === 'text' ? 'chat' : category)
          ).slice(0, 6)
          return (
            <article
              key={node.id}
              className={`jieDian-item ${node.status === 'confirmed' ? 'is-done' : 'is-confirm'}`}
              data-node-type={title}
              {...s}
            >
              <div className='jieDian-left' {...s}>
                <div
                  className={`jieDian-icon ${node.status === 'confirmed' ? 'icon-done' : 'icon-confirm'}`}
                  {...s}
                >
                  {node.status === 'confirmed' ? (
                    <svg
                      viewBox='0 0 24 24'
                      width='22'
                      height='22'
                      aria-hidden='true'
                      {...s}
                    >
                      <path
                        d='M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z'
                        fill='currentColor'
                        {...s}
                      />
                    </svg>
                  ) : (
                    n(index + 1)
                  )}
                </div>
                {index < nodes.length - 1 && (
                  <div
                    className={`jieDian-line ${node.status === 'confirmed' ? 'line-done' : 'line-active'}`}
                    {...s}
                  />
                )}
              </div>
              <div className='jieDian-content' {...s}>
                <header className='jieDian-header' {...s}>
                  <h3 className='jieDian-name' {...s}>
                    {title}
                  </h3>
                  <span
                    className={`jieDian-status-tag ${node.status === 'confirmed' ? 'icon-done' : 'icon-confirm'}`}
                    {...s}
                  >
                    {t(
                      node.status === 'confirmed'
                        ? 'ind.confirmed'
                        : 'ind.awaitingConfirmation'
                    )}
                  </span>
                </header>
                <div className='independent-stage-body' {...body}>
                  {(node.stage === 'platform' || node.stage === 'product') && (
                    <label className='independent-field' {...body}>
                      <span {...body}>{t('ind.stage.platform')}</span>
                      <Input
                        value={node.params?.platform ?? ''}
                        onChange={(event) =>
                          parameter(node, 'platform', event.target.value)
                        }
                        {...body}
                      />
                    </label>
                  )}
                  <label className='independent-field' {...body}>
                    <span {...body}>{t('ind.nodeResult')}</span>
                    <Textarea
                      value={node.text}
                      onChange={(event) =>
                        update(node.id, {
                          text: event.target.value,
                          status: 'waiting',
                        })
                      }
                      {...body}
                    />
                  </label>
                  <div className='independent-thumbnails' {...body}>
                    {props.materials
                      .filter((material) => material.kind === 'image')
                      .map((material) => (
                        <figure key={material.id} {...body}>
                          <img
                            src={material.url}
                            alt={material.name}
                            {...body}
                          />
                          <figcaption {...body}>{material.name}</figcaption>
                        </figure>
                      ))}
                  </div>
                  <fieldset className='independent-choices' {...body}>
                    <legend {...body}>
                      {t(
                        independentKey(
                          `ind.model.${category === 'text' ? 'chat' : category}`
                        )
                      )}
                    </legend>
                    {models.map((model) => (
                      <Button
                        variant='outline'
                        key={model.id}
                        aria-pressed={
                          (node.params?.modelId ?? models[0]?.id) === model.id
                        }
                        onClick={() => parameter(node, 'modelId', model.id)}
                        {...body}
                      >
                        {model.name}
                      </Button>
                    ))}
                  </fieldset>
                  <label
                    className='independent-field'
                    {...scope(sourceId, 'JieDian_FanKuiShuRu')}
                  >
                    <span>{t('ind.feedback')}</span>
                    <Textarea
                      value={node.params?.feedback ?? ''}
                      onChange={(event) =>
                        parameter(node, 'feedback', event.target.value)
                      }
                      {...scope(sourceId, 'JieDian_FanKuiShuRu')}
                    />
                  </label>
                  <div className='node-action-bar independent-toolbar' {...s}>
                    {node.kind !== 'text' && (
                      <Button
                        onClick={() => {
                          props.field('activeStage', node.id)
                          props.onRequestGenerate()
                        }}
                      >
                        {t('ind.generate')}
                      </Button>
                    )}
                    <Button
                      disabled={!node.text.trim() && node.kind === 'text'}
                      onClick={() => update(node.id, { status: 'confirmed' })}
                      {...body}
                    >
                      {t('ind.confirmNode')}
                    </Button>
                    <Button
                      variant='outline'
                      disabled={!node.params?.feedback?.trim()}
                      onClick={() =>
                        update(node.id, {
                          text: [node.text, node.params?.feedback]
                            .filter(Boolean)
                            .join('\n'),
                          status: 'waiting',
                          params: { ...node.params, feedback: '' },
                        })
                      }
                      {...body}
                    >
                      {t('ind.reviseLocally')}
                    </Button>
                    <Button
                      className='rollback-btn'
                      variant='ghost'
                      onClick={() =>
                        props.patch({
                          nodes: rollbackIndependentStage(
                            props.state.nodes,
                            node.id
                          ),
                        })
                      }
                      {...s}
                    >
                      {t('ind.rollback')}
                    </Button>
                    <CopyButton
                      value={node.text}
                      aria-label={t('ind.copy')}
                      tooltip={t('ind.copy')}
                      successTooltip={t('ind.copied')}
                    />
                    <Button
                      variant='ghost'
                      onClick={() =>
                        props.patch({
                          nodes: props.state.nodes.filter(
                            (item) => item.id !== node.id
                          ),
                          edges: props.state.edges.filter(
                            (edge) =>
                              edge.from !== node.id && edge.to !== node.id
                          ),
                        })
                      }
                    >
                      {t('ind.delete')}
                    </Button>
                  </div>
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
