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
  Columns2,
  CornerDownLeft,
  Eraser,
  FileAudio,
  FileText,
  FileVideo,
  FolderOpen,
  Gauge,
  Image as ImageIcon,
  Maximize2,
  Mic,
  Paperclip,
  Quote,
  Send,
  Square,
  StickyNote,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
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
import type { WorkspaceModelItem } from '../types'
import { transcribeWorkspaceAudio } from './api'
import {
  getSupportedAttachmentKinds,
  validateAttachmentAddition,
  validateAttachmentBatch,
} from './attachment-validation'
import { estimateDraftTokens, parseModelSpeedTiers } from './export-utils'
import { getChatComposerSlots } from './extensions'
import type { ChatDraftState } from './types'

const MAX_SUBMIT_TOKENS = 500_000

export interface ChatComposerProps {
  model: WorkspaceModelItem
  conversationId: string | null
  draft: ChatDraftState
  enterToSend: boolean
  isStreaming: boolean
  canCompare: boolean
  onDraftChange: (updater: (prev: ChatDraftState) => ChatDraftState) => void
  onToggleEnterToSend: (enterToSend: boolean) => void
  onSend: () => void
  onStop: () => void
  onOpenAssetsHub: () => void
  onOpenCompare: () => void
}

export function ChatComposer(props: ChatComposerProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [attachHoverOpen, setAttachHoverOpen] = useState(false)
  const [refPickerOpen, setRefPickerOpen] = useState(false)
  const [textPickerOpen, setTextPickerOpen] = useState(false)
  const [uploadingFile, setUploadingFile] = useState(false)

  // Fullscreen editor state — Esc/Cancel discards modal edits without mutating original draft (A7)!
  const [fullscreenOpen, setFullscreenOpen] = useState(false)
  const [fullscreenDraft, setFullscreenDraft] = useState('')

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

  const limits = props.model.attachment_limits
  const supportedTypes = useMemo<AssetKind[]>(
    () => getSupportedAttachmentKinds(limits),
    [limits]
  )
  const speedTiers = useMemo(
    () => parseModelSpeedTiers(props.model.param_schema),
    [props.model.param_schema]
  )
  const activeSpeedTier = props.draft.speedTier || speedTiers[0]?.id || ''

  const estimatedTokens = useMemo(
    () => estimateDraftTokens(props.draft.text),
    [props.draft.text]
  )
  const overTokenLimit = estimatedTokens > MAX_SUBMIT_TOKENS

  const composerSlots = getChatComposerSlots()

  const stopTracks = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current)
      recordTimerRef.current = null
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
    if (voiceIntentRef.current !== 'holding' && !recording) return
    voiceIntentRef.current = 'released'
    setVoiceActive(false)
    if (!recording) {
      // Pointer released before getUserMedia resolved: resolved stream will stop immediately.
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
      // Race guard (A7-MODERATE-2): if pointerUp/pointerLeave/Esc/unmount happened before
      // getUserMedia resolved, stop all tracks immediately and never start MediaRecorder!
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
        if (wasCancelled || blob.size === 0) return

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

  const validateAndAttachFile = async (file: File) => {
    const kind = inferAssetKindFromFile(file)
    const validationErr = validateAttachmentAddition(
      { kind, size_bytes: file.size },
      props.draft.attachments,
      limits,
      t,
      locale
    )
    if (validationErr) {
      toast.error(validationErr)
      return
    }

    setUploadingFile(true)
    try {
      const asset = await uploadWorkspaceAsset(file)
      const ref = assetToAttachmentRef(asset)
      props.onDraftChange((prev) => ({
        ...prev,
        attachments: [...prev.attachments, ref],
      }))
      toast.success(t('workspace.assets.uploadSuccess'))
    } catch (err) {
      handleServerError(err)
    } finally {
      setUploadingFile(false)
    }
  }

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // CRITICAL A7 IME GUARD: never submit while composing CJK characters!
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
        if (!props.isStreaming && !overTokenLimit && canSubmit) {
          props.onSend()
        }
      }
    } else if (withModifier) {
      event.preventDefault()
      if (!props.isStreaming && !overTokenLimit && canSubmit) {
        props.onSend()
      }
    }
  }

  const canSubmit =
    (props.draft.text.trim().length > 0 ||
      props.draft.attachments.length > 0) &&
    !overTokenLimit

  const openFullscreen = () => {
    setFullscreenDraft(props.draft.text)
    setFullscreenOpen(true)
  }

  const removeAttachment = (assetId: string) => {
    props.onDraftChange((prev) => ({
      ...prev,
      attachments: prev.attachments.filter((item) => item.asset_id !== assetId),
    }))
  }

  return (
    <>
      <div className='mowan-workspace-card rounded-2xl border p-3.5 shadow-sm'>
        {/* Top Composer Toolbar */}
        <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
          <div className='flex flex-wrap items-center gap-1.5'>
            {/* Model-aware `+ 附件 0/N` Button with Hover/Focus Capability Popover (A7) */}
            <div
              className='relative inline-flex'
              onMouseEnter={() => setAttachHoverOpen(true)}
              onMouseLeave={() => setAttachHoverOpen(false)}
            >
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={uploadingFile}
                data-testid='composer-attach-btn'
                onFocus={() => setAttachHoverOpen(true)}
                onBlur={() => setAttachHoverOpen(false)}
                onClick={() => fileInputRef.current?.click()}
                className='h-7 gap-1 rounded-full px-2.5 text-xs'
              >
                <Paperclip className='size-3.5' aria-hidden='true' />
                <span>
                  {t('workspace.stage.attachmentBadge', {
                    current: formatNumber(
                      props.draft.attachments.length,
                      locale
                    ),
                    max: formatNumber(limits.max_count || 10, locale),
                  })}
                </span>
              </Button>

              {attachHoverOpen ? (
                <div
                  role='tooltip'
                  data-testid='attachment-capability-popover'
                  className='border-border bg-popover text-popover-foreground absolute bottom-full left-0 z-50 mb-2 w-72 rounded-xl border p-3 text-xs shadow-xl'
                >
                  <div className='text-foreground mb-1 font-semibold'>
                    {t('workspace.stage.attachmentHelpTitle')}
                  </div>
                  <p className='text-muted-foreground leading-relaxed'>
                    {t('workspace.stage.attachmentHelpTypes', {
                      types: supportedTypes.join(', '),
                    })}
                  </p>
                  <p className='text-muted-foreground mt-1 leading-relaxed'>
                    {t('workspace.stage.attachmentHelpCounts', {
                      imageMax: formatNumber(limits.max_image_count, locale),
                      docMax: formatNumber(limits.max_doc_count, locale),
                      singleMb: formatNumber(limits.max_single_mb, locale),
                      totalMb: formatNumber(limits.max_total_mb, locale),
                    })}
                  </p>
                </div>
              ) : null}

              <input
                ref={fileInputRef}
                data-testid='composer-file-input'
                type='file'
                className='hidden'
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void validateAndAttachFile(file)
                  e.target.value = ''
                }}
              />
            </div>

            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={() => setRefPickerOpen(true)}
              className='h-7 gap-1 rounded-full px-2.5 text-xs'
            >
              <ImageIcon className='size-3.5' aria-hidden='true' />
              <span className='hidden sm:inline'>
                {t('workspace.chat.pickRefAssetBtn')}
              </span>
            </Button>

            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={() => setTextPickerOpen(true)}
              className='h-7 gap-1 rounded-full px-2.5 text-xs'
            >
              <StickyNote className='size-3.5' aria-hidden='true' />
              <span className='hidden sm:inline'>
                {t('workspace.chat.pickTextAssetBtn')}
              </span>
            </Button>

            <Button
              type='button'
              size='sm'
              variant='ghost'
              onClick={props.onOpenAssetsHub}
              className='mowan-workspace-muted h-7 gap-1 rounded-full px-2.5 text-xs'
            >
              <FolderOpen className='size-3.5' aria-hidden='true' />
              <span className='hidden md:inline'>
                {t('workspace.assets.openLibraryBtn')}
              </span>
            </Button>

            <SmartRoutingPicker model={props.model} />

            {/* Dynamic Model Speed Tier Capsule (A7) */}
            {speedTiers.length >= 2 ? (
              <div
                data-testid='speed-tier-capsule'
                role='group'
                aria-label={t('workspace.chat.speedTierAria')}
                className='border-border bg-muted/40 inline-flex h-7 items-center gap-0.5 rounded-full border p-0.5 text-[11px]'
              >
                <Gauge
                  className='text-muted-foreground ml-1.5 size-3'
                  aria-hidden='true'
                />
                {speedTiers.map((tier) => {
                  const active = activeSpeedTier === tier.id
                  return (
                    <button
                      key={tier.id}
                      type='button'
                      aria-pressed={active}
                      onClick={() =>
                        props.onDraftChange((prev) => ({
                          ...prev,
                          speedTier: tier.id,
                        }))
                      }
                      className={cn(
                        'rounded-full px-2 py-0.5 transition-colors',
                        active
                          ? 'bg-background text-foreground font-medium shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {tier.label}
                    </button>
                  )
                })}
              </div>
            ) : null}

            {props.canCompare ? (
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={props.onOpenCompare}
                className='h-7 gap-1 rounded-full px-2.5 text-xs'
              >
                <Columns2
                  className='size-3.5 text-sky-500'
                  aria-hidden='true'
                />
                <span className='hidden sm:inline'>
                  {t('workspace.compare.openBtn')}
                </span>
              </Button>
            ) : null}

            {/* Wave 3 Extension Slots (Advanced Settings, Memory, Skills) */}
            {composerSlots.map((slot) => (
              <span key={slot.id}>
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
          </div>

          <BillingRuleModal
            triggerLabel={t('workspace.billing.tokenRuleButton')}
            title={t('workspace.billing.tokenModalTitle')}
            description={t('workspace.billing.tokenModalSubtitle')}
          />
        </div>

        {/* Removable Quoted Message Chip (A7) */}
        {props.draft.quotedMessage ? (
          <div
            data-testid='composer-quote-chip'
            className='border-border/80 bg-muted/40 mb-2 flex items-center justify-between gap-2 rounded-lg border-l-2 border-l-sky-500 px-2.5 py-1.5 text-xs'
          >
            <div className='text-muted-foreground flex min-w-0 items-center gap-1.5'>
              <Quote
                className='size-3 shrink-0 text-sky-500'
                aria-hidden='true'
              />
              <span className='truncate'>
                {props.draft.quotedMessage.content}
              </span>
            </div>
            <button
              type='button'
              aria-label={t('workspace.chat.removeQuoteAria')}
              onClick={() =>
                props.onDraftChange((prev) => ({
                  ...prev,
                  quotedMessage: null,
                }))
              }
              className='text-muted-foreground hover:text-foreground shrink-0'
            >
              <X className='size-3.5' aria-hidden='true' />
            </button>
          </div>
        ) : null}

        {/* Attached Asset Chips */}
        {props.draft.attachments.length > 0 ? (
          <div className='mb-2 flex flex-wrap gap-1.5'>
            {props.draft.attachments.map((att) => (
              <span
                key={att.asset_id}
                className='border-border bg-muted/40 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs'
              >
                {att.kind === 'image' ? (
                  <ImageIcon
                    className='size-3 text-sky-500'
                    aria-hidden='true'
                  />
                ) : null}
                {att.kind === 'video' ? (
                  <FileVideo
                    className='size-3 text-purple-500'
                    aria-hidden='true'
                  />
                ) : null}
                {att.kind === 'audio' ? (
                  <FileAudio
                    className='size-3 text-emerald-500'
                    aria-hidden='true'
                  />
                ) : null}
                {att.kind !== 'image' &&
                att.kind !== 'video' &&
                att.kind !== 'audio' ? (
                  <FileText
                    className='size-3 text-amber-500'
                    aria-hidden='true'
                  />
                ) : null}
                <span className='max-w-[140px] truncate'>{att.name}</span>
                <span className='text-muted-foreground text-[10px]'>
                  {formatAssetBytes(att.size_bytes, locale)}
                </span>
                <button
                  type='button'
                  aria-label={t('workspace.chat.removeAttachmentAria', {
                    name: att.name,
                  })}
                  onClick={() => removeAttachment(att.asset_id)}
                  className='text-muted-foreground hover:text-destructive'
                >
                  <X className='size-3' aria-hidden='true' />
                </button>
              </span>
            ))}
          </div>
        ) : null}

        {/* Prompt Textarea */}
        <Textarea
          data-testid='chat-composer-textarea'
          value={props.draft.text}
          onChange={(e) => {
            const val = e.target.value
            props.onDraftChange((prev) => ({ ...prev, text: val }))
          }}
          onKeyDown={handleTextareaKeyDown}
          placeholder={t('workspace.stage.inputPlaceholder', {
            model: props.model.display_name,
          })}
          aria-label={t('workspace.stage.inputPlaceholder', {
            model: props.model.display_name,
          })}
          className='min-h-[84px] resize-none border-0 bg-transparent px-1 py-1.5 text-sm shadow-none focus-visible:ring-0'
        />

        {/* Voice Recording Indicator */}
        {recording ? (
          <div
            role='status'
            className='mb-2 flex items-center justify-between rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-600 dark:text-rose-300'
          >
            <span className='inline-flex items-center gap-2 font-medium'>
              <span className='inline-block size-2 animate-ping rounded-full bg-rose-500' />
              {t('workspace.chat.voiceRecordingStatus', {
                seconds: formatNumber(recordSeconds, locale),
              })}
            </span>
            <span>{t('workspace.chat.voiceCancelHint')}</span>
          </div>
        ) : null}

        {/* Bottom Actions Bar */}
        <div className='border-border/60 mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5'>
          <div className='flex flex-wrap items-center gap-1.5'>
            {/* Long-Press Voice-to-Text Button (A7) */}
            <Button
              type='button'
              size='sm'
              variant={recording ? 'destructive' : 'ghost'}
              disabled={transcribing || props.isStreaming}
              data-testid='voice-stt-btn'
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
              className='mowan-workspace-muted h-7 gap-1 rounded-full px-2.5 text-xs select-none'
            >
              <Mic className='size-3.5' aria-hidden='true' />
              <span>
                {(() => {
                  if (transcribing) return t('workspace.chat.voiceTranscribing')
                  if (recording) return t('workspace.chat.voiceReleaseToSend')
                  return t('workspace.chat.voiceHoldBtn')
                })()}
              </span>
            </Button>

            {/* Enter-to-Send Toggle */}
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={() => props.onToggleEnterToSend(!props.enterToSend)}
              className='mowan-workspace-muted h-7 gap-1 rounded-full px-2.5 text-xs'
            >
              <CornerDownLeft className='size-3.5' aria-hidden='true' />
              <span>
                {props.enterToSend
                  ? t('workspace.stage.enterToSend')
                  : t('workspace.stage.enterNewline')}
              </span>
            </Button>

            {/* Fullscreen Prompt Editor Trigger (A7) */}
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={openFullscreen}
              aria-label={t('workspace.chat.fullscreenOpenAria')}
              className='mowan-workspace-muted h-7 gap-1 rounded-full px-2 text-xs'
            >
              <Maximize2 className='size-3.5' aria-hidden='true' />
            </Button>

            {props.draft.text || props.draft.attachments.length > 0 ? (
              <Button
                type='button'
                variant='ghost'
                size='sm'
                onClick={() =>
                  props.onDraftChange((prev) => ({
                    ...prev,
                    text: '',
                    attachments: [],
                    quotedMessage: null,
                  }))
                }
                aria-label={t('workspace.stage.clearDraft')}
                className='mowan-workspace-muted h-7 gap-1 rounded-full px-2 text-xs'
              >
                <Eraser className='size-3.5' aria-hidden='true' />
              </Button>
            ) : null}

            {/* Live Token Estimate */}
            {props.draft.text ? (
              <span
                className={cn(
                  'px-1.5 text-[11px]',
                  overTokenLimit
                    ? 'text-destructive font-semibold'
                    : 'mowan-workspace-muted'
                )}
              >
                ~{formatNumber(estimatedTokens, locale)} tokens
                {overTokenLimit
                  ? ` (${t('workspace.chat.overTokenLimitShort')})`
                  : ''}
              </span>
            ) : null}
          </div>

          {props.isStreaming ? (
            <Button
              type='button'
              size='sm'
              variant='destructive'
              onClick={props.onStop}
              className='h-8 gap-1.5 rounded-full px-4 text-xs'
            >
              <Square className='size-3 fill-current' aria-hidden='true' />
              <span>{t('workspace.chat.stopBtn')}</span>
            </Button>
          ) : (
            <Button
              type='button'
              size='sm'
              disabled={!canSubmit}
              onClick={props.onSend}
              className='h-8 gap-1.5 rounded-full px-4 text-xs'
            >
              <Send className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.stage.sendBtn')}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Fullscreen Prompt Editor Modal (Esc/Cancel discards without mutating draft!) */}
      <Dialog
        open={fullscreenOpen}
        onOpenChange={(open) => {
          setFullscreenOpen(open)
        }}
        title={t('workspace.chat.fullscreenTitle')}
        description={t('workspace.chat.fullscreenStats', {
          chars: formatNumber(fullscreenDraft.length, locale),
          tokens: formatNumber(estimateDraftTokens(fullscreenDraft), locale),
        })}
        contentClassName='sm:max-w-3xl'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setFullscreenOpen(false)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              onClick={() => {
                props.onDraftChange((prev) => ({
                  ...prev,
                  text: fullscreenDraft,
                }))
                setFullscreenOpen(false)
              }}
            >
              {t('workspace.chat.fullscreenSaveBtn')}
            </Button>
          </>
        }
      >
        <Textarea
          data-testid='fullscreen-editor-textarea'
          value={fullscreenDraft}
          onChange={(e) => setFullscreenDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              setFullscreenOpen(false)
            }
          }}
          className='min-h-[340px] text-sm leading-relaxed'
          placeholder={t('workspace.stage.inputPlaceholder', {
            model: props.model.display_name,
          })}
        />
      </Dialog>

      {/* Reference Asset Picker */}
      <ReferenceAssetPickerDialog
        open={refPickerOpen}
        onOpenChange={setRefPickerOpen}
        allowedKinds={supportedTypes}
        maxSelect={limits.max_count || 10}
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
