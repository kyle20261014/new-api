import {
  ArrowUp,
  Brain,
  Camera,
  Check,
  Clapperboard,
  CornerDownLeft,
  Eraser,
  HelpCircle,
  Info,
  Keyboard,
  Layers,
  Maximize2,
  Paperclip,
  Plus,
  Settings2,
  Sparkles,
  Square,
  Users,
  Wand2,
  X,
} from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'

import { AUDIO_MODEL_CONFIGS } from '../data/audio-models'
import { CHAT_PLACEHOLDERS, MODELS } from '../data/catalog'
import { channelUnit, getDemoChannels } from '../data/channels'
import { IMAGE_MODEL_CONFIGS } from '../data/image-models'
import { SKILLS } from '../data/skills'
import { VIDEO_MODEL_CONFIGS } from '../data/video-models'
import type { DemoLanguage, MessageKey } from '../i18n/messages'
import {
  attachmentFromAsset,
  makeAttachment,
  REUSE_ASSET_EVENT,
} from '../lib/asset-use'
import { tokenEstimate } from '../lib/chat-engine'
import { newId, fileKind, formatBytes } from '../lib/format'
import {
  allowedParamOptions,
  materialLabel,
  paramHint,
  paramLabel,
  paramOption,
} from '../lib/param-display'
import { PARAM_ICON_PATHS } from '../lib/source-param-icons'
import {
  isAcceptedUpload,
  partitionUploads,
  type UploadAccept,
} from '../lib/upload-accept'
import {
  missingVideoMaterialSlots,
  missingVideoRequirement,
} from '../lib/video-validation'
import { useDemoStore } from '../store'
import type { AssetRecord, AttachmentRef, ParamField } from '../types'
import { CameraDialog } from './CameraDialog'
import { ChannelPicker } from './ChannelDialog'
import { CloneVoiceDialog } from './CloneVoiceDialog'
import { PopoverMenu, MenuOption, useT } from './common'
import { Dialog } from './dialog'
import { VoicePicker } from './VoicePicker'

const MAX_FILES = 10
const MAX_SINGLE = 100 * 1024 * 1024

const PARAM_DESCRIPTIONS: Record<string, string> = {
  count: '选择生成内容的数量',
  version: '选择模型版本；增强版细节更丰富，部分渠道价格更高',
  ratio: '选择画面比例；自适应时由模型按提示词或参考图决定画幅',
  resolution: '选择输出清晰度；分辨率越高耗时与消耗越高',
  quality: '渲染质量档位，越高细节越足、耗时越长',
  transparent: '是否输出透明底 PNG；透明背景会自动以 PNG 输出',
  format: '选择输出文件格式',
  background: '选择背景处理方式',
  mode: '选择生成模式',
  duration: '选择视频时长；生成消耗可能与时长相关',
  aspect: '选择视频画面比例',
  speed: '选择生成速度档位',
  sampleRate: '选择音频采样率',
  bitrate: '选择音频码率',
  emotion: '选择情感风格',
  tone: '选择音色倾向',
  soundEffect: '选择声音效果',
}
const MAX_TOTAL = 300 * 1024 * 1024
const CHANNEL_STRATEGY_LABEL: Record<string, MessageKey> = {
  auto: 'channel.best',
  price: 'channel.price',
  speed: 'channel.speed',
  success: 'channel.success',
}
const MATERIAL_SIZE: Record<string, number> = {
  image: 142_000,
  video: 1_024_000,
  audio: 96_000,
}

function attachmentIcon(kind: AttachmentRef['kind']) {
  if (kind === 'video') return <Clapperboard size={14} />
  if (kind === 'audio') return <Sparkles size={14} />
  return <Paperclip size={14} />
}

function slotKind(accept: string): AttachmentRef['kind'] {
  if (accept === 'image') return 'image'
  if (accept === 'video') return 'video'
  if (accept === 'document' || accept === 'text') return 'document'
  return 'audio'
}

interface SendPayload {
  prompt: string
  params: Record<string, string>
  materials: AttachmentRef[]
}

function useTextareaAutoSize(
  ref: React.RefObject<HTMLTextAreaElement | null>,
  value: string
): void {
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const rootFontSize =
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ||
      16
    const maxHeight = 13.1875 * rootFontSize
    element.style.height = 'auto'
    element.style.height = `${Math.min(maxHeight, Math.max(64, element.scrollHeight))}px`
  }, [ref, value])
}

function readDraft(modelId: string): string {
  try {
    return window.localStorage.getItem(`mowan-llm-demo-draft-${modelId}`) ?? ''
  } catch {
    return ''
  }
}

function useComposerState(modelId: string, resetEpoch: number) {
  const [text, setText] = useState(() => readDraft(modelId))
  const [attachments, setAttachments] = useState<AttachmentRef[]>([])
  const [error, setError] = useState('')
  const skipPersist = useRef(false)
  const lastEpoch = useRef(resetEpoch)
  useEffect(() => {
    if (lastEpoch.current === resetEpoch) return
    lastEpoch.current = resetEpoch
    skipPersist.current = true
    setText('')
    setAttachments([])
    setError('')
  }, [resetEpoch])
  useEffect(() => {
    setText(readDraft(modelId))
    setError('')
  }, [modelId])
  useEffect(() => {
    if (skipPersist.current) {
      skipPersist.current = false
      return
    }
    try {
      window.localStorage.setItem(`mowan-llm-demo-draft-${modelId}`, text)
    } catch {
      // Draft persistence is best-effort in restricted storage.
    }
  }, [modelId, text])
  return { text, setText, attachments, setAttachments, error, setError }
}

function acceptFor(
  kind: 'image' | 'video' | 'audio' | 'document' | 'all'
): string {
  if (kind === 'image') return 'image/*'
  if (kind === 'video') return 'video/*'
  if (kind === 'audio') return 'audio/*'
  if (kind === 'document') {
    return '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md'
  }
  return 'image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md'
}

async function readMediaDuration(file: File): Promise<number> {
  if (!file.type.startsWith('audio/') && !file.type.startsWith('video/')) {
    return 0
  }
  const url = URL.createObjectURL(file)
  try {
    return await new Promise<number>((resolve) => {
      const media = document.createElement(
        file.type.startsWith('audio/') ? 'audio' : 'video'
      )
      const timer = window.setTimeout(() => resolve(0), 4000)
      media.preload = 'metadata'
      media.onloadedmetadata = () => {
        window.clearTimeout(timer)
        resolve(Number.isFinite(media.duration) ? media.duration : 0)
      }
      media.onerror = () => {
        window.clearTimeout(timer)
        resolve(0)
      }
      media.src = url
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

function AttachmentStrip({
  attachments,
  onRemove,
}: {
  attachments: AttachmentRef[]
  onRemove: (id: string) => void
}) {
  const { t, language } = useT()
  if (attachments.length === 0) return null
  return (
    <div className='attachment-strip'>
      {attachments.map((attachment) => (
        <div className='attachment-card' key={attachment.id}>
          {attachment.kind === 'image' ? (
            <img src={attachment.url} alt={attachment.name} />
          ) : (
            <span className='attachment-file-icon'>
              {attachmentIcon(attachment.kind)}
            </span>
          )}
          <div className='attachment-info'>
            <div className='attachment-name'>{attachment.name}</div>
            <div className='attachment-size'>
              {formatBytes(attachment.size, language)}
            </div>
          </div>
          <button
            type='button'
            className='attachment-remove'
            aria-label={`${t('common.remove')} ${attachment.name}`}
            onClick={() => onRemove(attachment.id)}
          >
            <X size={11} />
          </button>
        </div>
      ))}
    </div>
  )
}

export function ChatComposer({
  streaming,
  onSend,
  onStop,
  onOpenPanel,
  quoted,
  onClearQuote,
}: {
  streaming: boolean
  onSend: (text: string, attachments: AttachmentRef[]) => boolean | void
  onStop: () => void
  onOpenPanel: (
    panel:
      | 'advanced'
      | 'memory'
      | 'skills'
      | 'channels'
      | 'compare'
      | 'assets'
      | 'guide'
  ) => void
  quoted?: string
  onClearQuote?: () => void
}) {
  const { t, language } = useT()
  const modelId = useDemoStore((state) => state.activeModelId)
  const resetEpoch = useDemoStore((state) => state.epoch)
  const model = MODELS.find((item) => item.id === modelId)
  const chatPlaceholder =
    language === 'zhCN' && model
      ? (CHAT_PLACEHOLDERS[model.id] ?? t('chat.placeholder'))
      : t('chat.placeholder')
  const channelStrategy = useDemoStore((state) => state.channelStrategy)
  const channelId = useDemoStore((state) => state.channelId)
  const customChannels = useDemoStore((state) => state.customChannels)
  const chatSpeed = useDemoStore((state) => state.chatSpeed)
  const setChatSpeed = useDemoStore((state) => state.setChatSpeed)
  const settings = useDemoStore((state) => state.settings)
  const selectedSkillIds = useDemoStore((state) => state.selectedSkillIds)
  const residentSkillId = useDemoStore((state) => state.residentSkillId)
  const customSkills = useDemoStore((state) => state.customSkills)
  const allSkills = [...SKILLS, ...customSkills]
  const residentSkill = residentSkillId
    ? allSkills.find((item) => item.id === residentSkillId)
    : undefined
  const activeSkillCount = new Set([
    ...selectedSkillIds,
    ...(residentSkill ? [residentSkill.id] : []),
  ]).size
  const { text, setText, attachments, setAttachments, error, setError } =
    useComposerState(modelId, resetEpoch)
  const [composing, setComposing] = useState(false)
  const [recording, setRecording] = useState(false)
  const [enterNewline, setEnterNewline] = useState(false)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)
  const [fullscreenDraft, setFullscreenDraft] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const voiceStartedAt = useRef(0)
  const voiceTimer = useRef<number | null>(null)
  const voicePressTimer = useRef<number | null>(null)
  const attachmentEpoch = useRef(0)
  const openReferenceAssets = () => {
    window.dispatchEvent(
      new CustomEvent('llm-demo:open-reference-assets', {
        detail: { limit: 10 },
      })
    )
  }
  useTextareaAutoSize(inputRef, text)

  useEffect(
    () => () => {
      if (voiceTimer.current !== null) window.clearTimeout(voiceTimer.current)
      if (voicePressTimer.current !== null) {
        window.clearTimeout(voicePressTimer.current)
      }
    },
    []
  )

  useEffect(() => {
    attachmentEpoch.current += 1
    setAttachments([])
    if (voiceTimer.current !== null) window.clearTimeout(voiceTimer.current)
    if (voicePressTimer.current !== null) {
      window.clearTimeout(voicePressTimer.current)
    }
    voiceTimer.current = null
    voicePressTimer.current = null
    setRecording(false)
  }, [modelId, setAttachments])

  useEffect(() => {
    const onReuse = (event: Event) => {
      const asset = (event as CustomEvent<AssetRecord>).detail
      if (!asset) return
      if (asset.kind === 'text' && asset.text?.trim()) {
        const imported = asset.text
        setText((current) =>
          current.trim() ? `${current}\n${imported}` : imported
        )
        window.setTimeout(() => inputRef.current?.focus(), 0)
        return
      }
      setAttachments((current) => {
        if (
          current.some((item) => item.assetId === asset.id) ||
          current.length >= MAX_FILES
        ) {
          return current
        }
        return [...current, attachmentFromAsset(asset)]
      })
    }
    window.addEventListener(REUSE_ASSET_EVENT, onReuse)
    return () => window.removeEventListener(REUSE_ASSET_EVENT, onReuse)
  }, [setAttachments, setText])

  useEffect(() => {
    const onFill = (event: Event) => {
      const content = (event as CustomEvent<string>).detail
      if (typeof content !== 'string') return
      setText(content)
      window.setTimeout(() => inputRef.current?.focus(), 0)
    }
    window.addEventListener('llm-demo:fill-composer', onFill)
    return () => window.removeEventListener('llm-demo:fill-composer', onFill)
  }, [setText])

  useEffect(() => {
    const onClear = () => {
      setText('')
      setAttachments([])
      setError('')
    }
    window.addEventListener('llm-demo:clear-composer', onClear)
    return () => window.removeEventListener('llm-demo:clear-composer', onClear)
  }, [setAttachments, setError, setText])
  const noChannel = ['chat-005', 'chat-024', 'chat-033'].includes(modelId)
  const channels = [...getDemoChannels(modelId), ...customChannels]
  const strategyLabel = t(
    CHANNEL_STRATEGY_LABEL[channelStrategy] ?? 'channel.best'
  )
  const channelLabel = channelId
    ? (channels.find((channel) => channel.id === channelId)?.name ??
      strategyLabel)
    : strategyLabel
  const outgoing = quoted
    ? `> ${quoted.replaceAll('\n', '\n> ')}\n\n${text.trim()}`
    : text.trim()
  const estimatedTokens = tokenEstimate(outgoing)
  const overLimit = estimatedTokens > settings.maxSubmitTokens
  const composerHint = error || (overLimit ? t('chat.overSubmitLimit') : '')

  const addFiles = async (files: FileList | File[]) => {
    const epoch = attachmentEpoch.current
    const incoming = [...files]
    setError('')
    const { accepted: acceptedFiles, rejected } = partitionUploads(
      incoming,
      'all'
    )
    if (rejected.length > 0) {
      setError(
        t('chat.uploadTypeRejected', {
          name: rejected[0]?.name ?? '',
        })
      )
    }
    if (attachments.length + acceptedFiles.length > MAX_FILES) {
      setError(
        t('chat.uploadLimit', {
          count: MAX_FILES,
          size: MAX_SINGLE / (1024 * 1024),
        })
      )
      return
    }
    const total =
      attachments.reduce((sum, item) => sum + item.size, 0) +
      acceptedFiles.reduce((sum, file) => sum + file.size, 0)
    if (total > MAX_TOTAL) {
      setError(t('chat.uploadTotalLimit', { size: MAX_TOTAL / (1024 * 1024) }))
      return
    }
    for (const file of acceptedFiles) {
      if (file.size > MAX_SINGLE) {
        setError(
          t('chat.uploadSingleLimit', {
            name: file.name,
            size: MAX_SINGLE / (1024 * 1024),
          })
        )
        continue
      }
      try {
        const attachment = await makeAttachment(file)
        if (epoch !== attachmentEpoch.current) return
        setAttachments((current) => [...current, attachment])
      } catch (cause) {
        if (
          epoch !== attachmentEpoch.current ||
          (cause instanceof Error && cause.name === 'AbortError')
        ) {
          return
        }
        setError(
          cause instanceof Error
            ? cause.message
            : t('chat.uploadLimit', {
                count: MAX_FILES,
                size: MAX_SINGLE / (1024 * 1024),
              })
        )
        break
      }
    }
  }

  const send = () => {
    if (streaming) return
    if (recording) finishVoice(true)
    if (!text.trim()) {
      setError(t('chat.required'))
      return
    }
    if (overLimit) {
      setError(t('chat.overSubmitLimit'))
      return
    }
    if (onSend(outgoing, attachments) === false) return
    setText('')
    setAttachments([])
    setError('')
    onClearQuote?.()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter') return
    const native = event.nativeEvent
    if (native.isComposing || composing) return
    const sendCombo = native.metaKey || native.ctrlKey
    if (enterNewline && !sendCombo) return
    if (!enterNewline && native.shiftKey) return
    event.preventDefault()
    send()
  }

  const transcribeVoice = () => {
    setText((current) =>
      current ? `${current} 这是本地语音识别示例。` : '这是本地语音识别示例。'
    )
    setRecording(false)
    if (voiceTimer.current !== null) window.clearTimeout(voiceTimer.current)
    voiceTimer.current = null
  }

  const startVoice = () => {
    if (recording) return
    setRecording(true)
    inputRef.current?.blur()
  }

  const finishVoice = (cancelled: boolean) => {
    if (voicePressTimer.current !== null) {
      window.clearTimeout(voicePressTimer.current)
      voicePressTimer.current = null
    }
    if (!recording) return
    const elapsed = Date.now() - voiceStartedAt.current
    if (voiceTimer.current !== null) window.clearTimeout(voiceTimer.current)
    voiceTimer.current = null
    setRecording(false)
    if (!cancelled && elapsed >= 450) transcribeVoice()
  }

  const startVoicePress = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (recording || event.button !== 0) return
    voiceStartedAt.current = Date.now()
    if (voicePressTimer.current !== null) {
      window.clearTimeout(voicePressTimer.current)
    }
    voicePressTimer.current = window.setTimeout(() => {
      voicePressTimer.current = null
      startVoice()
    }, 420)
  }

  useEffect(() => {
    if (voiceTimer.current !== null) window.clearTimeout(voiceTimer.current)
    if (voicePressTimer.current !== null) {
      window.clearTimeout(voicePressTimer.current)
    }
    voiceTimer.current = null
    voicePressTimer.current = null
    setRecording(false)
  }, [resetEpoch])

  useEffect(() => {
    if (!recording) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (voiceTimer.current !== null) window.clearTimeout(voiceTimer.current)
      voiceTimer.current = null
      setRecording(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [recording])

  const openFullscreenEditor = () => {
    if (recording) finishVoice(true)
    setFullscreenDraft(text)
    setFullscreenOpen(true)
  }

  const saveFullscreenEditor = () => {
    setText(fullscreenDraft)
    setFullscreenOpen(false)
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }

  return (
    <div className='composer-wrap'>
      <button
        type='button'
        className='rail-button composer-asset-rail mode-action-button ext-asset-btn'
        data-tip={t('asset.referenceTitle')}
        aria-label={t('asset.referenceTitle')}
        onClick={openReferenceAssets}
      >
        <Layers size={12} strokeWidth={3} />
      </button>
      <div className='composer-rail'>
        <button
          type='button'
          className='rail-button'
          aria-label={t('chat.attach')}
          onClick={() => fileRef.current?.click()}
        >
          <Paperclip size={15} />
        </button>
        <button
          type='button'
          className='rail-button'
          aria-label={t('chat.compare')}
          onClick={() => onOpenPanel('compare')}
        >
          <Users size={15} />
        </button>
      </div>
      <div className='composer' data-chat='true'>
        {quoted ? (
          <div className='quote-bar'>
            <span>{quoted}</span>
            <button
              type='button'
              className='icon-button'
              aria-label={t('common.remove')}
              onClick={onClearQuote}
            >
              <X size={12} />
            </button>
          </div>
        ) : null}
        <AttachmentStrip
          attachments={attachments}
          onRemove={(id) =>
            setAttachments((current) =>
              current.filter((item) => item.id !== id)
            )
          }
        />
        <div className='composer-top'>
          <button
            type='button'
            className='composer-left-slot'
            aria-label={t('chat.attach')}
            onClick={() => fileRef.current?.click()}
          >
            <span className='composer-attach-tooltip' aria-hidden='true'>
              <span className='composer-attach-tooltip-title'>
                {t('chat.attach')} ({attachments.length}/10)
              </span>
              <span className='composer-attach-tooltip-meta'>
                IMG / VID / AUD / DOC · ≤100MB
              </span>
            </span>
            <span className='composer-left-box'>
              <span className='composer-left-plus'>+</span>
              <span className='composer-left-label'>
                {t('chat.attachmentShort')}
              </span>
              <span className='composer-left-count'>
                {attachments.length}/10
              </span>
            </span>
          </button>
          <div
            className='mobile-ref-card'
            role='button'
            tabIndex={0}
            aria-label={t('chat.attach')}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                fileRef.current?.click()
              }
            }}
          >
            <span className='mobile-ref-plus'>+</span>
            <span>{t('chat.attachmentShort')}</span>
            <span>{attachments.length}/10</span>
            <button
              type='button'
              className='mobile-ref-asset'
              aria-label={t('asset.title')}
              onClick={(event) => {
                event.stopPropagation()
                openReferenceAssets()
              }}
            >
              <Layers size={11} strokeWidth={3.818} />
            </button>
          </div>
          <div
            className='composer-input-shell'
            data-recording={recording}
            onPointerDown={startVoicePress}
            onPointerUp={() => finishVoice(false)}
            onPointerLeave={() => finishVoice(true)}
            onPointerCancel={() => finishVoice(true)}
          >
            {text.length === 0 ? (
              <span className='composer-placeholder' id='composer-voice-hint'>
                {recording ? (
                  <span className='composer-voice-hint'>
                    {t('chat.voiceRelease')}
                  </span>
                ) : (
                  <>
                    <span className='composer-voice-hint'>
                      {t('chat.voiceHoldHint')}
                    </span>
                    <span className='composer-placeholder-main'>
                      {chatPlaceholder}
                    </span>
                  </>
                )}
              </span>
            ) : null}
            <textarea
              ref={inputRef}
              className='composer-input'
              value={text}
              rows={2}
              aria-label={chatPlaceholder}
              aria-describedby='composer-voice-hint'
              placeholder={chatPlaceholder}
              onChange={(event) => {
                setText(event.target.value)
                if (error) setError('')
              }}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              onKeyDown={handleKeyDown}
            />
          </div>
          <button
            type='button'
            className='composer-asset-button shurukuang-asset-btn'
            aria-label={t('asset.textPickerTitle')}
            onClick={() =>
              window.dispatchEvent(new CustomEvent('llm-demo:open-text-assets'))
            }
          >
            <Layers size={13} strokeWidth={3.2} />
          </button>
        </div>
        {composerHint ? (
          <div className='composer-hint' data-warn='true'>
            {composerHint}
          </div>
        ) : null}
        <div className='param-row'>
          {modelId === 'chat-006' ? (
            <PopoverMenu
              trigger={
                <span>
                  {chatSpeed === 'turbo'
                    ? t('chat.speedTurbo')
                    : t('chat.speedStandard')}
                </span>
              }
              title={t('chat.speed')}
              triggerClassName='param-pill'
            >
              {(close) => (
                <>
                  <MenuOption
                    selected={chatSpeed === 'standard'}
                    label={t('chat.speedStandard')}
                    hint={t('chat.speedStandardHint')}
                    onClick={() => {
                      setChatSpeed('standard')
                      close()
                    }}
                  />
                  <MenuOption
                    selected={chatSpeed === 'turbo'}
                    label={t('chat.speedTurbo')}
                    hint={t('chat.speedTurboHint')}
                    onClick={() => {
                      setChatSpeed('turbo')
                      close()
                    }}
                  />
                </>
              )}
            </PopoverMenu>
          ) : null}
        </div>
        <div className='composer-toolbar'>
          {!noChannel ? (
            <ChannelPicker
              modelId={modelId}
              trigger={
                <button type='button' className='tool-pill' data-tool='channel'>
                  <span className='channel-spark' aria-hidden='true'>
                    <svg width='12' height='12' viewBox='0 0 1024 1024'>
                      <path
                        d='M512 64l118 330 330 118-330 118-118 330-118-330L64 512l330-118z'
                        fill='currentColor'
                      />
                    </svg>
                  </span>
                  <span className='channel-text'>{channelLabel}</span>
                  <svg
                    className='channel-chevron'
                    width='10'
                    height='10'
                    viewBox='0 0 12 12'
                    fill='none'
                    aria-hidden='true'
                  >
                    <path
                      d='M3 4.5L6 7.5L9 4.5'
                      stroke='currentColor'
                      strokeWidth='1.5'
                      strokeLinecap='round'
                      strokeLinejoin='round'
                    />
                  </svg>
                </button>
              }
            />
          ) : null}
          <button
            type='button'
            className='tool-pill'
            data-tool='advanced'
            onClick={() => onOpenPanel('advanced')}
          >
            <SlidersIcon /> {t('settings.title')}
          </button>
          <button
            type='button'
            className='tool-pill'
            data-tool='memory'
            onClick={() => onOpenPanel('memory')}
          >
            <Brain size={13} /> {t('memory.title')}
          </button>
          <button
            type='button'
            className={`tool-pill jsby-btn${activeSkillCount > 0 ? ' is-active' : ''}`}
            data-tool='skills'
            title={
              residentSkill
                ? `${t('skills.resident')}：${residentSkill.name}`
                : t('skills.title')
            }
            onClick={() => onOpenPanel('skills')}
          >
            {residentSkill ? (
              <span className='jsby-btn-avatar' aria-hidden='true'>
                {residentSkill.avatar ? (
                  <img src={residentSkill.avatar} alt='' />
                ) : (
                  residentSkill.name.slice(0, 1)
                )}
              </span>
            ) : (
              <Sparkles size={13} className='jsby-btn-icon' />
            )}
            <span className='jsby-btn-text'>
              {residentSkill ? residentSkill.name : t('skills.title')}
            </span>
            {activeSkillCount > 0 ? (
              <span className='jsby-btn-count'>{activeSkillCount}</span>
            ) : null}
          </button>
        </div>
        <span className='estimated-cost chat-cost'>
          {t('chat.tokenBilling')}
          <Info size={13} aria-hidden='true' />
        </span>
        <div className='composer-actions'>
          <button
            type='button'
            className='rail-button composer-round-action composer-enter-action'
            data-active={enterNewline}
            aria-label={t('chat.enterMode')}
            title={t('chat.enterMode')}
            onClick={() => setEnterNewline((value) => !value)}
          >
            <CornerDownLeft size={13} />
          </button>
          <button
            type='button'
            className='rail-button composer-round-action composer-fullscreen-action'
            aria-label={t('chat.fullscreen')}
            title={t('chat.fullscreen')}
            onClick={openFullscreenEditor}
          >
            <Maximize2 size={13} />
          </button>
          <button
            type='button'
            className='rail-button composer-round-action composer-clear-action'
            aria-label={t('common.clear')}
            title={t('common.clear')}
            onClick={() => {
              setText('')
              onClearQuote?.()
            }}
          >
            <Eraser size={13} />
          </button>
          <button
            type='button'
            className='rail-button composer-round-action composer-help-action'
            aria-label={t('guide.title')}
            title={t('guide.title')}
            onClick={() => onOpenPanel('guide')}
          >
            <HelpCircle size={13} />
          </button>
        </div>
        <button
          type='button'
          className='yhsc-fab'
          aria-label={t('guide.title')}
          onClick={() => onOpenPanel('guide')}
        >
          <span className='yhsc-fab-halo' aria-hidden='true' />
          <span className='yhsc-fab-core'>
            <span className='yhsc-fab-shine' aria-hidden='true' />
            <span className='yhsc-fab-label'>{t('guide.title')}</span>
            <span className='yhsc-fab-icon-wrap'>
              <HelpCircle className='yhsc-fab-icon' size={20} />
            </span>
          </span>
        </button>
        <button
          type='button'
          className='composer-send'
          data-stop={streaming}
          aria-label={streaming ? t('chat.stop') : t('chat.send')}
          onClick={streaming ? onStop : send}
        >
          {streaming ? (
            <Square size={12} fill='currentColor' />
          ) : (
            <ArrowUp size={16} />
          )}
        </button>
      </div>
      <input
        ref={fileRef}
        type='file'
        multiple
        hidden
        accept={acceptFor('all')}
        onChange={(event) => {
          if (event.target.files) void addFiles(event.target.files)
          event.target.value = ''
        }}
      />
      {fullscreenOpen ? (
        <div
          className='prompt-editor-backdrop'
          role='dialog'
          aria-modal='true'
          aria-label={t('chat.fullscreenTitle')}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              setFullscreenOpen(false)
            }
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault()
              saveFullscreenEditor()
            }
          }}
        >
          <div className='prompt-editor'>
            <div className='prompt-editor-head'>
              <strong>{t('chat.fullscreenTitle')}</strong>
              <span>{t('chat.fullscreenHint')}</span>
              <button
                type='button'
                className='icon-button'
                aria-label={t('common.save')}
                onClick={saveFullscreenEditor}
              >
                <X size={15} />
              </button>
            </div>
            <textarea
              className='prompt-editor-input'
              autoFocus
              value={fullscreenDraft}
              onChange={(event) => setFullscreenDraft(event.target.value)}
              aria-label={t('chat.fullscreenTitle')}
            />
            <div className='prompt-editor-actions'>
              <button
                type='button'
                className='secondary-button'
                onClick={() => setFullscreenOpen(false)}
              >
                {t('common.cancel')}
              </button>
              <button
                type='button'
                className='primary-button'
                onClick={saveFullscreenEditor}
              >
                {t('common.save')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function SlidersIcon() {
  return <Settings2 size={13} />
}

/** Which source glyph leads a parameter pill; unmapped fields stay text-only. */
const PARAM_ICON_FIELD: Record<string, string> = {
  count: 'count',
  version: 'version',
  format: 'format',
  quality: 'version',
  aspect: 'aspect',
  ratio: 'aspect',
  resolution: 'resolution',
  transparent: 'version',
}

function ParamIcon({ field }: { field: ParamField }) {
  const key = PARAM_ICON_FIELD[field.key]
  const icon = key ? PARAM_ICON_PATHS[key] : undefined
  if (!icon) return null
  return (
    <span className='param-icon' aria-hidden='true'>
      <svg width='14' height='14' viewBox={icon.viewBox}>
        {icon.paths.map((path) => (
          <path key={path.slice(0, 24)} d={path} fill='currentColor' />
        ))}
      </svg>
    </span>
  )
}

function switchIsOn(value: string): boolean {
  const option = value.trim()
  return (
    option === '开启' ||
    option === '联网搜索' ||
    option === '要透明背景' ||
    option === '透明' ||
    option === '保持原声' ||
    option === '保留原声' ||
    option.startsWith('开启')
  )
}

function ParamsControls({
  fields,
  values,
  onChange,
}: {
  fields: ParamField[]
  values: Record<string, string>
  onChange: (key: string, value: string) => void
}) {
  const { t, language } = useT()
  return (
    <div className='param-fields'>
      {fields.map((field) => {
        if (
          field.key === 'prompt' ||
          field.key === 'lyrics' ||
          (field.key === 'style' && field.kind === 'text')
        ) {
          return null
        }
        if (
          field.when &&
          !field.when.values.includes(values[field.when.key] ?? '')
        ) {
          return null
        }
        if (
          field.disabledWhen &&
          field.disabledWhen.values.includes(
            values[field.disabledWhen.key] ?? ''
          )
        ) {
          return null
        }
        const value = values[field.key] ?? field.defaultValue
        const fieldDisabled = Boolean(
          field.disabledWhen &&
          field.disabledWhen.values.includes(
            values[field.disabledWhen.key] ?? ''
          )
        )
        const label = paramLabel(field, language)
        const hint = displayHint(field, language)
        let pillClass = 'param-pill'
        if (fieldDisabled) {
          pillClass = 'param-pill is-disabled'
        } else if (field.key === 'count') {
          pillClass = 'param-pill param-pill-count'
        }
        if (field.kind === 'select' || field.kind === 'count') {
          return (
            <span
              key={field.key}
              className='param-group'
              data-param-key={field.key}
            >
              <PopoverMenu
                trigger={
                  <>
                    <ParamIcon field={field} />
                    <span className='param-select-value'>
                      {paramOption(value, language)}
                    </span>
                  </>
                }
                title={label}
                description={hint}
                width={240}
                ariaLabel={label}
                disabled={fieldDisabled}
                triggerClassName={pillClass}
              >
                {(close) => (
                  <div className='simple-options'>
                    {allowedParamOptions(field, values).map((option) => (
                      <button
                        type='button'
                        key={option}
                        role='menuitemradio'
                        aria-checked={option === value}
                        className='simple-option'
                        data-selected={option === value}
                        onClick={() => {
                          onChange(field.key, option)
                          if (option !== '自定义数量') close()
                        }}
                      >
                        <span>{paramOption(option, language)}</span>
                        {option === value ? <Check size={13} /> : null}
                      </button>
                    ))}
                    {field.kind === 'count' && value === '自定义数量' ? (
                      <div className='simple-custom'>
                        <input
                          className='param-number'
                          type='number'
                          min={1}
                          max={50}
                          step={1}
                          value={values.customCount ?? '1'}
                          aria-label={t('params.customCount')}
                          onChange={(event) =>
                            onChange('customCount', event.target.value)
                          }
                        />
                        <button
                          type='button'
                          className='simple-confirm'
                          onClick={close}
                        >
                          {t('common.confirm')}
                        </button>
                      </div>
                    ) : null}
                  </div>
                )}
              </PopoverMenu>
            </span>
          )
        }
        if (field.kind === 'number') {
          return (
            <label key={field.key} className='param-pill' title={hint}>
              <span>{label}</span>
              <input
                type='number'
                value={value}
                min={field.min}
                max={field.max}
                step={field.step}
                disabled={fieldDisabled}
                style={{
                  width: 56,
                  border: 0,
                  background: 'transparent',
                  color: 'inherit',
                }}
                onChange={(event) => onChange(field.key, event.target.value)}
              />
            </label>
          )
        }
        if (field.kind === 'switch') {
          const currentIndex = Math.max(0, field.options.indexOf(value))
          const active = switchIsOn(value)
          return (
            <button
              key={field.key}
              type='button'
              className='param-pill'
              aria-pressed={active}
              data-active={active}
              title={hint || label}
              aria-label={`${label} · ${paramOption(value, language)}`}
              onClick={() =>
                onChange(
                  field.key,
                  field.options[
                    (currentIndex + 1) % Math.max(1, field.options.length)
                  ] ?? '关闭'
                )
              }
            >
              <ParamIcon field={field} />
              {paramOption(value, language)}
            </button>
          )
        }
        if (field.kind === 'text') {
          return (
            <input
              key={field.key}
              className='param-number'
              value={value}
              aria-label={label}
              title={hint || label}
              onChange={(event) => onChange(field.key, event.target.value)}
            />
          )
        }
        return null
      })}
    </div>
  )
}

function initialValues(fields: ParamField[]): Record<string, string> {
  return Object.fromEntries(
    fields.map((field) => [field.key, field.defaultValue])
  )
}

export function MediaComposer({
  onGenerate,
  onOpenProcessing,
  onOpenGuide,
}: {
  onGenerate: (payload: SendPayload) => void
  onOpenProcessing: () => void
  onOpenGuide?: () => void
}) {
  const { t, language } = useT()
  const modelId = useDemoStore((state) => state.activeModelId)
  const category = useDemoStore((state) => state.category)
  const channelStrategy = useDemoStore((state) => state.channelStrategy)
  const channelId = useDemoStore((state) => state.channelId)
  const customChannels = useDemoStore((state) => state.customChannels)
  const activeModelCategory = MODELS.find(
    (item) => item.id === modelId
  )?.category
  let mediaCategory: 'image' | 'video' | 'audio' = 'image'
  if (
    activeModelCategory === 'image' ||
    activeModelCategory === 'video' ||
    activeModelCategory === 'audio'
  ) {
    mediaCategory = activeModelCategory
  } else if (
    category === 'image' ||
    category === 'video' ||
    category === 'audio'
  ) {
    mediaCategory = category
  }
  const imageConfig = IMAGE_MODEL_CONFIGS[modelId]
  const videoConfig = VIDEO_MODEL_CONFIGS[modelId]
  const audioConfig = AUDIO_MODEL_CONFIGS[modelId]
  const referenceLimit =
    imageConfig?.referenceMax ??
    (videoConfig
      ? Math.max(
          1,
          videoConfig.materials.reduce((sum, slot) => sum + slot.max, 0)
        )
      : 10)
  let fields: ParamField[] = []
  if (mediaCategory === 'image') fields = imageConfig?.fields ?? []
  if (mediaCategory === 'video') fields = videoConfig?.fields ?? []
  if (mediaCategory === 'audio') fields = audioConfig?.fields ?? []
  const [values, setValues] = useState<Record<string, string>>(() =>
    initialValues(fields)
  )
  const [prompt, setPrompt] = useState('')
  const [lyrics, setLyrics] = useState('')
  const [style, setStyle] = useState('')
  const [editorDraft, setEditorDraft] = useState<string | null>(null)
  const [enterSends, setEnterSends] = useState(true)
  const [costInfoOpen, setCostInfoOpen] = useState(false)
  const [materials, setMaterials] = useState<AttachmentRef[]>([])
  const [activeSlotKey, setActiveSlotKey] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [fieldError, setFieldError] = useState<{
    key: MessageKey
    params: Record<string, string | number>
  } | null>(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [cloneOpen, setCloneOpen] = useState(false)
  const [voice, setVoice] = useState('默认音色')
  const [voiceId, setVoiceId] = useState<string | null>(null)
  const [camera, setCamera] = useState<string[]>([])
  const fileRef = useRef<HTMLInputElement>(null)
  const materialEpoch = useRef(0)
  const editingTask = useDemoStore((state) => state.editingTask)
  const clearTaskEdit = useDemoStore((state) => state.clearTaskEdit)
  const customVoices = useDemoStore((state) => state.customVoices)

  useEffect(() => {
    if (error) setFieldError(null)
  }, [error])
  const channelLabel = channelId
    ? ([...getDemoChannels(modelId), ...customChannels].find(
        (channel) => channel.id === channelId
      )?.name ?? t(CHANNEL_STRATEGY_LABEL[channelStrategy] ?? 'channel.best'))
    : t(CHANNEL_STRATEGY_LABEL[channelStrategy] ?? 'channel.best')
  const isGif = (values.format ?? '').toUpperCase().includes('GIF')
  const filledSlot = (key: string, accept: string) =>
    materials.some(
      (item) =>
        item.slot === key || (!item.slot && item.kind === slotKind(accept))
    )
  const videoRequirement =
    mediaCategory === 'video' && videoConfig
      ? missingVideoRequirement(videoConfig, values, materials)
      : null
  const missingMaterialNames = videoConfig
    ? missingVideoMaterialSlots(videoConfig, values, materials).map((slot) =>
        materialLabel(slot.label, language)
      )
    : []
  const videoRequirementText =
    videoRequirement === 'video.requiredMaterial'
      ? t('video.requiredMaterial', {
          names: missingMaterialNames.join(
            language === 'zhCN' || language === 'zhTW' ? '、' : ', '
          ),
        })
      : t((videoRequirement ?? 'video.requiredMaterial') as MessageKey)
  const missingRequired = Boolean(videoRequirement)
  const countValue = values.count ?? ''
  const customCount = countValue === '自定义数量'

  useEffect(() => {
    setValues(initialValues(fields))
    setMaterials([])
    setActiveSlotKey(null)
    setPrompt('')
    setLyrics('')
    setStyle('')
    setCamera([])
    setError('')
    materialEpoch.current += 1
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- fields derive from modelId/category
  }, [modelId, category])

  useEffect(() => {
    if (!editingTask) return
    setValues((current) => ({ ...current, ...editingTask.params }))
    setPrompt(editingTask.prompt)
    setLyrics(editingTask.params.lyrics ?? '')
    setStyle(editingTask.params.style ?? '')
    setVoice(editingTask.params.voice ?? '默认音色')
    setVoiceId(editingTask.params.voiceId ?? null)
    setCamera(
      editingTask.params.camera
        ? editingTask.params.camera.split('、').filter(Boolean)
        : []
    )
    setMaterials(editingTask.materials.map((item) => ({ ...item })))
    setError('')
    clearTaskEdit()
  }, [editingTask, clearTaskEdit])

  useEffect(() => {
    const draft = useDemoStore.getState().inspirationDraft
    if (!draft || draft.modelId !== modelId) return
    setPrompt(draft.prompt)
    setValues((current) => ({ ...current, ...draft.params }))
    useDemoStore.setState({ inspirationDraft: null })
  }, [modelId])

  useEffect(() => {
    const isMusicModel =
      mediaCategory === 'audio' && audioConfig?.kind === 'music'
    const onReuse = (event: Event) => {
      const asset = (event as CustomEvent<AssetRecord>).detail
      if (!asset) return
      if (asset.kind === 'text' && asset.text?.trim()) {
        const imported = asset.text
        if (isMusicModel) {
          setLyrics((current) =>
            current.trim() ? `${current}\n${imported}` : imported
          )
        } else {
          setPrompt((current) =>
            current.trim() ? `${current}\n${imported}` : imported
          )
        }
        return
      }
      setMaterials((current) => {
        if (current.some((item) => item.assetId === asset.id)) return current
        if (current.length >= (imageConfig?.referenceMax ?? 10)) return current
        return [...current, attachmentFromAsset(asset)]
      })
    }
    window.addEventListener(REUSE_ASSET_EVENT, onReuse)
    return () => window.removeEventListener(REUSE_ASSET_EVENT, onReuse)
  }, [audioConfig?.kind, imageConfig?.referenceMax, mediaCategory])

  const change = (key: string, value: string) => {
    setValues((current) => {
      const next = { ...current, [key]: value }
      const ratioField = fields.find((field) => field.key === 'ratio')
      const resolutionField = fields.find((field) => field.key === 'resolution')
      const concreteRatio = ratioField?.options.find(
        (option) =>
          option !== '自适应' && option !== '自动' && option !== '自定义比例'
      )
      if (key === 'ratio') {
        if (value === '自定义比例') {
          const oneK = resolutionField?.options.find((option) =>
            option.toLowerCase().includes('1k')
          )
          if (resolutionField && oneK) next.resolution = oneK
        } else if (value === '自适应') {
          if (resolutionField?.options.includes('自适应')) {
            next.resolution = '自适应'
          }
        } else if (
          resolutionField?.options.includes('自适应') &&
          next.resolution === '自适应'
        ) {
          next.resolution =
            resolutionField.options.find((option) =>
              option.toLowerCase().includes('1k')
            ) ?? resolutionField.options[0]
        }
      } else if (key === 'resolution') {
        if (value === '自适应' && ratioField?.options.includes('自适应')) {
          next.ratio = '自适应'
        } else if (
          value !== '自适应' &&
          ratioField?.options.includes('自适应') &&
          (next.ratio === '自适应' || !next.ratio) &&
          concreteRatio
        ) {
          next.ratio = concreteRatio
        }
      } else if (key === 'version' && resolutionField) {
        const allowed = allowedParamOptions(resolutionField, next)
        if (next.resolution && !allowed.includes(next.resolution)) {
          next.resolution = allowed[0] ?? next.resolution
        }
      }
      return next
    })
  }

  const addMaterial = async (file: File) => {
    const epoch = materialEpoch.current
    const slot = videoConfig?.materials.find(
      (item) => item.key === activeSlotKey
    )
    let uploadAccept: UploadAccept = 'all'
    if (slot) uploadAccept = slot.accept as UploadAccept
    else if (imageConfig) uploadAccept = 'image'
    if (!isAcceptedUpload(file, uploadAccept)) {
      setError(t('chat.uploadTypeRejected', { name: file.name }))
      return
    }
    const kind = fileKind(file.type, file.name)
    if (materials.length >= (imageConfig?.referenceMax ?? 10) && !slot) {
      setError(`${t('params.reference')} ≤ ${imageConfig?.referenceMax ?? 10}`)
      return
    }
    if (slot) {
      const used = materials.filter((item) => item.slot === slot.key).length
      if (used >= slot.max) {
        setError(`${materialLabel(slot.label, language)} ≤ ${slot.max}`)
        return
      }
    }
    const limit = {
      image: 20 * 1024 * 1024,
      video: 300 * 1024 * 1024,
      audio: 50 * 1024 * 1024,
      document: 50 * 1024 * 1024,
      text: 5 * 1024 * 1024,
      other: 20 * 1024 * 1024,
    }[kind]
    if (file.size > limit) {
      setError(`${file.name} > ${Math.round(limit / 1024 / 1024)}MB`)
      return
    }
    const duration = await readMediaDuration(file)
    if (duration > 300) {
      setError(`${file.name} > 300s`)
      return
    }
    try {
      const attachment = await makeAttachment(file, duration)
      if (epoch !== materialEpoch.current) return
      setMaterials((current) => [
        ...current,
        { ...attachment, slot: slot?.key },
      ])
      setActiveSlotKey(null)
    } catch (reason) {
      if (
        epoch !== materialEpoch.current ||
        (reason instanceof Error && reason.name === 'AbortError')
      ) {
        return
      }
      setError(reason instanceof Error ? reason.message : t('asset.saveFailed'))
    }
  }

  const addSample = (kind: 'image' | 'video' | 'audio', slotKey?: string) => {
    const slot = videoConfig?.materials.find((item) => item.key === slotKey)
    if (slot && slotKind(slot.accept) !== kind) {
      setError(
        `${materialLabel(slot.label, language)}: ${materialLabel(
          slot.accept,
          language
        )}`
      )
      return
    }
    if (
      slot &&
      materials.filter((item) => item.slot === slot.key).length >= slot.max
    ) {
      setError(`${materialLabel(slot.label, language)} ≤ ${slot.max}`)
      return
    }
    if (!slot && materials.length >= (imageConfig?.referenceMax ?? 10)) return
    const names = {
      image: 'scene.jpg',
      video: 'video-landscape.mp4',
      audio: 'song.mp3',
    }
    const name = names[kind]
    const fixture = {
      image: 'image/jpeg',
      video: 'video/mp4',
      audio: 'audio/mpeg',
    }[kind]
    setMaterials((current) => [
      ...current,
      {
        id: newId('material'),
        name,
        mime: fixture,
        size: MATERIAL_SIZE[kind] ?? 96_000,
        kind,
        url: `/llm-demo/fixtures/${name}`,
        slot: slot?.key,
      },
    ])
  }

  const generate = () => {
    if (!prompt.trim() && materials.length === 0 && !lyrics.trim()) {
      setError(t('chat.required'))
      return
    }
    if (videoConfig?.promptLimit && prompt.length > videoConfig.promptLimit) {
      setError(t('video.promptLimit', { max: videoConfig.promptLimit }))
      return
    }
    if (missingRequired) {
      setError(videoRequirementText)
      return
    }
    if (
      isGif &&
      values.format &&
      !values.format.toUpperCase().includes('GIF')
    ) {
      setError(t('params.disabledByGif'))
      return
    }
    const invalidNumber = fields.find((field) => {
      if (field.kind !== 'number') return false
      const value = Number(values[field.key])
      if (!Number.isFinite(value)) return true
      if (field.min !== undefined && value < field.min) return true
      if (field.max !== undefined && value > field.max) return true
      return false
    })
    if (invalidNumber) {
      setFieldError({
        key: 'params.numberInvalid',
        params: {
          label: paramLabel(invalidNumber, language),
        },
      })
      setError('')
      return
    }
    if (values.ratio === '自定义比例') {
      const width = Number(values.ratioWidth)
      const height = Number(values.ratioHeight)
      if (
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width <= 0 ||
        height <= 0 ||
        width / height > 3 ||
        height / width > 3
      ) {
        setError(t('params.customRatioInvalid'))
        return
      }
    }
    const customCountValue = values.customCount
    let customCountNumber = 1
    if (customCount && customCountValue !== undefined) {
      const parsed = Number(customCountValue)
      if (
        customCountValue.trim() === '' ||
        !Number.isInteger(parsed) ||
        parsed < 1 ||
        parsed > 50
      ) {
        setFieldError({ key: 'params.customCountInvalid', params: {} })
        setError('')
        return
      }
      customCountNumber = parsed
    }
    const params: Record<string, string> = {
      ...values,
      camera: camera.join('、'),
    }
    if (customCount) params.count = `${customCountNumber} 条`
    if (voice !== '默认音色') params.voice = voice
    if (voiceId) params.voiceId = voiceId
    if (style) params.style = style
    if (lyrics) params.lyrics = lyrics
    setFieldError(null)
    onGenerate({ prompt: prompt || lyrics || style, params, materials })
    setPrompt('')
    setLyrics('')
    setStyle('')
    setMaterials([])
    setError('')
  }

  const materialKinds = videoConfig?.materials.map((slot) => slot.accept) ?? []
  const sampleKind =
    materialKinds.find((kind) => kind !== 'document') ?? 'image'
  const sampleRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    sampleRef.current = () =>
      addSample(sampleKind, videoConfig?.materials[0]?.key)
  })
  useEffect(() => {
    const onFill = () => sampleRef.current()
    window.addEventListener('llm-demo:fill-sample', onFill)
    return () => window.removeEventListener('llm-demo:fill-sample', onFill)
  }, [])
  const accept =
    materialKinds.length === 1 ? acceptFor(materialKinds[0]) : acceptFor('all')
  const activeSlot = videoConfig?.materials.find(
    (slot) => slot.key === activeSlotKey
  )
  const accepted = activeSlot ? acceptFor(activeSlot.accept) : accept
  const isAudio = mediaCategory === 'audio'
  const isMusic = isAudio && audioConfig?.kind === 'music'
  const isTts = isAudio && audioConfig?.kind === 'tts'
  let promptPlaceholder = t('image.placeholder')
  if (modelId === 'image-001') promptPlaceholder = t('image.tt25Placeholder')
  if (modelId === 'video-001') promptPlaceholder = t('video.sd20Placeholder')
  if (isTts) promptPlaceholder = t('audio.ttsPlaceholder')
  if (videoConfig?.promptPlaceholderKey) {
    promptPlaceholder = t(videoConfig.promptPlaceholderKey as MessageKey)
  }
  let hint = ''
  if (missingRequired) {
    hint = videoRequirementText
  } else if (isGif) hint = t('params.disabledByGif')
  const slotRecommendation = (videoConfig?.materials ?? [])
    .filter((slot) => slot.hintKey)
    .map((slot) => t(slot.hintKey as MessageKey))
    .join(' · ')
  const hintLine = hint || slotRecommendation
  let voiceDisplay = voice
  if (voice === '默认音色') voiceDisplay = t('processing.voiceDefault')
  else if (voice === '沉稳男声') voiceDisplay = t('processing.voiceSteadyMale')
  else if (voice === '明亮女声') {
    voiceDisplay = t('processing.voiceBrightFemale')
  }

  return (
    <div className='composer-wrap'>
      <div className='composer-rail'>
        {mediaCategory !== 'audio' ? (
          <button
            type='button'
            className='rail-button'
            aria-label={t('asset.referenceTitle')}
            title={t('asset.referenceTitle')}
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent('llm-demo:open-reference-assets', {
                  detail: {
                    limit: referenceLimit,
                    allowVideo: mediaCategory === 'video',
                  },
                })
              )
            }
          >
            <Layers size={15} />
          </button>
        ) : null}
        {mediaCategory === 'video' ? (
          <button
            type='button'
            className='rail-button'
            aria-label={t('video.cameraTitle')}
            title={t('video.cameraTitle')}
            onClick={() => setCameraOpen(true)}
          >
            <Camera size={15} />
          </button>
        ) : null}
        {mediaCategory !== 'audio' ? (
          <button
            type='button'
            className='rail-button'
            aria-label={t('processing.title')}
            title={t('processing.title')}
            onClick={onOpenProcessing}
          >
            <Wand2 size={15} />
          </button>
        ) : null}
      </div>
      <div className='composer' data-audio={isMusic}>
        <AttachmentStrip
          attachments={materials}
          onRemove={(id) =>
            setMaterials((current) => current.filter((item) => item.id !== id))
          }
        />
        {mediaCategory === 'video' &&
        (videoConfig?.materials.length ?? 0) > 0 &&
        materials.length > 0 ? (
          <div className='material-slots'>
            {videoConfig?.materials.map((slot) => (
              <button
                type='button'
                className='material-slot'
                key={slot.key}
                data-filled={filledSlot(slot.key, slot.accept)}
                title={slot.hintKey ? t(slot.hintKey as MessageKey) : undefined}
                onClick={() => {
                  setActiveSlotKey(slot.key)
                  fileRef.current?.click()
                }}
              >
                {materialLabel(slot.label, language)}
                {slot.required ||
                (slot.requiredWhen &&
                  values[slot.requiredWhen.key] === slot.requiredWhen.value)
                  ? ' *'
                  : ''}{' '}
                · {slot.max}
                {slot.hintKey ? (
                  <span className='material-slot-hint'>
                    {' '}
                    · {t(slot.hintKey as MessageKey)}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
        {isMusic ? (
          <div className='audio-top-shell'>
            <button
              type='button'
              className='audio-lyrics-pill'
              aria-label={t('audio.aiLyrics')}
              onClick={() => {
                setLyrics(
                  (current) =>
                    current ||
                    '夜色落在城市的肩上\n我们沿着灯火慢慢走\n把未说完的话写进风里'
                )
              }}
            >
              <Sparkles size={12} />
              <span>{t('audio.aiLyrics')}</span>
            </button>
            <div className='composer-top audio-top'>
              <textarea
                className='composer-input lyrics-input'
                value={lyrics}
                onChange={(event) => setLyrics(event.target.value)}
                placeholder={t('params.lyricsPlaceholder')}
                aria-label={t('params.lyrics')}
                rows={2}
              />
              <textarea
                className='composer-input'
                value={style}
                onChange={(event) => setStyle(event.target.value)}
                placeholder={t('params.stylePlaceholder')}
                aria-label={t('params.style')}
                rows={2}
              />
            </div>
          </div>
        ) : (
          <div className='composer-top'>
            {mediaCategory === 'video' &&
            (videoConfig?.materials.length ?? 0) > 0 ? (
              <div className='mobile-material-flow'>
                {videoConfig?.materials.slice(0, 4).map((slot, index) => (
                  <span className='mobile-material-item' key={slot.key}>
                    <button
                      type='button'
                      className='mobile-material-card'
                      data-filled={filledSlot(slot.key, slot.accept)}
                      title={
                        slot.hintKey ? t(slot.hintKey as MessageKey) : undefined
                      }
                      onClick={() => {
                        setActiveSlotKey(slot.key)
                        fileRef.current?.click()
                      }}
                    >
                      <Plus size={16} />
                      <span>{materialLabel(slot.label, language)}</span>
                    </button>
                    {index < Math.min(videoConfig.materials.length, 4) - 1 ? (
                      <span className='mobile-material-arrow'>→</span>
                    ) : null}
                  </span>
                ))}
              </div>
            ) : null}
            {mediaCategory === 'image' || mediaCategory === 'video' ? (
              <button
                type='button'
                className={
                  mediaCategory === 'video'
                    ? 'mobile-ref-card media-ref-video'
                    : 'mobile-ref-card'
                }
                aria-label={t('params.reference')}
                onClick={() => fileRef.current?.click()}
              >
                <span className='mobile-ref-plus'>+</span>
                <span>{t('params.reference')}</span>
                <span>
                  {materials.length}/{imageConfig?.referenceMax ?? 10}
                </span>
              </button>
            ) : null}
            <textarea
              className='composer-input'
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder={promptPlaceholder}
              aria-label={t('params.prompt')}
              maxLength={videoConfig?.promptLimit}
              rows={2}
              onKeyDown={(event) => {
                if (
                  event.nativeEvent.isComposing ||
                  event.key !== 'Enter' ||
                  event.shiftKey
                ) {
                  return
                }
                if (enterSends || event.ctrlKey || event.metaKey) {
                  event.preventDefault()
                  generate()
                }
              }}
            />
            <button
              type='button'
              className='composer-asset-button shurukuang-asset-btn'
              aria-label={t('asset.textPickerTitle')}
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('llm-demo:open-text-assets')
                )
              }
            >
              <Layers size={13} strokeWidth={3.2} />
            </button>
          </div>
        )}
        {videoConfig?.promptLimit ? (
          <div className='composer-prompt-count'>
            {prompt.length}/{videoConfig.promptLimit}
          </div>
        ) : null}
        {fieldError || error ? (
          <div className='composer-hint' data-warn='true'>
            {fieldError ? t(fieldError.key, fieldError.params) : error}
          </div>
        ) : null}
        {hintLine ? <div className='composer-hint'>{hintLine}</div> : null}
        <div className='composer-bottom'>
          <div className='param-row'>
            <ChannelPicker
              modelId={modelId}
              trigger={
                <button
                  type='button'
                  className='param-pill channel-selector-wrapper'
                  data-primary='true'
                >
                  <span className='channel-spark' aria-hidden='true'>
                    <svg width='12' height='12' viewBox='0 0 1024 1024'>
                      <path
                        d='M512 64l118 330 330 118-330 118-118 330-118-330L64 512l330-118z'
                        fill='currentColor'
                      />
                    </svg>
                  </span>
                  <span className='channel-text'>{channelLabel}</span>
                  <svg
                    className='channel-chevron'
                    width='10'
                    height='10'
                    viewBox='0 0 12 12'
                    fill='none'
                    aria-hidden='true'
                  >
                    <path
                      d='M3 4.5L6 7.5L9 4.5'
                      stroke='currentColor'
                      strokeWidth='1.5'
                      strokeLinecap='round'
                      strokeLinejoin='round'
                    />
                  </svg>
                </button>
              }
            />
            <ParamsControls fields={fields} values={values} onChange={change} />
            {isGif ? (
              <span className='param-pill' data-accent='true'>
                {t('image.gif')}
              </span>
            ) : null}
            {camera.length > 0 ? (
              <span className='param-pill'>{camera.join(' · ')}</span>
            ) : null}
            {isTts ? (
              <button
                type='button'
                className='param-pill'
                onClick={() => setVoiceOpen(true)}
              >
                {voiceDisplay}{' '}
                {customVoices.length > 0 ? `+${customVoices.length}` : ''}
              </button>
            ) : null}
          </div>
          <div className='composer-toolbar'>
            <button
              type='button'
              className='tool-pill'
              onClick={() => fileRef.current?.click()}
            >
              <Paperclip size={13} /> {t('chat.attach')}
            </button>
            {isTts && audioConfig?.clone ? (
              <button
                type='button'
                className='tool-pill'
                onClick={() => setCloneOpen(true)}
              >
                <MicIcon /> {t('audio.cloneTitle')}
              </button>
            ) : null}
            <button
              type='button'
              className='tool-pill'
              onClick={onOpenProcessing}
            >
              <Wand2 size={13} /> {t('processing.title')}
            </button>
            {isMusic ? (
              <div className='media-composer-actions'>
                <button
                  type='button'
                  className='rail-button composer-round-action media-prompt-action'
                  data-audio-action='enter'
                  aria-label={t('chat.voiceInput')}
                  title={t('chat.voiceInput')}
                  onClick={() =>
                    (document.activeElement as HTMLElement | null)?.blur()
                  }
                >
                  <Keyboard size={13} />
                </button>
                <button
                  type='button'
                  className='rail-button composer-round-action media-prompt-action'
                  data-audio-action='clear'
                  aria-label={t('common.clear')}
                  title={t('common.clear')}
                  onClick={() => {
                    setLyrics('')
                    setStyle('')
                  }}
                >
                  <Eraser size={13} />
                </button>
                {onOpenGuide ? (
                  <button
                    type='button'
                    className='rail-button composer-round-action media-prompt-action composer-help-action'
                    aria-label={t('guide.title')}
                    title={t('guide.title')}
                    onClick={onOpenGuide}
                  >
                    <HelpCircle size={13} />
                  </button>
                ) : null}
              </div>
            ) : (
              <div className='media-composer-actions'>
                <button
                  type='button'
                  className='rail-button composer-round-action media-prompt-action'
                  data-active={!enterSends}
                  aria-label={t('chat.enterMode')}
                  title={t('chat.enterMode')}
                  aria-pressed={enterSends}
                  onClick={() => setEnterSends((current) => !current)}
                >
                  <CornerDownLeft size={13} />
                </button>
                <button
                  type='button'
                  className='rail-button composer-round-action media-prompt-action'
                  aria-label={t('media.fullscreen')}
                  title={t('media.fullscreen')}
                  onClick={() => setEditorDraft(prompt)}
                >
                  <Maximize2 size={13} />
                </button>
                <button
                  type='button'
                  className='rail-button composer-round-action media-prompt-action'
                  aria-label={t('common.clear')}
                  title={t('common.clear')}
                  onClick={() => setPrompt('')}
                >
                  <Eraser size={13} />
                </button>
                {onOpenGuide ? (
                  <button
                    type='button'
                    className='rail-button composer-round-action media-prompt-action composer-help-action'
                    aria-label={t('guide.title')}
                    title={t('guide.title')}
                    onClick={onOpenGuide}
                  >
                    <HelpCircle size={13} />
                  </button>
                ) : null}
              </div>
            )}
            <button
              type='button'
              className='composer-send'
              aria-label={t('common.generate')}
              onClick={generate}
            >
              <ArrowUp size={16} />
            </button>
          </div>
        </div>
        <span className='estimated-cost'>
          {mediaCategory === 'video' ? (
            <span className='price-type'>{t('params.expected')}</span>
          ) : null}
          <b>
            ⚡
            {(
              [...getDemoChannels(modelId), ...customChannels].find(
                (channel) => channel.id === channelId
              ) ?? getDemoChannels(modelId)[0]
            )?.inputPrice ?? '—'}
            {t(channelUnit(modelId))}
          </b>
          <button
            className='price-info-btn'
            type='button'
            aria-label={t('media.costDetails')}
            onClick={() => setCostInfoOpen(true)}
          >
            <Info size={10} aria-hidden='true' />
          </button>
        </span>
        {isMusic ? null : (
          <button
            type='button'
            className='composer-ai media-prompt-ai'
            aria-label={t('media.aiPrompt')}
            title={t('media.aiPrompt')}
            onClick={() =>
              setPrompt(
                (current) =>
                  `${current}${current ? '\n' : ''}${t('media.aiSuffix')}`
              )
            }
          >
            AI
          </button>
        )}
        <input
          ref={fileRef}
          type='file'
          hidden
          multiple
          accept={accepted}
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void addMaterial(file)
            event.target.value = ''
          }}
        />
      </div>
      <CameraDialog
        open={cameraOpen}
        onOpenChange={setCameraOpen}
        value={camera}
        onChange={setCamera}
      />
      <Dialog
        open={costInfoOpen}
        onOpenChange={setCostInfoOpen}
        title={t('media.costDetails')}
      >
        <p>{t('media.costLocal')}</p>
      </Dialog>
      <Dialog
        open={editorDraft !== null}
        onOpenChange={(open, details) => {
          if (!open && editorDraft !== null) {
            if (details.reason !== 'escape-key') setPrompt(editorDraft)
            setEditorDraft(null)
          }
        }}
        title={t('media.fullscreen')}
        contentClassName='media-prompt-editor'
        footer={
          <>
            <button
              type='button'
              className='secondary-button'
              onClick={() => setEditorDraft(null)}
            >
              {t('common.cancel')}
            </button>
            <button
              type='button'
              className='primary-button'
              onClick={() => {
                setPrompt(editorDraft ?? '')
                setEditorDraft(null)
              }}
            >
              {t('common.save')}
            </button>
          </>
        }
      >
        <div
          onKeyDownCapture={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              setEditorDraft(null)
            }
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault()
              setPrompt(editorDraft ?? '')
              setEditorDraft(null)
            }
          }}
        >
          <textarea
            className='form-textarea'
            autoFocus
            value={editorDraft ?? ''}
            aria-label={t('media.fullscreen')}
            onChange={(event) => setEditorDraft(event.target.value)}
          />
        </div>
      </Dialog>
      <VoicePicker
        open={voiceOpen}
        onOpenChange={setVoiceOpen}
        value={voice}
        onChange={(item) => {
          setVoice(item.name)
          setVoiceId(item.custom ? item.id : null)
        }}
        onCreate={() => setCloneOpen(true)}
      />
      <CloneVoiceDialog
        open={cloneOpen}
        onOpenChange={setCloneOpen}
        onCreated={(item) => {
          setVoice(item.name)
          setVoiceId(item.id)
        }}
      />
    </div>
  )
}

function MicIcon() {
  return <Sparkles size={13} />
}

function displayHint(field: ParamField, language: DemoLanguage): string {
  const sourceHint = field.hint ?? PARAM_DESCRIPTIONS[field.key] ?? ''
  if (!sourceHint) return ''
  return paramHint({ ...field, hint: sourceHint }, language)
}
