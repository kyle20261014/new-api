import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import {
  History,
  Layers,
  LayoutGrid,
  MessagesSquare,
  Sparkles,
} from 'lucide-react'
import { useRef, useState, type CSSProperties } from 'react'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import {
  Dialog as DialogRoot,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'

import { MODELS } from '../../data/catalog'
import { SKILLS } from '../../data/skills'
import { validModelCount } from '../../data/source-independent-state'
import type { SourceMultiModelMessageKey } from '../../i18n/source-multi-model-messages'
import { useDemoStore } from '../../store'
import { ModelIcon, useT } from '../common'
import { Dialog } from '../dialog'
import {
  multiModelAnswer,
  multiModelContext,
  multiModelStatus,
} from './multi-model-helpers'
import type { IndependentFamilyProps } from './SourceIndependentWorkspace'

import '../../source-multi-model-workspace.css'

const page = { 'data-v-9cf5a2d2': '' }
const selector = { 'data-v-e1d7eebe': '' }
const welcome = { 'data-v-cf3026ac': '' }
const round = { 'data-v-0a63ca35': '' }
const card = { 'data-v-033d8a5c': '' }
const summaryScope = { 'data-v-23fca381': '' }
const conversation = { 'data-v-d796e2db': '' }
const mobile = { 'data-v-51391835': '' }
const mobileSlot = { 'data-v-51391835-s': '' }
const chatModels = MODELS.filter((model) => model.category === 'chat')
const configPrefix = 'chat.multiModel.moXingXuanZe.moXingXuanZe.'
const heroPrefix = 'chat.multiModel.xinDuiHua.xinDuiHua.'
const summaryPrefix = 'chat.multiModel.duiHuaQu.zongJieQu.'

export interface MultiModelWorkspaceProps extends IndependentFamilyProps {
  runStatus?: 'pending' | 'complete' | 'error'
  isUploading?: boolean
  onOpenHistory?: () => void
}

function SourceGlyph(props: {
  kind: 'add' | 'close' | 'send'
  size?: 14 | 16
}) {
  if (props.kind === 'send') {
    return (
      <svg
        width='16'
        height='16'
        viewBox='0 0 24 24'
        preserveAspectRatio='xMidYMid meet'
        fill='none'
        role='presentation'
        className='send-icon'
        {...page}
      >
        <g {...page}>
          <path
            data-follow-fill='currentColor'
            d='M12.002 3c.424 0 .806.177 1.079.46l5.98 5.98.103.114a1.5 1.5 0 0 1-2.225 2.006l-3.437-3.436V19.5l-.008.153a1.5 1.5 0 0 1-2.985 0l-.007-.153V8.122l-3.44 3.438a1.5 1.5 0 0 1-2.225-2.006l.103-.115 6-5.999.025-.025.059-.052.044-.037c.029-.023.06-.044.09-.065l.014-.01a1.43 1.43 0 0 1 .101-.062l.03-.017c.209-.11.447-.172.699-.172Z'
            fill='#ffffff'
            {...page}
          />
        </g>
      </svg>
    )
  }
  const paths = {
    add: 'M12 5V19M5 12H19',
    close: 'M18 6L6 18M6 6L18 18',
  }
  return (
    <svg
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox='0 0 24 24'
      fill='none'
      aria-hidden='true'
      {...selector}
    >
      <path
        d={paths[props.kind]}
        stroke='currentColor'
        strokeWidth='2'
        strokeLinecap='round'
        strokeLinejoin='round'
        {...selector}
      />
    </svg>
  )
}

function MobileActions(props: {
  disabled: boolean
  roleName?: string
  onHistory?: () => void
  onMessages: () => void
  onSkills: () => void
  onConfigure: () => void
}) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const accent = { '--mobile-action-accent': '0, 202, 224' } as CSSProperties
  const actions = [
    {
      label: t('chat.liShiCeLan.mobileHistory'),
      Icon: History,
      disabled: !props.onHistory,
      select: props.onHistory,
    },
    {
      label: t('chat.liShiCeLan.mobileMessages'),
      Icon: MessagesSquare,
      disabled: false,
      select: props.onMessages,
    },
    {
      label: props.roleName || t('chat.jiNengGuangChang.anNiu'),
      Icon: Sparkles,
      disabled: props.disabled,
      select: props.onSkills,
    },
    {
      label: t(`${configPrefix}configureMultiModelAnswers`),
      Icon: Layers,
      disabled: props.disabled,
      select: props.onConfigure,
    },
  ]
  return (
    <DialogRoot open={open} onOpenChange={setOpen}>
      <div
        className='mobile-action-entry has-start-input'
        style={accent}
        {...mobile}
        {...page}
      >
        <Button
          ref={trigger}
          variant='ghost'
          className='mobile-action-fab'
          {...mobile}
          aria-label={t('chat.chat.mobileActions')}
          title={t('chat.chat.mobileActions')}
          onClick={() => setOpen(true)}
        >
          <LayoutGrid
            size={16}
            strokeWidth={2}
            absoluteStrokeWidth
            aria-hidden='true'
            {...mobile}
          />
        </Button>
      </div>
      <DialogPortal className='source-agent-host multi-model-source-portal'>
        <DialogOverlay
          className='mobile-actions-overlay'
          style={accent}
          {...mobile}
        />
        <DialogPrimitive.Popup
          className='mobile-actions-panel multi-model-mobile-panel'
          style={accent}
          {...mobile}
          finalFocus={trigger}
        >
          <header className='mobile-actions-header' {...mobile}>
            <div {...mobile}>
              <DialogTitle className='mobile-actions-title' {...mobile}>
                {t('chat.chat.mobileActions')}
              </DialogTitle>
              <DialogDescription
                className='mobile-actions-subtitle'
                {...mobile}
              >
                {t('chat.chat.mobileActionsHint')}
              </DialogDescription>
            </div>
            <DialogClose
              render={
                <Button
                  className='mobile-actions-close'
                  variant='ghost'
                  {...mobile}
                />
              }
              aria-label={t('common.close')}
            >
              <svg
                viewBox='0 0 24 24'
                fill='none'
                aria-hidden='true'
                {...mobile}
              >
                <path
                  d='M18 6L6 18M6 6l12 12'
                  stroke='currentColor'
                  strokeWidth='2'
                  strokeLinecap='round'
                  {...mobile}
                />
              </svg>
            </DialogClose>
          </header>
          <div className='mobile-actions-list' {...mobile}>
            {actions.map(({ label, Icon, disabled, select }) => (
              <Button
                key={label}
                className='mobile-action-item'
                variant='ghost'
                {...page}
                {...mobileSlot}
                disabled={disabled}
                onClick={() => {
                  if (disabled) return
                  setOpen(false)
                  select?.()
                }}
              >
                <Icon size={18} aria-hidden='true' {...page} />
                <span {...page}>{label}</span>
              </Button>
            ))}
          </div>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </DialogRoot>
  )
}

function Welcome(props: { onExample: (text: string) => void }) {
  const { t } = useT()
  const features = [
    [
      'multiplePerspectives',
      'gptClaudeGeminiAndMoreRespondTogether',
      'linear-gradient(135deg, rgba(255,215,0,0.15), rgba(255,140,0,0.1))',
    ],
    [
      'intelligentIntegration',
      'aiAutomaticallyAnalyzesAndComparesToGenerateOpti',
      'linear-gradient(135deg, rgba(168,85,247,0.15), rgba(139,92,246,0.1))',
    ],
    [
      'parallelAcceleration',
      'multipleModelsRunTogetherForFasterResponses',
      'linear-gradient(135deg, rgba(0,217,255,0.15), rgba(59,130,246,0.1))',
    ],
    [
      'qualityAssurance',
      'crossValidationToReduceHallucinationsAndErrors',
      'linear-gradient(135deg, rgba(255,107,157,0.15), rgba(236,72,153,0.1))',
    ],
  ] as const
  const examples = [
    [
      '🧠',
      'inDepthAnalysis',
      'analyzeTheImpactOfArtificialIntelligenceOnTheJob',
    ],
    ['💻', 'codeDesign', 'helpMeDesignAHighlyConcurrentOrderProcessingSyst'],
    [
      '📝',
      'creativeWriting',
      'writeAPopularScienceArticleAboutQuantumComputing',
    ],
    [
      '🔍',
      'comparativeAnalysis',
      'comparativelyAnalyzeTheAdvantagesAndDisadvantage',
    ],
  ] as const
  return (
    <div className='xin-dui-hua' {...welcome}>
      <div className='bg-layer' {...welcome}>
        <div className='bg-orb orb-1' {...welcome} />
        <div className='bg-orb orb-2' {...welcome} />
        <div className='bg-grid' {...welcome} />
      </div>
      <div className='main-content' {...welcome}>
        <div className='header-zone' {...welcome}>
          <div className='logo-wrap' {...welcome}>
            <div className='logo-pulse' {...welcome} />
            <div className='logo-icon' {...welcome}>
              <img
                src='/llm-demo/source/Chat_Duo.svg'
                alt=''
                width='44'
                height='44'
                {...welcome}
              />
            </div>
          </div>
          <div className='title-group' {...welcome}>
            <h1 className='main-title' {...welcome}>
              {t(`${heroPrefix}multiModelCollaboration2`)}{' '}
              <span className='highlight' {...welcome}>
                {t(`${heroPrefix}intelligentConversation`)}
              </span>
            </h1>
            <p className='sub-title' {...welcome}>
              {t(
                `${heroPrefix}simultaneouslyCallMultipleTopAiModelsToFuseTheBe`
              )}
            </p>
          </div>
        </div>
        <div className='features-zone' {...welcome}>
          {features.map(([name, description, background], index) => (
            <div className='feature-item' key={name} {...welcome}>
              <div className='feat-icon' style={{ background }} {...welcome}>
                <svg
                  width='26'
                  height='26'
                  viewBox='0 0 24 24'
                  fill='none'
                  aria-hidden='true'
                  {...welcome}
                >
                  {index === 0 && (
                    <>
                      <circle cx='6' cy='6' r='3' fill='#FFD700' />
                      <circle cx='18' cy='6' r='3' fill='#00D9FF' />
                      <circle cx='6' cy='18' r='3' fill='#FF6B9D' />
                      <circle cx='18' cy='18' r='3' fill='#A855F7' />
                    </>
                  )}
                  {index === 1 && (
                    <>
                      <path
                        d='M12 3L21 8V16L12 21L3 16V8L12 3Z'
                        stroke='#A855F7'
                        strokeWidth='1.5'
                      />
                      <circle cx='12' cy='12' r='4' fill='#A855F7' />
                    </>
                  )}
                  {index === 2 && (
                    <>
                      <path
                        d='M12 2V6M12 18V22M6 12H2M22 12H18'
                        stroke='#00D9FF'
                        strokeWidth='2'
                        strokeLinecap='round'
                      />
                      <circle cx='12' cy='12' r='4' fill='#00D9FF' />
                    </>
                  )}
                  {index === 3 && (
                    <>
                      <path
                        d='M9 12L11 14L15 10'
                        stroke='#FF6B9D'
                        strokeWidth='2'
                        strokeLinecap='round'
                        strokeLinejoin='round'
                      />
                      <circle
                        cx='12'
                        cy='12'
                        r='9'
                        stroke='#FF6B9D'
                        strokeWidth='1.5'
                      />
                    </>
                  )}
                </svg>
              </div>
              <div className='feat-info' {...welcome}>
                <div className='feat-name' {...welcome}>
                  {t(`${heroPrefix}${name}`)}
                </div>
                <div className='feat-desc' {...welcome}>
                  {t(`${heroPrefix}${description}`)}
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className='quick-zone' {...welcome}>
          <div className='quick-label' {...welcome}>
            <span className='spark' {...welcome}>
              ✦
            </span>{' '}
            {t(`${heroPrefix}quickStart`)}
          </div>
          <div className='quick-list' {...welcome}>
            {examples.map(([icon, title, text]) => (
              <Button
                variant='ghost'
                className='quick-btn'
                key={title}
                {...welcome}
                onClick={() => props.onExample(t(`${heroPrefix}${text}`))}
              >
                <span className='q-icon' {...welcome}>
                  {icon}
                </span>
                <span className='q-text' {...welcome}>
                  {t(`${heroPrefix}${title}`)}
                </span>
              </Button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function ModelConfiguration(props: {
  models: string[]
  summaryModel: string
  disabled: boolean
  onClose: () => void
  onConfirm: (models: string[], summaryModel: string) => void
}) {
  const { t } = useT()
  const [models, setModels] = useState(props.models)
  const [summaryModel, setSummaryModel] = useState(props.summaryModel)
  const [picker, setPicker] = useState<'answer' | 'summary' | null>(null)
  const pickerTrigger = useRef<HTMLElement | null>(null)
  const available = chatModels.filter(
    (model) => picker === 'summary' || !models.includes(model.id)
  )
  const valid =
    validModelCount(models) &&
    models.every((id) => chatModels.some((model) => model.id === id))
  let footerKey: SourceMultiModelMessageKey = `${configPrefix}configurationCompleted`
  let footerClass = ''
  if (!valid) {
    footerKey = `${configPrefix}selectAtLeastAnswerModels`
    footerClass = 'is-error'
  } else if (!summaryModel) {
    footerKey = `${configPrefix}ifTheSummaryModelIsNotSelectedTheAnswersOfEachMo`
    footerClass = 'is-optional'
  }
  return (
    <DialogRoot
      open
      onOpenChange={(open) => {
        if (!open) props.onClose()
      }}
    >
      <DialogPortal className='source-agent-host multi-model-source-portal'>
        <DialogOverlay className='modal-overlay' {...selector} />
        <DialogPrimitive.Popup
          className='modal-container multi-model-source-modal'
          {...selector}
        >
          <header className='modal-header' {...selector}>
            <DialogTitle render={<h3 />} {...selector}>
              {t(`${configPrefix}configureMultiModelAnswers`)}
            </DialogTitle>
            <DialogClose
              render={
                <Button variant='ghost' className='close-btn' {...selector} />
              }
              aria-label={t('common.close')}
            >
              <SourceGlyph kind='close' />
            </DialogClose>
          </header>
          <DialogDescription className='sr-only'>
            {t('multi.catalogNote')}
          </DialogDescription>
          <div className='modal-body' {...selector}>
            <section className='section' {...selector}>
              <div className='section-header' {...selector}>
                <div className='section-title' {...selector}>
                  <span className='title-icon' {...selector}>
                    🤖
                  </span>
                  {t(`${configPrefix}answerModel`)}
                  <span
                    className={`count-tag ${valid ? 'is-valid' : ''}`}
                    {...selector}
                  >
                    {models.length}/5
                  </span>
                </div>
                <span className='section-tip' {...selector}>
                  {t(`${configPrefix}selectAnswerModelsTip`, {
                    min: 2,
                    max: 5,
                  })}
                </span>
              </div>
              <div className='selected-list' {...selector}>
                {models.map((id, index) => (
                  <div className='selected-item' key={id} {...selector}>
                    <span className='item-index' {...selector}>
                      {index + 1}
                    </span>
                    <div className='item-avatar' {...selector}>
                      <ModelIcon modelId={id} />
                    </div>
                    <span className='item-name' {...selector}>
                      {chatModels.find((model) => model.id === id)?.name ??
                        t('multi.unavailableModel', { model: id })}
                    </span>
                    <Button
                      className='remove-btn'
                      variant='ghost'
                      {...selector}
                      aria-label={t('multi.removeModel', {
                        model:
                          chatModels.find((model) => model.id === id)?.name ??
                          id,
                      })}
                      disabled={props.disabled || models.length <= 2}
                      onClick={() =>
                        setModels(models.filter((value) => value !== id))
                      }
                    >
                      <SourceGlyph kind='close' size={14} />
                    </Button>
                  </div>
                ))}
                <Button
                  className='add-model-btn'
                  variant='ghost'
                  {...selector}
                  disabled={props.disabled || models.length >= 5}
                  onClick={(event) => {
                    pickerTrigger.current = event.currentTarget
                    setPicker('answer')
                  }}
                >
                  <SourceGlyph kind='add' />
                  {t(`${configPrefix}addAnswerModel`)}
                </Button>
              </div>
            </section>
            <div className='section-divider' {...selector} />
            <section className='section' {...selector}>
              <div className='section-header' {...selector}>
                <div className='section-title' {...selector}>
                  <span className='title-icon' {...selector}>
                    ✨
                  </span>
                  {t(`${configPrefix}summaryModel`)}
                  <span className='count-tag is-optional' {...selector}>
                    {t(
                      'agent.apiDoc.wenDang.zuJian.yinPinTeShuJieKou.yinPinTeShuJieKou.optional'
                    )}
                  </span>
                </div>
                <span className='section-tip' {...selector}>
                  {t(
                    `${configPrefix}optionalChoose1ModelToComprehensivelySummarizeEa`
                  )}
                </span>
              </div>
              <div className='selected-list' {...selector}>
                {summaryModel ? (
                  <div className='selected-item summary-item' {...selector}>
                    <span className='item-index summary-index' {...selector}>
                      ★
                    </span>
                    <div
                      className='item-avatar summary-avatar-box'
                      {...selector}
                    >
                      <ModelIcon modelId={summaryModel} />
                    </div>
                    <span className='item-name' {...selector}>
                      {chatModels.find((model) => model.id === summaryModel)
                        ?.name ?? summaryModel}
                    </span>
                    <Button
                      className='change-btn'
                      variant='ghost'
                      {...selector}
                      disabled={props.disabled}
                      onClick={(event) => {
                        pickerTrigger.current = event.currentTarget
                        setPicker('summary')
                      }}
                    >
                      {t(`${configPrefix}replace`)}
                    </Button>
                    <Button
                      className='remove-btn summary-remove'
                      variant='ghost'
                      {...selector}
                      disabled={props.disabled}
                      aria-label={t('multi.removeModel', {
                        model:
                          chatModels.find((model) => model.id === summaryModel)
                            ?.name ?? summaryModel,
                      })}
                      onClick={() => setSummaryModel('')}
                    >
                      <SourceGlyph kind='close' size={14} />
                    </Button>
                  </div>
                ) : (
                  <Button
                    className='add-model-btn summary-add-btn'
                    variant='ghost'
                    {...selector}
                    disabled={props.disabled}
                    onClick={(event) => {
                      pickerTrigger.current = event.currentTarget
                      setPicker('summary')
                    }}
                  >
                    <SourceGlyph kind='add' />
                    {t(`${configPrefix}selectSummaryModelOptional`)}
                  </Button>
                )}
              </div>
            </section>
          </div>
          <footer className='modal-footer' {...selector}>
            <div
              role='status'
              className={`footer-tip ${footerClass}`}
              {...selector}
            >
              <svg
                width='14'
                height='14'
                viewBox='0 0 24 24'
                fill='none'
                aria-hidden='true'
                {...selector}
              >
                {valid && summaryModel ? (
                  <path
                    d='M5 12L10 17L19 7'
                    stroke='currentColor'
                    strokeWidth='2'
                    strokeLinecap='round'
                    strokeLinejoin='round'
                    {...selector}
                  />
                ) : (
                  <>
                    <circle
                      cx='12'
                      cy='12'
                      r='10'
                      stroke='currentColor'
                      strokeWidth='2'
                      {...selector}
                    />
                    <path
                      d={
                        valid ? 'M12 8V13M12 17H12.01' : 'M12 8V12M12 16H12.01'
                      }
                      stroke='currentColor'
                      strokeWidth='2'
                      strokeLinecap='round'
                      {...selector}
                    />
                  </>
                )}
              </svg>
              <span {...selector}>{t(footerKey, { min: 2 })}</span>
            </div>
            <Button
              className='confirm-btn'
              {...selector}
              disabled={!valid || props.disabled}
              onClick={() => props.onConfirm(models, summaryModel)}
            >
              {t(`${configPrefix}confirmConfig`)}
            </Button>
          </footer>
          <DialogRoot
            open={picker !== null}
            onOpenChange={(open) => {
              if (!open) setPicker(null)
            }}
          >
            <DialogPortal className='source-agent-host multi-model-source-portal'>
              <DialogOverlay
                forceRender
                className='picker-overlay'
                {...selector}
              />
              <DialogPrimitive.Popup
                className='picker-container multi-model-source-picker'
                {...selector}
                finalFocus={() => pickerTrigger.current}
              >
                <header className='picker-header' {...selector}>
                  <DialogTitle render={<h4 />} {...selector}>
                    {t(
                      picker === 'answer'
                        ? `${configPrefix}chooseAnswerModel`
                        : `${configPrefix}selectSummaryModel`
                    )}
                  </DialogTitle>
                  <DialogClose
                    render={
                      <Button
                        variant='ghost'
                        className='close-btn'
                        {...selector}
                      />
                    }
                    aria-label={t('common.close')}
                  >
                    <SourceGlyph kind='close' size={14} />
                  </DialogClose>
                </header>
                <DialogDescription className='sr-only'>
                  {t('multi.catalogNote')}
                </DialogDescription>
                <div className='picker-body' {...selector}>
                  <div className='model-grid' {...selector}>
                    {available.map((model) => (
                      <Button
                        className={`model-option ${picker === 'summary' && summaryModel === model.id ? 'is-selected' : ''}`}
                        variant='ghost'
                        key={model.id}
                        {...selector}
                        disabled={
                          props.disabled ||
                          (picker === 'answer' && models.length >= 5)
                        }
                        onClick={() => {
                          if (picker === 'summary') setSummaryModel(model.id)
                          else if (
                            models.length < 5 &&
                            !models.includes(model.id)
                          ) {
                            setModels([...models, model.id])
                          }
                          setPicker(null)
                        }}
                      >
                        <span className='option-avatar' {...selector}>
                          <ModelIcon modelId={model.id} />
                        </span>
                        <span className='option-info' {...selector}>
                          <span className='option-name' {...selector}>
                            {model.name}
                          </span>
                          <span className='option-desc' {...selector}>
                            {model.vendor}
                          </span>
                        </span>
                        {picker === 'summary' && summaryModel === model.id && (
                          <span className='option-check' {...selector}>
                            <svg
                              width='16'
                              height='16'
                              viewBox='0 0 24 24'
                              fill='none'
                              aria-hidden='true'
                              {...selector}
                            >
                              <path
                                d='M5 12L10 17L19 7'
                                stroke='currentColor'
                                strokeWidth='2.5'
                                strokeLinecap='round'
                                strokeLinejoin='round'
                                {...selector}
                              />
                            </svg>
                          </span>
                        )}
                      </Button>
                    ))}
                  </div>
                  {available.length === 0 && <p>{t('common.noResults')}</p>}
                </div>
              </DialogPrimitive.Popup>
            </DialogPortal>
          </DialogRoot>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </DialogRoot>
  )
}

export function MultiModelWorkspace(props: MultiModelWorkspaceProps) {
  const { t } = useT()
  const customSkills = useDemoStore((state) => state.customSkills)
  const installed = useDemoStore((state) => state.installedSkillIds)
  const [configure, setConfigure] = useState(false)
  const [skillPanel, setSkillPanel] = useState(false)
  const [messagePanel, setMessagePanel] = useState(false)
  const answers = useRef(new Map<string, HTMLElement>())
  const [error, setError] = useState('')
  const context = multiModelContext(props.state)
  const skills = [...SKILLS, ...customSkills].filter((skill) =>
    installed.includes(skill.id)
  )
  const role = skills.find((skill) => skill.id === context.roleId)
  const busy = props.runStatus === 'pending' || !!props.isUploading
  const summary = props.state.outputs.find((output) => output.id === 'summary')
  const answerIds = props.state.outputs
    .filter((output) => output.id !== 'summary' && output.kind === 'text')
    .flatMap((output) => (output.modelId ? [output.modelId] : []))
  const renderedModels = answerIds.length
    ? [...new Set(answerIds)]
    : props.state.models
  const showAnswers =
    props.state.outputs.length > 0 ||
    props.runStatus === 'pending' ||
    props.runStatus === 'error'
  const request = () => {
    if (busy) return
    if (!String(props.state.form.prompt ?? '').trim()) {
      setError(t('chat.chat.messageEmptyContent'))
      return
    }
    if (
      !validModelCount(props.state.models) ||
      !props.state.models.every((id) =>
        chatModels.some((model) => model.id === id)
      )
    ) {
      setConfigure(true)
      return
    }
    setError('')
    props.onRequestGenerate()
  }
  const roleAction = (
    <Button
      className='role-trigger-pill'
      variant='ghost'
      {...page}
      disabled={busy}
      onClick={() => setSkillPanel(true)}
      aria-label={t('chat.jiNengGuangChang.anNiu')}
    >
      <span className='pill-name-sm' {...page}>
        {role?.name ?? t('chat.jiNengGuangChang.anNiu')}
      </span>
      {context.skillIds.length > 0 && (
        <span className='pill-count-sm' {...page}>
          {context.skillIds.length}
        </span>
      )}
    </Button>
  )
  const modelTrigger = (
    <Button
      className='trigger-area'
      variant='ghost'
      {...selector}
      disabled={busy}
      onClick={() => setConfigure(true)}
      aria-label={t(`${configPrefix}configureMultiModelAnswers`)}
    >
      <span className='trigger-row' {...selector}>
        <span className='row-label' {...selector}>
          <span className='label-icon' {...selector}>
            🤖
          </span>
          <span className='label-text' {...selector}>
            {t(`${configPrefix}answer`)}
          </span>
        </span>
        <span className='row-content' {...selector}>
          <span className='selected-models' {...selector}>
            {props.state.models.map((id) => (
              <span key={id} className='model-avatar' {...selector}>
                <ModelIcon modelId={id} />
              </span>
            ))}
          </span>
          <span className='count-label' {...selector}>
            {t(`${configPrefix}modelCount`, {
              count: props.state.models.length,
            })}
          </span>
        </span>
      </span>
      <span className='trigger-row summary-row' {...selector}>
        <span className='row-label' {...selector}>
          <span className='label-icon' {...selector}>
            ✨
          </span>
          <span className='label-text' {...selector}>
            {t(`${configPrefix}summary`)}
          </span>
        </span>
        <span className='row-content' {...selector}>
          <span className='summary-name' {...selector}>
            {props.state.form.summary
              ? (chatModels.find(
                  (model) => model.id === props.state.form.summaryModel
                )?.name ?? t(`${configPrefix}notSelected`))
              : t(`${configPrefix}notSelected`)}
          </span>
        </span>
      </span>
    </Button>
  )
  return (
    <div className='chat-duo-wrapper multi-model-family' {...page}>
      <div className='main-content' {...page}>
        <MobileActions
          disabled={busy}
          roleName={role?.name}
          onHistory={props.onOpenHistory}
          onMessages={() => setMessagePanel(true)}
          onSkills={() => setSkillPanel(true)}
          onConfigure={() => setConfigure(true)}
        />
        <div
          className='role-selector-absolute'
          {...page}
          style={{
            height: '11.25rem',
            left: 'calc(50% - 31.5rem - 1.25rem)',
            transform: 'translateX(-100%)',
          }}
        >
          {roleAction}
        </div>
        <div
          className='model-selector-absolute'
          {...page}
          style={{
            right: 'calc(50% - 31.5rem - 1.25rem)',
            transform: 'translateX(100%)',
          }}
        >
          <div className='moxing-xuanze' {...selector}>
            {modelTrigger}
          </div>
        </div>
        <div className='chat-area' {...page}>
          {!showAnswers ? (
            <Welcome onExample={(text) => props.field('prompt', text)} />
          ) : (
            <div className='duihua-qu-container' {...conversation}>
              <div className='conversation-list' {...conversation}>
                <section className='duihua-item' {...round}>
                  <p className='multi-local-note'>{t('multi.localNote')}</p>
                  <p className='answer-content'>
                    {String(props.state.form.prompt ?? '')}
                  </p>
                  <div
                    className='models-answer-row'
                    {...round}
                    style={{
                      gridTemplateColumns: `repeat(${renderedModels.length}, 1fr)`,
                    }}
                  >
                    {renderedModels.map((id) => {
                      const output = multiModelAnswer(props.state, id)
                      const status = multiModelStatus(output, props.runStatus)
                      const badgeClass = {
                        pending: 'badge-pending',
                        completed: 'badge-success',
                        error: 'badge-error',
                      }[status]
                      const name =
                        chatModels.find((model) => model.id === id)?.name ?? id
                      const statusLabels = {
                        pending:
                          'agent.manju.gongZuoLiu.you.components.yinPinMianBan.waiting',
                        completed:
                          'agent.gongGong.zhiXingJinDu.zhiXingJinDu.complete',
                        error:
                          'agent.manjuS2.jieDianMianBan.videoProductionNode.shiPinKaPian.failed',
                      } as const
                      return (
                        <article
                          key={id}
                          ref={(element) => {
                            if (element) answers.current.set(id, element)
                            else answers.current.delete(id)
                          }}
                          tabIndex={-1}
                          aria-label={name}
                          className={`moxing-huida-ka status-${status}`}
                          {...card}
                        >
                          <div className='ka-header' {...card}>
                            <div className='model-info' {...card}>
                              <div className='model-avatar' {...card}>
                                <ModelIcon modelId={id} />
                              </div>
                              <span className='model-name' {...card}>
                                {name}
                              </span>
                            </div>
                            <div className='header-right' {...card}>
                              <div
                                role='status'
                                className={`status-badge ${badgeClass}`}
                                {...card}
                              >
                                <span className='status-text' {...card}>
                                  {t(statusLabels[status])}
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className='ka-content' {...card}>
                            {output?.text ? (
                              <div className='answer-content' {...card}>
                                {output.text}
                              </div>
                            ) : (
                              <div
                                className={
                                  status === 'error'
                                    ? 'error-state'
                                    : 'waiting-state'
                                }
                                {...card}
                              >
                                {t(statusLabels[status])}
                              </div>
                            )}
                          </div>
                          {output?.text && (
                            <CopyButton
                              value={output.text}
                              aria-label={t('common.copy')}
                              tooltip={t('common.copy')}
                              successTooltip={t('common.copied')}
                            />
                          )}
                        </article>
                      )
                    })}
                  </div>
                  {(summary ||
                    (props.state.form.summary &&
                      (props.runStatus === 'pending' ||
                        props.runStatus === 'error'))) && (
                    <section
                      className='zongjie-qu'
                      ref={(element) => {
                        if (element) answers.current.set('summary', element)
                        else answers.current.delete('summary')
                      }}
                      tabIndex={-1}
                      {...summaryScope}
                      aria-label={t(`${summaryPrefix}comprehensiveSummary`)}
                    >
                      <div className='zongjie-header' {...summaryScope}>
                        <div className='header-left' {...summaryScope}>
                          <span className='header-icon' {...summaryScope}>
                            ✨
                          </span>
                          <span className='header-title' {...summaryScope}>
                            {t(`${summaryPrefix}comprehensiveSummary`)}
                          </span>
                        </div>
                      </div>
                      <div
                        className={
                          summary?.text ? 'zongjie-content' : 'waiting-state'
                        }
                        {...summaryScope}
                      >
                        {summary?.text ? (
                          <>
                            <p className='answer-content'>{summary.text}</p>
                            <CopyButton
                              value={summary.text}
                              aria-label={t('common.copy')}
                              tooltip={t('common.copy')}
                              successTooltip={t('common.copied')}
                            />
                          </>
                        ) : (
                          <span>
                            {t(
                              props.runStatus === 'error'
                                ? `${summaryPrefix}summaryGenerationFailed`
                                : `${summaryPrefix}waitingForEachModelToCompleteItsResponse`
                            )}
                          </span>
                        )}
                      </div>
                    </section>
                  )}
                </section>
              </div>
            </div>
          )}
        </div>
        <form
          className='bottom-input-wrapper'
          {...page}
          onSubmit={(event) => {
            event.preventDefault()
            request()
          }}
        >
          <div
            className={`bottom-container ${busy ? 'is-generating-answer' : ''}`}
            {...page}
          >
            <div className='top-section' {...page}>
              <div className='input-section' {...page}>
                <div className='input-toolbar' {...page}>
                  <Button
                    variant='ghost'
                    className='input-upload-action'
                    {...page}
                    disabled
                    title={t('multi.attachmentNote')}
                  >
                    {t('chat.multiModel.chatDuo.accessories')}
                  </Button>
                  <p className='multi-local-note'>{t('multi.localNote')}</p>
                </div>
                <div className='shurukuang-container' {...page}>
                  <Textarea
                    className='shurukuang-textarea'
                    aria-label={t('ind.question')}
                    placeholder={t(
                      'chat.multiModel.chatDuo.enterYourQuestionAndMultipleModelsWillAnswerItSi'
                    )}
                    disabled={busy}
                    value={String(props.state.form.prompt ?? '')}
                    onChange={(event) =>
                      props.field('prompt', event.target.value)
                    }
                    onKeyDown={(event) => {
                      if (
                        event.key === 'Enter' &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault()
                        request()
                      }
                    }}
                  />
                </div>
                {error && <p role='alert'>{error}</p>}
              </div>
            </div>
            <div className='bottom-section' {...page}>
              <div className='selectors-scroll-container' {...page}>
                <NativeSelect
                  aria-label={t('multi.channel')}
                  disabled={busy}
                  value={context.channelId}
                  onChange={(event) =>
                    props.field('multiChannel', event.target.value)
                  }
                >
                  <NativeSelectOption value='smart_best'>
                    {t('channel.best')}
                  </NativeSelectOption>
                  <NativeSelectOption value='smart_price'>
                    {t('channel.price')}
                  </NativeSelectOption>
                  <NativeSelectOption value='smart_speed'>
                    {t('channel.speed')}
                  </NativeSelectOption>
                  <NativeSelectOption value='smart_success'>
                    {t('channel.success')}
                  </NativeSelectOption>
                </NativeSelect>
              </div>
              <Button
                type='submit'
                className={`send-button ${busy ? 'is-loading' : ''}`}
                {...page}
                disabled={busy}
                aria-label={t('chat.send')}
              >
                {busy ? (
                  <span className='send-spinner' {...page} />
                ) : (
                  <SourceGlyph kind='send' />
                )}
              </Button>
            </div>
          </div>
        </form>
        {configure && (
          <ModelConfiguration
            models={props.state.models}
            disabled={busy}
            summaryModel={
              props.state.form.summary
                ? String(props.state.form.summaryModel ?? '')
                : ''
            }
            onClose={() => setConfigure(false)}
            onConfirm={(models, summaryModel) => {
              if (busy) return
              props.patch({
                models,
                form: {
                  ...props.state.form,
                  summary: !!summaryModel,
                  summaryModel,
                },
              })
              setConfigure(false)
            }}
          />
        )}
        {skillPanel && (
          <Dialog
            open
            onOpenChange={setSkillPanel}
            title={t('chat.jiNengGuangChang.anNiu')}
            description={t('multi.catalogNote')}
            contentClassName='multi-model-dialog'
            footer={
              <Button onClick={() => setSkillPanel(false)}>
                {t('common.close')}
              </Button>
            }
          >
            <div className='multi-model-fields'>
              <label>
                <span>{t('multi.role')}</span>
                <NativeSelect
                  value={context.roleId}
                  disabled={busy}
                  onChange={(event) => {
                    if (!busy) props.field('multiRole', event.target.value)
                  }}
                >
                  <NativeSelectOption value=''>
                    {t('common.none')}
                  </NativeSelectOption>
                  {skills.map((skill) => (
                    <NativeSelectOption key={skill.id} value={skill.id}>
                      {skill.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <fieldset>
                <legend>{t('multi.skills')}</legend>
                <div className='multi-skill-list'>
                  {skills.map((skill) => (
                    <Button
                      key={skill.id}
                      variant='outline'
                      aria-pressed={context.skillIds.includes(skill.id)}
                      disabled={
                        busy ||
                        (!context.skillIds.includes(skill.id) &&
                          context.skillIds.length >= 30)
                      }
                      onClick={() =>
                        !busy &&
                        props.field(
                          'multiSkills',
                          JSON.stringify(
                            context.skillIds.includes(skill.id)
                              ? context.skillIds.filter((id) => id !== skill.id)
                              : [...context.skillIds, skill.id]
                          )
                        )
                      }
                    >
                      {skill.name}
                    </Button>
                  ))}
                  {skills.length === 0 && <p>{t('common.noResults')}</p>}
                </div>
              </fieldset>
            </div>
          </Dialog>
        )}
        <Dialog
          open={messagePanel}
          onOpenChange={setMessagePanel}
          title={t('chat.liShiCeLan.mobileMessages')}
          description={t('multi.localNote')}
          contentClassName='multi-model-dialog'
          footer={
            <Button onClick={() => setMessagePanel(false)}>
              {t('common.close')}
            </Button>
          }
        >
          <div className='multi-skill-list'>
            {props.state.outputs
              .filter((output) => output.kind === 'text' && output.text)
              .map((output) => (
                <Button
                  key={output.id}
                  variant='outline'
                  onClick={() => {
                    setMessagePanel(false)
                    const target = answers.current.get(
                      output.id === 'summary'
                        ? 'summary'
                        : (output.modelId ?? '')
                    )
                    target?.scrollIntoView?.({
                      behavior: 'smooth',
                      block: 'nearest',
                    })
                    target?.focus()
                  }}
                >
                  <span>
                    {output.id === 'summary'
                      ? t(`${summaryPrefix}comprehensiveSummary`)
                      : (chatModels.find((model) => model.id === output.modelId)
                          ?.name ?? output.modelId)}
                  </span>
                  <span className='multi-message-preview'>{output.text}</span>
                </Button>
              ))}
            {!props.state.outputs.some(
              (output) => output.kind === 'text' && output.text
            ) && <p>{t('common.noResults')}</p>}
          </div>
        </Dialog>
      </div>
    </div>
  )
}
