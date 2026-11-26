import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import {
  Dialog as DialogRoot,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogClose,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'

import { MODELS } from '../../data/catalog'
import { IMAGE_MODEL_CONFIGS } from '../../data/image-models'
import type {
  IndependentNode,
  IndependentOutput,
  SourceIndependentSnapshot,
} from '../../data/source-independent-state'
import { VIDEO_MODEL_CONFIGS } from '../../data/video-models'
import type { ManjuS2MessageKey } from '../../i18n/source-manju-s2-messages'
import {
  allowedParamOptions,
  paramLabel,
  paramOption,
} from '../../lib/param-display'
import type { AttachmentRef, ModelCategory } from '../../types'
import { useT } from '../common'
import {
  MANJU_S2_ASSET_TYPES,
  MANJU_S2_NODE_TYPES,
  MANJU_S2_SETTINGS,
  manjuS2Scope as s,
  manjuS2Ids,
  manjuS2Canonical,
  manjuS2References,
  manjuS2InputError,
  manjuS2SettingsValid,
  manjuS2Node,
  manjuS2NodeValid,
  manjuS2PutNode,
  manjuS2RemoveNode,
  manjuS2BatchIds,
} from './manju-s2-helpers'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

import '../../source-manju-s2-original.css'
import '../../source-manju-s2-adapter.css'

export interface ManjuS2WorkspaceProps extends IndependentFamilyProps {
  projectDirectory?: ReactNode
  onOpenUpload?: () => void
  onOpenAssets?: () => void
  onOpenHistory?: () => void
  onNewTask?: () => void
  isUploading?: boolean
  ownerKey?: string
  supportsBatchGeneration?: boolean
}
const NODE_LABELS: Record<string, ManjuS2MessageKey> = {
  意图分析: 's2.intent',
  创意方向: 's2.direction',
  微调方向: 's2.fineTune',
  提炼方向: 's2.distill',
  创意大纲: 's2.outline',
  小说创作: 's2.novel',
  剧本转换: 's2.script',
  资产提取: 's2.assetExtraction',
  分镜脚本: 's2.storyboard',
  视频制作: 's2.videoProduction',
}
const NODE_SCOPES: Record<string, string> = {
  意图分析: '4cf5f644',
  创意方向: 'e181bb5b',
  微调方向: '4353fda4',
  提炼方向: '3190645e',
  创意大纲: '849c0890',
  小说创作: '2ac3a8bf',
  剧本转换: 'cd96b380',
}
const NODE_CLASSES: Record<string, string> = {
  意图分析: 'yitu-node',
  创意方向: 'chuangyi-node',
  微调方向: 'weitiao-node',
  提炼方向: 'tilian-node',
  创意大纲: 'dagang-node',
  小说创作: 'xiaoshuo-node',
  剧本转换: 'juben-node',
}
const ASSET_LABELS: Record<string, ManjuS2MessageKey> = {
  角色: 's2.role',
  场景: 's2.scene',
  道具: 's2.prop',
  服装: 's2.costume',
  技能: 's2.skill',
  特效: 's2.effect',
  表情: 's2.expression',
  宠物: 's2.pet',
  坐骑: 's2.mount',
}
const FRAMINGS: Record<string, ManjuS2MessageKey> = {
  远景: 's2.wide',
  全景: 's2.full',
  中景: 's2.medium',
  近景: 's2.near',
  特写: 's2.closeup',
}
function Icon(props: {
  kind?:
    | 'image'
    | 'layers'
    | 'subjects'
    | 'bolt'
    | 'settings'
    | 'send'
    | 'plus'
    | 'play'
    | 'close'
  size?: number
}) {
  const paths = {
    image: (
      <>
        <rect x='2' y='2' width='8' height='8' rx='1.5' />
        <rect x='14' y='2' width='8' height='8' rx='1.5' />
        <rect x='2' y='14' width='8' height='8' rx='1.5' />
        <rect x='14' y='14' width='8' height='8' rx='1.5' />
        <circle cx='12' cy='12' r='4' strokeDasharray='2 2' />
        <circle cx='12' cy='12' r='1.5' fill='currentColor' />
      </>
    ),
    layers: (
      <>
        <path d='M12 2L2 7l10 5 10-5-10-5z' />
        <path d='M2 17l10 5 10-5M2 12l10 5 10-5' />
      </>
    ),
    subjects: (
      <>
        <circle cx='8' cy='8' r='3' />
        <circle cx='16' cy='8' r='3' />
        <circle cx='12' cy='16' r='3' />
        <path d='M10.5 9.5L12 14M13.5 9.5L12 14' strokeDasharray='2 1.5' />
      </>
    ),
    bolt: <path d='M13 2L3 14h9l-1 8 10-12h-9l1-8z' />,
    settings: (
      <>
        <path d='M4 7h16M4 17h16' />
        <circle cx='9' cy='7' r='3' />
        <circle cx='15' cy='17' r='3' />
      </>
    ),
    send: <path d='m12 19 0-14m-6 6 6-6 6 6' />,
    plus: <path d='M12 5v14M5 12h14' />,
    play: <path d='m5 2 16 10L5 22z' />,
    close: <path d='m6 6 12 12M6 18 18 6' />,
  }
  return (
    <svg
      width={props.size ?? 18}
      height={props.size ?? 18}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.5'
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
    >
      {paths[props.kind ?? 'layers']}
    </svg>
  )
}
function Background() {
  const [particles] = useState(() =>
    Array.from({ length: 30 }, () => ({
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: 2 + Math.random() * 3,
      delay: Math.random() * 20,
    }))
  )
  return (
    <div className='beijing-container' {...s('dbc851fb')} aria-hidden='true'>
      <div className='gradient-flow' {...s('dbc851fb')} />
      {[1, 2, 3].map((n) => (
        <div key={n} className={`gradient-orb orb-${n}`} {...s('dbc851fb')} />
      ))}
      <div className='grid-lines' {...s('dbc851fb')} />
      <div className='particles' {...s('dbc851fb')}>
        {particles.map((particle) => (
          <div
            key={`${particle.x}:${particle.y}`}
            className='particle'
            style={{
              left: `${particle.x}%`,
              top: `${particle.y}%`,
              width: `${particle.size}px`,
              height: `${particle.size}px`,
              animationDelay: `${particle.delay}s`,
            }}
            {...s('dbc851fb')}
          />
        ))}
      </div>
      <svg
        className='connection-lines'
        preserveAspectRatio='none'
        viewBox='0 0 100 100'
        {...s('dbc851fb')}
      >
        <path
          className='conn-line'
          d='M10,90 Q30,40 90,20'
          {...s('dbc851fb')}
        />
        <path
          className='conn-line delay-1'
          d='M0,50 Q50,30 100,60'
          {...s('dbc851fb')}
        />
        <path
          className='conn-line delay-2'
          d='M20,100 Q60,60 80,10'
          {...s('dbc851fb')}
        />
      </svg>
    </div>
  )
}
function Landing() {
  const { t } = useT(),
    scope = s('7e9f8901')
  const features = [
    ['s2.fusion', 's2.fusionBrief', 's2.fusionDesc', 'image'],
    ['s2.control', 's2.controlBrief', 's2.controlDesc', 'layers'],
    ['s2.subjects', 's2.subjectsBrief', 's2.subjectsDesc', 'subjects'],
    ['s2.film', 's2.filmBrief', 's2.filmDesc', 'bolt'],
  ] as const
  const [active, setActive] = useState(0),
    [phase, setPhase] = useState<'fly-in' | 'showing' | 'fly-out'>('fly-in'),
    [length, setLength] = useState(0),
    [pipeline, setPipeline] = useState(0)
  const description = t(features[active][2])
  useEffect(() => {
    let typing: ReturnType<typeof setInterval> | undefined,
      exit: ReturnType<typeof setTimeout> | undefined,
      next: ReturnType<typeof setTimeout> | undefined
    setPhase('fly-in')
    setLength(0)
    const enter = setTimeout(() => {
      setPhase('showing')
      typing = setInterval(
        () => setLength((value) => Math.min(value + 1, description.length)),
        30
      )
      exit = setTimeout(
        () => {
          setPhase('fly-out')
          next = setTimeout(() => setActive((value) => (value + 1) % 4), 500)
        },
        description.length * 30 + 1800
      )
    }, 500)
    return () => {
      clearTimeout(enter)
      clearInterval(typing)
      clearTimeout(exit)
      clearTimeout(next)
    }
  }, [active, description])
  useEffect(() => {
    const timer = setInterval(
      () => setPipeline((value) => (value + 1) % 12),
      1500
    )
    return () => clearInterval(timer)
  }, [])
  const phases = [
    ['s2.creative', ['s2.intent', 's2.direction', 's2.outline', 's2.novel']],
    [
      's2.screenwriting',
      [
        's2.script',
        's2.subjectCreation',
        's2.storyboardPlanning',
        's2.subjectMatching',
      ],
    ],
    [
      's2.production',
      ['s2.storyboard', 's2.keyframe', 's2.generateVideo', 's2.synthesis'],
    ],
  ] as const
  return (
    <div className='qishiye-container' {...scope}>
      <div className='content-wrapper' {...scope}>
        <div className='hero-section' {...scope}>
          <div className='hero-top' {...scope}>
            <div className='logo-container' {...scope}>
              <div className='logo-orbit' {...scope}>
                {[1, 2, 3].map((n) => (
                  <div key={n} className={`orbit-dot dot-${n}`} {...scope} />
                ))}
              </div>
              <div className='logo-glow' {...scope} />
              <div className='logo-core' {...scope}>
                <img
                  src='/llm-demo/source/manju_s2.0.svg'
                  alt={t('s2.title')}
                  {...scope}
                />
              </div>
            </div>
            <div className='title-area' {...scope}>
              <div className='title-badge' {...scope}>
                <span className='badge-dot' {...scope} />
                <span {...scope}>{t('s2.badge')}</span>
              </div>
              <h1 className='hero-title' {...scope}>
                {t('s2.title')}
              </h1>
            </div>
          </div>
          <p className='hero-tagline' {...scope}>
            {(
              [
                's2.tagline.fusion',
                's2.tagline.control',
                's2.tagline.subjects',
                's2.tagline.film',
              ] as const
            ).map((title, index) => (
              <span className='tag-item' key={title} {...scope}>
                <span className='tag-icon' {...scope}>
                  <TagIcon index={index} />
                </span>
                <span {...scope}>{t(title)}</span>
              </span>
            ))}
          </p>
        </div>
        <div className='capabilities-section' {...scope}>
          <div className='capabilities-inner' {...scope}>
            <div className='ability-grid' {...scope}>
              {features.map(([title, brief, , icon], index) => (
                <Button
                  variant='ghost'
                  key={title}
                  className={`ability-card color-${index} ${active === index ? 'active-card' : ''}`}
                  onMouseEnter={() => setActive(index)}
                  onFocus={() => setActive(index)}
                  onClick={() => setActive(index)}
                  {...scope}
                >
                  <div
                    className={`ability-border border-${index}`}
                    {...scope}
                  />
                  <span className='ability-icon-wrap' {...scope}>
                    <span
                      className={`ability-icon-bg bg-${index}`}
                      {...scope}
                    />
                    <span className={`ability-icon icon-${index}`} {...scope}>
                      <Icon kind={icon} size={24} />
                    </span>
                  </span>
                  <span className='ability-text' {...scope}>
                    <span className='ability-title' {...scope}>
                      {t(title)}
                    </span>
                    <span className='ability-brief' {...scope}>
                      {t(brief)}
                    </span>
                  </span>
                  <span
                    className={`ability-arrow ${active === index ? 'show' : ''}`}
                    {...scope}
                  >
                    ›
                  </span>
                </Button>
              ))}
            </div>
            <div className='showcase-area' {...scope}>
              <div className={`showcase-card ${phase}`} {...scope}>
                <div className={`card-glow glow-${active}`} {...scope} />
                <div
                  className={`card-border-line border-${active}`}
                  {...scope}
                />
                <div className='card-top-bar' {...scope}>
                  <div className={`card-step-badge badge-${active}`} {...scope}>
                    <span {...scope}>0{active + 1}</span>
                  </div>
                  <div className='card-mode-tag' {...scope}>
                    <span className='mode-dot' {...scope} />
                    {t('s2.manual')}
                  </div>
                </div>
                <div className='showcase-inner' {...scope}>
                  <div
                    className={`feature-icon-area area-${active}`}
                    {...scope}
                  >
                    <div className={`icon-bg bg-${active}`} {...scope} />
                    <div className={`feature-icon icon-${active}`} {...scope}>
                      <Icon kind={features[active][3]} size={42} />
                    </div>
                  </div>
                  <div className='feature-info' {...scope}>
                    <h3 {...scope}>{t(features[active][0])}</h3>
                    <p className='feature-desc' {...scope}>
                      <span className='typing-desc' {...scope}>
                        {description.slice(0, length)}
                        <span className='desc-cursor' {...scope}>
                          |
                        </span>
                      </span>
                    </p>
                    <div className='feature-tags' {...scope}>
                      {FEATURE_TAGS[active].map((key) => (
                        <span
                          key={key}
                          className={`f-tag tag-${active}`}
                          {...scope}
                        >
                          {t(key)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className='progress-dots' {...scope}>
                {features.map(([key], index) => (
                  <span
                    key={key}
                    className={`p-dot dot-color-${index} ${index === active ? 'active' : ''}`}
                    {...scope}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className='pipeline-section' {...scope}>
          <div className='pipeline-row' {...scope}>
            <div className='global-track-line' {...scope}>
              <div
                className='global-track-fill'
                style={{ width: `${(pipeline / 11) * 100}%` }}
                {...scope}
              />
            </div>
            {phases.map(([label, nodes], index) => (
              <Fragment key={label}>
                {index > 0 && (
                  <div className={`phase-bridge bridge-${index}`} {...scope}>
                    <div
                      className={`bridge-line ${pipeline >= index * 4 ? 'lit' : ''}`}
                      {...scope}
                    />
                  </div>
                )}
                <div className='phase-group' {...scope}>
                  <div className={`phase-label label-${index}`} {...scope}>
                    <span className='phase-num' {...scope}>
                      0{index + 1}
                    </span>
                    <span {...scope}>{t(label)}</span>
                  </div>
                  <div className='phase-nodes' {...scope}>
                    {nodes.map((key, i) => (
                      <div
                        key={key}
                        className={`p-node ${index * 4 + i === pipeline ? 'active' : ''} ${index * 4 + i < pipeline ? 'passed' : ''}`}
                        {...scope}
                      >
                        <div className={`p-dot dot-${index}`} {...scope}>
                          <div className='p-dot-inner' {...scope} />
                        </div>
                        <div className='p-label' {...scope}>
                          {t(key)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
// Source popups require data-v on the actual Popup and header. The business Dialog does not forward those attributes.
function Popup(props: {
  open: boolean
  title: string
  scope: string
  className: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  const { t } = useT(),
    scope = s(props.scope)
  return (
    <DialogRoot
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
    >
      <DialogContent
        className={`manju-s2-popup ${props.className}`}
        showCloseButton={false}
        {...scope}
      >
        <DialogHeader className='modal-header' {...scope}>
          <DialogTitle className='header-title' {...scope}>
            <span {...scope}>{props.title}</span>
          </DialogTitle>
          <DialogClose
            render={
              <Button
                variant='ghost'
                aria-label={t('s2.close')}
                className='modal-close'
                {...scope}
              />
            }
          >
            <Icon kind='close' />
          </DialogClose>
        </DialogHeader>
        <div className='modal-content' {...scope}>
          {props.children}
        </div>
        {props.footer && (
          <div className='modal-footer' {...scope}>
            {props.footer}
          </div>
        )}
      </DialogContent>
    </DialogRoot>
  )
}
function SelectField(props: {
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
  disabled?: boolean
  scope?: string
}) {
  return (
    <label className='s2-field'>
      <span>{props.label}</span>
      <NativeSelect
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        disabled={props.disabled}
        aria-label={props.label}
        {...s(props.scope ?? 'c0e84d31')}
      >
        {props.options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  )
}
function ModelControls(props: {
  category: 'image' | 'video' | 'chat'
  form: SourceIndependentSnapshot['form']
  field: (key: string, value: string | number | boolean) => void
  disabled: boolean
}) {
  const { t, language } = useT(),
    key = `model.${props.category}`,
    models = MODELS.filter((model) => model.category === props.category),
    id = String(props.form[key] ?? ''),
    values: Record<string, string> = {}
  const modelId = models.some((model) => model.id === id) ? id : ''
  const fields =
    (props.category === 'image'
      ? IMAGE_MODEL_CONFIGS[modelId]?.fields
      : VIDEO_MODEL_CONFIGS[modelId]?.fields) ?? []
  for (const field of fields) {
    values[field.key] = String(
      props.form[`param.${props.category}.${field.key}`] ?? field.defaultValue
    )
  }
  const label: Record<ModelCategory, ManjuS2MessageKey> = {
    image: 's2.imageModel',
    video: 's2.videoModel',
    chat: 's2.chatModel',
    audio: 's2.model',
  }
  return (
    <div className='s2-model-controls'>
      <SelectField
        label={t(label[props.category])}
        value={modelId}
        disabled={props.disabled}
        options={[
          { value: '', label: t('s2.model') },
          ...models.map((model) => ({ value: model.id, label: model.name })),
        ]}
        onChange={(value) => props.field(key, value)}
      />
      {fields
        .filter(
          (field) =>
            field.kind === 'select' &&
            field.key !== 'prompt' &&
            (!field.when ||
              field.when.values.includes(values[field.when.key] ?? ''))
        )
        .map((field) => (
          <SelectField
            key={field.key}
            label={paramLabel(field, language)}
            value={values[field.key]}
            disabled={
              props.disabled ||
              !!(
                field.disabledWhen &&
                field.disabledWhen.values.includes(
                  values[field.disabledWhen.key] ?? ''
                )
              )
            }
            options={allowedParamOptions(field, values).map((value) => ({
              value,
              label: paramOption(value, language),
            }))}
            onChange={(value) =>
              props.field(`param.${props.category}.${field.key}`, value)
            }
          />
        ))}
    </div>
  )
}
function MediaResult(props: {
  output: IndependentOutput
  onPreview: (output: IndependentOutput) => void
}) {
  const { t } = useT()
  return (
    <div className='s2-result'>
      {props.output.kind === 'image' && props.output.url && (
        <Button
          variant='ghost'
          onClick={() => props.onPreview(props.output)}
          aria-label={t('s2.preview')}
        >
          <img src={props.output.url} alt={t('s2.result')} />
        </Button>
      )}
      {props.output.kind === 'video' && props.output.url && (
        <video
          controls
          preload='metadata'
          src={props.output.url}
          aria-label={t('s2.result')}
        />
      )}
      {props.output.kind === 'audio' && props.output.url && (
        <audio
          controls
          preload='metadata'
          src={props.output.url}
          aria-label={t('s2.result')}
        />
      )}
      {props.output.text && (
        <p className='s2-result-text'>{props.output.text}</p>
      )}
      {props.output.url && (
        <a href={props.output.url} download rel='noreferrer'>
          {t('s2.download')}
        </a>
      )}
    </div>
  )
}
export function ManjuS2Workspace(props: ManjuS2WorkspaceProps) {
  return (
    <ManjuS2Session
      key={
        props.ownerKey ??
        JSON.stringify([
          props.id,
          props.state.form.projectId,
          props.state.form.chapterId,
        ])
      }
      {...props}
    />
  )
}
function ManjuS2Session(props: ManjuS2WorkspaceProps) {
  const { t, n } = useT(),
    root = s('efcd765e'),
    panel = s('c0e84d31'),
    input = s('76e86758')
  const alive = useRef(true),
    latest = useRef(props)
  latest.current = props
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const busy = props.runStatus === 'pending' || !!props.isUploading
  const canWrite = () =>
    alive.current &&
    latest.current.ownerKey === props.ownerKey &&
    latest.current.runStatus !== 'pending' &&
    !latest.current.isUploading
  const [modal, setModal] = useState<
      | 'mobile'
      | 'tutorial'
      | 'settings'
      | 'engine'
      | 'help'
      | 'references'
      | 'node'
      | 'delete'
      | 'preview'
      | 'autopilot'
      | null
    >(null),
    [error, setError] = useState<ManjuS2MessageKey | null>(null),
    [editing, setEditing] = useState<IndependentNode | null>(null),
    [deleting, setDeleting] = useState<string | null>(null),
    [preview, setPreview] = useState<IndependentOutput | null>(null),
    [selected, setSelected] = useState<string[]>([]),
    [form, setForm] = useState<SourceIndependentSnapshot['form']>({}),
    [feedback, setFeedback] = useState<Record<string, string>>({}),
    [expanded, setExpanded] = useState<Record<string, boolean>>({}),
    [tutorial, setTutorial] = useState(0)
  const state = props.state,
    nodes = state.nodes.filter((node) => node.stage?.startsWith('manju-s2-')),
    refs = manjuS2References(state, props.materials),
    canonical = manjuS2Canonical(props.materials),
    hasChapter = !!state.form.projectId && !!state.form.chapterId
  const close = () => {
    setModal(null)
    setEditing(null)
    setError(null)
  }
  const openSettings = () => {
    setForm({ ...MANJU_S2_SETTINGS, ...state.form })
    setModal('settings')
  }
  const editNode = (node: IndependentNode) => {
    setEditing({ ...node, params: { ...node.params } })
    setModal('node')
    setError(null)
  }
  const saveNode = () => {
    if (!canWrite() || !editing) return
    if (!manjuS2NodeValid(editing, latest.current.materials)) {
      setError('s2.invalid')
      return
    }
    props.patch(manjuS2PutNode(latest.current.state, editing))
    close()
  }
  const modifyNode = (id: string, change: Partial<IndependentNode>) => {
    if (!canWrite()) return
    const node = latest.current.state.nodes.find((item) => item.id === id)
    if (node) {
      props.patch(manjuS2PutNode(latest.current.state, { ...node, ...change }))
    }
  }
  const generate = (
    node: IndependentNode,
    kind?: 'image' | 'video' | 'audio'
  ) => {
    if (
      !canWrite() ||
      !latest.current.state.nodes.some((item) => item.id === node.id)
    ) {
      return
    }
    if (!manjuS2NodeValid(node, latest.current.materials)) {
      setError('s2.invalid')
      return
    }
    props.field('activeStage', node.id)
    props.field('manjuS2BatchIds', '[]')
    props.field(
      'prompt',
      kind === 'video'
        ? node.params?.videoPrompt || node.params?.visual || node.text
        : node.params?.description || node.params?.visual || node.text
    )
    props.field(
      'manjuS2SelectedAssetIds',
      JSON.stringify(manjuS2Ids(node.params?.assetIdsJSON))
    )
    props.onRequestGenerate(kind)
  }
  const start = () => {
    if (!canWrite()) return
    const inputError = manjuS2InputError(
      latest.current.state,
      latest.current.materials
    )
    if (inputError) {
      setError(`s2.${inputError}`)
      return
    }
    const node = manjuS2Node('意图分析')
    node.text = String(state.form.prompt ?? '')
    node.params = {
      ...node.params,
      assetIdsJSON: JSON.stringify(
        refs.flatMap((material) => (material.assetId ? [material.assetId] : []))
      ),
    }
    props.patch(manjuS2PutNode(state, node))
    props.field('manjuS2OriginalPrompt', node.text)
    props.field('activeStage', node.id)
    props.field('manjuS2BatchIds', '[]')
    props.field('requestedKind', '')
    props.onRequestGenerate()
  }
  const batch = (kind: 'image' | 'video') => {
    if (!canWrite() || !props.supportsBatchGeneration) return
    const ids = manjuS2BatchIds(latest.current.state, selected).filter((id) => {
      const node = latest.current.state.nodes.find((item) => item.id === id)
      return !!node && manjuS2NodeValid(node, latest.current.materials)
    })
    if (!ids.length) return
    props.field('activeStage', '')
    props.field('manjuS2BatchIds', JSON.stringify(ids))
    props.onRequestGenerate(kind)
  }
  const openPreview = (output: IndependentOutput) => {
    setPreview(output)
    setModal('preview')
  }
  const labelNode = (node: IndependentNode) =>
    t(NODE_LABELS[node.params?.nodeType ?? ''] ?? 's2.nodeType')
  const selectReference = (material: AttachmentRef) => {
    if (!canWrite() || !material.assetId) return
    const ids = manjuS2Ids(latest.current.state.form.manjuS2ReferenceIds),
      id = material.assetId
    if (!ids.includes(id) && ids.length >= 9) {
      setError('s2.refLimit')
      return
    }
    props.field(
      'manjuS2ReferenceIds',
      JSON.stringify(
        ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]
      )
    )
  }
  const settingsField = (key: string, value: string | number | boolean) =>
    setForm((previous) => ({ ...previous, [key]: value }))
  const setParam = (key: string, value: string) =>
    setEditing((previous) =>
      previous
        ? { ...previous, params: { ...previous.params, [key]: value } }
        : null
    )
  const deleteNode = () => {
    if (!canWrite() || !deleting) return
    props.patch(manjuS2RemoveNode(latest.current.state, deleting))
    setSelected((values) => values.filter((value) => value !== deleting))
    close()
  }
  return (
    <div
      className='manju-s2-container source-agent-host manju-s2-workspace'
      {...root}
    >
      {props.projectDirectory}
      <main className='main-content' {...root}>
        <Background />
        <div className='content-area' {...root}>
          {!nodes.length ? (
            <Landing />
          ) : (
            <div className='task-container' {...root}>
              <div className='jiedian-mianban' {...panel}>
                <div className='user-input-area' {...panel}>
                  <div className='user-bubble-main' {...panel}>
                    <div className='user-bubble' {...panel}>
                      {refs.length > 0 && (
                        <div className='user-images' {...panel}>
                          {refs.map((material) => (
                            <img
                              className='user-image-thumb'
                              key={material.assetId}
                              src={material.url}
                              alt={material.name}
                              {...panel}
                            />
                          ))}
                        </div>
                      )}
                      <div className='user-desc' {...panel}>
                        {String(
                          state.form.manjuS2OriginalPrompt ??
                            state.form.prompt ??
                            ''
                        )}
                      </div>
                    </div>
                    <CopyButton
                      value={String(
                        state.form.manjuS2OriginalPrompt ??
                          state.form.prompt ??
                          ''
                      )}
                      className='user-action-btn'
                      aria-label={t('s2.prompt')}
                    />
                  </div>
                  <div className='user-avatar' {...panel}>
                    <Icon kind='subjects' />
                  </div>
                </div>
                <div className='s2-config-bar' {...panel}>
                  <div className='s2-config-title' {...panel}>
                    {t('s2.comicSettings')}
                  </div>
                  <div className='s2-config-selectors' {...panel}>
                    <ModelControls
                      category='video'
                      form={state.form}
                      field={props.field}
                      disabled={busy}
                    />
                    <Button variant='ghost' onClick={openSettings} {...panel}>
                      <Icon kind='settings' />
                      {t('s2.settings')}
                    </Button>
                  </div>
                </div>
                <div className='jieDian-list' {...panel}>
                  {nodes.map((node, index) => {
                    const type = node.params?.nodeType ?? '',
                      nodeScope = s(NODE_SCOPES[type] ?? '4cf5f644'),
                      outputs = state.outputs.filter(
                        (output) => output.nodeId === node.id
                      ),
                      isAsset = node.stage === 'manju-s2-asset',
                      isShot = node.stage === 'manju-s2-shot'
                    return (
                      <article
                        className={`jieDian-item ${node.status === 'confirmed' ? 'is-done' : 'is-confirm'}`}
                        key={node.id}
                        data-node-id={node.id}
                        {...panel}
                      >
                        <div className='jieDian-left' {...panel}>
                          <div
                            className={`jieDian-icon ${node.status === 'confirmed' ? 'icon-done' : 'icon-confirm'}`}
                            {...panel}
                          >
                            {index + 1}
                          </div>
                          {index < nodes.length - 1 && (
                            <div
                              className='jieDian-line line-active'
                              {...panel}
                            />
                          )}
                        </div>
                        <div className='jieDian-content' {...panel}>
                          <div className='jieDian-header' {...panel}>
                            <h2 className='jieDian-name' {...panel}>
                              {labelNode(node)}
                            </h2>
                            <span className='s2-node-status' {...panel}>
                              {t(
                                node.status === 'confirmed'
                                  ? 's2.done'
                                  : 's2.waiting'
                              )}
                            </span>
                          </div>
                          {isAsset && (
                            <div className='zichan-node' {...s('79c2b390')}>
                              <div
                                className='zichan-toolbar'
                                {...s('79c2b390')}
                              >
                                <div
                                  className='toolbar-left'
                                  {...s('79c2b390')}
                                >
                                  <span
                                    className='toolbar-stats'
                                    {...s('79c2b390')}
                                  >
                                    {t(
                                      ASSET_LABELS[node.params?.type ?? ''] ??
                                        's2.custom'
                                    )}
                                  </span>
                                </div>
                              </div>
                              <div className='asset-grid' {...s('79c2b390')}>
                                <div className='asset-card' {...s('79c2b390')}>
                                  <div
                                    className='card-preview'
                                    {...s('79c2b390')}
                                  >
                                    {manjuS2Ids(node.params?.assetIdsJSON)
                                      .map((id) =>
                                        canonical.find(
                                          (material) => material.assetId === id
                                        )
                                      )
                                      .filter(
                                        (material): material is AttachmentRef =>
                                          !!material
                                      )
                                      .map((material) => (
                                        <Button
                                          key={material.assetId}
                                          variant='ghost'
                                          onClick={() =>
                                            openPreview({
                                              id: material.id,
                                              kind: 'image',
                                              url: material.url,
                                              mime: material.mime,
                                            })
                                          }
                                          aria-label={t('s2.preview')}
                                        >
                                          <img
                                            className='preview-img'
                                            src={material.url}
                                            alt={material.name}
                                            {...s('79c2b390')}
                                          />
                                        </Button>
                                      ))}
                                  </div>
                                  <div className='card-info' {...s('79c2b390')}>
                                    <strong
                                      className='card-name'
                                      {...s('79c2b390')}
                                    >
                                      {node.params?.name}
                                    </strong>
                                    <p {...s('79c2b390')}>
                                      {node.params?.description}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                          {isShot && (
                            <div className='fenjing-node' {...s('3c840661')}>
                              <div className='shot-card' {...s('3c840661')}>
                                <div className='shot-head' {...s('3c840661')}>
                                  <div
                                    className='shot-head-left'
                                    {...s('3c840661')}
                                  >
                                    <span
                                      className='shot-num'
                                      {...s('3c840661')}
                                    >
                                      #
                                      {n(
                                        nodes
                                          .filter(
                                            (item) =>
                                              item.stage === 'manju-s2-shot'
                                          )
                                          .findIndex(
                                            (item) => item.id === node.id
                                          ) + 1
                                      )}
                                    </span>
                                    <span
                                      className='shot-jingbie'
                                      {...s('3c840661')}
                                    >
                                      {t(
                                        FRAMINGS[node.params?.framing ?? ''] ??
                                          's2.unknown'
                                      )}
                                    </span>
                                    <span
                                      className='shot-title'
                                      {...s('3c840661')}
                                    >
                                      {node.params?.scene}
                                    </span>
                                  </div>
                                  <span
                                    className='shot-duration'
                                    {...s('3c840661')}
                                  >
                                    {node.params?.duration
                                      ? `${node.params.duration}s`
                                      : t('s2.unknown')}
                                  </span>
                                </div>
                                <div className='shot-body' {...s('3c840661')}>
                                  <div className='shot-row' {...s('3c840661')}>
                                    <div
                                      className='row-icon row-icon-visual'
                                      {...s('3c840661')}
                                    >
                                      <Icon kind='image' />
                                    </div>
                                    <div
                                      className='row-content'
                                      {...s('3c840661')}
                                    >
                                      <div
                                        className='row-label'
                                        {...s('3c840661')}
                                      >
                                        {t('s2.sceneContent')}
                                      </div>
                                      <div
                                        className='row-text'
                                        {...s('3c840661')}
                                      >
                                        {node.params?.visual || node.text}
                                      </div>
                                    </div>
                                  </div>
                                  {node.params?.dialogue && (
                                    <div
                                      className='shot-row'
                                      {...s('3c840661')}
                                    >
                                      <div
                                        className='row-content'
                                        {...s('3c840661')}
                                      >
                                        <div
                                          className='row-label'
                                          {...s('3c840661')}
                                        >
                                          {t('s2.dialogue')}
                                        </div>
                                        <div
                                          className='dialogue-block'
                                          {...s('3c840661')}
                                        >
                                          {node.params.dialogue}
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className='video-card' {...s('549fb352')}>
                                <div
                                  className='video-card-body'
                                  {...s('549fb352')}
                                >
                                  <div
                                    className='prompt-section'
                                    {...s('549fb352')}
                                  >
                                    <div
                                      className='prompt-label'
                                      {...s('549fb352')}
                                    >
                                      {t('s2.videoPrompt')}
                                    </div>
                                    <p
                                      className='prompt-text'
                                      {...s('549fb352')}
                                    >
                                      {node.params?.videoPrompt ||
                                        node.params?.visual ||
                                        node.text}
                                    </p>
                                  </div>
                                  <div
                                    className='video-assets'
                                    {...s('549fb352')}
                                  >
                                    <span
                                      className='assets-label'
                                      {...s('549fb352')}
                                    >
                                      {t('s2.references')}
                                    </span>
                                    {manjuS2Ids(node.params?.assetIdsJSON)
                                      .map((id) =>
                                        canonical.find(
                                          (material) => material.assetId === id
                                        )
                                      )
                                      .filter(
                                        (material): material is AttachmentRef =>
                                          !!material
                                      )
                                      .map((material) => (
                                        <Button
                                          variant='ghost'
                                          key={material.assetId}
                                          onClick={() =>
                                            openPreview({
                                              id: material.id,
                                              kind: 'image',
                                              url: material.url,
                                            })
                                          }
                                          className='asset-chip'
                                        >
                                          <img
                                            src={material.url}
                                            alt={material.name}
                                          />
                                          {material.name}
                                        </Button>
                                      ))}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                          {!isAsset && !isShot && (
                            <div
                              className={NODE_CLASSES[type] ?? 'yitu-node'}
                              {...nodeScope}
                            >
                              <div className='reader-paper' {...nodeScope}>
                                <p className='s2-node-text' {...nodeScope}>
                                  {expanded[node.id]
                                    ? node.text
                                    : node.text.slice(0, 600)}
                                </p>
                                {node.text.length > 600 && (
                                  <Button
                                    variant='ghost'
                                    aria-expanded={!!expanded[node.id]}
                                    onClick={() =>
                                      setExpanded((values) => ({
                                        ...values,
                                        [node.id]: !values[node.id],
                                      }))
                                    }
                                  >
                                    {t('s2.preview')}
                                  </Button>
                                )}
                              </div>
                              <label className='s2-field'>
                                <span>{t('s2.feedback')}</span>
                                <Textarea
                                  value={feedback[node.id] ?? ''}
                                  maxLength={5000}
                                  disabled={busy}
                                  onChange={(event) =>
                                    setFeedback((values) => ({
                                      ...values,
                                      [node.id]: event.target.value,
                                    }))
                                  }
                                />
                              </label>
                            </div>
                          )}
                          <div className='s2-node-actions'>
                            <Button
                              variant='ghost'
                              disabled={busy}
                              onClick={() => editNode(node)}
                            >
                              {t('s2.edit')}
                            </Button>
                            <Button
                              variant='ghost'
                              disabled={busy}
                              onClick={() =>
                                modifyNode(node.id, {
                                  status:
                                    node.status === 'confirmed'
                                      ? 'waiting'
                                      : 'confirmed',
                                })
                              }
                            >
                              {t('s2.confirm')}
                            </Button>
                            <Button
                              variant='ghost'
                              disabled={busy}
                              onClick={() => {
                                setDeleting(node.id)
                                setModal('delete')
                              }}
                            >
                              {t('s2.remove')}
                            </Button>
                            {node.stage === 'manju-s2-script' && (
                              <Button
                                disabled={busy}
                                onClick={() => {
                                  const feedbackText = feedback[node.id]?.trim()
                                  const request = feedbackText
                                    ? {
                                        ...node,
                                        text: `${node.text}\n\n${feedbackText}`,
                                      }
                                    : node
                                  generate(request)
                                }}
                              >
                                {t('s2.generateText')}
                              </Button>
                            )}
                            {(isAsset || isShot) && (
                              <Button
                                disabled={busy}
                                onClick={() => generate(node, 'image')}
                              >
                                {t('s2.generateImage')}
                              </Button>
                            )}
                            {isShot && (
                              <>
                                <Button
                                  disabled={busy}
                                  onClick={() => generate(node, 'video')}
                                >
                                  {t('s2.generateVideo')}
                                </Button>
                                <label className='s2-check'>
                                  <Input
                                    type='checkbox'
                                    checked={selected.includes(node.id)}
                                    disabled={busy}
                                    onChange={(event) =>
                                      setSelected((values) =>
                                        event.target.checked
                                          ? [...values, node.id]
                                          : values.filter(
                                              (value) => value !== node.id
                                            )
                                      )
                                    }
                                  />
                                  {t('s2.selected')}
                                </label>
                              </>
                            )}
                          </div>
                          <div className='video-outputs' {...s('549fb352')}>
                            <div
                              className='video-outputs-grid'
                              {...s('549fb352')}
                            >
                              {outputs.map((output) => (
                                <MediaResult
                                  key={output.id}
                                  output={output}
                                  onPreview={openPreview}
                                />
                              ))}
                            </div>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
                <div className='s2-add-controls'>
                  <SelectField
                    label={t('s2.addNode')}
                    value=''
                    disabled={busy || !hasChapter}
                    options={[
                      { value: '', label: t('s2.addNode') },
                      ...MANJU_S2_NODE_TYPES.map((type) => ({
                        value: type,
                        label: t(NODE_LABELS[type]),
                      })),
                    ]}
                    onChange={(type) => {
                      if (
                        canWrite() &&
                        MANJU_S2_NODE_TYPES.some((value) => value === type)
                      ) {
                        editNode(manjuS2Node(type))
                      }
                    }}
                  />
                  <Button
                    disabled={
                      busy || !props.supportsBatchGeneration || !selected.length
                    }
                    title={
                      !props.supportsBatchGeneration
                        ? t('s2.batchUnavailable')
                        : undefined
                    }
                    onClick={() => batch('image')}
                  >
                    {t('s2.batch')}
                  </Button>
                  <Button
                    disabled={
                      busy || !props.supportsBatchGeneration || !selected.length
                    }
                    onClick={() => batch('video')}
                  >
                    {t('s2.generateVideo')}
                  </Button>
                </div>
              </div>
              <div className='bottom-spacer' {...root} />
            </div>
          )}
        </div>
        <div
          className={`bottom-input-wrapper ${nodes.length ? 'is-floating-actions' : ''}`}
          {...input}
        >
          {!nodes.length ? (
            <div className='bottom-container' {...input}>
              <div className='input-content' {...input}>
                <div className='reference-images' {...input}>
                  {refs.map((material) => (
                    <Button
                      key={material.assetId}
                      variant='ghost'
                      disabled={busy}
                      onClick={() => selectReference(material)}
                      aria-label={`${t('s2.remove')} ${material.name}`}
                    >
                      <img src={material.url} alt={material.name} />
                    </Button>
                  ))}
                  <Button
                    variant='ghost'
                    disabled={busy}
                    onClick={() => setModal('references')}
                    {...input}
                  >
                    <Icon kind='image' />
                    {t('s2.references')} {n(refs.length)}/9
                  </Button>
                  <Button
                    variant='ghost'
                    disabled={busy}
                    onClick={props.onOpenUpload}
                    {...input}
                  >
                    {t('s2.upload')}
                  </Button>
                </div>
                <Textarea
                  aria-label={t('s2.prompt')}
                  className='s2-input-text'
                  placeholder={t('s2.inputPlaceholder')}
                  maxLength={5000}
                  value={String(state.form.prompt ?? '')}
                  disabled={busy}
                  onChange={(event) => {
                    if (canWrite()) props.field('prompt', event.target.value)
                  }}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      (event.ctrlKey || event.metaKey)
                    ) {
                      event.preventDefault()
                      start()
                    }
                  }}
                />
              </div>
              <div className='bottom-section' {...input}>
                <div className='bottom-left' {...input}>
                  <Button variant='ghost' onClick={() => setModal('help')}>
                    {t('s2.help')}
                  </Button>
                  <Button variant='ghost' onClick={openSettings}>
                    <Icon kind='settings' />
                    {t('s2.settings')}
                  </Button>
                </div>
                <div className='bottom-center' {...input}>
                  <ModelControls
                    category='video'
                    form={state.form}
                    field={props.field}
                    disabled={busy}
                  />
                </div>
                <div className='bottom-right' {...input}>
                  <Button variant='ghost' onClick={() => setModal('autopilot')}>
                    {t('s2.autopilot')}
                  </Button>
                  <Button
                    className='send-button'
                    disabled={busy || !hasChapter}
                    onClick={start}
                    aria-label={t('s2.send')}
                    {...input}
                  >
                    <Icon kind='send' />
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className='s2-floating-actions'>
              <Button variant='ghost' onClick={() => setModal('help')}>
                {t('s2.help')}
              </Button>
              <Button variant='ghost' onClick={openSettings}>
                {t('s2.settings')}
              </Button>
              <Button variant='ghost' onClick={() => setModal('autopilot')}>
                {t('s2.autopilot')}
              </Button>
            </div>
          )}
          <div className='s2-session-actions'>
            <Button variant='ghost' onClick={props.onOpenHistory}>
              {t('s2.history')}
            </Button>
            <Button variant='ghost' onClick={props.onNewTask}>
              {t('s2.newTask')}
            </Button>
            <Button variant='ghost' onClick={props.onOpenAssets}>
              {t('s2.assets')}
            </Button>
            <Button variant='ghost' onClick={() => setModal('engine')}>
              {t('s2.engine')}
            </Button>
          </div>
          {busy && (
            <p role='status' className='s2-pending'>
              {t('s2.pending')}
            </p>
          )}
          {error && (
            <p role='alert' className='s2-error'>
              {t(error)}
            </p>
          )}
        </div>
        <Button
          className='mobile-action-entry'
          {...root}
          onClick={() => setModal('mobile')}
          aria-label={t('s2.help')}
        >
          <Icon kind='layers' />
        </Button>
      </main>
      <Popup
        open={modal === 'mobile'}
        title={t('s2.title')}
        scope='76e86758'
        className='s2-mobile-actions'
        onClose={close}
      >
        <Button onClick={() => setModal('help')}>{t('s2.help')}</Button>
        <Button onClick={openSettings}>{t('s2.settings')}</Button>
        <Button onClick={props.onOpenHistory}>{t('s2.history')}</Button>
        <Button onClick={props.onNewTask}>{t('s2.newTask')}</Button>
        <Button onClick={props.onOpenAssets}>{t('s2.assets')}</Button>
      </Popup>
      <Popup
        open={modal === 'references'}
        title={t('s2.selectRefs')}
        scope='02f2ddc9'
        className='zichan-modal'
        onClose={close}
      >
        <p>{t('s2.referencesOnly')}</p>
        <div className='item-grid' {...s('02f2ddc9')}>
          {canonical.map((material) => (
            <Button
              variant='ghost'
              className='s2-material-option'
              aria-label={material.name}
              key={material.assetId}
              aria-pressed={refs.some(
                (ref) => ref.assetId === material.assetId
              )}
              disabled={busy}
              onClick={() => selectReference(material)}
            >
              <img src={material.url} alt={material.name} />
              <span>{material.name}</span>
            </Button>
          ))}
        </div>
        <Button disabled={busy} onClick={props.onOpenUpload}>
          {t('s2.upload')}
        </Button>
        <Button onClick={props.onOpenAssets}>{t('s2.assets')}</Button>
      </Popup>
      <Popup
        open={modal === 'node'}
        title={editing ? labelNode(editing) : t('s2.addNode')}
        scope={editing?.stage === 'manju-s2-asset' ? '24c88ec6' : '549fb352'}
        className={
          editing?.stage === 'manju-s2-asset' ? 'create-modal' : 'hm-modal'
        }
        onClose={close}
        footer={
          <>
            <Button variant='ghost' onClick={close}>
              {t('s2.cancel')}
            </Button>
            <Button
              disabled={
                busy || !editing || !manjuS2NodeValid(editing, props.materials)
              }
              onClick={saveNode}
            >
              {t('s2.save')}
            </Button>
          </>
        }
      >
        {editing && (
          <>
            {editing.stage === 'manju-s2-script' && (
              <label className='s2-field'>
                <span>{t('s2.prompt')}</span>
                <Textarea
                  value={editing.text}
                  maxLength={5000}
                  disabled={busy}
                  onChange={(event) =>
                    setEditing((previous) =>
                      previous
                        ? { ...previous, text: event.target.value }
                        : null
                    )
                  }
                />
              </label>
            )}
            {editing.stage === 'manju-s2-asset' && (
              <>
                <label className='s2-field'>
                  <span>{t('s2.assetName')}</span>
                  <Input
                    value={editing.params?.name ?? ''}
                    maxLength={20}
                    disabled={busy}
                    onChange={(event) => setParam('name', event.target.value)}
                  />
                </label>
                <SelectField
                  label={t('s2.assetType')}
                  value={editing.params?.type ?? '角色'}
                  options={[
                    ...MANJU_S2_ASSET_TYPES.map((type) => ({
                      value: type,
                      label: t(ASSET_LABELS[type]),
                    })),
                    {
                      value: MANJU_S2_ASSET_TYPES.some(
                        (type) => type === editing.params?.type
                      )
                        ? ''
                        : (editing.params?.type ?? ''),
                      label: t('s2.custom'),
                    },
                  ]}
                  disabled={busy}
                  onChange={(value) => setParam('type', value)}
                />
                {!MANJU_S2_ASSET_TYPES.some(
                  (type) => type === editing.params?.type
                ) && (
                  <label className='s2-field'>
                    <span>{t('s2.custom')}</span>
                    <Input
                      value={editing.params?.type ?? ''}
                      maxLength={5}
                      disabled={busy}
                      onChange={(event) => setParam('type', event.target.value)}
                    />
                  </label>
                )}
                <label className='s2-field'>
                  <span>{t('s2.assetDescription')}</span>
                  <Textarea
                    value={editing.params?.description ?? ''}
                    maxLength={100}
                    disabled={busy}
                    onChange={(event) =>
                      setParam('description', event.target.value)
                    }
                  />
                </label>
              </>
            )}
            {editing.stage === 'manju-s2-shot' && (
              <>
                <label className='s2-field'>
                  <span>{t('s2.shotTitle')}</span>
                  <Input
                    value={editing.params?.scene ?? ''}
                    disabled={busy}
                    onChange={(event) => setParam('scene', event.target.value)}
                  />
                </label>
                <SelectField
                  label={t('s2.framing')}
                  value={editing.params?.framing ?? ''}
                  disabled={busy}
                  onChange={(value) => setParam('framing', value)}
                  options={[
                    { value: '', label: t('s2.unknown') },
                    ...Object.entries(FRAMINGS).map(([value, key]) => ({
                      value,
                      label: t(key),
                    })),
                  ]}
                />
                <label className='s2-field'>
                  <span>{t('s2.sceneContent')}</span>
                  <Textarea
                    value={editing.params?.visual ?? editing.text}
                    disabled={busy}
                    onChange={(event) => setParam('visual', event.target.value)}
                  />
                </label>
                <label className='s2-field'>
                  <span>{t('s2.dialogue')}</span>
                  <Textarea
                    value={editing.params?.dialogue ?? ''}
                    disabled={busy}
                    onChange={(event) =>
                      setParam('dialogue', event.target.value)
                    }
                  />
                </label>
                <label className='s2-field'>
                  <span>{t('s2.videoPrompt')}</span>
                  <Textarea
                    value={editing.params?.videoPrompt ?? ''}
                    disabled={busy}
                    onChange={(event) =>
                      setParam('videoPrompt', event.target.value)
                    }
                  />
                </label>
                <label className='s2-field'>
                  <span>{t('s2.duration')}</span>
                  <Input
                    type='number'
                    min={0}
                    step='any'
                    placeholder={t('s2.unknown')}
                    value={editing.params?.duration ?? ''}
                    disabled={busy}
                    onChange={(event) =>
                      setParam('duration', event.target.value)
                    }
                  />
                </label>
              </>
            )}
            {editing.stage !== 'manju-s2-script' && (
              <>
                <h3>{t('s2.selectRefs')}</h3>
                <div className='s2-reference-picker'>
                  {canonical.map((material) => (
                    <Button
                      variant='ghost'
                      className='s2-material-option'
                      aria-label={material.name}
                      key={material.assetId}
                      disabled={busy}
                      aria-pressed={manjuS2Ids(
                        editing.params?.assetIdsJSON
                      ).includes(material.assetId ?? '')}
                      onClick={() => {
                        const id = material.assetId
                        if (!id) return
                        const ids = manjuS2Ids(editing.params?.assetIdsJSON)
                        setParam(
                          'assetIdsJSON',
                          JSON.stringify(
                            ids.includes(id)
                              ? ids.filter((value) => value !== id)
                              : [...ids, id]
                          )
                        )
                      }}
                    >
                      <img src={material.url} alt={material.name} />
                      <span>{material.name}</span>
                    </Button>
                  ))}
                </div>
                <Button disabled={busy} onClick={props.onOpenUpload}>
                  {t('s2.upload')}
                </Button>
                <Button onClick={props.onOpenAssets}>{t('s2.assets')}</Button>
              </>
            )}
          </>
        )}
      </Popup>
      <Popup
        open={modal === 'settings'}
        title={t('s2.settings')}
        scope='a3ebf08a'
        className='pref-panel'
        onClose={close}
        footer={
          <>
            <Button variant='ghost' onClick={close}>
              {t('s2.cancel')}
            </Button>
            <Button
              disabled={busy || !manjuS2SettingsValid(form)}
              onClick={() => {
                if (!canWrite() || !manjuS2SettingsValid(form)) return
                const settings = Object.fromEntries(
                  Object.entries(form).filter(
                    ([key]) =>
                      Object.keys(MANJU_S2_SETTINGS).includes(key) ||
                      key.startsWith('model.') ||
                      key.startsWith('param.') ||
                      key === 'channelPolicy'
                  )
                )
                props.patch({
                  form: { ...latest.current.state.form, ...settings },
                })
                close()
              }}
            >
              {t('s2.save')}
            </Button>
          </>
        }
      >
        <div className='pref-grid' {...s('a3ebf08a')}>
          <section className='pref-card model-config-card' {...s('a3ebf08a')}>
            <label className='s2-field'>
              <span>{t('s2.language')}</span>
              <Input
                value={String(form.manjuS2Language ?? '自适应')}
                maxLength={50}
                disabled={busy}
                onChange={(event) =>
                  settingsField('manjuS2Language', event.target.value)
                }
                placeholder={t('s2.languagePlaceholder')}
              />
            </label>
            <SelectField
              label={t('s2.durationMode')}
              value={String(form.manjuS2DurationMode ?? '常规')}
              onChange={(value) => settingsField('manjuS2DurationMode', value)}
              disabled={busy}
              options={[
                { value: '紧凑', label: t('s2.compact') },
                { value: '常规', label: t('s2.regular') },
                { value: '最长', label: t('s2.longest') },
              ]}
            />
            <label className='s2-check'>
              <Input
                type='checkbox'
                checked={form.manjuS2StyleReference !== false}
                disabled={busy}
                onChange={(event) =>
                  settingsField('manjuS2StyleReference', event.target.checked)
                }
              />
              {t('s2.stylePicture')}
            </label>
            <label className='s2-check'>
              <Input
                type='checkbox'
                checked={form.manjuS2UseStoryboard !== false}
                disabled={busy}
                onChange={(event) =>
                  settingsField('manjuS2UseStoryboard', event.target.checked)
                }
              />
              {t('s2.storyboard')}
            </label>
            <SelectField
              label={t('s2.grid')}
              value={String(form.manjuS2Grid ?? '9')}
              onChange={(value) => settingsField('manjuS2Grid', value)}
              disabled={busy}
              options={['4', '6', '9'].map((value) => ({
                value,
                label: value,
              }))}
            />
            {[
              ['manjuS2ShotLimit', 's2.shotLimit', 0, 50, 1],
              ['manjuS2Retry', 's2.retry', 0, 10, 1],
              ['manjuS2Consistency', 's2.consistency', 0, 100, 5],
              ['manjuS2Quality', 's2.quality', 0, 100, 5],
            ].map(([key, label, min, max, step]) => (
              <label key={key} className='s2-field'>
                <span>{t(label as ManjuS2MessageKey)}</span>
                <Input
                  type='number'
                  disabled={busy}
                  value={String(form[String(key)] ?? '')}
                  min={Number(min)}
                  max={Number(max)}
                  step={Number(step)}
                  onChange={(event) =>
                    settingsField(String(key), event.target.valueAsNumber)
                  }
                />
              </label>
            ))}
          </section>
          <section className='pref-card' {...s('a3ebf08a')}>
            <ModelControls
              category='image'
              form={form}
              field={settingsField}
              disabled={busy}
            />
            <ModelControls
              category='chat'
              form={form}
              field={settingsField}
              disabled={busy}
            />
            <SelectField
              label={t('s2.channel')}
              value={String(form.channelPolicy ?? 'smart_best')}
              disabled={busy}
              onChange={(value) => settingsField('channelPolicy', value)}
              options={[
                ['smart_best', 's2.strategyBest'],
                ['smart_success', 's2.strategySuccess'],
                ['smart_speed', 's2.strategySpeed'],
                ['smart_price', 's2.strategyPrice'],
              ].map(([value, key]) => ({
                value,
                label: t(key as ManjuS2MessageKey),
              }))}
            />
          </section>
        </div>
      </Popup>
      <Popup
        open={modal === 'engine'}
        title={t('s2.engine')}
        scope='5cb3d003'
        className='engine-modal-container'
        onClose={close}
      >
        <p>{t('s2.engineUnknown')}</p>
        <ModelControls
          category='video'
          form={state.form}
          field={props.field}
          disabled={busy}
        />
        <ModelControls
          category='image'
          form={state.form}
          field={props.field}
          disabled={busy}
        />
        <ModelControls
          category='chat'
          form={state.form}
          field={props.field}
          disabled={busy}
        />
      </Popup>
      <Popup
        open={modal === 'autopilot'}
        title={t('s2.autopilot')}
        scope='6841be3b'
        className='tuoguan-modal-container'
        onClose={close}
      >
        <p>{t('s2.autopilotOff')}</p>
        <Button onClick={openSettings}>{t('s2.settings')}</Button>
      </Popup>
      <Popup
        open={modal === 'delete'}
        title={t('s2.remove')}
        scope='549fb352'
        className='hm-modal'
        onClose={close}
        footer={
          <>
            <Button variant='ghost' onClick={close}>
              {t('s2.cancel')}
            </Button>
            <Button variant='destructive' disabled={busy} onClick={deleteNode}>
              {t('s2.remove')}
            </Button>
          </>
        }
      >
        <p>{t('s2.deleteConfirm')}</p>
      </Popup>
      <Popup
        open={modal === 'preview'}
        title={t('s2.preview')}
        scope='549fb352'
        className='fullimg-wrap'
        onClose={close}
      >
        {preview?.kind === 'image' ? (
          <img
            className='s2-preview-image'
            src={preview.url}
            alt={t('s2.preview')}
          />
        ) : (
          preview && <MediaResult output={preview} onPreview={openPreview} />
        )}
      </Popup>
      <Popup
        open={modal === 'tutorial'}
        title={t(TUTORIAL_KEYS[tutorial].title)}
        scope='02c3c711'
        className='guide-video-popup'
        onClose={() => setModal('help')}
      >
        <video
          controls
          autoPlay
          preload='metadata'
          src={TUTORIALS[tutorial]}
          aria-label={t(TUTORIAL_KEYS[tutorial].title)}
        />
      </Popup>
      <Popup
        open={modal === 'help'}
        title={t('s2.help')}
        scope='02c3c711'
        className='guide-container'
        onClose={close}
      >
        <div className='guide-header' {...s('02c3c711')}>
          <span className='header-badge' {...s('02c3c711')}>
            {t('s2.title')}
          </span>
          <p className='header-desc' {...s('02c3c711')}>
            {t('s2.boundary')}
          </p>
        </div>
        <p>{t('s2.workflowNote')}</p>
        <div className='video-section' {...s('02c3c711')}>
          <Button
            variant='ghost'
            className='video-hero-card'
            {...s('02c3c711')}
            onClick={() => {
              setTutorial(0)
              setModal('tutorial')
            }}
          >
            <span className='video-hero-glow' {...s('02c3c711')} />
            <span className='video-hero-main' {...s('02c3c711')}>
              <span className='video-hero-play' {...s('02c3c711')}>
                <Icon kind='play' size={48} />
              </span>
              <span className='video-hero-text' {...s('02c3c711')}>
                <strong>{t('s2.tutorial0Title')}</strong>
                <span>{t('s2.tutorial0Desc')}</span>
              </span>
            </span>
          </Button>
          <div className='video-card-grid' {...s('02c3c711')}>
            {TUTORIALS.slice(1).map((url, index) => (
              <Button
                variant='ghost'
                key={url}
                className={`video-card vcard-${index % 4}`}
                {...s('02c3c711')}
                onClick={() => {
                  setTutorial(index + 1)
                  setModal('tutorial')
                }}
              >
                <span
                  className={`video-card-num vnum-${index % 4}`}
                  {...s('02c3c711')}
                >
                  {index + 1}
                </span>
                <span className='video-card-info' {...s('02c3c711')}>
                  <strong>{t(TUTORIAL_KEYS[index + 1].title)}</strong>
                  <span>{t(TUTORIAL_KEYS[index + 1].description)}</span>
                </span>
                <Icon kind='play' />
              </Button>
            ))}
          </div>
        </div>
        <div className='node-list' {...s('02c3c711')}>
          {MANJU_S2_NODE_TYPES.map((type) => (
            <div className='node-item' key={type} {...s('02c3c711')}>
              <strong>{t(NODE_LABELS[type])}</strong>
            </div>
          ))}
        </div>
      </Popup>
    </div>
  )
}
const TUTORIALS = [
  '20260707054434_ec342b',
  '20260707054442_632049',
  '20260707054443_e2eeaf',
  '20260707054444_0cb961',
  '20260707054444_805032',
  '20260707054445_ca5baa',
  '20260707054446_2087c2',
  '20260707054449_fb05c6',
  '20260707054447_763937',
  '20260707054449_b88713',
  '20260707054450_87d036',
].map((name) => `/llm-demo/source/manju-s2/tutorial/${name}.mp4`)

const TUTORIAL_KEYS: Array<{
  title: ManjuS2MessageKey
  description: ManjuS2MessageKey
}> = [
  { title: 's2.tutorial0Title', description: 's2.tutorial0Desc' },
  { title: 's2.tutorial1Title', description: 's2.tutorial1Desc' },
  { title: 's2.tutorial2Title', description: 's2.tutorial2Desc' },
  { title: 's2.tutorial3Title', description: 's2.tutorial3Desc' },
  { title: 's2.tutorial4Title', description: 's2.tutorial4Desc' },
  { title: 's2.tutorial5Title', description: 's2.tutorial5Desc' },
  { title: 's2.tutorial6Title', description: 's2.tutorial6Desc' },
  { title: 's2.tutorial7Title', description: 's2.tutorial7Desc' },
  { title: 's2.tutorial8Title', description: 's2.tutorial8Desc' },
  { title: 's2.tutorial9Title', description: 's2.tutorial9Desc' },
  { title: 's2.tutorial10Title', description: 's2.tutorial10Desc' },
]

const FEATURE_TAGS: ManjuS2MessageKey[][] = [
  [
    's2.tag.fusionImageRecognition',
    's2.tag.nineGridParsing',
    's2.tag.multiAngleMatching',
    's2.tag.adaptiveComposition',
  ],
  [
    's2.tag.stepByStepConfirmation',
    's2.tag.realTimeIntervention',
    's2.tag.smartAutopilot',
    's2.tag.directorLevelControl',
  ],
  [
    's2.tag.characterTracking',
    's2.tag.subjectRecognition',
    's2.tag.crossSceneConsistency',
    's2.tag.smartComposition',
  ],
  [
    's2.tag.fullyAutomaticPipeline',
    's2.tag.professionalOutput',
    's2.tag.batchProduction',
    's2.tag.hundredfoldEfficiency',
  ],
]

function TagIcon({ index }: { index: number }) {
  const paths = [
    <>
      <rect x='1' y='1' width='6' height='6' rx='1' />
      <rect x='9' y='9' width='6' height='6' rx='1' />
      <path d='M7 5L11 9' strokeDasharray='1.5 1.5' />
    </>,
    <>
      <circle cx='8' cy='8' r='6' />
      <path d='M8 5v3l2 2' strokeLinecap='round' />
    </>,
    <>
      <circle cx='6' cy='6' r='2.5' />
      <circle cx='11' cy='10' r='2.5' />
    </>,
    <polygon
      key='film'
      points='5,2 13,8 5,14'
      fill='currentColor'
      opacity='.3'
    />,
  ]
  return (
    <svg
      viewBox='0 0 16 16'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.2'
      aria-hidden='true'
    >
      {paths[index]}
    </svg>
  )
}
