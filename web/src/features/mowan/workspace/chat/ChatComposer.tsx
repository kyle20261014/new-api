/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import {
  ArrowDownToLine,
  ArrowUp,
  Clapperboard,
  CornerDownLeft,
  Eraser,
  FileAudio,
  FileText,
  Gauge,
  HelpCircle,
  Layers,
  Maximize2,
  Mic,
  Paperclip,
  Square,
  Users,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import {
  assetToAttachmentRef,
  formatAssetBytes,
  inferAssetKindFromFile,
  uploadWorkspaceAsset,
} from '../assets/api'
import { ReferenceAssetPickerDialog } from '../assets/ReferenceAssetPickerDialog'
import { TextAssetPickerDialog } from '../assets/TextAssetPickerDialog'
import type { AssetKind, MessageAttachmentRef } from '../assets/types'
import { BillingRuleModal } from '../components/shared'
import { SmartRoutingPicker } from '../components/SmartRoutingControls'
import { FullscreenPromptDialog } from '../studios/FullscreenPromptDialog'
import type { WorkspaceModelItem } from '../types'
import { transcribeWorkspaceAudio } from './api'
import {
  formatSupportedAttachmentTypes,
  getSupportedAttachmentKinds,
  type WorkspaceAttachmentLimits,
  validateAttachmentAddition,
  validateAttachmentBatch,
} from './attachment-validation'
import { estimateDraftTokens, parseModelSpeedTiers } from './export-utils'
import { getChatComposerSlots } from './extensions'
import type { ChatDraftState } from './types'

const DEFAULT_MAX_SUBMIT_TOKENS = 500_000
const VOICE_HOLD_DRAG_THRESHOLD_PX = 8

function extractModelCustomPlaceholder(model: WorkspaceModelItem): string {
  const direct = (model as WorkspaceModelItem & { placeholder?: unknown })
    .placeholder
  if (typeof direct === 'string' && direct.trim()) {
    return direct.trim()
  }
  if (model.param_schema && typeof model.param_schema === 'object') {
    const schema = model.param_schema as Record<string, unknown>
    for (const key of ['placeholder', 'input_placeholder', 'prompt_placeholder']) {
      const candidate = schema[key]
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim()
      }
    }
  }
  return ''
}

export interface ChatComposerProps {
  model: WorkspaceModelItem
  conversationId: string | null
  draft: ChatDraftState
  enterToSend: boolean
  isStreaming: boolean
  canCompare: boolean
  maxSubmitTokens?: number
  collapsed?: boolean
  focusNonce?: number
  showScrollToBottom?: boolean
  onScrollToBottom?: () => void
  onDraftChange: (updater: (prev: ChatDraftState) => ChatDraftState) => void
  onToggleEnterToSend: (enterToSend: boolean) => void
  onSend: () => void
  onStop: () => void
  onOpenAssetsHub: () => void
  onOpenCompare: () => void
  onOpenGuide?: () => void
}

function renderAttachmentThumb(att: MessageAttachmentRef) {
  if (att.kind === 'image' && att.url) {
    return <img src={att.url} alt={att.name} />
  }
  if (att.kind === 'video') {
    return (
      <span className='attachment-file-icon'>
        <Clapperboard size={14} aria-hidden='true' />
      </span>
    )
  }
  if (att.kind === 'audio') {
    return (
      <span className='attachment-file-icon'>
        <FileAudio size={14} aria-hidden='true' />
      </span>
    )
  }
  return (
    <span className='attachment-file-icon'>
      <FileText size={14} aria-hidden='true' />
    </span>
  )
}

export function ChatComposer(props: ChatComposerProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const [attachHoverOpen, setAttachHoverOpen] = useState(false)
  const [refPickerOpen, setRefPickerOpen] = useState(false)
  const [textPickerOpen, setTextPickerOpen] = useState(false)
  const [uploadingFile, setUploadingFile] = useState(false)

  // Fullscreen editor state — Esc discards edits; × or Ctrl/Cmd+Enter saves & closes (matches 雪狼AI)!
  const [fullscreenOpen, setFullscreenOpen] = useState(false)

  // Long-press voice recording state (A7) with explicit intent guard against async getUserMedia races
  type VoiceIntent = 'idle' | 'holding' | 'cancelled' | 'released'
  const [recording, setRecording] = useState(false)
  const [voiceActive, setVoiceActive] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const cancelledVoiceRef = useRef(false)
  const voiceIntentRef = useRef<VoiceIntent>('idle')
  const voiceSessionSeqRef = useRef(0)
  const recordTimerRef = useRef<number | null>(null)
  const holdPressTimerRef = useRef<number | null>(null)
  const holdPointerOriginRef = useRef<{ x: number; y: number } | null>(null)

  const limits = props.model.attachment_limits as WorkspaceAttachmentLimits
  const maxAttachCount = limits.max_count || 10
  const maxVideoCount = limits.max_video_count ?? 0
  const supportedTypes = useMemo<AssetKind[]>(
    () => getSupportedAttachmentKinds(limits),
    [limits]
  )
  const speedTiers = useMemo(
    () => parseModelSpeedTiers(props.model.param_schema),
    [props.model.param_schema]
  )
  const activeSpeedTier = props.draft.speedTier || speedTiers[0]?.id || ''

  const effectiveMaxSubmitTokens =
    typeof props.maxSubmitTokens === 'number' && props.maxSubmitTokens > 0
      ? props.maxSubmitTokens
      : DEFAULT_MAX_SUBMIT_TOKENS
  const estimatedTokens = useMemo(
    () => estimateDraftTokens(props.draft.text),
    [props.draft.text]
  )
  const overTokenLimit = estimatedTokens > effectiveMaxSubmitTokens

  const composerSlots = getChatComposerSlots()

  // Auto-resize textarea height like prototype Composer.tsx
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    const rootFontSize =
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ||
      16
    const maxHeight = 13.1875 * rootFontSize
    el.style.height = 'auto'
    el.style.height = `${Math.min(maxHeight, Math.max(64, el.scrollHeight))}px`
  }, [props.draft.text])

  // Focus textarea when user clicks the collapsed keyboard FAB to expand the composer.
  useEffect(() => {
    if (!props.focusNonce || props.collapsed) return
    const timer = window.setTimeout(() => {
      textareaRef.current?.focus({ preventScroll: true })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [props.focusNonce, props.collapsed])

  const stopTracks = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current)
      recordTimerRef.current = null
    }
    if (holdPressTimerRef.current !== null) {
      window.clearTimeout(holdPressTimerRef.current)
      holdPressTimerRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
    recorderRef.current = null
  }, [])

  const cancelVoiceRecording = useCallback(() => {
    if (holdPressTimerRef.current !== null) {
      window.clearTimeout(holdPressTimerRef.current)
      holdPressTimerRef.current = null
    }
    if (voiceIntentRef.current !== 'holding' && !recording) return
    voiceIntentRef.current = 'cancelled'
    cancelledVoiceRef.current = true
    setVoiceActive(false)
    setRecording(false)
    setRecordSeconds(0)
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop()
      }
    } catch {
      // ignore
    }
    stopTracks()
    toast.info(t('workspace.chat.voiceCancelled'))
  }, [recording, stopTracks, t])

  const finishVoiceRecording = useCallback(() => {
    if (holdPressTimerRef.current !== null) {
      window.clearTimeout(holdPressTimerRef.current)
      holdPressTimerRef.current = null
    }
    if (voiceIntentRef.current !== 'holding' && !recording) return
    voiceIntentRef.current = 'released'
    setVoiceActive(false)
    if (!recording) {
      return
    }
    cancelledVoiceRef.current = false
    setRecording(false)
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop()
      }
    } catch {
      stopTracks()
      voiceIntentRef.current = 'idle'
    }
  }, [recording, stopTracks])

  const startVoiceRecording = async () => {
    if (
      recording ||
      voiceIntentRef.current === 'holding' ||
      transcribing ||
      props.isStreaming
    ) {
      return
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      toast.error(t('workspace.chat.voiceUnsupported'))
      return
    }
    const sessionId = ++voiceSessionSeqRef.current
    voiceIntentRef.current = 'holding'
    cancelledVoiceRef.current = false
    setVoiceActive(true)
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      })
      if (
        voiceSessionSeqRef.current !== sessionId ||
        voiceIntentRef.current !== 'holding'
      ) {
        for (const track of mediaStream.getTracks()) {
          track.stop()
        }
        if (voiceSessionSeqRef.current === sessionId) {
          voiceIntentRef.current = 'idle'
          setVoiceActive(false)
        }
        return
      }
      streamRef.current = mediaStream
      chunksRef.current = []
      const recorder = new MediaRecorder(mediaStream)
      recorderRef.current = recorder
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data)
        }
      }
      recorder.onstop = () => {
        const wasCancelled = cancelledVoiceRef.current
        const mimeType = recorder.mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: mimeType })
        chunksRef.current = []
        stopTracks()
        setRecordSeconds(0)
        voiceIntentRef.current = 'idle'
        setVoiceActive(false)
        if (wasCancelled) return
        if (blob.size === 0) {
          toast.info(t('workspace.chat.voiceEmptyRecording'))
          return
        }

        setTranscribing(true)
        let ext = '.webm'
        if (mimeType.includes('wav')) {
          ext = '.wav'
        } else if (mimeType.includes('ogg')) {
          ext = '.ogg'
        }
        void transcribeWorkspaceAudio(blob, `voice${ext}`)
          .then((res) => {
            const text = res.text?.trim()
            if (text) {
              props.onDraftChange((prev) => ({
                ...prev,
                text: prev.text ? `${prev.text} ${text}` : text,
              }))
            } else {
              toast.info(t('workspace.chat.voiceEmptyTranscript'))
            }
          })
          .catch((err) => handleServerError(err))
          .finally(() => setTranscribing(false))
      }
      recorder.start()
      setRecording(true)
      setRecordSeconds(0)
      recordTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1)
      }, 1000)
    } catch (err) {
      if (voiceSessionSeqRef.current === sessionId) {
        voiceIntentRef.current = 'idle'
        setVoiceActive(false)
      }
      stopTracks()
      handleServerError(err, t('workspace.chat.voicePermissionDenied'))
    }
  }

  const handleShellPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (recording || event.button !== 0 || transcribing || props.isStreaming) {
      return
    }
    if (holdPressTimerRef.current !== null) {
      window.clearTimeout(holdPressTimerRef.current)
    }
    holdPointerOriginRef.current = { x: event.clientX, y: event.clientY }
    holdPressTimerRef.current = window.setTimeout(() => {
      holdPressTimerRef.current = null
      holdPointerOriginRef.current = null
      textareaRef.current?.blur()
      void startVoiceRecording()
    }, 450)
  }

  const handleShellPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (holdPressTimerRef.current === null || !holdPointerOriginRef.current) {
      return
    }
    const dx = event.clientX - holdPointerOriginRef.current.x
    const dy = event.clientY - holdPointerOriginRef.current.y
    if (Math.hypot(dx, dy) > VOICE_HOLD_DRAG_THRESHOLD_PX) {
      window.clearTimeout(holdPressTimerRef.current)
      holdPressTimerRef.current = null
      holdPointerOriginRef.current = null
    }
  }

  // Cancel pending or active voice recording on Escape
  useEffect(() => {
    if (!voiceActive && !recording) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        cancelVoiceRecording()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [cancelVoiceRecording, recording, voiceActive])

  useEffect(() => {
    return () => {
      voiceSessionSeqRef.current += 1
      voiceIntentRef.current = 'cancelled'
      stopTracks()
    }
  }, [stopTracks])

  const validateAndAttachFiles = async (files: File[]) => {
    if (files.length === 0) return
    const runningAttachments = [...props.draft.attachments]
    const acceptedFiles: File[] = []
    let firstValidationErr: string | null = null

    for (const file of files) {
      const kind = inferAssetKindFromFile(file)
      const validationErr = validateAttachmentAddition(
        { kind, size_bytes: file.size },
        runningAttachments,
        limits,
        t,
        locale
      )
      if (validationErr) {
        if (!firstValidationErr) {
          firstValidationErr = validationErr
        }
        continue
      }
      acceptedFiles.push(file)
      runningAttachments.push({
        asset_id: `pending_${acceptedFiles.length}`,
        kind,
        name: file.name,
        mime_type: file.type,
        size_bytes: file.size,
        url: '',
      })
    }

    if (firstValidationErr) {
      toast.error(firstValidationErr)
    }
    if (acceptedFiles.length === 0) return

    setUploadingFile(true)
    let uploadedCount = 0
    try {
      for (const file of acceptedFiles) {
        const asset = await uploadWorkspaceAsset(file)
        const ref = assetToAttachmentRef(asset)
        props.onDraftChange((prev) => ({
          ...prev,
          attachments: prev.attachments.some((a) => a.asset_id === ref.asset_id)
            ? prev.attachments
            : [...prev.attachments, ref],
        }))
        uploadedCount += 1
      }
      if (uploadedCount > 0) {
        toast.success(t('workspace.assets.uploadSuccess'))
      }
    } catch (err) {
      handleServerError(err)
    } finally {
      setUploadingFile(false)
    }
  }

  const canSubmit =
    (props.draft.text.trim().length > 0 ||
      props.draft.attachments.length > 0) &&
    !overTokenLimit

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const native = event.nativeEvent as globalThis.KeyboardEvent & {
      keyCode?: number
    }
    if (native.isComposing || native.keyCode === 229 || event.keyCode === 229) {
      return
    }
    if (event.key !== 'Enter') return

    const withModifier = event.ctrlKey || event.metaKey
    if (props.enterToSend) {
      if (!event.shiftKey && !withModifier) {
        event.preventDefault()
        if (!props.isStreaming && canSubmit) {
          props.onSend()
        }
      }
    } else if (withModifier) {
      event.preventDefault()
      if (!props.isStreaming && canSubmit) {
        props.onSend()
      }
    }
  }

  const openFullscreen = () => {
    setFullscreenOpen(true)
  }

  const removeAttachment = (assetId: string) => {
    props.onDraftChange((prev) => ({
      ...prev,
      attachments: prev.attachments.filter((item) => item.asset_id !== assetId),
    }))
  }

  const customPlaceholder = extractModelCustomPlaceholder(props.model)
  const placeholderText =
    customPlaceholder ||
    t('workspace.stage.inputPlaceholder', {
      model: props.model.display_name,
    })

  let voiceLabel = t('workspace.chat.voiceHoldBtn')
  if (transcribing) {
    voiceLabel = t('workspace.chat.voiceTranscribing')
  } else if (recording) {
    voiceLabel = t('workspace.chat.voiceReleaseToSend')
  }

  return (
    <>
      <div className='composer-wrap'>
        {/* Desktop Direct Reference Asset Picker Rail Button (W-22) */}
        <button
          type='button'
          data-testid='composer-ref-asset-btn'
          className='rail-button composer-asset-rail mode-action-button'
          style={{ bottom: props.canCompare ? '114px' : '72px' }}
          data-tip={t('workspace.chat.pickRefAssetBtn')}
          aria-label={t('workspace.chat.pickRefAssetBtn')}
          title={t('workspace.chat.pickRefAssetBtn')}
          onClick={() => setRefPickerOpen(true)}
        >
          <Paperclip size={13} strokeWidth={2.4} aria-hidden='true' />
        </button>

        {/* Outer Left Multi-Model Compare Rail Button */}
        {props.canCompare ? (
          <button
            type='button'
            data-testid='composer-compare-btn'
            className='rail-button composer-compare-rail'
            aria-label={t('workspace.compare.openBtn')}
            title={t('workspace.compare.openBtn')}
            onClick={props.onOpenCompare}
          >
            <Users size={14} aria-hidden='true' />
          </button>
        ) : null}

        {/* Outer Left Asset Library Rail Button (matches prototype `.composer-asset-rail`) */}
        <button
          type='button'
          className='rail-button composer-asset-rail mode-action-button ext-asset-btn'
          data-tip={t('workspace.assets.openLibraryBtn')}
          aria-label={t('workspace.assets.openLibraryBtn')}
          title={t('workspace.assets.openLibraryBtn')}
          onClick={props.onOpenAssetsHub}
        >
          <Layers size={12} strokeWidth={3} aria-hidden='true' />
        </button>

        {/* Outer Left Action Rail (Reference Picker + Compare Models) */}
        <div className='composer-rail'>
          <button
            type='button'
            className='rail-button'
            aria-label={t('workspace.chat.pickRefAssetBtn')}
            title={t('workspace.chat.pickRefAssetBtn')}
            onClick={() => setRefPickerOpen(true)}
          >
            <Paperclip size={15} aria-hidden='true' />
          </button>
          {props.canCompare ? (
            <button
              type='button'
              className='rail-button'
              aria-label={t('workspace.compare.openBtn')}
              title={t('workspace.compare.openBtn')}
              onClick={props.onOpenCompare}
            >
              <Users size={15} aria-hidden='true' />
            </button>
          ) : null}
        </div>

        {/* Prototype Main Floating Composer Card */}
        <div className='composer' data-chat='true'>
          {/* Removable Quoted Message Bar */}
          {props.draft.quotedMessage ? (
            <div className='quote-bar' data-testid='composer-quote-chip'>
              <span>{props.draft.quotedMessage.content}</span>
              <button
                type='button'
                className='icon-button'
                aria-label={t('workspace.chat.removeQuoteAria')}
                onClick={() =>
                  props.onDraftChange((prev) => ({
                    ...prev,
                    quotedMessage: null,
                  }))
                }
              >
                <X size={12} aria-hidden='true' />
              </button>
            </div>
          ) : null}

          {/* Attached Files Strip */}
          {props.draft.attachments.length > 0 ? (
            <div className='attachment-strip'>
              {props.draft.attachments.map((att) => (
                <div className='attachment-card' key={att.asset_id}>
                  {renderAttachmentThumb(att)}
                  <div className='attachment-info'>
                    <div className='attachment-name'>{att.name}</div>
                    <div className='attachment-size'>
                      {formatAssetBytes(att.size_bytes, locale)}
                    </div>
                  </div>
                  <button
                    type='button'
                    className='attachment-remove'
                    aria-label={t('workspace.chat.removeAttachmentAria', {
                      name: att.name,
                    })}
                    onClick={() => removeAttachment(att.asset_id)}
                  >
                    <X size={11} aria-hidden='true' />
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {/* Top Input Row: Tilted Attachment Slot + Textarea Shell + Text Asset Button */}
          <div className='composer-top'>
            <button
              type='button'
              className='composer-left-slot'
              disabled={uploadingFile}
              data-testid='composer-attach-btn'
              aria-label={t('workspace.stage.attachmentBadge', {
                current: formatNumber(props.draft.attachments.length, locale),
                max: formatNumber(maxAttachCount, locale),
              })}
              onMouseEnter={() => setAttachHoverOpen(true)}
              onMouseLeave={() => setAttachHoverOpen(false)}
              onFocus={() => setAttachHoverOpen(true)}
              onBlur={() => setAttachHoverOpen(false)}
              onClick={() => fileInputRef.current?.click()}
            >
              {attachHoverOpen ? (
                <span
                  role='tooltip'
                  data-testid='attachment-capability-popover'
                  className='composer-attach-tooltip'
                  style={{
                    opacity: 1,
                    visibility: 'visible',
                    transform: 'translateX(-50%) translateY(0)',
                  }}
                >
                  <span className='composer-attach-tooltip-title'>
                    {t('workspace.stage.attachmentHelpTitle')} (
                    {formatNumber(props.draft.attachments.length, locale)}/
                    {formatNumber(maxAttachCount, locale)})
                  </span>
                  <span className='composer-attach-tooltip-meta'>
                    {t('workspace.stage.attachmentHelpTypes', {
                      types: formatSupportedAttachmentTypes(supportedTypes, t),
                    })}
                  </span>
                  <span className='composer-attach-tooltip-meta'>
                    {t('workspace.stage.attachmentHelpCounts', {
                      imageMax: formatNumber(limits.max_image_count, locale),
                      docMax: formatNumber(limits.max_doc_count, locale),
                      singleMb: formatNumber(limits.max_single_mb, locale),
                      totalMb: formatNumber(limits.max_total_mb, locale),
                    })}
                    {maxVideoCount > 0
                      ? ` · ${t('workspace.stage.attachmentHelpVideoCount', {
                          videoMax: formatNumber(maxVideoCount, locale),
                        })}`
                      : ''}
                  </span>
                </span>
              ) : null}
              <span className='composer-left-box'>
                <span className='composer-left-plus'>+</span>
                <span className='composer-left-label'>
                  {t('workspace.stage.attachmentShort')}
                </span>
                <span className='composer-left-count'>
                  {formatNumber(props.draft.attachments.length, locale)}/
                  {formatNumber(maxAttachCount, locale)}
                </span>
              </span>
            </button>

            {/* Mobile Attachment Slot */}
            <div
              className='mobile-ref-card'
              role='button'
              tabIndex={0}
              aria-label={t('workspace.stage.attachmentShort')}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  fileInputRef.current?.click()
                }
              }}
            >
              <span className='mobile-ref-plus'>+</span>
              <span>{t('workspace.stage.attachmentShort')}</span>
              <span>
                {formatNumber(props.draft.attachments.length, locale)}/
                {formatNumber(maxAttachCount, locale)}
              </span>
              <button
                type='button'
                className='mobile-ref-asset'
                aria-label={t('workspace.chat.pickRefAssetBtn')}
                onClick={(event) => {
                  event.stopPropagation()
                  setRefPickerOpen(true)
                }}
              >
                <Layers size={11} strokeWidth={3.8} aria-hidden='true' />
              </button>
            </div>

            {/* Dual-Line Voice Hold Hint + Auto-Sizing Prompt Textarea */}
            <div
              className='composer-input-shell'
              data-recording={recording}
              onPointerDown={handleShellPointerDown}
              onPointerMove={handleShellPointerMove}
              onPointerUp={() => {
                holdPointerOriginRef.current = null
                finishVoiceRecording()
              }}
              onPointerLeave={() => {
                holdPointerOriginRef.current = null
                if (holdPressTimerRef.current !== null) {
                  window.clearTimeout(holdPressTimerRef.current)
                  holdPressTimerRef.current = null
                }
                if (voiceIntentRef.current === 'holding' || recording) {
                  cancelVoiceRecording()
                }
              }}
              onPointerCancel={() => {
                holdPointerOriginRef.current = null
                cancelVoiceRecording()
              }}
            >
              {props.draft.text.length === 0 ? (
                <span
                  className='composer-placeholder'
                  id='ws-composer-voice-hint'
                >
                  {recording ? (
                    <span className='composer-voice-hint'>
                      {t('workspace.chat.voiceRecordingStatus', {
                        seconds: formatNumber(recordSeconds, locale),
                      })}{' '}
                      · {t('workspace.chat.voiceCancelHint')}
                    </span>
                  ) : (
                    <>
                      <span className='composer-voice-hint'>
                        {transcribing
                          ? t('workspace.chat.voiceTranscribing')
                          : t('workspace.chat.voiceHoldBtn')}
                      </span>
                      <span className='composer-placeholder-main'>
                        {placeholderText}
                      </span>
                    </>
                  )}
                </span>
              ) : null}

              <textarea
                ref={textareaRef}
                data-testid='chat-composer-textarea'
                className='composer-input'
                value={props.draft.text}
                rows={2}
                aria-label={placeholderText}
                aria-describedby='ws-composer-voice-hint'
                placeholder={placeholderText}
                onChange={(e) => {
                  const val = e.target.value
                  props.onDraftChange((prev) => ({ ...prev, text: val }))
                }}
                onKeyDown={handleTextareaKeyDown}
              />
            </div>

            {/* Inner Right Text Asset Quick Picker */}
            <button
              type='button'
              className='composer-asset-button shurukuang-asset-btn'
              aria-label={t('workspace.chat.pickTextAssetBtn')}
              title={t('workspace.chat.pickTextAssetBtn')}
              onClick={() => setTextPickerOpen(true)}
            >
              <Layers size={13} strokeWidth={3.2} aria-hidden='true' />
            </button>
          </div>

          {/* Live Recording Banner (when text is non-empty) or Token Limit Warning */}
          {recording && props.draft.text.length > 0 ? (
            <div className='composer-hint' role='status' data-warn='true'>
              {t('workspace.chat.voiceRecordingStatus', {
                seconds: formatNumber(recordSeconds, locale),
              })}{' '}
              · {t('workspace.chat.voiceCancelHint')}
            </div>
          ) : null}

          {overTokenLimit ? (
            <div className='composer-hint' data-warn='true'>
              ~{formatNumber(estimatedTokens, locale)} tokens (
              {t('workspace.chat.overTokenLimitShort')})
            </div>
          ) : null}

          {/* Prototype Bottom Tool-Pills Row (Smart Routing + Speed Tier + Advanced Settings + Memory + Skills) */}
          <div className='composer-toolbar'>
            <SmartRoutingPicker model={props.model} />

            {/* Compact Model Speed Tier Capsule visible on BOTH desktop & mobile (W-04) */}
            {speedTiers.length >= 2 ? (
              <div
                data-testid='speed-tier-capsule'
                data-tool='speed-tier'
                role='group'
                aria-label={t('workspace.chat.speedTierAria')}
                className='tool-pill ws-speed-tier-group inline-flex items-center gap-1'
              >
                <Gauge
                  size={12}
                  className='shrink-0 opacity-75'
                  aria-hidden='true'
                />
                {speedTiers.map((tier) => {
                  const active = activeSpeedTier === tier.id
                  return (
                    <button
                      key={tier.id}
                      type='button'
                      aria-pressed={active}
                      data-active={active ? 'true' : 'false'}
                      title={tier.description || tier.label}
                      className={cn(
                        'ws-speed-tier-pill rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors',
                        active
                          ? 'bg-primary/15 text-foreground ring-primary/40 ring-1'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                      onClick={() =>
                        props.onDraftChange((prev) => ({
                          ...prev,
                          speedTier: tier.id,
                        }))
                      }
                    >
                      {tier.label}
                    </button>
                  )
                })}
              </div>
            ) : null}

            {composerSlots.map((slot) => (
              <span key={slot.id} className='contents'>
                {slot.render({
                  model: props.model,
                  conversationId: props.conversationId,
                  isStreaming: props.isStreaming,
                  insertPromptText: (text: string) =>
                    props.onDraftChange((prev) => ({
                      ...prev,
                      text: prev.text ? `${prev.text}\n${text}` : text,
                    })),
                })}
              </span>
            ))}

            {props.draft.text && !overTokenLimit ? (
              <span className='mowan-workspace-muted ws-draft-token-count'>
                ~{formatNumber(estimatedTokens, locale)} tokens
              </span>
            ) : null}
          </div>

          {/* Floating Top-Right `按 token 计费 ⓘ` Pill matching Prototype `.estimated-cost.chat-cost` */}
          <BillingRuleModal
            triggerClassName='estimated-cost chat-cost'
            triggerLabel={t('workspace.billing.tokenRuleButton')}
            title={t('workspace.billing.tokenModalTitle')}
            description={t('workspace.billing.tokenModalSubtitle')}
          />

          {/* Expanded-state Back-to-Bottom Button aligned right above `.composer-actions` (matches 雪狼AI) */}
          {props.onScrollToBottom ? (
            <button
              type='button'
              data-testid='chat-scroll-bottom-external'
              className={cn(
                'ws-external-scroll-bottom',
                props.showScrollToBottom && !props.collapsed && 'is-visible'
              )}
              aria-label={t('workspace.chat.scrollToBottomAria')}
              title={t('workspace.chat.scrollToBottomAria')}
              aria-hidden={!props.showScrollToBottom || Boolean(props.collapsed)}
              tabIndex={
                props.showScrollToBottom && !props.collapsed ? 0 : -1
              }
              onClick={props.onScrollToBottom}
            >
              <ArrowDownToLine size={19} strokeWidth={2.3} aria-hidden='true' />
            </button>
          ) : null}

          {/* Outer-Right Circular Action Buttons (matches prototype `.composer-actions`, W-23 keeps both voice & `?` help) */}
          <div className='composer-actions'>
            <button
              type='button'
              data-testid='voice-stt-btn'
              disabled={transcribing || props.isStreaming}
              className={cn(
                'rail-button composer-round-action select-none',
                recording &&
                  'border-destructive bg-destructive/15 text-destructive'
              )}
              aria-label={voiceLabel}
              title={voiceLabel}
              onPointerDown={() => {
                void startVoiceRecording()
              }}
              onPointerUp={finishVoiceRecording}
              onPointerLeave={() => {
                if (voiceIntentRef.current === 'holding' || recording) {
                  cancelVoiceRecording()
                }
              }}
              onPointerCancel={cancelVoiceRecording}
            >
              <Mic size={13} aria-hidden='true' />
            </button>

            <button
              type='button'
              className='rail-button composer-round-action composer-enter-action'
              data-active={!props.enterToSend}
              aria-label={
                props.enterToSend
                  ? t('workspace.stage.enterToSend')
                  : t('workspace.stage.enterNewline')
              }
              title={
                props.enterToSend
                  ? t('workspace.stage.enterToSend')
                  : t('workspace.stage.enterNewline')
              }
              onClick={() => props.onToggleEnterToSend(!props.enterToSend)}
            >
              <CornerDownLeft size={13} aria-hidden='true' />
            </button>

            <button
              type='button'
              className='rail-button composer-round-action composer-fullscreen-action'
              aria-label={t('workspace.chat.fullscreenOpenAria')}
              title={t('workspace.chat.fullscreenOpenAria')}
              onClick={openFullscreen}
            >
              <Maximize2 size={13} aria-hidden='true' />
            </button>

            <button
              type='button'
              className='rail-button composer-round-action composer-clear-action'
              aria-label={t('workspace.stage.clearDraft')}
              title={t('workspace.stage.clearDraft')}
              onClick={() =>
                props.onDraftChange((prev) => ({
                  ...prev,
                  text: '',
                  attachments: [],
                  quotedMessage: null,
                }))
              }
            >
              <Eraser size={13} aria-hidden='true' />
            </button>

            {props.onOpenGuide ? (
              <button
                type='button'
                data-testid='composer-help-btn'
                className='rail-button composer-round-action composer-help-action'
                aria-label={t('workspace.guide.title')}
                title={t('workspace.guide.title')}
                onClick={props.onOpenGuide}
              >
                <HelpCircle size={13} aria-hidden='true' />
              </button>
            ) : null}
          </div>

          {/* Prototype Floating Glowing Guide FAB (`.yhsc-fab`) */}
          {props.onOpenGuide ? (
            <button
              type='button'
              className='yhsc-fab'
              aria-label={t('workspace.guide.title')}
              onClick={props.onOpenGuide}
            >
              <span className='yhsc-fab-halo' aria-hidden='true' />
              <span className='yhsc-fab-core'>
                <span className='yhsc-fab-shine' aria-hidden='true' />
                <span className='yhsc-fab-label'>
                  {t('workspace.guide.title')}
                </span>
                <span className='yhsc-fab-icon-wrap'>
                  <HelpCircle
                    className='yhsc-fab-icon'
                    size={20}
                    aria-hidden='true'
                  />
                </span>
              </span>
            </button>
          ) : null}

          {/* Prototype Circular Send / Stop Button (`.composer-send`) */}
          <button
            type='button'
            className='composer-send'
            data-stop={props.isStreaming}
            disabled={!props.isStreaming && !canSubmit}
            aria-label={
              props.isStreaming
                ? t('workspace.chat.stopBtn')
                : t('workspace.stage.sendBtn')
            }
            onClick={props.isStreaming ? props.onStop : props.onSend}
          >
            {props.isStreaming ? (
              <Square size={12} fill='currentColor' aria-hidden='true' />
            ) : (
              <ArrowUp size={16} aria-hidden='true' />
            )}
          </button>
        </div>

        <input
          ref={fileInputRef}
          data-testid='composer-file-input'
          type='file'
          multiple
          hidden
          onChange={(e) => {
            const pickedFiles = e.target.files ? [...e.target.files] : []
            if (pickedFiles.length > 0) {
              void validateAndAttachFiles(pickedFiles)
            }
            e.target.value = ''
          }}
        />
      </div>

      {/* Fullscreen Prompt Editor Modal (1:1 aligned with 雪狼AI: × / Ctrl+Enter saves, Esc discards) */}
      <FullscreenPromptDialog
        open={fullscreenOpen}
        onOpenChange={setFullscreenOpen}
        title={t('workspace.chat.fullscreenTitle')}
        value={props.draft.text}
        placeholder={placeholderText}
        onApply={(nextText) =>
          props.onDraftChange((prev) => ({
            ...prev,
            text: nextText,
          }))
        }
      />

      {/* Reference Asset Picker */}
      <ReferenceAssetPickerDialog
        open={refPickerOpen}
        onOpenChange={setRefPickerOpen}
        allowedKinds={supportedTypes}
        maxSelect={maxAttachCount}
        initialSelectedIds={props.draft.attachments.map((a) => a.asset_id)}
        onConfirm={(picked) => {
          const refs: MessageAttachmentRef[] = picked.map(assetToAttachmentRef)
          const { accepted, firstError } = validateAttachmentBatch(
            refs,
            limits,
            t,
            locale
          )
          if (firstError) {
            toast.error(firstError)
          }
          props.onDraftChange((prev) => ({ ...prev, attachments: accepted }))
        }}
      />

      {/* Text Asset Quick-Insert Picker */}
      <TextAssetPickerDialog
        open={textPickerOpen}
        onOpenChange={setTextPickerOpen}
        onInsertText={(text) => {
          props.onDraftChange((prev) => ({
            ...prev,
            text: prev.text ? `${prev.text}\n${text}` : text,
          }))
        }}
      />
    </>
  )
}
