import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

import { MODELS } from '../../data/catalog'
import {
  rollbackIndependentStage,
  type IndependentNode,
} from '../../data/source-independent-state'
import { newId } from '../../lib/format'
import { useDemoStore } from '../../store'
import { useT } from '../common'
import { Dialog } from '../dialog'
import { LegacyParameters, LegacySelect } from './legacy-node-controls'
import { LegacyLanding } from './legacy-node-landing'
import {
  legacyIds,
  legacyParameterValues,
  legacyInputValid,
  legacyOwnerMatches,
  legacyStages,
  useLegacyText,
  type LegacyNodeProps,
} from './legacy-node-model'
import { legacyScope as scope, legacyNodeClass } from './legacy-node-scopes'

import '../../source-legacy-node-adapter.css'

export function LegacyNodeWorkspace(props: LegacyNodeProps) {
  if (
    !['dianshang', 'dianshangshipin', 'tongyongyijianshengtu'].includes(
      props.id
    )
  ) {
    return null
  }
  return <LegacySession key={props.ownerKey ?? props.id} {...props} />
}
function LegacySession(raw: LegacyNodeProps) {
  const live = useRef(raw)
  live.current = raw
  const owned = useDemoStore(
    (store) =>
      !raw.ownerKey ||
      raw.ownerKey ===
        JSON.stringify([
          store.activeAgentId,
          store.activeAgentRunId,
          store.epoch,
        ])
  )
  const busy = !owned || raw.runStatus === 'pending' || !!raw.isUploading
  const allowed = () =>
    legacyOwnerMatches(live.current.ownerKey) &&
    live.current.runStatus !== 'pending' &&
    !live.current.isUploading
  const props: LegacyNodeProps = {
    ...raw,
    patch: (change) => {
      if (allowed()) live.current.patch(change)
    },
    field: (key, value) => {
      if (allowed()) live.current.field(key, value)
    },
    onRequestGenerate: (kind) => {
      if (allowed()) live.current.onRequestGenerate(kind)
    },
  }
  const { t, n } = useT()
  const st = useLegacyText()
  const [modal, setModal] = useState<'help' | 'settings' | 'nodes' | null>(null)
  const [stage, setStage] = useState('product')
  const [rollbackId, setRollbackId] = useState<string | null>(null)
  const definitions = legacyStages(props.id)
  const root = scope(props.id, props.id)
  const panel = scope(props.id, 'JieDianMianBan')
  const input = scope(props.id, 'ShuRuQu')
  const prompt = String(props.state.form.prompt ?? '')
  const images = props.materials.filter((item) => item.kind === 'image')
  const valid = legacyInputValid(props.id, prompt, images.length)
  const stageTitle = (key: string) =>
    st(
      (key === 'product' && props.id === 'tongyongyijianshengtu'
        ? 'demand'
        : key) as Parameters<typeof st>[0]
    )
  const browse = (callback?: () => void) => {
    if (legacyOwnerMatches(live.current.ownerKey)) callback?.()
  }
  const addNode = (key: string, submit = false) => {
    const definition = definitions.find((item) => item[0] === key)
    if (!allowed() || !definition || (submit && !valid)) return
    const node: IndependentNode = {
      id: newId('legacy'),
      stage: key,
      kind: definition[2],
      text: prompt,
      x: 0,
      y: 0,
      status: 'waiting',
      params: {
        visual: prompt,
        assetIds: JSON.stringify(images.map((item) => item.assetId ?? item.id)),
        modelId: String(
          props.state.form[
            `model.${definition[2] === 'text' ? 'chat' : definition[2]}`
          ] ?? ''
        ),
        routing: String(props.state.form.legacyRouting ?? '综合最优'),
        promptLanguage: String(props.state.form.legacyPromptLanguage ?? '中文'),
      },
    }
    props.patch({
      nodes: [...props.state.nodes, node],
      form: {
        ...props.state.form,
        activeStage: submit
          ? node.id
          : String(props.state.form.activeStage ?? ''),
        legacyBatchIds: '[]',
      },
    })
    setModal(null)
    if (submit) props.onRequestGenerate()
  }
  const request = (node: IndependentNode) => {
    if (
      !allowed() ||
      (node.stage === 'batchImage' && !props.supportsBatchGeneration)
    ) {
      return
    }
    props.patch({
      form: { ...props.state.form, activeStage: node.id, legacyBatchIds: '[]' },
    })
    props.onRequestGenerate(node.kind === 'text' ? undefined : node.kind)
  }
  const update = (id: string, change: Partial<IndependentNode>) =>
    props.patch({
      nodes: props.state.nodes.map((node) =>
        node.id === id ? { ...node, ...change } : node
      ),
    })
  const rollback = () => {
    if (!rollbackId || !allowed()) return
    const nodes = rollbackIndependentStage(props.state.nodes, rollbackId)
    const index = nodes.findIndex((node) => node.id === rollbackId)
    const affected = new Set(nodes.slice(index).map((node) => node.id))
    props.patch({
      nodes,
      outputs: props.state.outputs.filter(
        (output) => !output.nodeId || !affected.has(output.nodeId)
      ),
    })
    setRollbackId(null)
  }
  const titleKey = (
    {
      dianshang: 'imageTitle',
      dianshangshipin: 'videoTitle',
      tongyongyijianshengtu: 'generalTitle',
    } as const
  )[props.id as 'dianshang' | 'dianshangshipin' | 'tongyongyijianshengtu']
  const title = st(titleKey)
  const rootClass = (
    {
      dianshang: 'dianshang-container',
      dianshangshipin: 'dianshangshipin-container',
      tongyongyijianshengtu: 'tongyong-container',
    } as Record<string, string>
  )[props.id]
  return (
    <section className={`source-legacy-node ${rootClass}`} {...root}>
      <div className='legacy-navigation'>
        <Button variant='ghost' onClick={() => setModal('help')}>
          {st('help')}
        </Button>
        <Button variant='ghost' onClick={() => setModal('settings')}>
          {st('localSettings')}
        </Button>
        <Button
          variant='ghost'
          onClick={() => browse(live.current.onOpenHistory)}
          disabled={!owned || !props.onOpenHistory}
        >
          {t('ind.history')}
        </Button>
        <Button
          variant='ghost'
          onClick={() => browse(live.current.onNewTask)}
          disabled={!owned || !props.onNewTask}
        >
          {st('newTask')}
        </Button>
        <Button variant='ghost' onClick={() => setModal('nodes')}>
          {st('workflow')}
        </Button>
      </div>
      <div
        className={`content-area ${props.state.nodes.length ? 'task-area' : ''}`}
        {...root}
      >
        {props.state.nodes.length === 0 ? (
          <LegacyLanding
            id={
              props.id as
                | 'dianshang'
                | 'dianshangshipin'
                | 'tongyongyijianshengtu'
            }
            title={title}
          />
        ) : (
          <div className='task-container' {...root}>
            <div className='jiedian-mianban' {...panel}>
              <div className='user-bubble-main' {...panel}>
                <div className='user-bubble' {...panel}>
                  <p className='user-desc' {...panel}>
                    {prompt}
                  </p>
                  <div className='legacy-reference-strip'>
                    {images.map((image) => (
                      <img key={image.id} src={image.url} alt={image.name} />
                    ))}
                  </div>
                </div>
              </div>
              <div className='jieDian-list' {...panel}>
                {props.state.nodes.map((node, index) => {
                  const definition = definitions.find(
                    (item) => item[0] === node.stage
                  )
                  if (!definition) return <p key={node.id}>{node.text}</p>
                  return (
                    <article
                      key={node.id}
                      className={`jieDian-item ${node.status === 'confirmed' ? 'is-done' : 'is-confirm'}`}
                      {...panel}
                    >
                      <div className='jieDian-left' {...panel}>
                        <div
                          className={`jieDian-icon ${node.status === 'confirmed' ? 'icon-done' : 'icon-confirm'}`}
                          {...panel}
                        >
                          {node.status === 'confirmed' ? (
                            <svg
                              viewBox='0 0 24 24'
                              width='22'
                              height='22'
                              aria-hidden='true'
                              {...panel}
                            >
                              <path
                                fill='currentColor'
                                d='M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z'
                              />
                            </svg>
                          ) : (
                            <span {...panel}>!</span>
                          )}
                        </div>
                        {index < props.state.nodes.length - 1 && (
                          <div className='jieDian-line' {...panel} />
                        )}
                      </div>
                      <div className='jieDian-content' {...panel}>
                        <LegacyNodeBody
                          props={props}
                          node={node}
                          component={definition[1]}
                          title={stageTitle(definition[0])}
                          busy={busy}
                          onUpdate={(change) => update(node.id, change)}
                          onRequest={() => request(node)}
                          onRollback={() => setRollbackId(node.id)}
                        />
                      </div>
                    </article>
                  )
                })}
              </div>
            </div>
            <div className='bottom-spacer' {...root} />
          </div>
        )}
      </div>
      <div className='bottom-input-wrapper' {...input}>
        <div className='input-container' {...input}>
          <div className='top-section' {...input}>
            <div className='left-section' {...input}>
              <div
                className='legacy-reference-strip'
                {...scope(props.id, 'CanKaoTu')}
              >
                {images.map((image) => (
                  <div key={image.id}>
                    <img src={image.url} alt={image.name} />
                    <Button
                      variant='ghost'
                      disabled={busy}
                      aria-label={`${t('common.delete')} ${image.name}`}
                      onClick={() =>
                        props.patch({
                          materials: props.state.materials.filter(
                            (item) => item.id !== image.id
                          ),
                        })
                      }
                    >
                      ×
                    </Button>
                  </div>
                ))}
              </div>
              <Button
                disabled={busy || images.length >= 9 || !props.onOpenUpload}
                onClick={() => {
                  if (allowed()) live.current.onOpenUpload?.()
                }}
              >
                {t('ind.upload')}
              </Button>
              <Button
                disabled={!owned || !props.onOpenAssets}
                onClick={() => browse(live.current.onOpenAssets)}
              >
                {st('references')}
              </Button>
            </div>
            <div className='right-section' {...input}>
              <Textarea
                {...scope(props.id, 'ShuRuKuang')}
                aria-label={st('input')}
                value={prompt}
                maxLength={5000}
                disabled={busy}
                onChange={(event) => props.field('prompt', event.target.value)}
              />
            </div>
          </div>
          <div className='bottom-section' {...input}>
            <span>
              {n(prompt.length)}/5000 · {n(images.length)}/9
            </span>
            <Button
              disabled={busy || !valid}
              onClick={() => addNode('product', true)}
            >
              {t('ind.generate')}
            </Button>
          </div>
          {!valid && <p role='status'>{st('inputError')}</p>}
        </div>
      </div>
      <Dialog
        open={modal === 'help'}
        onOpenChange={(open) => {
          if (!open) setModal(null)
        }}
        title={st('help')}
        contentClassName='source-legacy-modal'
      >
        <p>{st('boundary')}</p>
        <p>{st('stageNote')}</p>
      </Dialog>
      <Dialog
        open={modal === 'nodes'}
        onOpenChange={(open) => {
          if (!open) setModal(null)
        }}
        title={st('workflow')}
        contentClassName='source-legacy-modal'
      >
        <p>{st('stageNote')}</p>
        <LegacySelect
          label={st('workflow')}
          value={stage}
          options={definitions.map(([key]) => ({
            value: key,
            label: stageTitle(key),
          }))}
          onChange={setStage}
        />
        <Button disabled={busy} onClick={() => addNode(stage)}>
          {st('addStage')}
        </Button>
      </Dialog>
      <Dialog
        open={modal === 'settings'}
        onOpenChange={(open) => {
          if (!open) setModal(null)
        }}
        title={st('localSettings')}
        contentClassName='source-legacy-modal'
      >
        <LegacySettings props={props} busy={busy} />
        <p>{st('boundary')}</p>
      </Dialog>
      <Dialog
        open={rollbackId !== null}
        onOpenChange={(open) => {
          if (!open) setRollbackId(null)
        }}
        title={st('rollback')}
        contentClassName='source-legacy-modal'
      >
        <p>{st('rollback')}</p>
        <Button disabled={busy} onClick={rollback}>
          {t('common.confirm')}
        </Button>
      </Dialog>
    </section>
  )
}

function LegacyNodeBody({
  props,
  node,
  component,
  title,
  busy,
  onUpdate,
  onRequest,
  onRollback,
}: {
  props: LegacyNodeProps
  node: IndependentNode
  component: string
  title: string
  busy: boolean
  onUpdate: (change: Partial<IndependentNode>) => void
  onRequest: () => void
  onRollback: () => void
}) {
  const { t } = useT()
  const st = useLegacyText()
  const [collapsed, setCollapsed] = useState(false)
  const body = scope(props.id, component)

  const parameter = (key: string, value: string) =>
    onUpdate({ params: { ...node.params, [key]: value }, status: 'waiting' })
  const selectedRefs = legacyIds(node.params?.assetIds)
  const outputs = props.state.outputs.filter(
    (output) => output.nodeId === node.id
  )
  const storeAssets = useDemoStore((store) => store.assets)
  const media = node.kind !== 'text'
  const models = MODELS.filter(
    (model) => model.category === (media ? node.kind : 'chat')
  )
  return (
    <div className={legacyNodeClass(props.id, component)} {...body}>
      <header className='jieDian-header' {...body}>
        <h2 className='jieDian-name' {...body}>
          {title}
        </h2>
        <Button variant='ghost' onClick={() => setCollapsed(!collapsed)}>
          {t(collapsed ? 'common.expand' : 'common.collapse')}
        </Button>
        <span>
          {t(
            node.status === 'confirmed'
              ? 'ind.confirmed'
              : 'ind.awaitingConfirmation'
          )}
        </span>
      </header>
      {!collapsed && (
        <>
          <label {...body}>
            {st('nodePrompt')}
            <Textarea
              {...body}
              className={media ? 'prompt-input' : 'feedback-input'}
              value={node.text}
              disabled={busy}
              onChange={(event) =>
                onUpdate({
                  text: event.target.value,
                  status: 'waiting',
                  params: { ...node.params, visual: event.target.value },
                })
              }
            />
          </label>
          {media && (
            <div className='ref-area' {...body}>
              <h3 className='ref-title' {...body}>
                {st('references')}
              </h3>
              <div className='ref-items' {...body}>
                {props.materials
                  .filter((item) => item.kind === 'image')
                  .map((item) => {
                    const id = item.assetId ?? item.id
                    return (
                      <Button
                        key={id}
                        variant='ghost'
                        disabled={busy}
                        aria-pressed={selectedRefs.includes(id)}
                        onClick={() =>
                          parameter(
                            'assetIds',
                            JSON.stringify(
                              selectedRefs.includes(id)
                                ? selectedRefs.filter((value) => value !== id)
                                : [...selectedRefs, id]
                            )
                          )
                        }
                      >
                        <img src={item.url} alt='' />
                        {item.name}
                      </Button>
                    )
                  })}
              </div>
            </div>
          )}
          <LegacySelect
            label={
              media
                ? st(node.kind === 'video' ? 'videoModel' : 'imageModel')
                : st('chatModels')
            }
            value={node.params?.modelId ?? ''}
            disabled={busy}
            options={[
              { value: '', label: '—' },
              ...models.map((model) => ({
                value: model.id,
                label: model.name,
              })),
            ]}
            onChange={(modelId) =>
              onUpdate({
                params: {
                  ...Object.fromEntries(
                    Object.entries(node.params ?? {}).filter(
                      ([key]) => !key.startsWith('param.')
                    )
                  ),
                  modelId,
                },
                status: 'waiting',
              })
            }
          />
          <LegacyParameters node={node} disabled={busy} onChange={parameter} />
          <LegacySelect
            label={st('routing')}
            value={node.params?.routing ?? '综合最优'}
            disabled={busy}
            options={routingOptions(st)}
            onChange={(value) => parameter('routing', value)}
          />
          <label>
            {st('language')}
            <Input
              value={node.params?.promptLanguage ?? '中文'}
              disabled={busy}
              maxLength={30}
              onChange={(event) =>
                parameter('promptLanguage', event.target.value)
              }
            />
          </label>
          <label {...scope(props.id, 'JieDian_FanKuiShuRu')}>
            {st('feedback')}
            <Textarea
              value={node.params?.feedback ?? ''}
              disabled={busy}
              onChange={(event) => parameter('feedback', event.target.value)}
            />
          </label>
          <div className='legacy-node-actions'>
            <Button
              disabled={
                busy ||
                (node.stage === 'batchImage' && !props.supportsBatchGeneration)
              }
              onClick={onRequest}
            >
              {st('retry')}
            </Button>
            <Button
              disabled={busy}
              onClick={() => onUpdate({ status: 'confirmed' })}
            >
              {t('common.confirm')}
            </Button>
            <Button variant='outline' disabled={busy} onClick={onRollback}>
              {st('rollback')}
            </Button>
          </div>
          {node.stage === 'batchImage' && !props.supportsBatchGeneration && (
            <p>{st('batchUnavailable')}</p>
          )}
          <div className='results-grid' {...body}>
            {outputs.length ? (
              outputs.map((output) => {
                const asset = storeAssets.find(
                  (item) => item.id === output.assetId
                )
                const url = asset?.url
                if (output.kind === 'text') {
                  return <pre key={output.id}>{output.text}</pre>
                }
                if (!url) return <p key={output.id}>{st('emptyResult')}</p>
                return (
                  <div key={output.id}>
                    {output.kind === 'video' ? (
                      <video src={url} controls />
                    ) : (
                      <img src={url} alt={title} />
                    )}
                    <a href={url} download={asset?.name}>
                      {t('common.download')}
                    </a>
                  </div>
                )
              })
            ) : (
              <p>{st('emptyResult')}</p>
            )}
          </div>
        </>
      )}
    </div>
  )
}
function routingOptions(st: ReturnType<typeof useLegacyText>) {
  return ['综合最优', '价格优先', '速度优先', '成功率优先'].map(
    (value, index) => ({
      value,
      label: st(
        (
          [
            'routingBest',
            'routingPrice',
            'routingSpeed',
            'routingSuccess',
          ] as const
        )[index]
      ),
    })
  )
}
function LegacySettings({
  props,
  busy,
}: {
  props: LegacyNodeProps
  busy: boolean
}) {
  const st = useLegacyText()
  const settingsScope = scope(props.id, 'TanChuang_PeiZhi')
  const models = (kind: string) =>
    MODELS.filter((model) => model.category === kind).map((model) => ({
      value: model.id,
      label: model.name,
    }))
  const chats = legacyIds(props.state.form['legacy.chatModels'])
  return (
    <div className='legacy-settings' {...settingsScope}>
      {(
        ['image', ...(props.id === 'dianshangshipin' ? ['video'] : [])] as const
      ).map((kind) => {
        const modelId = String(props.state.form[`model.${kind}`] ?? '')
        const modelNode: IndependentNode = {
          id: 'settings',
          kind: kind as 'image' | 'video',
          text: '',
          x: 0,
          y: 0,
          params: { modelId },
        }
        for (const [key, value] of Object.entries(
          legacyParameterValues(props.state.form[`legacy.params.${modelId}`])
        )) {
          modelNode.params = { ...modelNode.params, [`param.${key}`]: value }
        }
        return (
          <div key={kind}>
            <LegacySelect
              label={st(kind === 'video' ? 'videoModel' : 'imageModel')}
              value={modelId}
              disabled={busy}
              options={[{ value: '', label: '—' }, ...models(kind)]}
              onChange={(value) => props.field(`model.${kind}`, value)}
            />
            <LegacyParameters
              node={modelNode}
              disabled={busy}
              onChange={(key, value) =>
                props.field(
                  `legacy.params.${modelId}`,
                  JSON.stringify({
                    ...Object.fromEntries(
                      Object.entries(modelNode.params ?? {})
                        .filter(([name]) => name.startsWith('param.'))
                        .map(([name, data]) => [name.slice(6), data])
                    ),
                    [key.slice(6)]: value,
                  })
                )
              }
            />
          </div>
        )
      })}
      <fieldset disabled={busy}>
        <legend>{st('chatModels')}</legend>
        {models('chat').map((model) => (
          <Button
            key={model.value}
            variant='ghost'
            aria-pressed={chats.includes(model.value)}
            onClick={() =>
              props.field(
                'legacy.chatModels',
                JSON.stringify(
                  chats.includes(model.value)
                    ? chats.filter((id) => id !== model.value)
                    : [...chats, model.value]
                )
              )
            }
          >
            {model.label}
          </Button>
        ))}
      </fieldset>
      <label>
        {st('planningCap')}
        <Input
          disabled={busy}
          type='number'
          min={1}
          value={Number(
            props.state.form.planningImageCap ??
              (props.id === 'dianshangshipin' ? 10 : 30)
          )}
          onChange={(event) => {
            const value = Number(event.target.value)
            if (Number.isInteger(value) && value > 0) {
              props.field('planningImageCap', value)
            }
          }}
        />
      </label>
      <p>{st('planningLocal')}</p>
      <LegacySelect
        label={st('routing')}
        value={String(props.state.form.legacyRouting ?? '综合最优')}
        disabled={busy}
        options={routingOptions(st)}
        onChange={(value) => props.field('legacyRouting', value)}
      />
      <label>
        {st('language')}
        <Input
          disabled={busy}
          maxLength={30}
          value={String(props.state.form.legacyPromptLanguage ?? '中文')}
          onChange={(event) =>
            props.field('legacyPromptLanguage', event.target.value)
          }
        />
      </label>
      {props.id === 'dianshangshipin' && (
        <LegacySelect
          label={st('direction')}
          value={String(props.state.form.orientation ?? '横屏')}
          disabled={busy}
          options={[
            { value: '横屏', label: st('landscape') },
            { value: '竖屏', label: st('portrait') },
          ]}
          onChange={(value) => props.field('orientation', value)}
        />
      )}
    </div>
  )
}
