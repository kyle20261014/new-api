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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  ArrowUp,
  AudioLines,
  CornerDownLeft,
  Disc3,
  Eraser,
  FileAudio,
  Gauge,
  Hash,
  HelpCircle,
  Layers,
  Loader2,
  Maximize2,
  Mic,
  Music,
  Plus,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Tag,
  Type,
  Users,
  Volume2,
  Wand2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { getServerErrorMessage } from '@/lib/server-error-message'

import { TextAssetPickerDialog } from '../assets'
import { BillingRuleModal, HelpPopover } from '../components/shared'
import { SmartRoutingPicker } from '../components/SmartRoutingControls'
import type { WorkspaceStageProps } from '../components/WorkspaceStage'
import { openMediaProcessor } from '../media-tools'
import type { WorkspaceModelItem } from '../types'
import { generateStudioMusic, generateStudioTTS, listStudioVoices } from './api'
import { CloneVoiceDialog } from './CloneVoiceDialog'
import { FullscreenPromptDialog } from './FullscreenPromptDialog'
import { LyricsGeneratorDialog } from './LyricsGeneratorDialog'
import { MediaTaskFeed } from './MediaTaskFeed'
import {
  buildOptimisticStudioTask,
  generateClientTaskId,
  useStudioOptimisticTasksStore,
} from './optimistic-tasks'
import {
  AUDIO_MAX_COUNT,
  AUDIO_TTS_MAX_COUNT,
  HAILUO_VALID_BITRATES,
  resolveAudioCapabilities,
  TTS_EMOTION_OPTIONS,
  TTS_PITCH_OPTIONS,
  TTS_SFX_OPTIONS,
} from './studio-schemas'
import { formatCatalogQuote } from './studio-quote'
import { StudioCountPill, StudioSelectPill } from './StudioParamControls'
import { dispatchStudioTaskAction } from './task-feed-utils'
import type {
  AudioMusicGeneratePayload,
  AudioTTSGeneratePayload,
  StudioTaskItem,
} from './types'
import { useStudioVoiceInput } from './useStudioVoiceInput'
import {
  estimateTTSBillableChars,
  FALLBACK_PRESET_VOICES,
} from './voice-presets'
import { VoicePickerDialog } from './VoicePickerDialog'

function normalizeStudioGender(raw: unknown): '' | 'female' | 'male' {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
  if (s === 'f' || s === 'female') return 'female'
  if (s === 'm' || s === 'male') return 'male'
  return ''
}

function normalizeTTSPitch(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
  if (s === 'normal' || !s) return 'standard'
  if ((TTS_PITCH_OPTIONS as readonly string[]).includes(s)) return s
  return 'standard'
}

function normalizeTTSEmotion(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
  if (!s || s === 'neutral') return 'auto'
  if (s === 'gentle') return 'calm'
  if (s === 'excited') return 'happy'
  if ((TTS_EMOTION_OPTIONS as readonly string[]).includes(s)) return s
  return 'auto'
}

function normalizeTTSSfx(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
  if ((TTS_SFX_OPTIONS as readonly string[]).includes(s)) return s
  return 'none'
}

function normalizeBitrate(raw: unknown, allowed: readonly number[]): number {
  const n = Number(raw)
  if (allowed.includes(n)) return n
  if ((HAILUO_VALID_BITRATES as readonly number[]).includes(n)) return n
  return allowed.at(-1) ?? 256000
}

export function AudioStudioStage(props: WorkspaceStageProps) {
  if (!props.activeModel) return null
  return <AudioStudioStageInner {...props} model={props.activeModel} />
}

function AudioStudioStageInner(
  props: WorkspaceStageProps & { model: WorkspaceModelItem }
) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()
  const { model } = props

  const caps = useMemo(() => resolveAudioCapabilities(model), [model])
  const chatModels = useMemo(
    () => (props.models ?? []).filter((m) => m.category === 'chat'),
    [props.models]
  )

  const [trackedModelName, setTrackedModelName] = useState(model.model_name)
  const [pendingReEditModel, setPendingReEditModel] = useState<string | null>(
    null
  )
  const [subMode, setSubMode] = useState<'music' | 'tts'>(
    () => caps.defaultSubMode
  )

  // Music State
  const [musicMode, setMusicMode] = useState<'song' | 'instrumental'>('song')
  const [musicTitle, setMusicTitle] = useState('')
  const [showTitleInput, setShowTitleInput] = useState(false)
  const [lyrics, setLyrics] = useState('')
  const [style, setStyle] = useState('')
  const [musicVersion, setMusicVersion] = useState(
    () => caps.musicVersions[0] ?? ''
  )
  const [musicCount, setMusicCount] = useState(1)
  const [vocalGender, setVocalGender] = useState<'' | 'female' | 'male'>('')
  const [sampleRate, setSampleRate] = useState(() =>
    caps.sampleRates.includes(44100) ? 44100 : (caps.sampleRates.at(-1) ?? 44100)
  )
  const [bitrate, setBitrate] = useState(() =>
    caps.bitrates.includes(256000) ? 256000 : (caps.bitrates.at(-1) ?? 256000)
  )
  const [lyricsModalOpen, setLyricsModalOpen] = useState(false)

  // TTS State
  const [ttsText, setTtsText] = useState('')
  const [selectedVoiceId, setSelectedVoiceId] = useState('voice-01')
  const [selectedClonedVoiceId, setSelectedClonedVoiceId] = useState('')
  const [speed, setSpeed] = useState(1.0)
  const [pitch, setPitch] = useState('standard')
  const [emotion, setEmotion] = useState('auto')
  const [soundEffect, setSoundEffect] = useState('none')
  const [qualityTier, setQualityTier] = useState<'turbo' | 'hd'>('hd')
  const [outputFormat, setOutputFormat] = useState<'mp3' | 'wav' | 'ogg'>('mp3')
  const [ttsCount, setTtsCount] = useState(1)

  if (model.model_name !== trackedModelName) {
    setTrackedModelName(model.model_name)
    if (pendingReEditModel === model.model_name) {
      setPendingReEditModel(null)
    } else {
      const nextCaps = resolveAudioCapabilities(model)
      setSubMode(nextCaps.defaultSubMode)
      setMusicVersion(nextCaps.musicVersions[0] ?? '')
      setSampleRate(
        nextCaps.sampleRates.includes(44100)
          ? 44100
          : (nextCaps.sampleRates.at(-1) ?? 44100)
      )
      setBitrate(
        nextCaps.bitrates.includes(256000)
          ? 256000
          : (nextCaps.bitrates.at(-1) ?? 256000)
      )
    }
  }

  const [voicePickerOpen, setVoicePickerOpen] = useState(false)
  const [cloneDialogOpen, setCloneDialogOpen] = useState(false)
  const [textPickerOpen, setTextPickerOpen] = useState(false)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)

  const isMusic = subMode === 'music'

  // Listen for ModelGuideDialog "Try prompt" events (W-19)
  useEffect(() => {
    const onFillPrompt = (event: Event) => {
      const detail = (
        event as CustomEvent<{ prompt?: string; modelName?: string }>
      ).detail
      if (!detail?.prompt) return
      if (detail.modelName && detail.modelName !== model.model_name) return
      if (isMusic) {
        setStyle(detail.prompt)
      } else {
        setTtsText(detail.prompt)
      }
    }
    window.addEventListener('mowan-workspace:fill-prompt', onFillPrompt)
    return () =>
      window.removeEventListener('mowan-workspace:fill-prompt', onFillPrompt)
  }, [isMusic, model.model_name])

  const voice = useStudioVoiceInput({
    onTranscribed: (text) => {
      if (isMusic) {
        if (musicMode === 'song') {
          setLyrics((prev) => (prev ? `${prev}\n${text}` : text))
        } else {
          setStyle((prev) => (prev ? `${prev} ${text}` : text))
        }
      } else {
        setTtsText((prev) => (prev ? `${prev} ${text}` : text))
      }
    },
  })

  const voicesQuery = useQuery({
    queryKey: ['workspace', 'studios', 'voices'],
    queryFn: ({ signal }) => listStudioVoices(signal),
  })

  const rawPresets = voicesQuery.data?.preset_voices
  const presetVoices = useMemo(
    () =>
      rawPresets && rawPresets.length > 0
        ? rawPresets
        : [...FALLBACK_PRESET_VOICES],
    [rawPresets]
  )
  const rawCloned = voicesQuery.data?.cloned_voices
  const clonedVoices = useMemo(() => rawCloned ?? [], [rawCloned])
  const voiceFees = voicesQuery.data?.fees ?? {
    creation_usd: 0,
    activation_usd: 0.5,
    creation_quota: 0,
    activation_quota: 250000,
    expiry_days: 7,
  }

  const activeVoiceLabel = useMemo(() => {
    if (selectedClonedVoiceId) {
      const cv = clonedVoices.find((v) => v.id === selectedClonedVoiceId)
      if (cv) return `${cv.name} (${t('workspace.voiceClone.clonedTag')})`
    }
    const pv = presetVoices.find((v) => v.id === selectedVoiceId)
    return pv ? `${pv.name} · ${pv.style}` : selectedVoiceId
  }, [selectedClonedVoiceId, clonedVoices, presetVoices, selectedVoiceId, t])

  const billableChars = useMemo(
    () => estimateTTSBillableChars(ttsText),
    [ttsText]
  )

  const mountedRef = useRef(true)
  const activeModelNameRef = useRef(model.model_name)
  activeModelNameRef.current = model.model_name
  const submitTickGuardRef = useRef(false)
  const regenGuardRef = useRef<Record<string, number>>({})

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const submitMusicOptimistically = (
    payload: AudioMusicGeneratePayload,
    restoreSnapshot?: { title: string; lyrics: string; style: string }
  ) => {
    const clientTaskId = payload.client_task_id || generateClientTaskId()
    const payloadWithId: AudioMusicGeneratePayload = {
      ...payload,
      client_task_id: clientTaskId,
    }
    const localKey = `opt_${clientTaskId}`
    const targetModel = payloadWithId.model_name || model.model_name
    const lowerModel = targetModel.toLowerCase()
    const protocol =
      lowerModel.includes('music-2.5') ||
      lowerModel.includes('hailuo') ||
      lowerModel.includes('minimax')
        ? 'hailuo_music'
        : 'suno'
    const summaryText = payloadWithId.title
      ? `${payloadWithId.title} — ${payloadWithId.style || payloadWithId.lyrics || ''}`
      : payloadWithId.style || payloadWithId.lyrics || ''

    const optimisticTask = buildOptimisticStudioTask({
      localKey,
      category: 'audio',
      modelName: targetModel,
      protocol,
      prompt: summaryText,
      params: {
        mode: payloadWithId.mode,
        title: payloadWithId.title ?? '',
        lyrics: payloadWithId.lyrics ?? '',
        style: payloadWithId.style ?? '',
        version: payloadWithId.version ?? '',
        voice_gender: payloadWithId.vocal_gender ?? '',
        sample_rate: payloadWithId.sample_rate,
        bitrate: payloadWithId.bitrate,
        count: payloadWithId.count ?? 1,
      },
    })

    const runRequest = () => {
      void generateStudioMusic(payloadWithId)
        .then((serverTask) => {
          useStudioOptimisticTasksStore
            .getState()
            .reconcileSuccess(localKey, serverTask, queryClient)
          toast.success(t('workspace.audioStudio.musicSubmittedToast'))
        })
        .catch((err: unknown) => {
          const errMsg =
            getServerErrorMessage(err) ||
            (err instanceof Error ? err.message : String(err))
          useStudioOptimisticTasksStore
            .getState()
            .markFailed(localKey, errMsg)
          handleServerError(err)
        })
    }

    const onRetry = () => {
      useStudioOptimisticTasksStore.getState().markSubmitting(localKey)
      runRequest()
    }

    const onRestore = restoreSnapshot
      ? () => {
          if (mountedRef.current) {
            if (targetModel && targetModel !== activeModelNameRef.current) {
              setPendingReEditModel(targetModel)
              props.onSelectModel?.(targetModel)
            }
            setSubMode('music')
            setMusicTitle(restoreSnapshot.title)
            setLyrics(restoreSnapshot.lyrics)
            setStyle(restoreSnapshot.style)
          } else {
            dispatchStudioTaskAction({
              action: 'reedit',
              category: 'audio',
              task: optimisticTask,
            })
          }
          useStudioOptimisticTasksStore.getState().removeOptimistic(localKey)
        }
      : undefined

    useStudioOptimisticTasksStore.getState().addOptimistic({
      localKey,
      clientTaskId,
      category: 'audio',
      modelName: targetModel,
      task: optimisticTask,
      onRetry,
      onRestore,
    })

    runRequest()
  }

  const submitTTSOptimistically = (
    payload: AudioTTSGeneratePayload,
    restoreSnapshot?: { text: string }
  ) => {
    const clientTaskId = payload.client_task_id || generateClientTaskId()
    const payloadWithId: AudioTTSGeneratePayload = {
      ...payload,
      client_task_id: clientTaskId,
    }
    const localKey = `opt_${clientTaskId}`
    const targetModel = payloadWithId.model_name || model.model_name

    const optimisticTask = buildOptimisticStudioTask({
      localKey,
      category: 'audio',
      modelName: targetModel,
      protocol: 'tts',
      prompt: payloadWithId.text,
      params: {
        mode: 'tts',
        voice_id: payloadWithId.voice_id ?? '',
        cloned_voice_id: payloadWithId.cloned_voice_id ?? '',
        voice_gender: payloadWithId.voice_gender ?? '',
        speed: payloadWithId.speed ?? 1.0,
        pitch: payloadWithId.pitch ?? 'standard',
        emotion: payloadWithId.emotion ?? 'neutral',
        sound_effect: payloadWithId.sound_effect ?? 'none',
        quality_tier: payloadWithId.quality_tier ?? 'hd',
        output_format: payloadWithId.output_format ?? 'mp3',
      },
    })

    const runRequest = () => {
      void generateStudioTTS(payloadWithId)
        .then((serverTask) => {
          useStudioOptimisticTasksStore
            .getState()
            .reconcileSuccess(localKey, serverTask, queryClient)
          if (payloadWithId.cloned_voice_id) {
            void queryClient.invalidateQueries({
              queryKey: ['workspace', 'studios', 'voices'],
            })
          }
          toast.success(t('workspace.audioStudio.ttsSubmittedToast'))
        })
        .catch((err: unknown) => {
          const errMsg =
            getServerErrorMessage(err) ||
            (err instanceof Error ? err.message : String(err))
          useStudioOptimisticTasksStore
            .getState()
            .markFailed(localKey, errMsg)
          handleServerError(err)
        })
    }

    const onRetry = () => {
      useStudioOptimisticTasksStore.getState().markSubmitting(localKey)
      runRequest()
    }

    const onRestore = restoreSnapshot
      ? () => {
          if (mountedRef.current) {
            if (targetModel && targetModel !== activeModelNameRef.current) {
              setPendingReEditModel(targetModel)
              props.onSelectModel?.(targetModel)
            }
            setSubMode('tts')
            setTtsText(restoreSnapshot.text)
          } else {
            dispatchStudioTaskAction({
              action: 'reedit',
              category: 'audio',
              task: optimisticTask,
            })
          }
          useStudioOptimisticTasksStore.getState().removeOptimistic(localKey)
        }
      : undefined

    useStudioOptimisticTasksStore.getState().addOptimistic({
      localKey,
      clientTaskId,
      category: 'audio',
      modelName: targetModel,
      task: optimisticTask,
      onRetry,
      onRestore,
    })

    runRequest()
  }

  const handleSubmitMusic = () => {
    if (submitTickGuardRef.current) return
    const trimmedLyrics = lyrics.trim()
    const trimmedStyle = style.trim()
    const trimmedTitle = musicTitle.trim()
    if (
      musicMode === 'instrumental'
        ? !trimmedStyle
        : !trimmedLyrics && !trimmedStyle
    ) {
      return
    }

    submitTickGuardRef.current = true
    queueMicrotask(() => {
      submitTickGuardRef.current = false
    })

    const payload: AudioMusicGeneratePayload = {
      model_name: model.model_name,
      mode: musicMode,
      title: trimmedTitle || undefined,
      lyrics: musicMode === 'song' ? trimmedLyrics : undefined,
      style: trimmedStyle,
      version: musicVersion || undefined,
      vocal_gender:
        caps.supportsVocalGender && vocalGender ? vocalGender : undefined,
      sample_rate: caps.supportsSampleRate ? sampleRate : undefined,
      bitrate: caps.supportsBitrate ? bitrate : undefined,
      count: Math.max(
        1,
        Math.min(caps.musicMaxCount, Math.trunc(musicCount) || 1)
      ),
    }

    // Match reference site Composer.tsx: clear title/lyrics/style at 0ms while keeping music params.
    setMusicTitle('')
    setLyrics('')
    setStyle('')
    submitMusicOptimistically(payload, {
      title: trimmedTitle,
      lyrics: trimmedLyrics,
      style: trimmedStyle,
    })
  }

  const handleSubmitTTS = () => {
    if (submitTickGuardRef.current) return
    const trimmedText = ttsText.trim()
    if (!trimmedText) return

    submitTickGuardRef.current = true
    queueMicrotask(() => {
      submitTickGuardRef.current = false
    })

    const pv = presetVoices.find((v) => v.id === selectedVoiceId)
    const payload: AudioTTSGeneratePayload = {
      model_name: model.model_name,
      text: trimmedText,
      voice_id: selectedClonedVoiceId ? undefined : selectedVoiceId,
      cloned_voice_id: selectedClonedVoiceId || undefined,
      voice_gender: selectedClonedVoiceId ? undefined : pv?.gender,
      speed,
      pitch,
      emotion,
      sound_effect: soundEffect,
      quality_tier: qualityTier,
      output_format: outputFormat,
      count: Math.max(
        1,
        Math.min(caps.ttsMaxCount, Math.trunc(ttsCount) || 1)
      ),
    }

    // Match reference site Composer.tsx: clear TTS text at 0ms while keeping voice & tuning controls.
    setTtsText('')
    submitTTSOptimistically(payload, { text: trimmedText })
  }

  const handleReEdit = (task: StudioTaskItem) => {
    if (task.model_name && task.model_name !== model.model_name) {
      setPendingReEditModel(task.model_name)
      props.onSelectModel?.(task.model_name)
    }
    const p = task.params ?? {}
    if (task.protocol === 'tts' || p.mode === 'tts') {
      setSubMode('tts')
      setTtsText(String(p.text || task.prompt || ''))
      setSelectedVoiceId(String(p.voice_id || 'voice-01'))
      setSelectedClonedVoiceId(String(p.cloned_voice_id || ''))
      setSpeed(Number(p.speed) || 1.0)
      setPitch(normalizeTTSPitch(p.pitch))
      setEmotion(normalizeTTSEmotion(p.emotion))
      setSoundEffect(normalizeTTSSfx(p.sound_effect))
      setQualityTier(p.quality_tier === 'turbo' ? 'turbo' : 'hd')
      const fmt = String(p.output_format || 'mp3')
      setOutputFormat(fmt === 'wav' || fmt === 'ogg' ? fmt : 'mp3')
      setTtsCount(
        Math.max(
          1,
          Math.min(AUDIO_TTS_MAX_COUNT, Math.trunc(Number(p.count)) || 1)
        )
      )
    } else {
      setSubMode('music')
      setMusicMode(p.mode === 'instrumental' ? 'instrumental' : 'song')
      const restoredTitle = String(p.title || '')
      setMusicTitle(restoredTitle)
      setShowTitleInput(Boolean(restoredTitle))
      setLyrics(String(p.lyrics || ''))
      setStyle(String(p.style || task.prompt || ''))
      setMusicVersion(String(p.version || caps.musicVersions[0] || ''))
      setMusicCount(
        Math.max(
          1,
          Math.min(AUDIO_MAX_COUNT, Math.trunc(Number(p.count)) || 1)
        )
      )
      setVocalGender(normalizeStudioGender(p.voice_gender ?? p.vocal_gender))
      setSampleRate(Number(p.sample_rate) || 44100)
      setBitrate(normalizeBitrate(p.bitrate, caps.bitrates))
    }
    toast.info(t('workspace.tasks.reEditAppliedToast'))
  }

  const handleRegenerate = (task: StudioTaskItem) => {
    const now = Date.now()
    if (now - (regenGuardRef.current[task.id] ?? 0) < 600) return
    regenGuardRef.current[task.id] = now
    const p = task.params ?? {}
    const isTts = task.protocol === 'tts' || p.mode === 'tts'
    handleReEdit(task)
    if (isTts) {
      const voiceId = String(p.voice_id || 'voice-01')
      const clonedVoiceId = String(p.cloned_voice_id || '')
      const fmt = String(p.output_format || 'mp3')
      const pv = presetVoices.find((v) => v.id === voiceId)
      const gender = clonedVoiceId
        ? undefined
        : normalizeStudioGender(p.voice_gender) || pv?.gender || undefined
      submitTTSOptimistically({
        model_name: task.model_name || model.model_name,
        text: String(p.text || task.prompt || '').trim(),
        voice_id: clonedVoiceId ? undefined : voiceId,
        cloned_voice_id: clonedVoiceId || undefined,
        voice_gender: gender,
        speed: Number(p.speed) || 1.0,
        pitch: normalizeTTSPitch(p.pitch),
        emotion: normalizeTTSEmotion(p.emotion),
        sound_effect: normalizeTTSSfx(p.sound_effect),
        quality_tier: p.quality_tier === 'turbo' ? 'turbo' : 'hd',
        output_format: fmt === 'wav' || fmt === 'ogg' ? fmt : 'mp3',
        count: Math.max(
          1,
          Math.min(AUDIO_TTS_MAX_COUNT, Math.trunc(Number(p.count)) || 1)
        ),
      })
    } else {
      const mMode = p.mode === 'instrumental' ? 'instrumental' : 'song'
      const gender = normalizeStudioGender(p.voice_gender ?? p.vocal_gender)
      submitMusicOptimistically({
        model_name: task.model_name || model.model_name,
        mode: mMode,
        title: String(p.title || '').trim() || undefined,
        lyrics:
          mMode === 'song'
            ? String(p.lyrics || '').trim() || undefined
            : undefined,
        style: String(p.style || task.prompt || '').trim(),
        version: p.version ? String(p.version) : undefined,
        vocal_gender: gender || undefined,
        sample_rate: Number(p.sample_rate) || 44100,
        bitrate: normalizeBitrate(p.bitrate, caps.bitrates),
        count: Math.max(
          1,
          Math.min(AUDIO_MAX_COUNT, Math.trunc(Number(p.count)) || 1)
        ),
      })
    }
  }

  const musicCanSubmit =
    musicMode === 'instrumental'
      ? Boolean(style.trim())
      : Boolean(lyrics.trim()) || Boolean(style.trim())
  const ttsCanSubmit = Boolean(ttsText.trim())

  // W-37: Real-time Audio quote pill with "预计" prefix
  const formattedQuote = formatCatalogQuote(model.quote, {
    multiplier: isMusic ? musicCount : ttsCount,
    billableChars: isMusic ? undefined : billableChars,
    locale,
  })
  const costBadgeLabel = formattedQuote
    ? `⚡ ${t('workspace.studios.estimatedCostPill', {
        cost: formattedQuote,
        defaultValue: 'Est. {{cost}}',
      })}`
    : `⚡ ${t('workspace.audioStudio.billingRuleBtn')}`

  const emotionOptions = useMemo(
    () =>
      TTS_EMOTION_OPTIONS.map((em) => ({
        value: em,
        label: t(`workspace.audioStudio.emotions.${em}`, {
          defaultValue: em,
        }),
      })),
    [t]
  )

  const pitchOptions = useMemo(
    () =>
      TTS_PITCH_OPTIONS.map((p) => ({
        value: p,
        label: t(`workspace.audioStudio.pitches.${p}`),
      })),
    [t]
  )

  const sfxOptions = useMemo(
    () =>
      TTS_SFX_OPTIONS.map((fx) => ({
        value: fx,
        label: t(`workspace.audioStudio.effects.${fx}`),
      })),
    [t]
  )

  const sampleRateOptions = useMemo(
    () =>
      caps.sampleRates.map((sr) => ({
        value: String(sr),
        label: `${sr % 1000 === 0 ? sr / 1000 : (sr / 1000).toFixed(1)} kHz`,
      })),
    [caps.sampleRates]
  )

  const bitrateOptions = useMemo(
    () =>
      caps.bitrates.map((br) => ({
        value: String(br),
        label: `${Math.round(br / 1000)} kbps`,
      })),
    [caps.bitrates]
  )

  return (
    <div data-testid='audio-studio-stage' className='media-layout'>
      <MediaTaskFeed
        category='audio'
        model={model}
        models={props.models}
        onReEdit={handleReEdit}
        onRegenerate={handleRegenerate}
      />

      <div className='composer-wrap'>
        {/* W-10 (P0): Dedicated .composer-rail for Audio/Video processing & Text Assets */}
        <div className='composer-rail'>
          <button
            type='button'
            className='rail-button'
            data-tool='assets'
            aria-label={t('workspace.assets.textPickerTitle')}
            title={t('workspace.assets.textPickerTitle')}
            onClick={() => setTextPickerOpen(true)}
          >
            <Layers size={15} aria-hidden='true' />
          </button>
          {!isMusic ? (
            <button
              type='button'
              className='rail-button'
              data-tool='clone-voice'
              aria-label={t('workspace.voiceClone.createNewBtn')}
              title={t('workspace.voiceClone.createNewBtn')}
              onClick={() => setCloneDialogOpen(true)}
            >
              <Mic size={15} aria-hidden='true' />
            </button>
          ) : null}
          <button
            type='button'
            className='rail-button audio-media-tools-btn'
            data-tool='media-tools'
            data-testid='audio-rail-media-tools-btn'
            aria-label={t('workspace.mediaTools.toolbarBtn')}
            title={t('workspace.mediaTools.toolbarBtn')}
            onClick={() =>
              openMediaProcessor({
                sourceOrigin: 'upload',
                mediaType: 'audio',
              })
            }
          >
            <Wand2 size={15} aria-hidden='true' />
          </button>
        </div>

        <div className='composer' data-audio={isMusic}>
          {/* Only show dual sub-mode switcher when the model actually supports both modes (W-37 / W-42) */}
          {caps.supportsSubModeSwitch ? (
            <div className='ws-studio-subbar'>
              <button
                type='button'
                data-testid='audio-submode-music'
                data-active={isMusic}
                className='ws-flow-pill'
                onClick={() => setSubMode('music')}
              >
                <Music size={12} aria-hidden='true' />
                <span>{t('workspace.audioStudio.tabMusic')}</span>
              </button>
              <button
                type='button'
                data-testid='audio-submode-tts'
                data-active={!isMusic}
                className='ws-flow-pill'
                onClick={() => setSubMode('tts')}
              >
                <AudioLines size={12} aria-hidden='true' />
                <span>{t('workspace.audioStudio.tabTTS')}</span>
              </button>
            </div>
          ) : null}

          {isMusic ? (
            /* ================= MUSIC CREATION (Prototype `.audio-top-shell`) ================= */
            <>
              <div
                className='audio-top-shell composer-input-shell'
                data-recording={voice.recording ? 'true' : undefined}
                {...voice.shellProps}
              >
                {musicMode === 'song' ? (
                  <button
                    type='button'
                    data-testid='audio-open-lyrics-modal-btn'
                    className='audio-lyrics-pill'
                    aria-label={t('workspace.audioStudio.aiLyricsBtn')}
                    onClick={() => setLyricsModalOpen(true)}
                  >
                    <Sparkles size={12} aria-hidden='true' />
                    <span>{t('workspace.audioStudio.aiLyricsBtn')}</span>
                  </button>
                ) : null}

                {showTitleInput || musicTitle ? (
                  <div className='flex items-center gap-1.5 px-2 pt-1'>
                    <input
                      value={musicTitle}
                      onChange={(e) => {
                        submitTickGuardRef.current = false
                        setMusicTitle(e.target.value)
                      }}
                      placeholder={t(
                        'workspace.audioStudio.songTitlePlaceholder'
                      )}
                      aria-label={t(
                        'workspace.audioStudio.songTitlePlaceholder'
                      )}
                      className='ws-music-title-input flex-1'
                    />
                    <button
                      type='button'
                      className='text-muted-foreground hover:text-foreground p-1'
                      aria-label={t('workspace.common.clear')}
                      onClick={() => {
                        setMusicTitle('')
                        setShowTitleInput(false)
                      }}
                    >
                      <X size={12} aria-hidden='true' />
                    </button>
                  </div>
                ) : null}

                <div className='composer-top audio-top'>
                  <textarea
                    data-testid='audio-lyrics-textarea'
                    className='composer-input lyrics-input'
                    disabled={musicMode === 'instrumental'}
                    value={lyrics}
                    onChange={(e) => {
                      submitTickGuardRef.current = false
                      setLyrics(e.target.value)
                    }}
                    placeholder={
                      musicMode === 'instrumental'
                        ? t('workspace.audioStudio.instrumentalLyricsDisabled')
                        : t('workspace.audioStudio.lyricsPlaceholder')
                    }
                    aria-label={t('workspace.audioStudio.lyricsColumnTitle')}
                    rows={2}
                  />
                  <textarea
                    data-testid='audio-style-textarea'
                    className='composer-input'
                    value={style}
                    onChange={(e) => {
                      submitTickGuardRef.current = false
                      setStyle(e.target.value)
                    }}
                    placeholder={t('workspace.audioStudio.stylePlaceholder')}
                    aria-label={t('workspace.audioStudio.styleColumnTitle')}
                    rows={2}
                  />
                  <button
                    type='button'
                    className='composer-asset-button shurukuang-asset-btn'
                    aria-label={t('workspace.assets.textPickerTitle')}
                    title={t('workspace.assets.textPickerTitle')}
                    onClick={() => setTextPickerOpen(true)}
                  >
                    <Layers size={13} strokeWidth={3.2} aria-hidden='true' />
                  </button>
                </div>
              </div>

              {voice.recording || voice.transcribing ? (
                <div
                  className='composer-hint flex items-center gap-2'
                  role='status'
                >
                  {voice.transcribing ? (
                    <>
                      <Loader2
                        size={12}
                        className='animate-spin'
                        aria-hidden='true'
                      />
                      <span>
                        {t('workspace.studios.voiceTranscribing', {
                          defaultValue: 'Transcribing speech…',
                        })}
                      </span>
                    </>
                  ) : (
                    <>
                      <Mic
                        size={12}
                        className='text-orange-500'
                        aria-hidden='true'
                      />
                      <span>
                        {t('workspace.studios.voiceRecordingHint', {
                          seconds: formatNumber(voice.recordSeconds, locale),
                          defaultValue:
                            'Recording {{seconds}}s — release to transcribe, Esc or drag out to cancel',
                        })}
                      </span>
                    </>
                  )}
                </div>
              ) : null}

              <div className='composer-bottom'>
                <div className='param-row'>
                  <SmartRoutingPicker model={model} />

                  {/* Song vs Instrumental compact pill */}
                  <StudioSelectPill
                    paramKey='music_mode'
                    label={t('workspace.audioStudio.tabMusic')}
                    value={musicMode}
                    options={[
                      {
                        value: 'song',
                        label: t('workspace.audioStudio.modeSong'),
                      },
                      {
                        value: 'instrumental',
                        label: t('workspace.audioStudio.modeInstrumental'),
                      },
                    ]}
                    icon={<Music size={12} />}
                    onChange={(v) =>
                      setMusicMode(v === 'instrumental' ? 'instrumental' : 'song')
                    }
                  />

                  <StudioSelectPill
                    paramKey='version'
                    label={t('workspace.audioStudio.versionLabel')}
                    value={musicVersion}
                    options={caps.musicVersions.map((ver) => ({
                      value: ver,
                      label: ver,
                    }))}
                    icon={<Tag size={12} />}
                    selectTestId='audio-music-version-select'
                    onChange={setMusicVersion}
                  />

                  <StudioCountPill
                    label={t('workspace.audioStudio.countLabel')}
                    value={musicCount}
                    max={caps.musicMaxCount}
                    presets={[1, 2, 4]}
                    icon={<Hash size={12} />}
                    inputTestId='audio-music-count-input'
                    onChange={setMusicCount}
                  />

                  {caps.supportsVocalGender ? (
                    <StudioSelectPill
                      paramKey='vocal_gender'
                      label={t('workspace.audioStudio.vocalGenderLabel')}
                      value={vocalGender}
                      options={[
                        { value: '', label: t('workspace.audioStudio.gender.all') },
                        {
                          value: 'female',
                          label: t('workspace.audioStudio.gender.female'),
                        },
                        {
                          value: 'male',
                          label: t('workspace.audioStudio.gender.male'),
                        },
                      ]}
                      icon={<Users size={12} />}
                      selectTestId='audio-music-gender-select'
                      onChange={(v) => setVocalGender(normalizeStudioGender(v))}
                    />
                  ) : null}

                  {caps.supportsSampleRate ? (
                    <StudioSelectPill
                      paramKey='sample_rate'
                      label={t('workspace.audioStudio.sampleRateLabel')}
                      value={String(sampleRate)}
                      options={sampleRateOptions}
                      icon={<Activity size={12} />}
                      selectTestId='audio-music-samplerate-select'
                      onChange={(v) => setSampleRate(Number(v) || 44100)}
                    />
                  ) : null}

                  {caps.supportsBitrate ? (
                    <StudioSelectPill
                      paramKey='bitrate'
                      label={t('workspace.audioStudio.bitrateLabel')}
                      value={String(bitrate)}
                      options={bitrateOptions}
                      icon={<Disc3 size={12} />}
                      selectTestId='audio-music-bitrate-select'
                      onChange={(v) =>
                        setBitrate(normalizeBitrate(v, caps.bitrates))
                      }
                    />
                  ) : null}

                  <button
                    type='button'
                    className='param-pill'
                    data-active={showTitleInput || Boolean(musicTitle)}
                    aria-pressed={showTitleInput || Boolean(musicTitle)}
                    onClick={() => setShowTitleInput((v) => !v)}
                  >
                    <Type size={12} aria-hidden='true' />
                    <span>
                      {t('workspace.audioStudio.songTitleShort', {
                        defaultValue: 'Title',
                      })}
                    </span>
                  </button>
                </div>

                <div className='composer-toolbar'>
                  <button
                    type='button'
                    className='tool-pill ws-media-tool-pill'
                    data-tool='assets'
                    onClick={() => setTextPickerOpen(true)}
                  >
                    <Layers size={13} aria-hidden='true' />{' '}
                    {t('workspace.assets.textPickerTitle')}
                  </button>
                  <button
                    type='button'
                    className='tool-pill audio-media-tools-btn ws-media-tool-pill'
                    data-tool='media-tools'
                    onClick={() =>
                      openMediaProcessor({
                        sourceOrigin: 'upload',
                        mediaType: 'audio',
                      })
                    }
                  >
                    <Wand2 size={13} aria-hidden='true' />{' '}
                    {t('workspace.mediaTools.toolbarBtn')}
                  </button>

                  <div className='media-composer-actions'>
                    <button
                      type='button'
                      data-testid='audio-music-voice-input-btn'
                      className='rail-button composer-round-action media-prompt-action'
                      data-active={voice.recording}
                      aria-pressed={voice.recording}
                      aria-label={t('workspace.studios.voiceHoldBtn', {
                        defaultValue: 'Hold to speak',
                      })}
                      title={t('workspace.studios.voiceHoldBtn', {
                        defaultValue: 'Hold to speak',
                      })}
                      {...voice.micButtonProps}
                    >
                      {voice.transcribing ? (
                        <Loader2
                          size={13}
                          className='animate-spin'
                          aria-hidden='true'
                        />
                      ) : (
                        <Mic size={13} aria-hidden='true' />
                      )}
                    </button>
                    <button
                      type='button'
                      className='rail-button composer-round-action media-prompt-action'
                      aria-label={t('workspace.imageStudio.fullscreenBtn')}
                      title={t('workspace.imageStudio.fullscreenBtn')}
                      onClick={() => setFullscreenOpen(true)}
                    >
                      <Maximize2 size={13} aria-hidden='true' />
                    </button>
                    <button
                      type='button'
                      className='rail-button composer-round-action media-prompt-action'
                      aria-label={t('workspace.common.clear')}
                      title={t('workspace.common.clear')}
                      onClick={() => {
                        setLyrics('')
                        setStyle('')
                        setMusicTitle('')
                      }}
                    >
                      <Eraser size={13} aria-hidden='true' />
                    </button>
                    <button
                      type='button'
                      className='rail-button composer-round-action media-prompt-action composer-help-action'
                      aria-label={t('workspace.guide.title')}
                      title={t('workspace.guide.title')}
                      onClick={props.onOpenGuide}
                    >
                      <HelpCircle size={13} aria-hidden='true' />
                    </button>
                  </div>

                  <button
                    type='button'
                    data-testid='audio-music-submit-btn'
                    className='composer-send'
                    disabled={!musicCanSubmit}
                    aria-label={t('workspace.audioStudio.generateMusicBtn')}
                    title={t('workspace.audioStudio.generateMusicBtn')}
                    onClick={handleSubmitMusic}
                  >
                    <ArrowUp size={16} aria-hidden='true' />
                  </button>
                </div>
              </div>

              <BillingRuleModal
                triggerClassName='estimated-cost'
                triggerLabel={costBadgeLabel}
                title={t('workspace.audioStudio.billingModalTitle')}
                description={t('workspace.audioStudio.billingModalDesc')}
              />
            </>
          ) : (
            /* ================= SPEECH SYNTHESIS (TTS) ================= */
            <>
              <div
                className='composer-top composer-input-shell'
                data-recording={voice.recording ? 'true' : undefined}
                {...voice.shellProps}
              >
                <textarea
                  data-testid='audio-tts-textarea'
                  className='composer-input'
                  value={ttsText}
                  onChange={(e) => {
                    submitTickGuardRef.current = false
                    setTtsText(e.target.value)
                  }}
                  placeholder={t('workspace.audioStudio.ttsPlaceholder')}
                  aria-label={t('workspace.audioStudio.ttsTextLabel')}
                  rows={2}
                  onKeyDown={(e) => {
                    if (
                      e.nativeEvent.isComposing ||
                      e.key !== 'Enter' ||
                      e.shiftKey
                    ) {
                      return
                    }
                    if (props.prefs.enter_to_send || e.ctrlKey || e.metaKey) {
                      e.preventDefault()
                      if (ttsCanSubmit) handleSubmitTTS()
                    }
                  }}
                />
                <button
                  type='button'
                  className='composer-asset-button shurukuang-asset-btn'
                  aria-label={t('workspace.assets.textPickerTitle')}
                  title={t('workspace.assets.textPickerTitle')}
                  onClick={() => setTextPickerOpen(true)}
                >
                  <Layers size={13} strokeWidth={3.2} aria-hidden='true' />
                </button>
              </div>

              {voice.recording || voice.transcribing ? (
                <div
                  className='composer-hint flex items-center gap-2'
                  role='status'
                >
                  {voice.transcribing ? (
                    <>
                      <Loader2
                        size={12}
                        className='animate-spin'
                        aria-hidden='true'
                      />
                      <span>
                        {t('workspace.studios.voiceTranscribing', {
                          defaultValue: 'Transcribing speech…',
                        })}
                      </span>
                    </>
                  ) : (
                    <>
                      <Mic
                        size={12}
                        className='text-orange-500'
                        aria-hidden='true'
                      />
                      <span>
                        {t('workspace.studios.voiceRecordingHint', {
                          seconds: formatNumber(voice.recordSeconds, locale),
                          defaultValue:
                            'Recording {{seconds}}s — release to transcribe, Esc or drag out to cancel',
                        })}
                      </span>
                    </>
                  )}
                </div>
              ) : null}

              <div className='composer-bottom'>
                <div className='param-row'>
                  <SmartRoutingPicker model={model} />

                  {/* Voice Picker + W-10 Direct Clone Voice button placed right in the voice area */}
                  <button
                    type='button'
                    data-testid='audio-open-voice-picker-btn'
                    className='param-pill'
                    onClick={() => setVoicePickerOpen(true)}
                  >
                    <Volume2 size={12} aria-hidden='true' />
                    <span data-testid='audio-active-voice-name'>
                      {activeVoiceLabel}
                    </span>
                  </button>

                  <button
                    type='button'
                    data-testid='audio-open-clone-voice-btn'
                    data-tool='clone-voice'
                    className='param-pill'
                    onClick={() => setCloneDialogOpen(true)}
                  >
                    <Plus size={12} aria-hidden='true' />
                    <Mic size={12} aria-hidden='true' />
                    <span>{t('workspace.voiceClone.createNewBtn')}</span>
                  </button>

                  {/* W-42: TTS Count (1-50, golden .param-pill-count) */}
                  <StudioCountPill
                    label={t('workspace.audioStudio.countLabel')}
                    value={ttsCount}
                    max={caps.ttsMaxCount}
                    presets={[1, 2, 4, 8]}
                    icon={<Hash size={12} />}
                    inputTestId='audio-tts-count-input'
                    onChange={setTtsCount}
                  />

                  {/* Speed */}
                  <div className='param-pill inline-flex items-center gap-1'>
                    <Gauge size={12} aria-hidden='true' />
                    <span className='ws-param-label'>
                      {t('workspace.audioStudio.speedLabel')}
                    </span>
                    <input
                      type='range'
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      value={speed}
                      aria-label={t('workspace.audioStudio.speedLabel')}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                      className='w-14'
                    />
                    <span className='font-mono text-[10px]'>
                      {speed.toFixed(1)}x
                    </span>
                    <HelpPopover
                      ariaLabel={t('workspace.audioStudio.help.speedTitle')}
                      title={t('workspace.audioStudio.help.speedTitle')}
                    >
                      <p>{t('workspace.audioStudio.help.speedBody')}</p>
                    </HelpPopover>
                  </div>

                  {/* Pitch */}
                  <StudioSelectPill
                    paramKey='pitch'
                    label={t('workspace.audioStudio.pitchLabel')}
                    value={pitch}
                    options={pitchOptions}
                    icon={<SlidersHorizontal size={12} />}
                    selectTestId='audio-tts-pitch-select'
                    onChange={setPitch}
                  />

                  {/* W-42: 7 TTS Emotions (auto/happy/sad/angry/fear/surprised/calm) */}
                  <StudioSelectPill
                    paramKey='emotion'
                    label={t('workspace.audioStudio.emotionLabel')}
                    value={emotion}
                    options={emotionOptions}
                    icon={<Smile size={12} />}
                    selectTestId='audio-tts-emotion-select'
                    onChange={setEmotion}
                  />

                  {/* Sound Effect */}
                  <StudioSelectPill
                    paramKey='sound_effect'
                    label={t('workspace.audioStudio.soundEffectLabel')}
                    value={soundEffect}
                    options={sfxOptions}
                    icon={<AudioLines size={12} />}
                    selectTestId='audio-tts-sfx-select'
                    onChange={setSoundEffect}
                  />

                  {/* Quality Tier */}
                  <StudioSelectPill
                    paramKey='quality_tier'
                    label={t('workspace.audioStudio.qualityTierLabel')}
                    value={qualityTier}
                    options={[
                      { value: 'hd', label: 'HD' },
                      { value: 'turbo', label: 'Turbo' },
                    ]}
                    icon={<Sparkles size={12} />}
                    onChange={(v) =>
                      setQualityTier(v === 'turbo' ? 'turbo' : 'hd')
                    }
                  />

                  {/* Output Format */}
                  <StudioSelectPill
                    paramKey='output_format'
                    label={t('workspace.imageStudio.formatLabel')}
                    value={outputFormat}
                    options={[
                      { value: 'mp3', label: 'MP3' },
                      { value: 'wav', label: 'WAV' },
                      { value: 'ogg', label: 'OGG' },
                    ]}
                    icon={<FileAudio size={12} />}
                    onChange={(v) =>
                      setOutputFormat(v === 'wav' || v === 'ogg' ? v : 'mp3')
                    }
                  />

                  {/* Billable character counter */}
                  <span
                    data-testid='tts-billable-char-counter'
                    className='mowan-workspace-muted ml-auto text-[11px]'
                  >
                    {t('workspace.audioStudio.ttsCharCounter', {
                      chars: formatNumber(billableChars, locale),
                    })}
                  </span>
                </div>

                <div className='composer-toolbar'>
                  <button
                    type='button'
                    className='tool-pill ws-media-tool-pill'
                    data-tool='assets'
                    onClick={() => setTextPickerOpen(true)}
                  >
                    <Layers size={13} aria-hidden='true' />{' '}
                    {t('workspace.assets.textPickerTitle')}
                  </button>
                  <button
                    type='button'
                    className='tool-pill audio-media-tools-btn ws-media-tool-pill'
                    data-tool='media-tools'
                    onClick={() =>
                      openMediaProcessor({
                        sourceOrigin: 'upload',
                        mediaType: 'audio',
                      })
                    }
                  >
                    <Wand2 size={13} aria-hidden='true' />{' '}
                    {t('workspace.mediaTools.toolbarBtn')}
                  </button>

                  <div className='media-composer-actions'>
                    <button
                      type='button'
                      data-testid='audio-tts-voice-input-btn'
                      className='rail-button composer-round-action media-prompt-action'
                      data-active={voice.recording}
                      aria-pressed={voice.recording}
                      aria-label={t('workspace.studios.voiceHoldBtn', {
                        defaultValue: 'Hold to speak',
                      })}
                      title={t('workspace.studios.voiceHoldBtn', {
                        defaultValue: 'Hold to speak',
                      })}
                      {...voice.micButtonProps}
                    >
                      {voice.transcribing ? (
                        <Loader2
                          size={13}
                          className='animate-spin'
                          aria-hidden='true'
                        />
                      ) : (
                        <Mic size={13} aria-hidden='true' />
                      )}
                    </button>
                    <button
                      type='button'
                      className='rail-button composer-round-action media-prompt-action'
                      data-active={!props.prefs.enter_to_send}
                      aria-pressed={props.prefs.enter_to_send}
                      aria-label={t('workspace.stage.enterMode')}
                      title={t('workspace.stage.enterMode')}
                      onClick={() =>
                        props.onToggleEnterToSend(!props.prefs.enter_to_send)
                      }
                    >
                      <CornerDownLeft size={13} aria-hidden='true' />
                    </button>
                    <button
                      type='button'
                      className='rail-button composer-round-action media-prompt-action'
                      aria-label={t('workspace.imageStudio.fullscreenBtn')}
                      title={t('workspace.imageStudio.fullscreenBtn')}
                      onClick={() => setFullscreenOpen(true)}
                    >
                      <Maximize2 size={13} aria-hidden='true' />
                    </button>
                    <button
                      type='button'
                      className='rail-button composer-round-action media-prompt-action'
                      aria-label={t('workspace.common.clear')}
                      title={t('workspace.common.clear')}
                      onClick={() => setTtsText('')}
                    >
                      <Eraser size={13} aria-hidden='true' />
                    </button>
                    <button
                      type='button'
                      className='rail-button composer-round-action media-prompt-action composer-help-action'
                      aria-label={t('workspace.guide.title')}
                      title={t('workspace.guide.title')}
                      onClick={props.onOpenGuide}
                    >
                      <HelpCircle size={13} aria-hidden='true' />
                    </button>
                  </div>

                  <button
                    type='button'
                    data-testid='audio-tts-submit-btn'
                    className='composer-send'
                    disabled={!ttsCanSubmit}
                    aria-label={t('workspace.audioStudio.synthesizeBtn')}
                    title={t('workspace.audioStudio.synthesizeBtn')}
                    onClick={handleSubmitTTS}
                  >
                    <ArrowUp size={16} aria-hidden='true' />
                  </button>
                </div>
              </div>

              <BillingRuleModal
                triggerClassName='estimated-cost'
                triggerLabel={costBadgeLabel}
                title={t('workspace.audioStudio.billingModalTitle')}
                description={t('workspace.audioStudio.billingModalDesc')}
              >
                <div className='text-muted-foreground space-y-2 text-xs leading-relaxed'>
                  <p>{t('workspace.audioStudio.ttsBillingRuleBody')}</p>
                </div>
              </BillingRuleModal>
            </>
          )}
        </div>
      </div>

      <TextAssetPickerDialog
        open={textPickerOpen}
        onOpenChange={setTextPickerOpen}
        onInsertText={(text) => {
          if (isMusic) {
            if (musicMode === 'song') {
              setLyrics((prev) => (prev ? `${prev}\n${text}` : text))
            } else {
              setStyle((prev) => (prev ? `${prev}\n${text}` : text))
            }
          } else {
            setTtsText((prev) => (prev ? `${prev}\n${text}` : text))
          }
        }}
      />

      <FullscreenPromptDialog
        open={fullscreenOpen}
        onOpenChange={setFullscreenOpen}
        value={(() => {
          if (!isMusic) return ttsText
          return musicMode === 'song' ? lyrics : style
        })()}
        placeholder={(() => {
          if (!isMusic) return t('workspace.audioStudio.ttsPlaceholder')
          return musicMode === 'song'
            ? t('workspace.audioStudio.lyricsPlaceholder')
            : t('workspace.audioStudio.stylePlaceholder')
        })()}
        onApply={(next) => {
          if (isMusic) {
            if (musicMode === 'song') setLyrics(next)
            else setStyle(next)
          } else {
            setTtsText(next)
          }
        }}
      />

      <LyricsGeneratorDialog
        open={lyricsModalOpen}
        onOpenChange={setLyricsModalOpen}
        chatModels={chatModels}
        initialTitle={musicTitle}
        initialLyrics={lyrics}
        initialStyle={style}
        routingStrategy={props.prefs.routing_strategy}
        onApply={(res) => {
          if (res.title) {
            setMusicTitle(res.title)
            setShowTitleInput(true)
          }
          if (res.lyrics) setLyrics(res.lyrics)
          if (res.style && !style.trim()) setStyle(res.style)
        }}
      />

      <VoicePickerDialog
        open={voicePickerOpen}
        onOpenChange={setVoicePickerOpen}
        presetVoices={presetVoices}
        clonedVoices={clonedVoices}
        selectedVoiceId={selectedVoiceId}
        selectedClonedVoiceId={selectedClonedVoiceId}
        onSelectPreset={(voiceItem) => {
          setSelectedVoiceId(voiceItem.id)
          setSelectedClonedVoiceId('')
        }}
        onSelectCloned={(cv) => {
          setSelectedClonedVoiceId(cv.id)
        }}
        onOpenCloneDialog={() => setCloneDialogOpen(true)}
      />

      <CloneVoiceDialog
        open={cloneDialogOpen}
        onOpenChange={setCloneDialogOpen}
        fees={voiceFees}
        onCreated={(cv) => {
          setSelectedClonedVoiceId(cv.id)
        }}
      />
    </div>
  )
}
