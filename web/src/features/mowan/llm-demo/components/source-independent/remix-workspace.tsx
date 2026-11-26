import { useRef, useState, type CSSProperties, type MouseEvent } from 'react'

import { MODELS } from '../../data/catalog'
import {
  isSourceIndependentSnapshot,
  type IndependentNode,
  type IndependentOutput,
} from '../../data/source-independent-state'
import type { RemixMessageKey } from '../../i18n/source-remix-messages'
import { useDemoStore } from '../../store'
import type { AttachmentRef } from '../../types'
import { useT } from '../common'
import {
  REMIX_RATIOS,
  REMIX_RESOLUTIONS,
  remixScope,
  remixMaterialId,
  remixReference,
  remixShots,
  remixReplacements,
  remixError,
  remixNode,
  remixSplit,
  remixMerge,
  remixRuns,
  saveRemix,
  selectRemix,
  deleteRemix,
  remixOwner,
  remixOwnerLive,
} from './remix-helper'
import { RemixPopup, RemixIcon, RemixRange, RemixCrop } from './remix-media'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

import '../../source-remix-shared.css'
import '../../source-remix-source.css'
import '../../source-remix-local.css'

export interface RemixWorkspaceProps extends IndependentFamilyProps {
  onOpenUpload?: () => void
  onOpenAssets?: () => void
  onOpenHistory?: () => void
  onNewTask?: () => void
  onImportFile?: (
    file: File,
    slot?: 'remix-reference' | 'remix-audio' | 'remix-screenshot'
  ) => void
  isUploading?: boolean
  ownerKey?: string
  marketingBase?: string
}
const key = (suffix: string) => `remix.${suffix}` as RemixMessageKey
function sourceMotion(
  event: MouseEvent<HTMLElement>,
  hero: boolean,
  reset = false
) {
  const el = event.currentTarget,
    rect = el.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  el.style.setProperty(
    hero ? '--px' : '--qx',
    (reset ? 0 : ((event.clientX - rect.left) / rect.width) * 2 - 1).toFixed(3)
  )
  el.style.setProperty(
    hero ? '--py' : '--qy',
    (reset ? 0 : ((event.clientY - rect.top) / rect.height) * 2 - 1).toFixed(3)
  )
}
const latest = (
  outputs: IndependentOutput[],
  nodeId: string,
  kind: 'video' | 'audio'
) =>
  [...outputs]
    .reverse()
    .find((o) => o.nodeId === nodeId && o.kind === kind && o.url)

export function RemixWorkspace(props: RemixWorkspaceProps) {
  const activeId = useDemoStore((s) => s.activeAgentRunId),
    epoch = useDemoStore((s) => s.epoch)
  return (
    <RemixSession
      key={props.ownerKey ?? JSON.stringify([props.id, activeId, epoch])}
      {...props}
    />
  )
}
function RemixSession(props: RemixWorkspaceProps) {
  const { t } = useT(),
    { state, field, patch } = props,
    f = state.form
  const runs = useDemoStore((s) => s.agentRuns),
    pending = props.runStatus === 'pending' || !!props.isUploading
  const [modal, setModal] = useState<
    | ''
    | 'new'
    | 'settings'
    | 'audio'
    | 'history'
    | 'tutorial'
    | 'compare'
    | 'delete'
  >(f.remixOpenNew ? 'new' : '')
  const [cropId, setCropId] = useState(''),
    [deletion, setDeletion] = useState(''),
    [historyNode, setHistoryNode] = useState(''),
    [compareNode, setCompareNode] = useState(''),
    [tutorialStep, setTutorialStep] = useState(0),
    [error, setError] = useState('')
  const [selected, setSelected] = useState<string[]>([]),
    [undo, setUndo] = useState<IndependentNode[][]>([])
  const [heroReady, setHeroReady] = useState(false)
  const owner = remixOwner(),
    reference = remixReference(state),
    shots = remixShots(state),
    replacements = remixReplacements(state),
    ownRuns = remixRuns(runs)
  const requestedBase = props.marketingBase ?? '/llm-demo/source/remix'
  const localBase =
    requestedBase.startsWith('/') && !requestedBase.startsWith('//')
      ? requestedBase
      : '/llm-demo/source/remix'
  const marketing = localBase.endsWith('/') ? localBase.slice(0, -1) : localBase
  const view = f.remixView === 'editor',
    s = remixScope('71d7d4d4')
  const outputs = state.outputs
  const referenceInput = useRef<HTMLInputElement>(null)
  const audioInput = useRef<HTMLInputElement>(null)
  const importFile = (
    file: File | undefined,
    slot: 'remix-reference' | 'remix-audio'
  ) => {
    if (!file || pending || !remixOwnerLive(owner)) return
    const isAudio = slot === 'remix-audio'
    const validType = isAudio
      ? ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg'].includes(
          file.name.split('.').at(-1)?.toLowerCase() ?? ''
        ) && file.type.startsWith('audio/')
      : file.type.startsWith('video/')
    if (
      !validType ||
      file.size < 1 ||
      file.size > (isAudio ? 50 : 200) * 1024 ** 2
    ) {
      setError(isAudio ? 'local.audio' : 'local.invalid')
      return
    }
    if (props.onImportFile) props.onImportFile(file, slot)
    else props.onOpenUpload?.()
  }
  const chooseVideo = (id: string) => {
    const video = props.materials.find(
      (m) => m.kind === 'video' && remixMaterialId(m) === id
    )
    if (!video) return
    patch({
      materials: [
        video,
        ...state.materials.filter((m) => remixMaterialId(m) !== id),
      ],
      form: {
        ...f,
        remixReferenceId: id,
        start: 0,
        end: Number.isFinite(video.duration) ? (video.duration ?? 0) : 0,
      },
    })
  }
  const updateNode = (id: string, values: Partial<IndependentNode>) => {
    if (pending) return
    patch({
      nodes: state.nodes.map((n) => (n.id === id ? { ...n, ...values } : n)),
    })
  }
  const nodeParams = (id: string, values: Record<string, string>) => {
    const n = state.nodes.find((n) => n.id === id)
    if (n) updateNode(id, { params: { ...n.params, ...values } })
  }
  const editShots = (nodes: IndependentNode[]) => {
    setUndo((u) => [...u.slice(-9), state.nodes])
    patch({ nodes })
    setSelected([])
  }
  const openNew = () => {
    props.onNewTask?.()
    field('remixOpenNew', true)
    setModal('new')
  }
  const closeModal = () => {
    field('remixOpenNew', false)
    setModal('')
  }
  const upload = () => props.onOpenUpload?.()
  const assetSelect = (
    kind: AttachmentRef['kind'],
    value: string,
    onChange: (value: string) => void,
    label: string,
    disabled = pending
  ) => (
    <select
      className='gs-shuru remix-material-select'
      value={value}
      disabled={disabled}
      aria-label={label}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value=''>{t('remix.local.choose')}</option>
      {props.materials
        .filter((m) => m.kind === kind)
        .map((m) => (
          <option key={remixMaterialId(m)} value={remixMaterialId(m)}>
            {m.name}
          </option>
        ))}
    </select>
  )
  const prepare = () => {
    const err = remixError(state)
    if (err) {
      setError(err)
      return
    }
    const shot = remixNode('remix-shot', {
      start: String(f.start),
      end: String(f.end),
      method: 'reference',
      recognition: '',
      dialogue: '',
      replacementIds: JSON.stringify(replacements.map((r) => r.id)),
    })
    const next = {
      ...state,
      nodes: [...state.nodes.filter((n) => n.stage !== 'remix-shot'), shot],
      form: {
        ...f,
        remixView: 'editor',
        remixOpenNew: false,
        remixProjectId: String(f.remixProjectId || shot.id),
        remixAudioMode: String(f.remixAudioMode || 'original'),
        resolution: String(f.resolution || '720p'),
        ratio: String(f.ratio || ''),
      },
    }
    patch(next)
    saveRemix(next)
    setModal('')
    setError('')
  }
  const generate = (
    node: IndependentNode | undefined,
    kind: 'video' | 'audio' = 'video'
  ) => {
    const err = remixError(state)
    if (err) {
      setError(err)
      return
    }
    if (pending) return
    let action = 'finished'
    if (node) action = kind === 'audio' ? 'narration' : 'shot'
    field('remixAction', action)
    field('activeStage', node?.id ?? '')
    field('remixGenerateAll', false)
    field('remixSelectedShotIds', '')
    field('remixShotStart', node ? Number(node.params?.start) : 0)
    field('remixShotEnd', node ? Number(node.params?.end) : 0)
    props.onRequestGenerate(kind)
  }
  const generateBatch = () => {
    if (pending) return
    const err = remixError(state)
    if (err) {
      setError(err)
      return
    }
    const ids = shots
      .filter((n) => selected.includes(n.id) && n.params?.method !== 'original')
      .map((n) => n.id)
    if (!ids.length) return
    field('activeStage', '')
    field('remixAction', 'shots')
    field('remixGenerateAll', true)
    field('remixSelectedShotIds', JSON.stringify(ids))
    props.onRequestGenerate('video')
  }
  const finish =
    latest(outputs, '', 'video') ??
    [...outputs].reverse().find((o) => o.kind === 'video' && !o.nodeId && o.url)
  const settings = (isNew: boolean) => {
    const sc = remixScope('d63aec6e')
    return (
      <div {...sc} className='bk-xj'>
        {isNew && (
          <section {...sc} className='bk-xj-zu'>
            <div {...sc} className='bk-xj-hang'>
              <span {...sc} className='bk-xj-biaoqian'>
                <b {...sc}>1</b>
                {t('remix.xinJian.shiPin')}
              </span>
            </div>
            <button
              {...sc}
              type='button'
              className='bk-xj-tuofang'
              disabled={pending}
              onClick={() =>
                props.onImportFile ? referenceInput.current?.click() : upload()
              }
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                importFile(e.dataTransfer.files[0], 'remix-reference')
              }}
            >
              <span {...sc} className='bk-xj-tuofang-tu'>
                <RemixIcon name='upload' size={26} />
              </span>
              <strong {...sc}>{t('remix.xinJian.dianJiShangChuan')}</strong>
              <em {...sc}>{t('remix.local.boundary')}</em>
            </button>
            {assetSelect(
              'video',
              reference ? remixMaterialId(reference) : '',
              chooseVideo,
              t('remix.xinJian.shiPin')
            )}
            {reference && (
              <RemixRange
                state={state}
                reference={reference}
                disabled={pending}
                change={field}
              />
            )}
          </section>
        )}
        <section {...sc} className='bk-xj-zu'>
          <div {...sc} className='bk-xj-hang'>
            <span {...sc} className='bk-xj-biaoqian'>
              <b {...sc}>2</b>
              {t('remix.xinJian.yaoQiu')}
            </span>
            <span {...sc} className='bk-xj-jishu'>
              {[...String(f.prompt ?? '')].length} / 1000
            </span>
          </div>
          <textarea
            {...sc}
            className='gs-shuru gs-gundong bk-xj-yaoqiu'
            maxLength={1000}
            value={String(f.prompt ?? '')}
            disabled={pending}
            placeholder={t('remix.xinJian.yaoQiuZhanWei')}
            aria-label={t('remix.xinJian.yaoQiu')}
            onChange={(e) => field('prompt', e.target.value)}
          />
        </section>
        <section {...sc} className='bk-xj-zu'>
          <div {...sc} className='bk-xj-hang'>
            <span {...sc} className='bk-xj-biaoqian'>
              <b {...sc}>3</b>
              {t('remix.xinJian.tiHuan')}
            </span>
            <span {...sc} className='bk-xj-tishi'>
              {t('remix.xinJian.tiHuanTiShi')}
            </span>
          </div>
          {replacementEditor()}
        </section>
        <section {...sc} className='bk-xj-zu'>
          <span {...sc} className='bk-xj-biaoqian'>
            <b {...sc}>4</b>
            {t('remix.xinJian.yinPin')}
          </span>
          {audioEditor()}
        </section>
        <section {...sc} className='bk-xj-zu'>
          <span {...sc} className='bk-xj-biaoqian'>
            <b {...sc}>5</b>
            {t('remix.xinJian.biLi')}
          </span>
          <div {...sc} className='bk-xj-bili'>
            {REMIX_RATIOS.map((r) => (
              <button
                {...sc}
                key={r}
                type='button'
                className={String(f.ratio ?? '') === r ? 'is-xuan' : ''}
                disabled={pending}
                onClick={() => field('ratio', r)}
              >
                {r || t('remix.xinJian.genSuiYuanShiPin')}
              </button>
            ))}
          </div>
        </section>
        <section {...sc} className='bk-xj-zu'>
          <label {...sc} className='bk-xj-zimu'>
            <span {...sc} className='bk-xj-zimu-tou'>
              <span {...sc} className='bk-xj-biaoqian'>
                <b {...sc}>6</b>
                {t('remix.xinJian.ziMu')}
              </span>
              <input
                {...sc}
                type='checkbox'
                checked={!!f.originalHasSubtitles}
                disabled={pending}
                onChange={(e) =>
                  field('originalHasSubtitles', e.target.checked)
                }
              />
            </span>
          </label>
        </section>
      </div>
    )
  }
  const replacementEditor = () => {
    const sc = remixScope('038b1083')
    return (
      <div {...sc} className='bk-th'>
        {replacements.map((r, index) => (
          <div {...sc} className='bk-th-xiang' key={r.id}>
            <div {...sc} className='bk-th-tuwai'>
              <div
                {...sc}
                className={`bk-th-tu ${r.params?.assetId ? 'is-you' : ''}`}
              >
                {props.materials.find(
                  (m) =>
                    m.kind === 'image' &&
                    remixMaterialId(m) === r.params?.assetId
                )?.url ? (
                  <img
                    {...sc}
                    src={
                      props.materials.find(
                        (m) => remixMaterialId(m) === r.params?.assetId
                      )?.url
                    }
                    alt={t('remix.tiHuan.canKaoTu')}
                  />
                ) : (
                  <RemixIcon name='film' />
                )}
                <span {...sc} className='bk-th-bianhao'>
                  R{index + 1}
                </span>
              </div>
              {assetSelect(
                'image',
                r.params?.assetId ?? '',
                (value) => nodeParams(r.id, { assetId: value }),
                `${t('remix.tiHuan.canKaoTu')} R${index + 1}`
              )}
            </div>
            <div {...sc} className='bk-th-ziduan'>
              <div {...sc} className='bk-th-hang'>
                <span {...sc} className='bk-th-biao'>
                  {t('remix.tiHuan.huanDiao')}
                </span>
                <div
                  {...sc}
                  className={`bk-th-mubiao ${reference ? 'you-kuang' : ''}`}
                >
                  <input
                    {...sc}
                    className='gs-shuru'
                    value={r.params?.target ?? ''}
                    maxLength={60}
                    disabled={pending}
                    placeholder={t('remix.tiHuan.muBiaoZhanWei')}
                    aria-label={`${t('remix.tiHuan.huanDiao')} R${index + 1}`}
                    onChange={(e) =>
                      nodeParams(r.id, { target: e.target.value })
                    }
                  />
                  {reference && (
                    <button
                      {...sc}
                      type='button'
                      className='bk-th-kuang'
                      disabled={pending}
                      onClick={() => setCropId(r.id)}
                    >
                      <RemixIcon name='scissors' />
                      <span {...sc}>{t('remix.tiHuan.kuangXuan')}</span>
                    </button>
                  )}
                </div>
                <button
                  {...sc}
                  type='button'
                  className='bk-th-shan'
                  disabled={pending}
                  aria-label={t('remix.tiHuan.shanChu')}
                  onClick={() =>
                    patch({ nodes: state.nodes.filter((n) => n.id !== r.id) })
                  }
                >
                  <RemixIcon name='trash' />
                </button>
              </div>
              <div {...sc} className='bk-th-hang'>
                <span {...sc} className='bk-th-biao'>
                  {t('remix.tiHuan.huanCheng')}
                </span>
                <input
                  {...sc}
                  className='gs-shuru bk-th-miaoshu'
                  value={r.params?.description ?? ''}
                  maxLength={200}
                  disabled={pending}
                  placeholder={t('remix.tiHuan.miaoShuBiTian')}
                  aria-label={`${t('remix.tiHuan.huanCheng')} R${index + 1}`}
                  onChange={(e) =>
                    nodeParams(r.id, { description: e.target.value })
                  }
                />
              </div>
              {r.params?.region && (
                <p {...sc} className='remix-note'>
                  {t('remix.local.crop')}
                </p>
              )}
            </div>
          </div>
        ))}
        {replacements.length < 6 && (
          <button
            {...sc}
            type='button'
            className='bk-th-jia'
            disabled={pending}
            onClick={() =>
              patch({
                nodes: [
                  ...state.nodes,
                  remixNode('remix-replacement', {
                    target: '',
                    description: '',
                  }),
                ],
              })
            }
          >
            <RemixIcon name='plus' />
            {t('remix.tiHuan.tianJia', { n: replacements.length, max: 6 })}
          </button>
        )}
      </div>
    )
  }
  const audioEditor = () => {
    const sc = remixScope('49d181e2'),
      mode = String(f.remixAudioMode ?? 'original'),
      audio = props.materials.find(
        (m) => m.kind === 'audio' && remixMaterialId(m) === f.remixAudioId
      )
    return (
      <div {...sc} className='bk-yp'>
        <div {...sc} className='bk-yp-moshi'>
          {(['original', 'replace', 'mute', 'clone'] as const).map(
            (m, index) => (
              <button
                {...sc}
                key={m}
                type='button'
                disabled={pending || m === 'clone'}
                title={m === 'clone' ? t('remix.local.clone') : undefined}
                className={mode === m ? 'is-xuan' : ''}
                onClick={() => field('remixAudioMode', m)}
              >
                <RemixIcon name='volume' />
                <strong {...sc}>
                  {t(
                    key(
                      `yinPin.${['yuanSheng', 'tiHuan', 'jingYin', 'keLong'][index]}`
                    )
                  )}
                </strong>
              </button>
            )
          )}
        </div>
        {mode === 'replace' && (
          <>
            <div {...sc} className='bk-yp-laiyuan'>
              <button
                {...sc}
                type='button'
                className='bk-yp-shang'
                disabled={pending}
                onClick={() =>
                  props.onImportFile ? audioInput.current?.click() : upload()
                }
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  importFile(e.dataTransfer.files[0], 'remix-audio')
                }}
              >
                <RemixIcon name='upload' />
                <strong {...sc}>{t('remix.yinPin.shangChuan')}</strong>
              </button>
              <button
                {...sc}
                type='button'
                className='bk-yp-shang'
                onClick={props.onOpenAssets}
              >
                <RemixIcon name='volume' />
                <strong {...sc}>{t('remix.yinPin.woDeYinYue')}</strong>
              </button>
            </div>
            {assetSelect(
              'audio',
              String(f.remixAudioId ?? ''),
              (value) => {
                field('remixAudioId', value)
                field('remixAudioStart', 0)
              },
              t('remix.xinJian.yinPin')
            )}
            {audio && (
              <>
                <audio
                  {...sc}
                  src={audio.url}
                  controls
                  preload='metadata'
                  onLoadedMetadata={(e) => {
                    const value = e.currentTarget.duration
                    if (
                      remixOwnerLive(owner) &&
                      Number.isFinite(value) &&
                      value > 0
                    ) {
                      patch({
                        materials: state.materials.map((m) =>
                          remixMaterialId(m) === remixMaterialId(audio)
                            ? { ...m, duration: value }
                            : m
                        ),
                      })
                    }
                  }}
                />
                <label {...sc} className='bk-yp-hang'>
                  <span {...sc}>{t('remix.yinPin.qiDian')}</span>
                  <input
                    {...sc}
                    type='number'
                    className='bk-yp-shuru'
                    min={0}
                    step='.1'
                    max={audio.duration}
                    value={Number(f.remixAudioStart) || 0}
                    disabled={pending}
                    onChange={(e) => {
                      const n = Number(e.target.value)
                      if (Number.isFinite(n)) {
                        field('remixAudioStart', Math.max(0, n))
                      }
                    }}
                  />
                </label>
              </>
            )}
          </>
        )}
        <p {...sc} className='bk-yp-tishi'>
          {t('remix.local.clone')}
        </p>
      </div>
    )
  }
  const home = () => {
    const sc = remixScope('a13e4c96'),
      hs = remixScope('38de2ef4'),
      ns = remixScope('9cf45b41'),
      cs = remixScope('966d0050')
    return (
      <div {...sc} className='bk-sy gs-gundong'>
        <section
          {...hs}
          className={`bk-hero${heroReady ? ' is-jinru' : ''}`}
          onMouseMove={(e) => sourceMotion(e, true)}
          onMouseLeave={(e) => sourceMotion(e, true, true)}
        >
          <div
            {...hs}
            className='bk-hero-ceng bk-hero-bj'
            style={{ '--shen': '8px' } as CSSProperties}
          >
            <img
              {...hs}
              src={`${marketing}/hero_bg.webp`}
              onLoad={() => setHeroReady(true)}
              onError={() => setHeroReady(true)}
              alt=''
              draggable={false}
            />
          </div>
          <div {...hs} className='bk-hero-guang' aria-hidden='true'>
            <span {...hs} className='bk-hero-guang-cheng' />
            <span {...hs} className='bk-hero-guang-huang' />
          </div>
          <div {...hs} className='bk-hero-zhezhao' aria-hidden='true' />
          <div
            {...hs}
            className='bk-hero-ceng bk-hero-jiaopian'
            style={{ '--shen': '12px' } as CSSProperties}
            aria-hidden='true'
          >
            <div {...hs} className='bk-hero-jiaopian-gun'>
              {Array.from({ length: 16 }, (_, i) => (
                <span
                  {...hs}
                  key={i}
                  style={
                    {
                      '--se':
                        i % 3 === 2
                          ? 'var(--bk-hero-huang)'
                          : 'var(--bk-hero-cheng)',
                    } as CSSProperties
                  }
                />
              ))}
            </div>
          </div>
          <div
            {...hs}
            className='bk-hero-ceng bk-hero-kalie'
            aria-hidden='true'
          >
            <div
              {...hs}
              className='bk-hero-ka bk-hero-ka--yuan'
              style={{ '--shen': '22px', '--xuan': '-7deg' } as CSSProperties}
            >
              <div {...hs} className='bk-hero-ka-nei'>
                <img
                  {...hs}
                  src={`${marketing}/ka_yuan.webp`}
                  alt=''
                  draggable={false}
                />
                <i {...hs} className='bk-hero-saomiao' />
                <span {...hs} className='bk-hero-ka-biao'>
                  {t('remix.anLi.yuan')}
                </span>
                <span {...hs} className='bk-hero-qiedian'>
                  {Array.from({ length: 5 }, (_, i) => (
                    <b {...hs} key={i} />
                  ))}
                </span>
              </div>
            </div>
            <span
              {...hs}
              className='bk-hero-jiantou'
              style={{ '--shen': '30px' } as CSSProperties}
            >
              <RemixIcon name='arrow' size={18} />
            </span>
            <div
              {...hs}
              className='bk-hero-ka bk-hero-ka--xin'
              style={{ '--shen': '40px', '--xuan': '5deg' } as CSSProperties}
            >
              <div {...hs} className='bk-hero-ka-nei'>
                <img
                  {...hs}
                  src={`${marketing}/ka_xin.webp`}
                  alt=''
                  draggable={false}
                />
                <span {...hs} className='bk-hero-ka-biao is-xin'>
                  {t('remix.anLi.xin')}
                </span>
              </div>
            </div>
          </div>
          <div {...hs} className='bk-hero-wen'>
            <span {...hs} className='bk-hero-biaoqian'>
              <span {...hs} className='bk-huomiao'>
                <i {...hs} />
                <i {...hs} />
                <i {...hs} />
              </span>
              {t('remix.shouYe.biaoQian')}
            </span>
            <h1 {...hs}>{t('remix.shouYe.biaoTi')}</h1>
            <p {...hs}>{t('remix.shouYe.fuBiaoTi')}</p>
            <div {...hs} className='bk-hero-caozuo'>
              <button
                {...hs}
                type='button'
                className='gs-anniu gs-anniu--zhu bk-hero-zhuanniu'
                onClick={openNew}
              >
                <RemixIcon name='upload' />
                {t('remix.shouYe.xinJian')}
              </button>
              <button
                {...hs}
                type='button'
                className='gs-anniu bk-hero-cianniu'
                onClick={() => setModal('tutorial')}
              >
                <RemixIcon />
                {t('remix.shouYe.kanJiaoCheng')}
              </button>
            </div>
            <ol {...hs} className='bk-hero-liucheng'>
              {['shangChuan', 'qiePian', 'tiHuan', 'chengPian'].map(
                (item, index) => (
                  <li {...hs} key={item}>
                    <span {...hs}>{index + 1}</span>
                    {t(key(`shouYe.liuCheng.${item}`))}
                  </li>
                )
              )}
            </ol>
          </div>
        </section>
        <section {...cs} className='bk-al bk-miaobian is-heng'>
          <div {...cs} className='bk-al-bofang'>
            <video
              {...cs}
              src={`${marketing}/jiaocheng/mg_duibi_10s.mp4`}
              poster={`${marketing}/jiaocheng/mg_poster.webp`}
              muted
              controls
              playsInline
              preload='none'
            />
            <span {...cs} className='bk-al-biao is-yuan'>
              {t('remix.anLi.yuan')}
            </span>
            <span {...cs} className='bk-al-biao is-xin'>
              {t('remix.anLi.xin')}
            </span>
          </div>
          <div {...cs} className='bk-al-wen'>
            <span {...cs} className='bk-al-biaoqian'>
              {t('remix.anLi.biaoQian')}
            </span>
            <h2 {...cs}>{t('remix.anLi.biaoTi')}</h2>
            <p {...cs}>{t('remix.anLi.shuoMing')}</p>
            <p {...cs} className='remix-note'>
              {t('remix.local.marketing')}
            </p>
            <ul {...cs} className='bk-al-shu'>
              {[
                ['2', 'jingTou'],
                ['2', 'tiHuan'],
                ['0:10', 'shiChang'],
                ['6.6', 'suanLi'],
              ].map(([value, label]) => (
                <li {...cs} key={label}>
                  <strong {...cs}>{value}</strong>
                  {t(key(`anLi.shu.${label}`))}
                </li>
              ))}
            </ul>
            <div {...cs} className='bk-al-caozuo'>
              <button
                {...cs}
                type='button'
                className='gs-anniu gs-anniu--zhu'
                onClick={() => setModal('tutorial')}
              >
                {t('remix.anLi.kanJiaoCheng')}
              </button>
              <button
                {...cs}
                type='button'
                className='gs-anniu gs-anniu--ci'
                onClick={openNew}
              >
                {t('remix.anLi.zhaoZheZuo')}
              </button>
            </div>
          </div>
          <div {...cs} className='bk-al-zhen'>
            {[1, 2].map((i) => (
              <div {...cs} className='bk-al-dui' key={i}>
                <img
                  {...cs}
                  src={`${marketing}/jiaocheng/mg_yuan${i}.webp`}
                  alt={t('remix.anLi.yuan')}
                />
                <img
                  {...cs}
                  src={`${marketing}/jiaocheng/mg_xin${i}.webp`}
                  alt={t('remix.anLi.xin')}
                />
              </div>
            ))}
          </div>
        </section>
        <section {...sc} className='bk-sy-nengli'>
          {['qiePian', 'tiHuan', 'chengPian'].map((item, index) => (
            <article
              {...ns}
              className='bk-nl bk-miaobian'
              key={item}
              onMouseMove={(e) => sourceMotion(e, false)}
              onMouseLeave={(e) => sourceMotion(e, false, true)}
            >
              <div {...ns} className='bk-nl-bj'>
                <img
                  {...ns}
                  src={`${marketing}/${['bg_qiepian', 'bg_tihuan', 'bg_chengpian'][index]}.webp`}
                  alt=''
                  loading='lazy'
                />
              </div>
              <div {...ns} className='bk-nl-zhezhao' aria-hidden='true' />
              <div {...ns} className='bk-nl-nei'>
                <span {...ns} className='bk-nl-hao'>
                  0{index + 1}
                </span>
                <span {...ns} className='bk-nl-tubiao'>
                  <RemixIcon
                    name={index === 0 ? 'scissors' : 'film'}
                    size={18}
                  />
                </span>
                <strong {...ns}>
                  {t(key(`shouYe.nengLi.${item}.biaoTi`))}
                </strong>
                <p {...ns}>{t(key(`shouYe.nengLi.${item}.miaoShu`))}</p>
                <ul {...ns}>
                  {['yi', 'er', 'san'].map((value) => (
                    <li {...ns} key={value}>
                      {t(key(`shouYe.nengLi.${item}.${value}`))}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </section>
        <section {...sc} className='bk-sy-qu'>
          <header {...sc} className='bk-sy-tou'>
            <h2 {...sc}>{t('remix.shouYe.woDeZuoPin')}</h2>
            <button
              {...sc}
              type='button'
              className='gs-anniu gs-anniu--ci gs-anniu--xiao'
              onClick={openNew}
            >
              <RemixIcon name='plus' />
              {t('remix.shouYe.xinJian')}
            </button>
          </header>
          {ownRuns.length ? (
            <div {...sc} className='bk-sy-lie'>
              {ownRuns.map((run) => {
                const ws = remixScope('e0abb400'),
                  snapshot = run.independent
                if (!isSourceIndependentSnapshot(snapshot)) return null
                const out = [...snapshot.outputs]
                  .reverse()
                  .find((o) => o.kind === 'video' && o.url)
                return (
                  <article {...ws} key={run.id} className='bk-zk bk-miaobian'>
                    <button
                      {...ws}
                      type='button'
                      className='remix-work-open'
                      onClick={() => selectRemix(run.id)}
                    >
                      <div {...ws} className='bk-zk-tu'>
                        {out?.url ? (
                          <video
                            {...ws}
                            src={out.url}
                            muted
                            preload='metadata'
                          />
                        ) : (
                          <RemixIcon name='film' size={34} />
                        )}
                      </div>
                      <div {...ws} className='bk-zk-zhezhao' />
                      <span
                        {...ws}
                        className={`bk-zk-zhuangtai is-${out ? 'wan' : 'dai'}`}
                      >
                        {t(
                          out
                            ? 'remix.shouYe.zhuangTai.yiChengPian'
                            : 'remix.shouYe.zhuangTai.zhiZuoZhong'
                        )}
                      </span>
                      <div {...ws} className='bk-zk-xinxi'>
                        <strong {...ws} className='bk-zk-biaoti'>
                          {String(
                            snapshot.form.title ||
                              run.input ||
                              t('remix.local.sample')
                          )}
                        </strong>
                        <span {...ws} className='bk-zk-fu'>
                          {remixShots(snapshot).length} ·{' '}
                          {String(
                            snapshot.form.ratio ||
                              t('remix.xinJian.genSuiYuanShiPin')
                          )}
                        </span>
                      </div>
                    </button>
                    <button
                      {...ws}
                      type='button'
                      className='bk-zk-shan'
                      aria-label={t('remix.shouYe.shanChuZuoPin')}
                      onClick={() => {
                        setDeletion(run.id)
                        setModal('delete')
                      }}
                    >
                      <RemixIcon name='trash' />
                    </button>
                  </article>
                )
              })}
            </div>
          ) : (
            <div {...sc} className='bk-sy-kong'>
              <img
                {...sc}
                className='bk-sy-kong-tu'
                src={`${marketing}/kong_zuopin.webp`}
                alt=''
              />
              <p {...sc}>{t('remix.shouYe.kongZuoPin')}</p>
              <button
                {...sc}
                type='button'
                className='gs-anniu gs-anniu--zhu'
                onClick={openNew}
              >
                {t('remix.shouYe.xinJian')}
              </button>
            </div>
          )}
        </section>
      </div>
    )
  }
  const editor = () => {
    const sc = remixScope('6e46c354'),
      cp = remixScope('75b50140')
    return (
      <div {...sc} className='bk-bj'>
        <header {...sc} className='bk-bj-ding'>
          <button
            {...sc}
            type='button'
            className='gs-anniu gs-anniu--wei'
            onClick={() => field('remixView', 'home')}
          >
            {t('remix.bianJi.fanHui')}
          </button>
          <input
            {...sc}
            className='bk-bj-biaoti gs-shuru'
            maxLength={50}
            aria-label={t('remix.bianJi.biaoTi')}
            value={String(f.title ?? '')}
            disabled={pending}
            onChange={(e) => field('title', e.target.value)}
          />
          <button
            {...sc}
            type='button'
            className='gs-anniu gs-anniu--ci'
            onClick={() => setModal('settings')}
          >
            {t('remix.bianJi.sheZhiTiHuan')}
          </button>
          <div {...sc} className='bk-bj-shezhi'>
            <select
              {...sc}
              className='gs-shuru'
              aria-label={t('remix.xinJian.biLi')}
              value={String(f.ratio ?? '')}
              disabled={pending}
              onChange={(e) => field('ratio', e.target.value)}
            >
              {REMIX_RATIOS.map((r) => (
                <option key={r} value={r}>
                  {r || t('remix.xinJian.genSuiYuanShiPin')}
                </option>
              ))}
            </select>
            <select
              {...sc}
              className='gs-shuru'
              aria-label={t('remix.local.resolution')}
              value={String(f.resolution ?? '720p')}
              disabled={pending}
              onChange={(e) => field('resolution', e.target.value)}
            >
              {REMIX_RESOLUTIONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </div>
          <button
            {...sc}
            type='button'
            className='gs-anniu gs-anniu--wei'
            onClick={() => setModal('tutorial')}
          >
            {t('remix.shouYe.kanJiaoCheng')}
          </button>
          <button
            {...sc}
            type='button'
            className='gs-anniu gs-anniu--ci'
            onClick={openNew}
          >
            {t('remix.shouYe.xinJian')}
          </button>
        </header>
        <div {...sc} className='bk-bj-ti'>
          <main {...sc} className='bk-bj-zhu gs-gundong'>
            <div {...sc} className='bk-bj-buzhou'>
              {['chuLi', 'shiPin'].map((item, index) => (
                <button
                  {...sc}
                  key={item}
                  type='button'
                  className={`bk-bj-buzhou-ka bk-miaobian is-${index === 0 ? 'wan' : 'dai'}`}
                  disabled={pending}
                  onClick={() => {
                    if (index === 0) setModal('settings')
                    else {
                      const node = shots.find(
                        (n) => n.params?.method !== 'original'
                      )
                      if (node) generate(node)
                    }
                  }}
                >
                  <span {...sc} className='bk-bj-buzhou-hao'>
                    {index + 1}
                  </span>
                  <span {...sc} className='bk-bj-buzhou-wen'>
                    <strong {...sc}>{t(key(`bianJi.buZhou.${item}`))}</strong>
                    <em {...sc}>{t('remix.local.sample')}</em>
                  </span>
                </button>
              ))}
            </div>
            <div {...sc} className='bk-bj-gongju'>
              <button
                {...sc}
                type='button'
                disabled={pending || !undo.length}
                className='gs-anniu gs-anniu--wei gs-anniu--xiao'
                onClick={() => {
                  const previous = undo.at(-1)
                  if (previous) {
                    patch({ nodes: previous })
                    setUndo((u) => u.slice(0, -1))
                  }
                }}
              >
                ↶
              </button>
              <label {...sc} className='bk-bj-quanxuan'>
                <input
                  {...sc}
                  type='checkbox'
                  checked={shots.length > 0 && selected.length === shots.length}
                  onChange={(e) =>
                    setSelected(e.target.checked ? shots.map((n) => n.id) : [])
                  }
                />
                {t('remix.bianJi.quanXuan')}
              </label>
            </div>
            <div {...sc} className='bk-bj-jinglie'>
              {shots.map((node, index) => shotCard(node, index))}
            </div>
            {!shots.length && (
              <button
                {...sc}
                type='button'
                className='gs-anniu gs-anniu--ci'
                onClick={() => setModal('new')}
              >
                {t('remix.local.prepare')}
              </button>
            )}
          </main>
          <aside {...sc} className='bk-bj-ce gs-gundong'>
            <section {...cp} className='bk-cp'>
              <header {...cp} className='bk-cp-tou'>
                <RemixIcon name='film' />
                <strong {...cp}>{t('remix.chengPian.biaoTi')}</strong>
                <button
                  {...cp}
                  type='button'
                  className='gs-anniu gs-anniu--wei gs-anniu--xiao bk-cp-lishi'
                  onClick={() => {
                    setHistoryNode('')
                    setModal('history')
                  }}
                >
                  {t('remix.chengPian.liShi')}
                </button>
              </header>
              {finish?.url && (
                <>
                  <div {...cp} className='bk-cp-bofang bk-cp-bofang--heng'>
                    <video
                      {...cp}
                      src={finish.url}
                      controls
                      playsInline
                      preload='metadata'
                    />
                  </div>
                  <div {...cp} className='bk-cp-caozuo'>
                    <a
                      {...cp}
                      className='gs-anniu gs-anniu--zhu'
                      href={finish.url}
                      download='remix-local.mp4'
                    >
                      {t('remix.chengPian.xiaZai')}
                    </a>
                    <button
                      {...cp}
                      type='button'
                      className='gs-anniu gs-anniu--ci'
                      onClick={() => {
                        setCompareNode('')
                        setModal('compare')
                      }}
                    >
                      {t('remix.jingTou.duiBi')}
                    </button>
                  </div>
                </>
              )}
              <div {...cp} className='bk-cp-tongji'>
                <span {...cp} className='is-sheng'>
                  <i {...cp} />
                  {shots.filter((n) => latest(outputs, n.id, 'video')).length}
                </span>
                <span {...cp} className='is-yuan'>
                  <i {...cp} />
                  {shots.filter((n) => n.params?.method === 'original').length}
                </span>
                <span {...cp} className='is-wei'>
                  <i {...cp} />
                  {
                    shots.filter(
                      (n) =>
                        n.params?.method !== 'original' &&
                        !latest(outputs, n.id, 'video')
                    ).length
                  }
                </span>
              </div>
              <div {...cp} className='bk-cp-tiaodai'>
                {shots.map((n) => (
                  <span
                    {...cp}
                    key={n.id}
                    className={
                      n.params?.method === 'original' ? 'is-yuan' : 'is-sheng'
                    }
                    style={{
                      flexGrow: Math.max(
                        0.3,
                        Number(n.params?.end) - Number(n.params?.start)
                      ),
                    }}
                  />
                ))}
              </div>
              <div {...cp} className='bk-cp-weiwan'>
                <span {...cp}>{t('remix.chengPian.weiWan')}</span>
                <div {...cp} className='bk-cp-qiehuan'>
                  {(['skip', 'original'] as const).map((v) => (
                    <button
                      {...cp}
                      type='button'
                      key={v}
                      disabled={pending}
                      className={
                        String(f.remixUnfinished ?? 'skip') === v
                          ? 'is-xuan'
                          : ''
                      }
                      onClick={() => field('remixUnfinished', v)}
                    >
                      {t(
                        v === 'skip'
                          ? 'remix.chengPian.tiaoGuo'
                          : 'remix.chengPian.yuanPianBuWei'
                      )}
                    </button>
                  ))}
                </div>
              </div>
              <button
                {...cp}
                type='button'
                className='bk-cp-yinpin'
                onClick={() => setModal('audio')}
              >
                <RemixIcon name='volume' />
                {t('remix.xinJian.yinPin')}
              </button>
              <button
                {...cp}
                type='button'
                className='gs-anniu gs-anniu--zhu bk-cp-hecheng'
                disabled={pending || !shots.length}
                onClick={() => generate(undefined)}
              >
                {t('remix.chengPian.heCheng')}
              </button>
              <p {...cp} className='bk-cp-shuoming'>
                {t('remix.local.assembly')}
              </p>
            </section>
            <section {...sc} className='bk-bj-moxing'>
              <header {...sc}>
                <RemixIcon name='film' />
                <strong {...sc}>{t('remix.local.model')}</strong>
              </header>
              <select
                {...sc}
                className='gs-shuru'
                aria-label={t('remix.local.model')}
                disabled={pending}
                value={String(
                  f['model.video'] ??
                    MODELS.find((m) => m.category === 'video')?.id ??
                    ''
                )}
                onChange={(e) => field('model.video', e.target.value)}
              >
                {MODELS.filter((m) => m.category === 'video').map((m) => (
                  <option value={m.id} key={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <p {...sc}>{t('remix.local.boundary')}</p>
            </section>
          </aside>
          {selected.length > 0 && (
            <div {...sc} className='bk-bj-piliang'>
              <span {...sc}>
                {t('remix.bianJi.yiXuan', { n: selected.length })}
              </span>
              <button
                {...sc}
                type='button'
                className='gs-anniu gs-anniu--zhu gs-anniu--xiao'
                disabled={
                  pending ||
                  !shots.some(
                    (n) =>
                      selected.includes(n.id) && n.params?.method !== 'original'
                  )
                }
                onClick={generateBatch}
              >
                {t('remix.bianJi.piLiang.shiPin')}
              </button>
              <select
                {...sc}
                className='gs-shuru'
                aria-label={t('remix.bianJi.piLiang.sheFangShi')}
                disabled={pending}
                value=''
                onChange={(e) => {
                  const method = e.target.value
                  if (!['reference', 'original'].includes(method)) return
                  patch({
                    nodes: state.nodes.map((n) =>
                      selected.includes(n.id)
                        ? { ...n, params: { ...n.params, method } }
                        : n
                    ),
                  })
                }}
              >
                <option value=''>{t('remix.bianJi.piLiang.sheFangShi')}</option>
                <option value='reference'>
                  {t('remix.bianJi.buZhou.shiPin')}
                </option>
                <option value='original'>
                  {t('remix.jingTou.yanYongYuanPian')}
                </option>
              </select>
              <button
                {...sc}
                type='button'
                className='gs-anniu gs-anniu--wei gs-anniu--xiao'
                onClick={() => setSelected([])}
              >
                {t('remix.bianJi.piLiang.quXiao')}
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }
  const shotCard = (node: IndependentNode, index: number) => {
    const sc = remixScope('48ca5c9e'),
      tc = remixScope('8c2c896e'),
      video = latest(outputs, node.id, 'video'),
      audio = latest(outputs, node.id, 'audio'),
      method = node.params?.method ?? 'reference'
    return (
      <article
        {...sc}
        className={`bk-jt ${selected.includes(node.id) ? 'is-gou' : ''} ${method === 'original' ? 'is-yuan' : ''}`}
        key={node.id}
      >
        <div {...sc} className='bk-jt-zuo'>
          <label {...sc} className='bk-jt-gou'>
            <input
              {...sc}
              type='checkbox'
              checked={selected.includes(node.id)}
              onChange={(e) =>
                setSelected((a) =>
                  e.target.checked
                    ? [...a, node.id]
                    : a.filter((id) => id !== node.id)
                )
              }
            />
            <span {...sc}>{index + 1}</span>
          </label>
          <span {...sc} className='bk-jt-miao'>
            {(Number(node.params?.end) - Number(node.params?.start)).toFixed(1)}
            s
          </span>
        </div>
        <div {...sc} className='bk-jt-dui'>
          <figure {...sc} className='bk-jt-tu is-heng'>
            <video
              {...sc}
              src={reference?.url}
              muted
              controls
              playsInline
              preload='metadata'
              onLoadedMetadata={(e) => {
                e.currentTarget.currentTime = Number(node.params?.start) || 0
              }}
              onTimeUpdate={(e) => {
                if (e.currentTarget.currentTime >= Number(node.params?.end)) {
                  e.currentTarget.pause()
                }
              }}
            />
            <figcaption {...sc}>{t('remix.anLi.yuan')}</figcaption>
          </figure>
          <span {...sc} className='bk-jt-jiantou'>
            <RemixIcon name='arrow' />
          </span>
          <figure {...sc} className='bk-jt-tu is-xin is-heng'>
            {(method === 'original' ? reference?.url : video?.url) ? (
              <video
                {...sc}
                src={method === 'original' ? reference?.url : video?.url}
                controls
                muted
                playsInline
                preload='metadata'
              />
            ) : (
              <div {...sc} className='bk-jt-dai'>
                <RemixIcon name='film' />
                <span {...sc}>{t('remix.jingTou.daiShengCheng')}</span>
              </div>
            )}
            <figcaption {...sc}>
              {t(
                method === 'original'
                  ? 'remix.jingTou.yanYongYuanPian'
                  : 'remix.anLi.xin'
              )}
            </figcaption>
          </figure>
        </div>
        <div {...sc} className='bk-jt-zhong'>
          <textarea
            {...sc}
            className='gs-shuru gs-gundong bk-jt-shibie-shuru'
            maxLength={600}
            disabled={pending}
            value={node.params?.recognition ?? ''}
            placeholder={t('remix.jingTou.shiBieZhanWei')}
            aria-label={`${t('remix.jingTou.shiBieZhanWei')} ${index + 1}`}
            onChange={(e) =>
              nodeParams(node.id, { recognition: e.target.value })
            }
          />
          <textarea
            {...sc}
            className='gs-shuru gs-gundong bk-jt-miaoshu'
            maxLength={1000}
            disabled={pending}
            value={node.text}
            placeholder={t('remix.jingTou.buChongZhanWei')}
            aria-label={`${t('remix.jingTou.buChongZhanWei')} ${index + 1}`}
            onChange={(e) => updateNode(node.id, { text: e.target.value })}
          />
          <div {...tc} className='bk-tc'>
            <textarea
              {...tc}
              className='gs-shuru gs-gundong bk-tc-shuru'
              maxLength={1000}
              disabled={pending}
              value={node.params?.dialogue ?? ''}
              placeholder={t('remix.taiCi.zhanWei')}
              aria-label={`${t('remix.taiCi.zhanWei')} ${index + 1}`}
              onChange={(e) =>
                nodeParams(node.id, { dialogue: e.target.value })
              }
            />
            <div {...tc} className='bk-tc-caozuo'>
              <button
                {...tc}
                type='button'
                className='gs-anniu gs-anniu--ci gs-anniu--xiao'
                disabled={pending || !node.params?.dialogue?.trim()}
                onClick={() => generate(node, 'audio')}
              >
                {t('remix.taiCi.peiYinAn')}
              </button>
              {audio?.url && (
                <audio {...tc} src={audio.url} controls preload='metadata' />
              )}
            </div>
            <p {...tc}>{t('remix.local.dialogue')}</p>
          </div>
          <div {...sc} className='bk-jt-xuan'>
            <div {...sc} className='bk-jt-fangshi'>
              {['reference', 'original'].map((v) => (
                <button
                  {...sc}
                  type='button'
                  key={v}
                  className={v === method ? 'is-xuan' : ''}
                  disabled={pending}
                  onClick={() => nodeParams(node.id, { method: v })}
                >
                  {t(
                    v === 'original'
                      ? 'remix.jingTou.yanYongYuanPian'
                      : 'remix.bianJi.buZhou.shiPin'
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div {...sc} className='bk-jt-you'>
          <div {...sc} className='bk-jt-xiang'>
            <span {...sc} className='bk-jt-xiang-biaoti'>
              {t('remix.bianJi.buZhou.shiPin')}
            </span>
            <span {...remixScope('8dfb8873')} className='bk-zt'>
              {t(
                video
                  ? 'remix.shouYe.zhuangTai.yiChengPian'
                  : 'remix.jingTou.daiShengCheng'
              )}
            </span>
            <div {...sc} className='bk-jt-xiang-caozuo'>
              <button
                {...sc}
                type='button'
                className='gs-anniu gs-anniu--wei gs-anniu--xiao'
                onClick={() => {
                  setHistoryNode(node.id)
                  setModal('history')
                }}
                aria-label={t('remix.jingTou.liShi')}
              >
                <RemixIcon name='history' />
              </button>
              {video?.url && (
                <>
                  <a
                    {...sc}
                    className='gs-anniu gs-anniu--wei gs-anniu--xiao'
                    href={video.url}
                    download={`remix-shot-${index + 1}.mp4`}
                    aria-label={t('remix.jingTou.xiaZai')}
                  >
                    <RemixIcon name='download' />
                  </a>
                  <button
                    {...sc}
                    type='button'
                    className='gs-anniu gs-anniu--wei gs-anniu--xiao'
                    aria-label={t('remix.jingTou.duiBi')}
                    onClick={() => {
                      setCompareNode(node.id)
                      setModal('compare')
                    }}
                  >
                    <RemixIcon />
                  </button>
                </>
              )}
              <button
                {...sc}
                type='button'
                className='gs-anniu gs-anniu--ci gs-anniu--xiao'
                disabled={pending || method === 'original'}
                onClick={() => generate(node)}
              >
                {t(
                  video ? 'remix.jingTou.chongXin' : 'remix.jingTou.shengCheng'
                )}
              </button>
            </div>
          </div>
          <div {...sc} className='bk-jt-gengduo'>
            <button
              {...sc}
              type='button'
              className='gs-anniu gs-anniu--wei gs-anniu--xiao'
              disabled={
                pending ||
                Number(node.params?.end) - Number(node.params?.start) < 2
              }
              aria-label={t('remix.jingTou.chaiFenShuoMing')}
              onClick={() => editShots(remixSplit(state, node.id))}
            >
              <RemixIcon name='scissors' />
            </button>
            <button
              {...sc}
              type='button'
              className='gs-anniu gs-anniu--wei gs-anniu--xiao'
              disabled={pending || index === shots.length - 1}
              aria-label={t('remix.jingTou.heBingShuoMing')}
              onClick={() => editShots(remixMerge(state, node.id))}
            >
              <RemixIcon name='plus' />
            </button>
          </div>
        </div>
      </article>
    )
  }
  const compareOutput = compareNode
    ? latest(outputs, compareNode, 'video')
    : finish
  const history = outputs.filter(
    (o) => o.kind === 'video' && o.url && (o.nodeId ?? '') === historyNode
  )
  return (
    <div {...s} className='bk-yemian remix-workspace'>
      <input
        ref={referenceInput}
        hidden
        type='file'
        accept='video/*'
        onChange={(e) => {
          importFile(e.currentTarget.files?.[0], 'remix-reference')
          e.currentTarget.value = ''
        }}
      />
      <input
        ref={audioInput}
        hidden
        type='file'
        accept='.mp3,.wav,.m4a,.aac,.flac,.ogg,audio/*'
        onChange={(e) => {
          importFile(e.currentTarget.files?.[0], 'remix-audio')
          e.currentTarget.value = ''
        }}
      />
      <p {...s} className='remix-boundary'>
        {t('remix.local.boundary')}
      </p>
      {pending && (
        <p {...s} role='status' className='remix-boundary'>
          {t('remix.local.pending')}
        </p>
      )}
      {error && (
        <p {...s} role='alert' className='remix-error'>
          {t(key(error))}
        </p>
      )}
      {view ? editor() : home()}
      {reference && (
        <video
          className='remix-metadata-probe'
          key={reference.id}
          src={reference.url}
          preload='metadata'
          muted
          aria-hidden='true'
          onLoadedMetadata={(e) => {
            const n = e.currentTarget.duration
            if (
              !remixOwnerLive(owner) ||
              pending ||
              !Number.isFinite(n) ||
              n <= 0
            ) {
              return
            }
            const old = reference.duration
            if (old === n) return
            patch({
              materials: state.materials.map((m) =>
                remixMaterialId(m) === remixMaterialId(reference)
                  ? { ...m, duration: n }
                  : m
              ),
              form: {
                ...f,
                start: Math.min(Number(f.start) || 0, Math.max(0, n - 0.1)),
                end: Math.min(Number(f.end) || n, n),
              },
            })
          }}
        />
      )}
      {(modal === 'new' || modal === 'settings') && (
        <RemixPopup
          scope='d63aec6e'
          title={t(
            modal === 'new' ? 'remix.xinJian.biaoTi' : 'remix.xinJian.tiHuan'
          )}
          open
          onClose={closeModal}
          footer={
            <>
              <button
                type='button'
                className='gs-anniu gs-anniu--wei'
                onClick={closeModal}
              >
                {t('remix.xinJian.quXiao')}
              </button>
              <button
                type='button'
                className='gs-anniu gs-anniu--zhu'
                disabled={pending}
                onClick={() => {
                  if (modal === 'new') prepare()
                  else {
                    const err = remixError(state)
                    if (err) setError(err)
                    else setModal('')
                  }
                }}
              >
                {t(
                  modal === 'new'
                    ? 'remix.xinJian.chuangJian'
                    : 'remix.local.saved'
                )}
              </button>
            </>
          }
        >
          {settings(modal === 'new')}
          {modal === 'new' && (
            <p className='remix-note'>{t('remix.local.prepare')}</p>
          )}
        </RemixPopup>
      )}
      {modal === 'audio' && (
        <RemixPopup
          scope='49d181e2'
          title={t('remix.xinJian.yinPin')}
          open
          onClose={closeModal}
        >
          {audioEditor()}
        </RemixPopup>
      )}
      {cropId && reference && (
        <RemixCrop
          key={cropId}
          url={reference.url}
          onClose={() => setCropId('')}
          onImportFile={props.onImportFile}
          onSave={(box) => nodeParams(cropId, { region: JSON.stringify(box) })}
        />
      )}
      {modal === 'compare' && (
        <RemixPopup
          scope='274fe62d'
          title={t('remix.jingTou.duiBi')}
          open
          onClose={closeModal}
        >
          <div {...remixScope('274fe62d')} className='bk-db'>
            <figure {...remixScope('274fe62d')}>
              <figcaption {...remixScope('274fe62d')}>
                {t('remix.anLi.yuan')}
              </figcaption>
              <video
                {...remixScope('274fe62d')}
                className='bk-db-shipin'
                src={reference?.url}
                controls
                playsInline
                muted
              />
            </figure>
            <figure {...remixScope('274fe62d')}>
              <figcaption {...remixScope('274fe62d')} className='is-xin'>
                {t('remix.anLi.xin')}
              </figcaption>
              <video
                {...remixScope('274fe62d')}
                className='bk-db-shipin'
                src={compareOutput?.url}
                controls
                playsInline
                muted={f.remixAudioMode === 'mute'}
              />
            </figure>
          </div>
          <p className='remix-note'>{t('remix.local.assembly')}</p>
        </RemixPopup>
      )}
      {modal === 'history' && (
        <RemixPopup
          scope='c16eb655'
          title={t('remix.liShi.chengPianBiaoTi')}
          open
          onClose={closeModal}
        >
          <div {...remixScope('c16eb655')} className='bk-ls-lie gs-gundong'>
            {history.length ? (
              history.map((o, index) => (
                <div
                  {...remixScope('c16eb655')}
                  className='bk-ls-xiang'
                  key={o.id}
                >
                  <video
                    {...remixScope('c16eb655')}
                    src={o.url}
                    controls
                    playsInline
                    preload='metadata'
                  />
                  <strong {...remixScope('c16eb655')}>
                    {t('remix.local.version', { n: index + 1 })}
                  </strong>
                  <a
                    {...remixScope('c16eb655')}
                    className='gs-anniu gs-anniu--wei'
                    href={o.url}
                    download='remix-version.mp4'
                  >
                    {t('remix.chengPian.xiaZai')}
                  </a>
                  <button
                    {...remixScope('c16eb655')}
                    type='button'
                    disabled={pending}
                    className='gs-anniu gs-anniu--ci'
                    onClick={() => {
                      patch({
                        outputs: [...outputs.filter((v) => v.id !== o.id), o],
                      })
                      setModal('')
                    }}
                  >
                    {t('remix.liShi.shiYong')}
                  </button>
                </div>
              ))
            ) : (
              <p {...remixScope('c16eb655')}>{t('remix.liShi.kong')}</p>
            )}
          </div>
          <button
            type='button'
            className='gs-anniu gs-anniu--wei'
            onClick={props.onOpenHistory}
          >
            {t('remix.shouYe.woDeZuoPin')}
          </button>
        </RemixPopup>
      )}
      {modal === 'tutorial' && (
        <RemixPopup
          scope='72c98089'
          title={t('remix.jiaoCheng.biaoTi')}
          open
          onClose={closeModal}
          footer={
            <>
              <button
                type='button'
                className='gs-anniu gs-anniu--wei'
                disabled={tutorialStep === 0}
                onClick={() => setTutorialStep((v) => v - 1)}
              >
                {t('remix.jiaoCheng.shangYiBu')}
              </button>
              <button
                type='button'
                className='gs-anniu gs-anniu--ci'
                disabled={tutorialStep === 3}
                onClick={() => setTutorialStep((v) => v + 1)}
              >
                {t('remix.jiaoCheng.xiaYiBu')}
              </button>
              <button
                type='button'
                className='gs-anniu gs-anniu--zhu'
                onClick={openNew}
              >
                {t('remix.anLi.zhaoZheZuo')}
              </button>
            </>
          }
        >
          <div {...remixScope('72c98089')} className='bk-jc'>
            <ol {...remixScope('72c98089')} className='bk-jc-dao'>
              {['shangChuan', 'qiePian', 'tiHuan', 'chengPian'].map(
                (item, index) => (
                  <li {...remixScope('72c98089')} key={item}>
                    <button
                      type='button'
                      className={`gs-anniu ${tutorialStep === index ? 'is-xuan' : ''}`}
                      onClick={() => setTutorialStep(index)}
                    >
                      {index + 1} {t(key(`shouYe.liuCheng.${item}`))}
                    </button>
                  </li>
                )
              )}
            </ol>
            <video
              {...remixScope('72c98089')}
              src={`${marketing}/jiaocheng/${tutorialStep === 3 ? 'mg_chengpian_10s.mp4' : 'mg_duibi_10s.mp4'}`}
              poster={`${marketing}/jiaocheng/mg_poster.webp`}
              controls
              playsInline
              preload='none'
            />
            <p {...remixScope('72c98089')}>{t('remix.local.marketing')}</p>
            <p {...remixScope('72c98089')}>{t('remix.local.boundary')}</p>
          </div>
        </RemixPopup>
      )}
      {modal === 'delete' && (
        <RemixPopup
          scope='a13e4c96'
          title={t('remix.shouYe.shanChuZuoPin')}
          open
          onClose={closeModal}
          footer={
            <>
              <button
                type='button'
                className='gs-anniu gs-anniu--wei'
                onClick={closeModal}
              >
                {t('remix.xinJian.quXiao')}
              </button>
              <button
                type='button'
                className='gs-anniu gs-anniu--zhu'
                onClick={() => {
                  deleteRemix(deletion)
                  setModal('')
                }}
              >
                {t('remix.shouYe.shanChu')}
              </button>
            </>
          }
        >
          <p>
            {t('remix.shouYe.shanChuNeiRong', {
              ming: runs.find((r) => r.id === deletion)?.input ?? '',
            })}
          </p>
        </RemixPopup>
      )}
    </div>
  )
}
