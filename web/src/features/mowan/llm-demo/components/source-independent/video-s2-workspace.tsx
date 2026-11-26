import {
  BookOpen,
  Clock3,
  Image as ImageIcon,
  Plus,
  Settings2,
  X,
} from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'

import { MODELS } from '../../data/catalog'
import type {
  IndependentNode,
  IndependentOutput,
} from '../../data/source-independent-state'
import type { SourceVideoS2MessageKey } from '../../i18n/source-video-s2-messages'
import { extensionForMime } from '../../lib/format'
import { useT } from '../common'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'
import {
  videoS2Count,
  videoS2Defaults,
  videoS2Gate,
  videoS2ImageId,
  videoS2Images,
  videoS2OwnerCurrent,
  videoS2Plans,
  videoS2StringIds,
  videoS2Style,
  videoS2Options,
  videoS2Answers,
  videoS2VideoParams,
} from './video-s2-helpers'
import { VideoS2Panels } from './video-s2-panels'
import { VideoS2Starter } from './video-s2-starter'

import '../../source-image-original.css'
import '../../source-video-s2-original.css'
import '../../source-video-s2-starter.css'
import '../../source-video-s2-workspace.css'

const scope = (id: string) => ({ [`data-v-${id}`]: '' })
const page = scope('6af7557e'),
  canvas = scope('f7238d5c'),
  dialogue = scope('3715e595'),
  reference = scope('a1123f65'),
  shot = scope('80e6c0ac'),
  stage = scope('f478bd81')
export interface VideoS2WorkspaceProps extends IndependentFamilyProps {
  onOpenUpload: () => void
  onOpenAssets: () => void
  onOpenHistory: () => void
  onStartTask?: () => void
  onNewTask?: () => void
  onCancelTask?: () => void
  isUploading?: boolean
  ownerKey: string
}
export function VideoS2Workspace(props: VideoS2WorkspaceProps) {
  return <VideoS2Session key={props.ownerKey} {...props} />
}
function VideoS2Session(props: VideoS2WorkspaceProps) {
  const { t, n } = useT()
  const p = (key: string, params?: Record<string, string | number>) =>
    t(`agent.shiPinS2.${key}` as SourceVideoS2MessageKey, params)
  const form = videoS2Defaults(props.state.form, {
    chat: MODELS.find((model) => model.category === 'chat')?.id ?? '',
    image: MODELS.find((model) => model.category === 'image')?.id ?? '',
    video: MODELS.find((model) => model.category === 'video')?.id ?? '',
  })
  const images = videoS2Images(props.materials),
    busy = !!props.isUploading || props.runStatus === 'pending'
  const alive = useRef(true),
    owner = useRef(props.ownerKey),
    busyRef = useRef(busy)
  busyRef.current = busy
  owner.current = props.ownerKey
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const current = () =>
    videoS2OwnerCurrent(props.ownerKey, owner.current, alive.current)
  const writable = () => current() && !busyRef.current
  const [settings, setSettings] = useState(false),
    [guide, setGuide] = useState(false),
    [floating, setFloating] = useState(false)
  const [viewer, setViewer] = useState<IndependentOutput | null>(null),
    [deleteOutput, setDeleteOutput] = useState('')
  const [chat, setChat] = useState(''),
    [feedback, setFeedback] = useState(''),
    [error, setError] = useState('')
  const [readTab, setReadTab] = useState<string | null>(null)
  const [editingPrompt, setEditingPrompt] = useState<{
    id: string
    text: string
  } | null>(null)
  const canceledEdit = useRef(false)
  const branch = videoS2Gate(form.videoS2Gate)
  const referenceNodes = props.state.nodes.filter(
    (node) => node.stage === 's2-reference'
  )
  const shotNodes = props.state.nodes.filter((node) => node.stage === 's2-shot')
  const costumeNodes = props.state.nodes.filter(
    (node) => node.stage === 's2-costume'
  )
  const referenceOutputs = props.state.outputs.filter(
    (output) =>
      output.kind === 'image' &&
      referenceNodes.some((node) => node.id === output.nodeId)
  )
  const costumeOutputs = props.state.outputs.filter(
    (output) =>
      output.kind === 'image' &&
      costumeNodes.some((node) => node.id === output.nodeId)
  )
  const videos = props.state.outputs.filter((output) => output.kind === 'video')
  const selected = videoS2StringIds(form.videoS2SelectedPlansJSON)
  const chosenReference = videoS2StringIds(
    form.videoS2ReferenceChoicesJSON,
    referenceOutputs.map((output) => output.id)
  )
  const activeTab = readTab ?? String(form.videoS2CanvasTab ?? 'shangchuan')
  const selectTab = (id: string) => {
    if (current()) {
      setReadTab(id)
      if (writable()) props.field('videoS2CanvasTab', id)
    }
  }
  const field = (key: string, value: string | number | boolean) => {
    if (writable()) props.field(key, value)
  }
  const patchForm = (values: typeof form) => {
    if (writable()) props.patch({ form: { ...props.state.form, ...values } })
  }
  const patchNode = (id: string, values: Partial<IndependentNode>) => {
    if (!writable()) return
    props.patch({
      nodes: props.state.nodes.map((node) =>
        node.id === id ? { ...node, ...values } : node
      ),
    })
  }
  const toggle = (key: string, id: string) => {
    if (!writable()) return
    const list = videoS2StringIds(form[key])
    field(
      key,
      JSON.stringify(
        list.includes(id) ? list.filter((value) => value !== id) : [...list, id]
      )
    )
  }
  const start = () => {
    if (!writable()) return
    if (images.length < 1 || images.length > 9) {
      setError(p('dianshang.qiShiYe.shangPinTuBiChuan'))
      return
    }
    setError('')
    props.patch({
      form: {
        ...form,
        videoS2Started: true,
        videoS2Gate: 'questions',
        videoS2CanvasTab: 'shangchuan',
      },
    })
    props.onStartTask?.()
  }
  const newTask = () => {
    if (current()) props.onNewTask?.()
  }
  const request = (
    kind: 'image' | 'video',
    ids: string[],
    target: 'reference' | 'costume' | 'video'
  ) => {
    if (!writable() || !ids.length) return
    const nodes = props.state.nodes.filter((node) => ids.includes(node.id))
    if (nodes.length !== ids.length) return
    props.patch({
      form: {
        ...props.state.form,
        videoS2GenerateTarget: target,
        videoS2SelectedPlansJSON: JSON.stringify(ids),
        videoS2CanvasTab: target === 'video' ? 'chengpian' : 'cankaotu',
      },
    })
    setReadTab(target === 'video' ? 'chengpian' : 'cankaotu')
    props.onRequestGenerate(kind)
  }
  const makeReferences = () => {
    if (!writable()) return
    const nodes = videoS2Plans(
      'reference',
      images.length,
      String(form.prompt ?? '') || t('videoS2.sampleReference'),
      form,
      images.map(videoS2ImageId)
    )
    props.patch({
      nodes: [
        ...props.state.nodes.filter((node) => node.stage !== 's2-reference'),
        ...nodes,
      ],
      form: {
        ...props.state.form,
        videoS2Gate: 'reference-plan',
        videoS2CanvasTab: 'cankaotu',
        videoS2SelectedPlansJSON: JSON.stringify(nodes.map((node) => node.id)),
      },
    })
    setReadTab('cankaotu')
  }
  const makeShots = () => {
    if (!writable() || !chosenReference.length) return
    const nodes = videoS2Plans(
      'shot',
      videoS2Count(form.videoS2Count),
      String(form.prompt ?? '') || t('videoS2.sampleShot'),
      form,
      images.map(videoS2ImageId)
    ).map((node) => ({
      ...node,
      params: {
        ...node.params,
        referenceIds: JSON.stringify(
          chosenReference.map(
            (id) =>
              referenceOutputs.find((output) => output.id === id)?.assetId || id
          )
        ),
      },
    }))
    props.patch({
      nodes: [
        ...props.state.nodes.filter((node) => node.stage !== 's2-shot'),
        ...nodes,
      ],
      form: {
        ...props.state.form,
        videoS2Gate: 'shots',
        videoS2CanvasTab: 'jingtou',
        videoS2SelectedPlansJSON: JSON.stringify(nodes.map((node) => node.id)),
      },
    })
    setReadTab('jingtou')
  }
  const makeCostume = () => {
    if (!writable() || !refsReady) return
    if (costumeNodes.length) {
      request(
        'image',
        costumeNodes.map((node) => node.id),
        'costume'
      )
      return
    }
    const base = videoS2Plans(
      'reference',
      1,
      t('videoS2.costume'),
      form,
      images.map(videoS2ImageId)
    )[0]
    if (!base) return
    const node = {
      ...base,
      stage: 's2-costume',
      params: {
        ...base.params,
        referenceIds: JSON.stringify(
          chosenReference.map(
            (id) =>
              referenceOutputs.find((output) => output.id === id)?.assetId || id
          )
        ),
      },
    }
    props.patch({
      nodes: [...props.state.nodes, node],
      form: {
        ...props.state.form,
        videoS2GenerateTarget: 'costume',
        videoS2SelectedPlansJSON: JSON.stringify([node.id]),
        videoS2CanvasTab: 'cankaotu',
      },
    })
    setReadTab('cankaotu')
    props.onRequestGenerate('image')
  }
  const refsReady =
    chosenReference.length > 0 &&
    chosenReference.every((id) =>
      referenceOutputs.some((output) => output.id === id && output.url)
    )
  const chatSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!writable() || !chat.trim()) return
    props.patch({
      form: {
        ...props.state.form,
        prompt: [String(form.prompt ?? ''), chat.trim()]
          .filter(Boolean)
          .join('\n'),
        videoS2Feedback: chat.trim(),
      },
    })
    setChat('')
  }
  const removeImage = (id: string) => {
    if (!writable()) return
    props.patch({
      materials: props.materials.filter((item) => videoS2ImageId(item) !== id),
    })
  }
  const tabInfo = [
    ['shangchuan', 'tabShangChuan', images.length],
    ['fenxi', 'tabFenXi', form.videoS2Started ? 1 : 0],
    ['cankaotu', 'tabCanKaoTu', referenceOutputs.length],
    ['jingtou', 'tabJingTou', shotNodes.length],
    ['chengpian', 'tabChengPian', videos.length],
  ] as const
  function mediaGrid(
    outputs: IndependentOutput[],
    kind: 'reference' | 'costume' | 'video'
  ) {
    if (!outputs.length) {
      return (
        <div className='sps2-hb-kong' {...canvas}>
          {busy ? p('huaBu.shengChengZhong') : p('huaBu.kongChengPian')}
        </div>
      )
    }
    return (
      <div
        className='spgz-wangge spgz-wangge-ziyingying'
        style={{ '--spgz-lie': 0, '--spgz-cell-min': '13rem' } as CSSProperties}
        {...scope('70b12ae4')}
      >
        {outputs.map((output, index) => (
          <div
            key={output.id}
            className='spgz-gezi spgz-gezi-wancheng'
            style={{
              aspectRatio:
                form.videoS2Direction === '横屏' ? '16 / 9' : '9 / 16',
              animationDelay: `${Math.min(index, 12) * 40}ms`,
            }}
            {...scope('70b12ae4')}
          >
            <div className='spgz-zuoshang-qu' {...scope('70b12ae4')}>
              <span className='spgz-bianhao' {...scope('70b12ae4')}>
                {n(index + 1)}
              </span>
            </div>
            {output.kind === 'video' ? (
              <video
                className='spgz-fengmian spgz-yijiazai'
                src={output.url}
                preload='metadata'
                muted
                playsInline
                {...scope('70b12ae4')}
              />
            ) : (
              <img
                className='spgz-fengmian spgz-yijiazai'
                src={output.url}
                alt={output.text ?? ''}
                loading='lazy'
                {...scope('70b12ae4')}
              />
            )}
            <Button
              variant='ghost'
              className='spgz-bofang-niu'
              aria-label={`${p('huaBu.fangDa')} ${n(index + 1)}`}
              onClick={() => setViewer(output)}
              {...scope('70b12ae4')}
            >
              <svg
                viewBox='0 0 24 24'
                width='20'
                height='20'
                fill='currentColor'
                aria-hidden='true'
                {...scope('70b12ae4')}
              >
                <path d='M8 5.5v13l11-6.5-11-6.5z' {...scope('70b12ae4')} />
              </svg>
            </Button>
            <div
              className='spgz-fuceng spgz-fuceng-xian'
              {...scope('70b12ae4')}
            >
              <div className='spgz-fuceng-niu-zu' {...scope('70b12ae4')}>
                {kind === 'reference' && (
                  <Button
                    variant='ghost'
                    className='spgz-fuceng-niu'
                    aria-pressed={chosenReference.includes(output.id)}
                    disabled={busy}
                    onClick={() =>
                      toggle('videoS2ReferenceChoicesJSON', output.id)
                    }
                    {...scope('70b12ae4')}
                  >
                    {chosenReference.includes(output.id)
                      ? t('videoS2.selected')
                      : p('canKaoTuKa.queRenCaiYong')}
                  </Button>
                )}
                <Button
                  variant='ghost'
                  className='spgz-fuceng-niu'
                  render={
                    <a
                      href={output.url}
                      download={`s2-${output.id}.${extensionForMime(output.mime ?? 'video/mp4', 'mp4')}`}
                    />
                  }
                  {...scope('70b12ae4')}
                >
                  {p('huaBu.xiaZai')}
                </Button>
                <Button
                  variant='ghost'
                  className='spgz-fuceng-niu'
                  disabled={busy || !output.nodeId}
                  onClick={() =>
                    output.nodeId &&
                    request(
                      output.kind === 'video' ? 'video' : 'image',
                      [output.nodeId],
                      kind
                    )
                  }
                  {...scope('70b12ae4')}
                >
                  {p('huaBu.chongXinShengCheng')}
                </Button>
                <Button
                  variant='ghost'
                  className='spgz-fuceng-niu'
                  disabled={busy}
                  onClick={() => setDeleteOutput(output.id)}
                  {...scope('70b12ae4')}
                >
                  {p('gongGong.shanChu')}
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    )
  }
  function references() {
    return (
      <div className='sps2-cktws' {...reference}>
        <div className='sps2-cktws-tou' {...reference}>
          <div className='sps2-cktws-biaoti-zu' {...reference}>
            <span className='sps2-cktws-biaoti' {...reference}>
              {p('cktGongZuoTai.biaoTi')}
            </span>
            <span className='sps2-cktws-fubiao' {...reference}>
              {p('cktGongZuoTai.gaiShu', {
                hang: referenceNodes.length,
                zhang: referenceNodes.reduce(
                  (total, node) =>
                    total + videoS2Count(node.params?.count, 1, 6),
                  0
                ),
              })}
            </span>
          </div>
          <label className='sps2-cktws-quanxuan' {...reference}>
            <input
              type='checkbox'
              checked={
                referenceNodes.length > 0 &&
                referenceNodes.every((node) => selected.includes(node.id))
              }
              disabled={busy}
              onChange={(event) =>
                field(
                  'videoS2SelectedPlansJSON',
                  JSON.stringify(
                    event.target.checked
                      ? referenceNodes.map((node) => node.id)
                      : []
                  )
                )
              }
              {...reference}
            />
            {p('cktGongZuoTai.quanXuan')}
          </label>
        </div>
        <div className='sps2-cktws-shen' {...reference}>
          <div className='sps2-cktws-liu' {...reference}>
            {referenceNodes.map((node, index) => (
              <div
                className={`sps2-cktws-cao ${selected.includes(node.id) ? 'sps2-cktws-cao-xuan' : ''}`}
                key={node.id}
                {...reference}
              >
                <div className='sps2-cktws-cao-tou' {...reference}>
                  <input
                    className='sps2-cktws-cao-chk'
                    type='checkbox'
                    aria-label={`${p('cktGongZuoTai.quanXuan')} ${n(index + 1)}`}
                    checked={selected.includes(node.id)}
                    disabled={busy}
                    onChange={() => toggle('videoS2SelectedPlansJSON', node.id)}
                    {...reference}
                  />
                  <span className='sps2-cktws-cao-hao' {...reference}>
                    {n(index + 1)}
                  </span>
                  <span className='sps2-cktws-cao-fangxiang' {...reference}>
                    {videoS2Style(form) || t('videoS2.sampleReference')}
                  </span>
                  <span className='sps2-cktws-zt' {...reference}>
                    {t('videoS2.planned')}
                  </span>
                  <Button
                    variant='ghost'
                    className='sps2-cktws-sheng'
                    disabled={busy}
                    onClick={() => request('image', [node.id], 'reference')}
                    aria-label={p('cktGongZuoTai.shengChengBenFangAn', {
                      n: videoS2Count(node.params?.count, 1, 6),
                    })}
                    {...reference}
                  >
                    ▶
                  </Button>
                </div>
                <div className='sps2-cktws-diantu-hang' {...reference}>
                  {images.map((image) => (
                    <Button
                      key={videoS2ImageId(image)}
                      variant='ghost'
                      className='sps2-cktws-diantu-tu'
                      aria-label={image.name}
                      aria-pressed={videoS2StringIds(
                        node.params?.materialIds
                      ).includes(videoS2ImageId(image))}
                      disabled={busy}
                      onClick={() => {
                        const list = videoS2StringIds(node.params?.materialIds)
                        const id = videoS2ImageId(image)
                        patchNode(node.id, {
                          params: {
                            ...node.params,
                            materialIds: JSON.stringify(
                              list.includes(id)
                                ? list.filter((value) => value !== id)
                                : [...list, id]
                            ),
                          },
                        })
                      }}
                      onDoubleClick={() =>
                        setViewer({
                          id: image.id,
                          kind: 'image',
                          url: image.url,
                          mime: image.mime,
                          text: image.name,
                        })
                      }
                      {...reference}
                    >
                      <img
                        src={image.url}
                        alt={image.name}
                        loading='lazy'
                        {...reference}
                      />
                    </Button>
                  ))}
                </div>
                <Textarea
                  className='sps2-cktws-tishici-shuru'
                  rows={6}
                  aria-label={`${p('cktBiaoGe.bianJiTiShi')} ${n(index + 1)}`}
                  value={node.text}
                  disabled={busy}
                  onChange={(event) =>
                    patchNode(node.id, {
                      text: event.target.value,
                      params: { ...node.params, prompt: event.target.value },
                    })
                  }
                  {...reference}
                />
                <div className='sps2-cktws-cao-jiao' {...reference}>
                  <div className='sps2-cktws-zhangshu' {...reference}>
                    <span className='sps2-cktws-zhangshu-biao' {...reference}>
                      {p('cktBiaoGe.zhangShu')}
                    </span>
                    <Button
                      variant='ghost'
                      disabled={
                        busy || videoS2Count(node.params?.count, 1, 6) <= 1
                      }
                      onClick={() =>
                        patchNode(node.id, {
                          params: {
                            ...node.params,
                            count: String(
                              videoS2Count(node.params?.count, 1, 6) - 1
                            ),
                          },
                        })
                      }
                      {...reference}
                    >
                      −
                    </Button>
                    <span className='sps2-cktws-zhangshu-shu' {...reference}>
                      {n(videoS2Count(node.params?.count, 1, 6))}
                    </span>
                    <Button
                      variant='ghost'
                      disabled={
                        busy || videoS2Count(node.params?.count, 1, 6) >= 6
                      }
                      onClick={() =>
                        patchNode(node.id, {
                          params: {
                            ...node.params,
                            count: String(
                              videoS2Count(node.params?.count, 1, 6) + 1
                            ),
                          },
                        })
                      }
                      {...reference}
                    >
                      ＋
                    </Button>
                  </div>
                  <NativeSelect
                    className='sps2-cktws-cs-select'
                    aria-label={p('sheZhi.tuPianMoXing')}
                    disabled={busy}
                    value={node.params?.model ?? String(form.videoS2ImageModel)}
                    onChange={(event) =>
                      patchNode(node.id, {
                        params: { ...node.params, model: event.target.value },
                      })
                    }
                    {...reference}
                  >
                    {MODELS.filter((model) => model.category === 'image').map(
                      (model) => (
                        <NativeSelectOption key={model.id} value={model.id}>
                          {model.name}
                        </NativeSelectOption>
                      )
                    )}
                  </NativeSelect>
                </div>
                {mediaGrid(
                  referenceOutputs.filter(
                    (output) => output.nodeId === node.id
                  ),
                  'reference'
                )}
              </div>
            ))}
          </div>
        </div>
        <div className='sps2-cktws-jiao' {...reference}>
          <div className='sps2-cktws-jiao-left' {...reference}>
            <div className='sps2-cktws-huafei' {...reference}>
              {t('videoS2.localNote')}
            </div>
          </div>
          <div className='sps2-cktws-anniu-zu' {...reference}>
            <Button
              variant='ghost'
              className='sps2-cktws-ci-anniu'
              disabled={
                busy ||
                !referenceNodes.some((node) => selected.includes(node.id))
              }
              onClick={() =>
                request(
                  'image',
                  referenceNodes
                    .filter((node) => selected.includes(node.id))
                    .map((node) => node.id),
                  'reference'
                )
              }
              {...reference}
            >
              {p('cktGongZuoTai.shengChengXuanZhong', {
                n: referenceNodes.filter((node) => selected.includes(node.id))
                  .length,
              })}
            </Button>
            <Button
              variant='ghost'
              className='sps2-cktws-zhu-anniu'
              disabled={busy || !referenceNodes.length}
              onClick={() =>
                request(
                  'image',
                  referenceNodes.map((node) => node.id),
                  'reference'
                )
              }
              {...reference}
            >
              {p('cktGongZuoTai.quanBuShengCheng')}
            </Button>
          </div>
        </div>
      </div>
    )
  }
  function shots() {
    const columns = [
      'chk',
      'xu',
      'biaoti',
      'miaoshu',
      'sucai',
      'tishici',
      'moxing',
      'shichang',
      'zhuangtai',
      'cao',
    ]
    const durationField = (node: IndependentNode) =>
      videoS2Options(
        node.params?.model ?? String(form.videoS2VideoModel),
        'duration',
        node.params ?? {}
      )
    return (
      <div className='sps2-workstage' {...stage}>
        <div className='sps2-workstage-tou' {...stage}>
          <div className='sps2-workstage-biaoti-zu' {...stage}>
            <span className='sps2-workstage-biaoti' {...stage}>
              {p('fangAnKa.workstageBiaoTi')}
            </span>
            <span className='sps2-workstage-fubiao' {...stage}>
              {p('fangAnKa.gaiShu', {
                hang: shotNodes.length,
                zhang: shotNodes.length,
              })}
            </span>
          </div>
        </div>
        <div className='sps2-workstage-shen' {...stage}>
          <div className='sps2-workstage-biao-wrap' {...stage}>
            <div className='sps2-fabg' {...shot}>
              <div className='sps2-fabg-toubu' {...shot}>
                <table className='sps2-fabg-biao' {...shot}>
                  <colgroup {...shot}>
                    {columns.map((key) => (
                      <col
                        key={key}
                        className={`sps2-fabg-col-${key}`}
                        {...shot}
                      />
                    ))}
                  </colgroup>
                  <thead {...shot}>
                    <tr {...shot}>
                      <th className='sps2-fabg-chk' {...shot}>
                        <input
                          type='checkbox'
                          checked={
                            shotNodes.length > 0 &&
                            shotNodes.every((node) =>
                              selected.includes(node.id)
                            )
                          }
                          disabled={busy}
                          aria-label={p('cktGongZuoTai.quanXuan')}
                          onChange={(event) =>
                            field(
                              'videoS2SelectedPlansJSON',
                              JSON.stringify(
                                event.target.checked
                                  ? shotNodes.map((node) => node.id)
                                  : []
                              )
                            )
                          }
                        />
                      </th>
                      <th
                        className='sps2-fabg-xu'
                        title={p('fangAnBiaoGe.fangAnBianHaoLieTiShi')}
                        {...shot}
                      >
                        #
                      </th>
                      {[
                        'biaoTi',
                        'neiRongMiaoShu',
                        'canKaoSuCai',
                        'tiShiCi',
                        'moxingYuCanShu',
                        'shiChang',
                        'zhuangTai',
                      ].map((key) => (
                        <th key={key} {...shot}>
                          {p(`fangAnBiaoGe.${key}`)}
                        </th>
                      ))}
                      <th className='sps2-fabg-cao' {...shot} />
                    </tr>
                  </thead>
                </table>
              </div>
              <div className='sps2-fabg-shenti' {...shot}>
                <table className='sps2-fabg-biao' {...shot}>
                  <colgroup {...shot}>
                    {columns.map((key) => (
                      <col
                        key={key}
                        className={`sps2-fabg-col-${key}`}
                        {...shot}
                      />
                    ))}
                  </colgroup>
                  <tbody {...shot}>
                    {shotNodes.map((node, index) => (
                      <tr
                        id={`sps2-fabg-hang-${node.id}`}
                        key={node.id}
                        className={
                          selected.includes(node.id)
                            ? 'sps2-fabg-row-selected'
                            : ''
                        }
                        {...shot}
                      >
                        <td className='sps2-fabg-chk' {...shot}>
                          <input
                            type='checkbox'
                            checked={selected.includes(node.id)}
                            disabled={busy}
                            aria-label={`${p('cktGongZuoTai.quanXuan')} ${n(index + 1)}`}
                            onChange={() =>
                              toggle('videoS2SelectedPlansJSON', node.id)
                            }
                          />
                        </td>
                        <td className='sps2-fabg-xu' {...shot}>
                          {n(index + 1)}
                        </td>
                        <td {...shot}>
                          <span className='sps2-fabg-wen' {...shot}>
                            {t('videoS2.sampleShot')} {n(index + 1)}
                          </span>
                        </td>
                        <td className='sps2-fabg-chang' {...shot}>
                          <span
                            className='sps2-fabg-wen sps2-fabg-duohang'
                            title={node.text}
                            {...shot}
                          >
                            {node.text}
                          </span>
                        </td>
                        <td {...shot}>
                          <div className='sps2-fabg-sucai-dai' {...shot}>
                            {chosenReference.map((id) => {
                              const image = referenceOutputs.find(
                                (output) => output.id === id
                              )
                              return (
                                image && (
                                  <Button
                                    key={id}
                                    variant='ghost'
                                    className='sps2-fabg-sucai-tu'
                                    aria-label={
                                      image.text ??
                                      p('fangAnBiaoGe.canKaoSuCai')
                                    }
                                    aria-pressed={videoS2StringIds(
                                      node.params?.referenceIds
                                    ).includes(image.assetId || image.id)}
                                    disabled={busy}
                                    onClick={() => {
                                      const refs = videoS2StringIds(
                                          node.params?.referenceIds
                                        ),
                                        ref = image.assetId || image.id
                                      patchNode(node.id, {
                                        params: {
                                          ...node.params,
                                          referenceIds: JSON.stringify(
                                            refs.includes(ref)
                                              ? refs.filter(
                                                  (value) => value !== ref
                                                )
                                              : [...refs, ref]
                                          ),
                                        },
                                      })
                                    }}
                                    onDoubleClick={() => setViewer(image)}
                                    {...shot}
                                  >
                                    <img src={image.url} alt='' {...shot} />
                                  </Button>
                                )
                              )
                            })}
                          </div>
                        </td>
                        <td className='sps2-fabg-chang' {...shot}>
                          {editingPrompt?.id === node.id ? (
                            <Textarea
                              autoFocus
                              rows={5}
                              className='sps2-fabg-shuru'
                              aria-label={`${p('fangAnBiaoGe.tiShiCi')} ${n(index + 1)}`}
                              value={editingPrompt.text}
                              disabled={busy}
                              onChange={(event) => {
                                if (writable()) {
                                  setEditingPrompt({
                                    id: node.id,
                                    text: event.target.value,
                                  })
                                }
                              }}
                              onBlur={() => {
                                if (!canceledEdit.current && writable()) {
                                  patchNode(node.id, {
                                    params: {
                                      ...node.params,
                                      prompt: editingPrompt.text,
                                    },
                                  })
                                }
                                canceledEdit.current = false
                                setEditingPrompt(null)
                              }}
                              onKeyDown={(event) => {
                                if (event.key === 'Escape') {
                                  event.preventDefault()
                                  canceledEdit.current = true
                                  event.currentTarget.blur()
                                  setEditingPrompt(null)
                                }
                              }}
                              {...shot}
                            />
                          ) : (
                            <Button
                              variant='ghost'
                              className='sps2-fabg-wen sps2-fabg-kedian sps2-fabg-duohang'
                              disabled={busy}
                              title={node.params?.prompt ?? node.text}
                              onClick={() => {
                                if (writable()) {
                                  setEditingPrompt({
                                    id: node.id,
                                    text: node.params?.prompt ?? node.text,
                                  })
                                }
                              }}
                              {...shot}
                            >
                              {node.params?.prompt ?? node.text}
                            </Button>
                          )}
                        </td>
                        <td {...shot}>
                          <NativeSelect
                            className='sps2-canshu-select'
                            aria-label={`${p('sheZhi.shiPinMoXing')} ${n(index + 1)}`}
                            disabled={busy}
                            value={
                              node.params?.model ??
                              String(form.videoS2VideoModel)
                            }
                            onChange={(event) =>
                              patchNode(node.id, {
                                params: {
                                  ...node.params,
                                  ...videoS2VideoParams(
                                    event.target.value,
                                    form
                                  ),
                                  model: event.target.value,
                                },
                              })
                            }
                            {...shot}
                          >
                            {MODELS.filter(
                              (model) => model.category === 'video'
                            ).map((model) => (
                              <NativeSelectOption
                                key={model.id}
                                value={model.id}
                              >
                                {model.name}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                          <VideoS2Panels
                            mode='shot-params'
                            form={form}
                            node={node}
                            busy={busy}
                            onNodeChange={(values) =>
                              patchNode(node.id, {
                                params: {
                                  ...node.params,
                                  ...videoS2VideoParams(
                                    node.params?.model ??
                                      String(form.videoS2VideoModel),
                                    form,
                                    { ...node.params, ...values }
                                  ),
                                },
                              })
                            }
                          />
                        </td>
                        <td className='sps2-fabg-td-zhong' {...shot}>
                          <NativeSelect
                            className='sps2-canshu-select'
                            aria-label={`${p('fangAnBiaoGe.shiChang')} ${n(index + 1)}`}
                            disabled={busy || !durationField(node).length}
                            value={
                              durationField(node).includes(
                                node.params?.duration ?? ''
                              )
                                ? node.params?.duration
                                : ''
                            }
                            onChange={(event) =>
                              patchNode(node.id, {
                                params: {
                                  ...node.params,
                                  duration: event.target.value,
                                },
                              })
                            }
                            {...shot}
                          >
                            <NativeSelectOption value=''>
                              {p('sheZhi.buXian')}
                            </NativeSelectOption>
                            {durationField(node).map((value) => (
                              <NativeSelectOption value={value} key={value}>
                                {value}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                        </td>
                        <td className='sps2-fabg-td-zhong' {...shot}>
                          {videos.some((output) => output.nodeId === node.id)
                            ? t('videoS2.completed')
                            : t('videoS2.planned')}
                        </td>
                        <td
                          className='sps2-fabg-cao sps2-fabg-td-zhong'
                          {...shot}
                        >
                          <Button
                            variant='ghost'
                            className='sps2-fabg-sheng'
                            aria-label={`${p('fangAnBiaoGe.danHangShengCheng')} ${n(index + 1)}`}
                            disabled={busy || !refsReady}
                            onClick={() => request('video', [node.id], 'video')}
                            {...shot}
                          >
                            ▶
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
        <div className='sps2-workstage-jiao' {...stage}>
          <div className='sps2-workstage-jiao-left' {...stage}>
            <div className='sps2-workstage-huafei' {...stage}>
              {t('videoS2.localNote')}
            </div>
          </div>
          <div className='sps2-workstage-anniu-zu' {...stage}>
            <Button
              variant='ghost'
              className='sps2-workstage-ci-anniu'
              disabled={
                busy ||
                !refsReady ||
                !shotNodes.some((node) => selected.includes(node.id))
              }
              onClick={() =>
                request(
                  'video',
                  shotNodes
                    .filter((node) => selected.includes(node.id))
                    .map((node) => node.id),
                  'video'
                )
              }
              {...stage}
            >
              {p('fangAnKa.shengChengXuanZhong', {
                n: shotNodes.filter((node) => selected.includes(node.id))
                  .length,
              })}
            </Button>
            <Button
              variant='ghost'
              className='sps2-workstage-zhu-anniu'
              disabled={busy || !refsReady || !shotNodes.length}
              onClick={() =>
                request(
                  'video',
                  shotNodes.map((node) => node.id),
                  'video'
                )
              }
              {...stage}
            >
              {p('fangAnKa.quanBuShengCheng')}
            </Button>
          </div>
        </div>
      </div>
    )
  }
  function branchContent() {
    if (branch === 'questions') {
      return (
        <>
          <div className='sps2-hudong-biaoti sps2-wenda-biaoti' {...dialogue}>
            {p('wenDaKa.biaoTi')}
            <span className='sps2-hudong-wait-badge' {...dialogue}>
              {p('zhuangTai.dengDaiYongHu')}
            </span>
          </div>
          {['audience', 'sellingPoint', 'tone'].map((key, index) => (
            <div className='sps2-wenda-ti' key={key} {...dialogue}>
              <label className='sps2-wenda-ti-tou' {...dialogue}>
                <span className='sps2-wenda-ti-hao' {...dialogue}>
                  {n(index + 1)}
                </span>
                {t(`videoS2.question.${key}` as SourceVideoS2MessageKey)}
                <Input
                  className='sps2-wenda-bushuo'
                  disabled={busy}
                  value={videoS2Answers(form.videoS2AnswersJSON)[key] ?? ''}
                  onChange={(event) =>
                    field(
                      'videoS2AnswersJSON',
                      JSON.stringify({
                        ...videoS2Answers(form.videoS2AnswersJSON),
                        [key]: event.target.value,
                      })
                    )
                  }
                  {...dialogue}
                />
              </label>
            </div>
          ))}
          <div className='sps2-hudong-jiao' {...dialogue}>
            <Button
              variant='ghost'
              className='sps2-zhu-anniu'
              disabled={busy}
              onClick={() => patchForm({ videoS2Gate: 'count' })}
              {...dialogue}
            >
              {p('wenDaKa.tiJiao')}
            </Button>
          </div>
        </>
      )
    }
    if (branch === 'count') {
      return (
        <>
          <div className='sps2-hudong-biaoti' {...dialogue}>
            {p('tiaoShuKa.biaoTi')}
          </div>
          <p {...dialogue}>{t('videoS2.countNote')}</p>
          <div className='sps2-zhangshu-hang' {...dialogue}>
            <Button
              variant='ghost'
              disabled={busy || videoS2Count(form.videoS2Count) <= 1}
              onClick={() =>
                field('videoS2Count', videoS2Count(form.videoS2Count) - 1)
              }
              {...dialogue}
            >
              −
            </Button>
            <Input
              type='number'
              min={1}
              max={20}
              className='sps2-zhangshu-shu'
              aria-label={p('sheZhi.moRenTiaoShu')}
              value={videoS2Count(form.videoS2Count)}
              disabled={busy}
              onChange={(event) =>
                field('videoS2Count', videoS2Count(event.target.value, 1))
              }
              {...dialogue}
            />
            <Button
              variant='ghost'
              disabled={busy || videoS2Count(form.videoS2Count) >= 20}
              onClick={() =>
                field('videoS2Count', videoS2Count(form.videoS2Count) + 1)
              }
              {...dialogue}
            >
              ＋
            </Button>
            <span className='sps2-zhangshu-dan' {...dialogue}>
              {p('tiaoShuKa.tiao')}
            </span>
          </div>
          <div className='sps2-hudong-jiao' {...dialogue}>
            <Button
              variant='ghost'
              className='sps2-zhu-anniu'
              disabled={busy}
              onClick={makeReferences}
              {...dialogue}
            >
              {p('tiaoShuKa.queRen')}
            </Button>
          </div>
        </>
      )
    }
    if (branch === 'reference-plan') {
      return (
        <>
          <div className='sps2-hudong-biaoti' {...dialogue}>
            {p('canKaoTuFangAnKa.biaoTi')}
          </div>
          <div className='sps2-hudong-yindao' {...dialogue}>
            {p('canKaoTuFangAnKa.gongZuoTaiTiShi')}
          </div>
          <Textarea
            className='sps2-wenda-bushuo'
            rows={2}
            placeholder={p('canKaoTuFangAnKa.fanKuiZhanWei')}
            value={feedback}
            disabled={busy}
            onChange={(event) => setFeedback(event.target.value)}
            {...dialogue}
          />
          <div className='sps2-hudong-jiao' {...dialogue}>
            <Button
              variant='ghost'
              className='sps2-ci-anniu'
              disabled={busy || !feedback.trim()}
              onClick={() => {
                if (writable()) {
                  props.patch({
                    nodes: props.state.nodes.map((node) =>
                      node.stage === 's2-reference'
                        ? {
                            ...node,
                            text: [node.text, feedback.trim()].join('\n'),
                            params: {
                              ...node.params,
                              prompt: [
                                node.params?.prompt ?? node.text,
                                feedback.trim(),
                              ].join('\n'),
                            },
                          }
                        : node
                    ),
                    form: {
                      ...props.state.form,
                      videoS2Feedback: feedback.trim(),
                    },
                  })
                  setFeedback('')
                }
              }}
              {...dialogue}
            >
              {p('canKaoTuFangAnKa.tiJiao')}
            </Button>
            <Button
              variant='ghost'
              className='sps2-zhu-anniu'
              disabled={busy || !referenceOutputs.length}
              onClick={() =>
                patchForm({
                  videoS2Gate: 'reference-confirm',
                  videoS2CanvasTab: 'cankaotu',
                })
              }
              {...dialogue}
            >
              {p('canKaoTuKa.biaoTi')}
            </Button>
          </div>
        </>
      )
    }
    if (branch === 'reference-confirm') {
      return (
        <>
          <div className='sps2-hudong-biaoti' {...dialogue}>
            {p('canKaoTuKa.biaoTi')}
          </div>
          <p className='sps2-hudong-yindao' {...dialogue}>
            {p('canKaoTuKa.quHuaBuTiShi')}
          </p>
          <p {...dialogue}>{p('canKaoTuKa.gouXuanYuYi')}</p>
          <div className='sps2-hudong-jiao' {...dialogue}>
            <Button
              variant='ghost'
              className='sps2-ci-anniu'
              disabled={busy}
              onClick={() => patchForm({ videoS2Gate: 'reference-plan' })}
              {...dialogue}
            >
              {p('canKaoTuKa.woYaoXiuGai')}
            </Button>
            <Button
              variant='ghost'
              className='sps2-zhu-anniu'
              disabled={busy || !refsReady}
              onClick={makeShots}
              {...dialogue}
            >
              {p('canKaoTuKa.queRenCaiYong')}
            </Button>
          </div>
        </>
      )
    }
    return (
      <>
        <div className='sps2-hudong-biaoti' {...dialogue}>
          {p('fangAnKa.workstageBiaoTi')}
        </div>
        <p className='sps2-hudong-yindao' {...dialogue}>
          {t('videoS2.shotsNote')}
        </p>
        <Button
          variant='ghost'
          className='sps2-zhu-anniu'
          disabled={busy || !shotNodes.length}
          onClick={() => selectTab('jingtou')}
          {...dialogue}
        >
          {p('huaBu.tabJingTou')}
        </Button>
        <Button
          variant='ghost'
          className='sps2-ci-anniu'
          disabled={busy || !refsReady}
          onClick={makeCostume}
          {...dialogue}
        >
          {p('dingZhuangKa.biaoTi')}
        </Button>
        {costumeOutputs.length > 0 && (
          <div className='sps2-dzz-suolue' {...dialogue}>
            {costumeOutputs.map((output) => (
              <Button
                key={output.id}
                variant='ghost'
                className='sps2-dzz-suolue'
                aria-pressed={form.videoS2CostumeChoice === output.id}
                disabled={busy}
                onClick={() => {
                  if (writable()) {
                    props.patch({
                      nodes: props.state.nodes.map((node) =>
                        node.stage === 's2-shot'
                          ? {
                              ...node,
                              params: {
                                ...node.params,
                                costumeId: output.assetId || output.id,
                              },
                            }
                          : node
                      ),
                      form: {
                        ...props.state.form,
                        videoS2CostumeChoice: output.id,
                      },
                    })
                  }
                }}
                {...dialogue}
              >
                <img
                  src={output.url}
                  alt={t('videoS2.costume')}
                  {...dialogue}
                />
              </Button>
            ))}
          </div>
        )}
      </>
    )
  }
  return (
    <div className='sps2-yemian s2-yemian source-video-s2' {...page}>
      {!form.videoS2Started ? (
        <VideoS2Starter
          form={form}
          images={images}
          busy={busy}
          field={field}
          onStart={start}
          onUpload={props.onOpenUpload}
          onAssets={props.onOpenAssets}
          onSettings={() => setSettings(true)}
          onHistory={props.onOpenHistory}
          onNewTask={newTask}
          onGuide={() => setGuide(true)}
          onRemove={removeImage}
        />
      ) : (
        <div className='sps2-gongzuo' {...page}>
          <div className='sps2-gongzuo-tou' {...page}>
            <div className='sps2-gongzuo-renwu' {...page}>
              <span className='sps2-gongzuo-ming' {...page}>
                {String(form.prompt ?? '') || p('gongZuo.weiMingMingRenWu')}
              </span>
              <span className='sps2-gongzuo-zt' {...page}>
                {busy ? p('gongGong.chuLiZhong') : t('videoS2.localPreview')}
              </span>
            </div>
            <div className='sps2-gongzuo-caozuo' {...page}>
              <Button
                variant='ghost'
                className='sps2-tubiao-btn'
                onClick={props.onOpenHistory}
                aria-label={p('qiShiYe.liShiRenWu')}
                {...page}
              >
                <Clock3 size={16} />
              </Button>
              <Button
                variant='ghost'
                className='sps2-tubiao-btn'
                onClick={() => setSettings(true)}
                aria-label={p('qiShiYe.sheZhi')}
                {...page}
              >
                <Settings2 size={16} />
              </Button>
              <Button
                variant='ghost'
                className='sps2-tubiao-btn'
                onClick={() => setGuide(true)}
                aria-label={p('dianshang.qiShiYe.wanFaShuoMing.anNiuWenAn')}
                {...page}
              >
                <BookOpen size={16} />
              </Button>
              <Button
                variant='ghost'
                className='sps2-tubiao-btn sps2-xinjian-btn'
                onClick={newTask}
                {...page}
              >
                <Plus size={14} />
                {p('gongZuo.xinJianRenWu')}
              </Button>
            </div>
          </div>
          <div className='sps2-gongzuo-shen' {...page}>
            <div
              className={`sps2-gongzuo-huabu ${floating ? 'sps2-huabu-fu' : ''}`}
              {...page}
            >
              {floating && (
                <div className='sps2-huabu-fu-tou' {...page}>
                  <span {...page}>{p('huaBu.biaoTi')}</span>
                  <Button
                    variant='ghost'
                    className='sps2-tubiao-btn'
                    aria-label={p('gongGong.guanBi')}
                    onClick={() => setFloating(false)}
                    {...page}
                  >
                    <X size={16} />
                  </Button>
                </div>
              )}
              <div className='sps2-huabu' {...canvas}>
                <div
                  className='sps2-huabu-tabs'
                  role='tablist'
                  aria-label={p('huaBu.biaoTi')}
                  {...canvas}
                >
                  {tabInfo.map(([id, label, count], index) => (
                    <Button
                      key={id}
                      variant='ghost'
                      className={`sps2-huabu-tab ${id === activeTab ? 'sps2-huabu-tab-huo' : ''}`}
                      role='tab'
                      aria-selected={activeTab === id}
                      tabIndex={activeTab === id ? 0 : -1}
                      onClick={() => selectTab(id)}
                      onKeyDown={(event) => {
                        if (
                          event.key !== 'ArrowRight' &&
                          event.key !== 'ArrowLeft'
                        ) {
                          return
                        }
                        event.preventDefault()
                        const next =
                          tabInfo[
                            (index +
                              (event.key === 'ArrowRight' ? 1 : -1) +
                              tabInfo.length) %
                              tabInfo.length
                          ]
                        if (next) {
                          selectTab(next[0])
                          const buttons =
                            event.currentTarget.parentElement?.querySelectorAll<HTMLElement>(
                              '[role=tab]'
                            )
                          buttons?.[
                            (index +
                              (event.key === 'ArrowRight' ? 1 : -1) +
                              tabInfo.length) %
                              tabInfo.length
                          ]?.focus()
                        }
                      }}
                      {...canvas}
                    >
                      {p(`huaBu.${label}`)}
                      <span className='sps2-huabu-tab-shu' {...canvas}>
                        {n(count)}
                      </span>
                    </Button>
                  ))}
                </div>
                <div className='sps2-huabu-shen' role='tabpanel' {...canvas}>
                  {activeTab === 'shangchuan' && (
                    <div className='sps2-hb-qu' {...canvas}>
                      <div className='sps2-sc-fenqu-biaoti' {...canvas}>
                        {p('huaBu.tabShangChuan')}
                      </div>
                      <div className='sps2-sc-wangge' {...canvas}>
                        {images.map((image, index) => (
                          <div
                            className='sps2-sc-gezi'
                            key={videoS2ImageId(image)}
                            {...canvas}
                          >
                            <Button
                              variant='ghost'
                              onClick={() =>
                                setViewer({
                                  id: image.id,
                                  kind: 'image',
                                  url: image.url,
                                  mime: image.mime,
                                  text: image.name,
                                })
                              }
                              {...canvas}
                            >
                              <img
                                src={image.url}
                                alt={image.name}
                                {...canvas}
                              />
                            </Button>
                            <span className='sps2-sc-bianhao' {...canvas}>
                              {n(index + 1)}
                            </span>
                            <Button
                              variant='ghost'
                              className='sps2-sc-paichu-niu'
                              disabled={busy}
                              onClick={() => removeImage(videoS2ImageId(image))}
                              {...canvas}
                            >
                              {p('gongGong.shanChu')}
                            </Button>
                          </div>
                        ))}
                      </div>
                      <Button
                        variant='ghost'
                        className='sps2-ci-anniu'
                        disabled={busy || images.length >= 9}
                        onClick={props.onOpenUpload}
                        {...canvas}
                      >
                        {p('shuRu.tianJiaTuPian')}
                      </Button>
                      <Button
                        variant='ghost'
                        className='sps2-ci-anniu'
                        disabled={busy || images.length >= 9}
                        onClick={props.onOpenAssets}
                        {...canvas}
                      >
                        {t('videoS2.assets')}
                      </Button>
                    </div>
                  )}
                  {activeTab === 'fenxi' && (
                    <div className='sps2-fx-ka-zu' {...canvas}>
                      <div className='sps2-fx-ka' {...canvas}>
                        <div className='sps2-fx-ka-biaoti' {...canvas}>
                          {t('videoS2.localPreview')}
                        </div>
                        <div className='sps2-fx-ka-neirong' {...canvas}>
                          {t('videoS2.analysisNote')}
                        </div>
                        <p {...canvas}>{String(form.prompt ?? '')}</p>
                        <p {...canvas}>{videoS2Style(form)}</p>
                      </div>
                    </div>
                  )}
                  {activeTab === 'cankaotu' && (
                    <>
                      {references()}
                      {costumeOutputs.length > 0 &&
                        mediaGrid(costumeOutputs, 'costume')}
                    </>
                  )}
                  {activeTab === 'jingtou' && shots()}
                  {activeTab === 'chengpian' && mediaGrid(videos, 'video')}
                </div>
              </div>
            </div>
            <div className='sps2-gongzuo-duihua' {...page}>
              <div className='sps2-duihualiu-wai' {...dialogue}>
                <div className='sps2-duihualiu' {...dialogue}>
                  <div className='sps2-duihualiu-nei' {...dialogue}>
                    <div className='sps2-yonghu-pao-hang' {...dialogue}>
                      <div className='sps2-yonghu-pao' {...dialogue}>
                        <div className='sps2-yonghu-wen' {...dialogue}>
                          {String(form.prompt ?? '')}
                        </div>
                      </div>
                    </div>
                    <div
                      className='sps2-jueseka-zhuguan'
                      {...scope('1957ffdd')}
                    >
                      <div className='sps2-jueseka-tou' {...scope('1957ffdd')}>
                        <span
                          className='sps2-jueseka-ming'
                          {...scope('1957ffdd')}
                        >
                          {p('duiHua.zhuGuan')}
                        </span>
                      </div>
                      <div
                        className='sps2-jueseka-zhuguan-shen'
                        {...scope('1957ffdd')}
                      >
                        {t('videoS2.localNote')}
                      </div>
                    </div>
                    <div className='sps2-hudong-ka' {...dialogue}>
                      {branchContent()}
                    </div>
                    {props.runStatus === 'pending' && (
                      <Button
                        variant='ghost'
                        className='sps2-tingzhi-btn'
                        onClick={() => current() && props.onCancelTask?.()}
                        {...dialogue}
                      >
                        {t('videoS2.stop')}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
              <div className='sps2-gongzuo-shuru' {...page}>
                <form
                  className='sps2-shuru'
                  onSubmit={chatSubmit}
                  {...scope('4f984c52')}
                >
                  <div className='sps2-shuru-hang' {...scope('4f984c52')}>
                    <Button
                      variant='ghost'
                      className='sps2-shuru-fujian'
                      aria-label={p('shuRu.tianJiaTuPian')}
                      disabled={busy || images.length >= 9}
                      onClick={props.onOpenAssets}
                      {...scope('4f984c52')}
                    >
                      <ImageIcon size={17} />
                    </Button>
                    <Textarea
                      className='sps2-shuru-kuang'
                      rows={1}
                      aria-label={p('shuRu.zhanWei')}
                      placeholder={p('shuRu.zhanWei')}
                      value={chat}
                      disabled={busy}
                      onChange={(event) => setChat(event.target.value)}
                      onKeyDown={(event) => {
                        if (
                          event.key === 'Enter' &&
                          !event.shiftKey &&
                          !event.nativeEvent.isComposing
                        ) {
                          event.preventDefault()
                          event.currentTarget.form?.requestSubmit()
                        }
                      }}
                      {...scope('4f984c52')}
                    />
                    <Button
                      type='submit'
                      variant='ghost'
                      className='sps2-shuru-fasong'
                      aria-label={p('shuRu.faSong')}
                      disabled={busy || !chat.trim()}
                      {...scope('4f984c52')}
                    >
                      <svg
                        viewBox='0 0 24 24'
                        width='16'
                        height='16'
                        fill='none'
                        {...scope('4f984c52')}
                      >
                        <path
                          d='M4 12L20 4l-4.5 16-4-6.5L4 12z'
                          stroke='currentColor'
                          strokeWidth='1.6'
                          strokeLinejoin='round'
                          {...scope('4f984c52')}
                        />
                      </svg>
                    </Button>
                  </div>
                </form>
              </div>
            </div>
          </div>
          <Button
            variant='ghost'
            className='sps2-huabu-anniu'
            onClick={() => setFloating(true)}
            {...page}
          >
            {p('huaBu.biaoTi')}
          </Button>
        </div>
      )}
      {error && <p role='alert'>{error}</p>}
      <VideoS2Panels
        mode='settings'
        open={settings}
        onOpenChange={setSettings}
        form={form}
        busy={busy}
        onSave={(values) => {
          if (writable()) {
            props.patch({ form: { ...props.state.form, ...values } })
            setSettings(false)
          }
        }}
      />
      <VideoS2Panels
        mode='guide'
        open={guide}
        onOpenChange={setGuide}
        form={form}
        busy={false}
      />
      <VideoS2Panels
        mode='viewer'
        open={!!viewer}
        onOpenChange={(open) => {
          if (!open) setViewer(null)
        }}
        form={form}
        busy={busy}
        output={viewer ?? undefined}
        outputs={props.state.outputs.filter(
          (output) => output.kind === viewer?.kind
        )}
        onNavigate={setViewer}
        onRegenerate={(output) => {
          if (!output.nodeId) return
          let target: 'reference' | 'costume' | 'video' = 'reference'
          if (output.kind === 'video') target = 'video'
          else if (costumeNodes.some((node) => node.id === output.nodeId)) {
            target = 'costume'
          }
          request(
            output.kind === 'video' ? 'video' : 'image',
            [output.nodeId],
            target
          )
        }}
      />
      <ConfirmDialog
        open={!!deleteOutput}
        onOpenChange={(open) => !open && setDeleteOutput('')}
        title={p('huaBu.shanChuChanWuBiaoTi')}
        desc={p('huaBu.shanChuChanWuQueRen')}
        confirmText={p('gongGong.shanChu')}
        cancelBtnText={p('gongGong.quXiao')}
        disabled={busy}
        className='source-video-s2-confirm'
        handleConfirm={() => {
          if (writable()) {
            const deleted = props.state.outputs.find(
              (output) => output.id === deleteOutput
            )
            if (!deleted) {
              setDeleteOutput('')
              return
            }
            const linkId = deleted.assetId || deleted.id
            const unlinkReference =
              deleted.kind === 'image' &&
              !referenceOutputs.some(
                (output) =>
                  output.id !== deleted.id &&
                  (output.assetId || output.id) === linkId
              )
            const unlinkCostume =
              deleted.kind === 'image' &&
              !costumeOutputs.some(
                (output) =>
                  output.id !== deleted.id &&
                  (output.assetId || output.id) === linkId
              )
            props.patch({
              outputs: props.state.outputs.filter(
                (output) => output.id !== deleteOutput
              ),
              nodes: props.state.nodes.map((node) => {
                if (node.stage !== 's2-shot' || !node.params) return node
                const references = videoS2StringIds(node.params.referenceIds)
                const clearReference =
                  unlinkReference && references.includes(linkId)
                const clearCostume =
                  unlinkCostume && node.params.costumeId === linkId
                if (!clearReference && !clearCostume) return node
                const params = { ...node.params }
                if (clearReference) {
                  params.referenceIds = JSON.stringify(
                    references.filter((id) => id !== linkId)
                  )
                }
                if (clearCostume) delete params.costumeId
                return { ...node, params }
              }),
              form: {
                ...props.state.form,
                ...(props.state.form.videoS2CostumeChoice === deleted.id
                  ? { videoS2CostumeChoice: '' }
                  : {}),
                videoS2ReferenceChoicesJSON: JSON.stringify(
                  chosenReference.filter((id) => id !== deleteOutput)
                ),
              },
            })
            setDeleteOutput('')
          }
        }}
      />
    </div>
  )
}
