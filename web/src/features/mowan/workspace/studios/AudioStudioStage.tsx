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
  ArrowUp,
  AudioLines,
  CornerDownLeft,
  Eraser,
  HelpCircle,
  Mic,
  Music,
  Plus,
  Sparkles,
  Volume2,
  Wand2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { getServerErrorMessage } from '@/lib/server-error-message'

import { BillingRuleModal, HelpPopover } from '../components/shared'
import { SmartRoutingPicker } from '../components/SmartRoutingControls'
import type { WorkspaceStageProps } from '../components/WorkspaceStage'
import { openMediaProcessor } from '../media-tools'
import type { WorkspaceModelItem } from '../types'
import { generateStudioMusic, generateStudioTTS, listStudioVoices } from './api'
import { CloneVoiceDialog } from './CloneVoiceDialog'
import { LyricsGeneratorDialog } from './LyricsGeneratorDialog'
import { MediaTaskFeed } from './MediaTaskFeed'
import {
  buildOptimisticStudioTask,
  generateClientTaskId,
  useStudioOptimisticTasksStore,
} from './optimistic-tasks'
import {
  AUDIO_MAX_COUNT,
  HAILUO_VALID_BITRATES,
  resolveAudioSubMode,
  resolveMusicVersions,
  TTS_PITCH_OPTIONS,
  TTS_SFX_OPTIONS,
} from './studio-schemas'
import { dispatchStudioTaskAction } from './task-feed-utils'
import type {
  AudioMusicGeneratePayload,
  AudioTTSGeneratePayload,
  StudioTaskItem,
} from './types'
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

function normalizeTTSSfx(raw: unknown): string {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
  if ((TTS_SFX_OPTIONS as readonly string[]).includes(s)) return s
  return 'none'
}

function normalizeHailuoBitrate(raw: unknown): number {
  const n = Number(raw)
  if ((HAILUO_VALID_BITRATES as readonly number[]).includes(n)) return n
  return 256000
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

  const chatModels = useMemo(
    () => (props.models ?? []).filter((m) => m.category === 'chat'),
    [props.models]
  )
  const availableMusicVersions = useMemo(
    () => resolveMusicVersions(model),
    [model]
  )

  const [trackedModelName, setTrackedModelName] = useState(model.model_name)
  const [pendingReEditModel, setPendingReEditModel] = useState<string | null>(
    null
  )
  const [subMode, setSubMode] = useState<'music' | 'tts'>(() =>
    resolveAudioSubMode(model)
  )

  // Music State
  const [musicMode, setMusicMode] = useState<'song' | 'instrumental'>('song')
  const [musicTitle, setMusicTitle] = useState('')
  const [lyrics, setLyrics] = useState('')
  const [style, setStyle] = useState('')
  const [musicVersion, setMusicVersion] = useState(
    () => availableMusicVersions[0] ?? ''
  )
  const [musicCount, setMusicCount] = useState(1)
  const [vocalGender, setVocalGender] = useState<'' | 'female' | 'male'>('')
  const [sampleRate, setSampleRate] = useState(44100)
  const [bitrate, setBitrate] = useState(256000)
  const [lyricsModalOpen, setLyricsModalOpen] = useState(false)

  // TTS State
  const [ttsText, setTtsText] = useState('')
  const [selectedVoiceId, setSelectedVoiceId] = useState('voice-01')
  const [selectedClonedVoiceId, setSelectedClonedVoiceId] = useState('')
  const [speed, setSpeed] = useState(1.0)
  const [pitch, setPitch] = useState('standard')
  const [emotion, setEmotion] = useState('neutral')
  const [soundEffect, setSoundEffect] = useState('none')
  const [qualityTier, setQualityTier] = useState<'turbo' | 'hd'>('hd')
  const [outputFormat, setOutputFormat] = useState<'mp3' | 'wav' | 'ogg'>('mp3')

  if (model.model_name !== trackedModelName) {
    setTrackedModelName(model.model_name)
    if (pendingReEditModel === model.model_name) {
      setPendingReEditModel(null)
    } else {
      setSubMode(resolveAudioSubMode(model))
      setMusicVersion(resolveMusicVersions(model)[0] ?? '')
    }
  }

  const [voicePickerOpen, setVoicePickerOpen] = useState(false)
  const [cloneDialogOpen, setCloneDialogOpen] = useState(false)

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
      vocal_gender: vocalGender || undefined,
      sample_rate: sampleRate,
      bitrate,
      count: Math.max(
        1,
        Math.min(AUDIO_MAX_COUNT, Math.trunc(musicCount) || 1)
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
      setEmotion(String(p.emotion || 'neutral'))
      setSoundEffect(normalizeTTSSfx(p.sound_effect))
      setQualityTier(p.quality_tier === 'turbo' ? 'turbo' : 'hd')
      const fmt = String(p.output_format || 'mp3')
      setOutputFormat(fmt === 'wav' || fmt === 'ogg' ? fmt : 'mp3')
    } else {
      setSubMode('music')
      setMusicMode(p.mode === 'instrumental' ? 'instrumental' : 'song')
      setMusicTitle(String(p.title || ''))
      setLyrics(String(p.lyrics || ''))
      setStyle(String(p.style || task.prompt || ''))
      setMusicVersion(String(p.version || availableMusicVersions[0] || ''))
      setMusicCount(
        Math.max(1, Math.min(AUDIO_MAX_COUNT, Math.trunc(Number(p.count)) || 1))
      )
      setVocalGender(normalizeStudioGender(p.voice_gender ?? p.vocal_gender))
      setSampleRate(Number(p.sample_rate) || 44100)
      setBitrate(normalizeHailuoBitrate(p.bitrate))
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
        emotion: String(p.emotion || 'neutral'),
        sound_effect: normalizeTTSSfx(p.sound_effect),
        quality_tier: p.quality_tier === 'turbo' ? 'turbo' : 'hd',
        output_format: fmt === 'wav' || fmt === 'ogg' ? fmt : 'mp3',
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
        bitrate: normalizeHailuoBitrate(p.bitrate),
        count: Math.max(
          1,
          Math.min(AUDIO_MAX_COUNT, Math.trunc(Number(p.count)) || 1)
        ),
      })
    }
  }

  const isMusic = subMode === 'music'
  const musicCanSubmit =
    musicMode === 'instrumental'
      ? Boolean(style.trim())
      : Boolean(lyrics.trim()) || Boolean(style.trim())
  const ttsCanSubmit = Boolean(ttsText.trim())

  return (
    <div data-testid='audio-studio-stage' className='media-layout'>
      <MediaTaskFeed
        category='audio'
        model={model}
        onReEdit={handleReEdit}
        onRegenerate={handleRegenerate}
      />

      <div className='composer-wrap'>
        <div className='composer' data-audio={isMusic}>
          {/* Sub-mode switcher: Music vs TTS + mode pills */}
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

            {isMusic ? (
              <>
                {(['song', 'instrumental'] as const).map((m) => (
                  <button
                    key={m}
                    type='button'
                    data-active={musicMode === m}
                    className='ws-flow-pill'
                    onClick={() => setMusicMode(m)}
                  >
                    {m === 'song'
                      ? t('workspace.audioStudio.modeSong')
                      : t('workspace.audioStudio.modeInstrumental')}
                  </button>
                ))}
              </>
            ) : (
              <span
                data-testid='tts-billable-char-counter'
                className='mowan-workspace-muted ml-auto text-[11px]'
              >
                {t('workspace.audioStudio.ttsCharCounter', {
                  chars: formatNumber(billableChars, locale),
                })}
              </span>
            )}
          </div>

          {isMusic ? (
            /* ================= MUSIC CREATION (Prototype `.audio-top-shell`) ================= */
            <>
              <div className='audio-top-shell'>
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

                <input
                  value={musicTitle}
                  onChange={(e) => {
                    submitTickGuardRef.current = false
                    setMusicTitle(e.target.value)
                  }}
                  placeholder={t('workspace.audioStudio.songTitlePlaceholder')}
                  className='ws-music-title-input'
                />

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
                </div>
              </div>

              <div className='composer-bottom'>
                <div className='param-row'>
                  <SmartRoutingPicker model={model} />

                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.audioStudio.versionLabel')}
                    </span>
                    <select
                      data-testid='audio-music-version-select'
                      value={musicVersion}
                      onChange={(e) => setMusicVersion(e.target.value)}
                      className='ws-param-select'
                    >
                      {availableMusicVersions.map((ver) => (
                        <option key={ver} value={ver}>
                          {ver}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.audioStudio.countLabel')}
                    </span>
                    <input
                      type='number'
                      data-testid='audio-music-count-input'
                      min={1}
                      max={AUDIO_MAX_COUNT}
                      value={musicCount}
                      onChange={(e) => {
                        const n = Number(e.target.value)
                        setMusicCount(
                          Number.isFinite(n)
                            ? Math.max(
                                1,
                                Math.min(AUDIO_MAX_COUNT, Math.trunc(n))
                              )
                            : 1
                        )
                      }}
                      className='ws-param-number'
                    />
                  </div>

                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.audioStudio.vocalGenderLabel')}
                    </span>
                    <select
                      data-testid='audio-music-gender-select'
                      value={vocalGender}
                      onChange={(e) =>
                        setVocalGender(normalizeStudioGender(e.target.value))
                      }
                      className='ws-param-select'
                    >
                      <option value=''>
                        {t('workspace.audioStudio.gender.all')}
                      </option>
                      <option value='female'>
                        {t('workspace.audioStudio.gender.female')}
                      </option>
                      <option value='male'>
                        {t('workspace.audioStudio.gender.male')}
                      </option>
                    </select>
                  </div>

                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.audioStudio.sampleRateLabel')}
                    </span>
                    <select
                      data-testid='audio-music-samplerate-select'
                      value={sampleRate}
                      onChange={(e) => setSampleRate(Number(e.target.value))}
                      className='ws-param-select'
                    >
                      <option value={32000}>32 kHz</option>
                      <option value={44100}>44.1 kHz</option>
                      <option value={48000}>48 kHz</option>
                    </select>
                  </div>

                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.audioStudio.bitrateLabel')}
                    </span>
                    <select
                      data-testid='audio-music-bitrate-select'
                      value={bitrate}
                      onChange={(e) => setBitrate(Number(e.target.value))}
                      className='ws-param-select'
                    >
                      {HAILUO_VALID_BITRATES.map((br) => (
                        <option key={br} value={br}>
                          {Math.round(br / 1000)} kbps
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className='composer-toolbar'>
                  <button
                    type='button'
                    className='tool-pill'
                    onClick={() => openMediaProcessor()}
                  >
                    <Wand2 size={13} aria-hidden='true' />{' '}
                    {t('workspace.mediaTools.toolbarBtn')}
                  </button>

                  <div className='media-composer-actions'>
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
                triggerLabel={`⚡ ${t('workspace.audioStudio.billingRuleBtn')}`}
                title={t('workspace.audioStudio.billingModalTitle')}
                description={t('workspace.audioStudio.billingModalDesc')}
              />
            </>
          ) : (
            /* ================= SPEECH SYNTHESIS (TTS) ================= */
            <>
              <div className='composer-top'>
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
              </div>

              <div className='composer-bottom'>
                <div className='param-row'>
                  <SmartRoutingPicker model={model} />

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

                  {/* Speed */}
                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.audioStudio.speedLabel')}
                    </span>
                    <input
                      type='range'
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      value={speed}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                      className='w-16'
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
                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.audioStudio.pitchLabel')}
                    </span>
                    <select
                      data-testid='audio-tts-pitch-select'
                      value={pitch}
                      onChange={(e) => setPitch(e.target.value)}
                      className='ws-param-select'
                    >
                      {TTS_PITCH_OPTIONS.map((p) => (
                        <option key={p} value={p}>
                          {t(`workspace.audioStudio.pitches.${p}`)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Emotion */}
                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.audioStudio.emotionLabel')}
                    </span>
                    <select
                      value={emotion}
                      onChange={(e) => setEmotion(e.target.value)}
                      className='ws-param-select'
                    >
                      {(
                        [
                          'neutral',
                          'happy',
                          'gentle',
                          'serious',
                          'excited',
                          'sad',
                        ] as const
                      ).map((em) => (
                        <option key={em} value={em}>
                          {t(`workspace.audioStudio.emotions.${em}`)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Sound Effect */}
                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.audioStudio.soundEffectLabel')}
                    </span>
                    <select
                      data-testid='audio-tts-sfx-select'
                      value={soundEffect}
                      onChange={(e) => setSoundEffect(e.target.value)}
                      className='ws-param-select'
                    >
                      {TTS_SFX_OPTIONS.map((fx) => (
                        <option key={fx} value={fx}>
                          {t(`workspace.audioStudio.effects.${fx}`)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Quality Tier */}
                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.audioStudio.qualityTierLabel')}
                    </span>
                    <select
                      value={qualityTier}
                      onChange={(e) =>
                        setQualityTier(
                          e.target.value === 'turbo' ? 'turbo' : 'hd'
                        )
                      }
                      className='ws-param-select'
                    >
                      <option value='hd'>HD</option>
                      <option value='turbo'>Turbo</option>
                    </select>
                  </div>

                  {/* Output Format */}
                  <div className='param-pill ws-param-capsule'>
                    <span className='ws-param-label'>
                      {t('workspace.imageStudio.formatLabel')}
                    </span>
                    <select
                      value={outputFormat}
                      onChange={(e) => {
                        const v = e.target.value
                        setOutputFormat(v === 'wav' || v === 'ogg' ? v : 'mp3')
                      }}
                      className='ws-param-select'
                    >
                      <option value='mp3'>MP3</option>
                      <option value='wav'>WAV</option>
                      <option value='ogg'>OGG</option>
                    </select>
                  </div>
                </div>

                <div className='composer-toolbar'>
                  <button
                    type='button'
                    data-testid='audio-open-clone-voice-btn'
                    className='tool-pill'
                    onClick={() => setCloneDialogOpen(true)}
                  >
                    <Plus size={13} aria-hidden='true' />{' '}
                    <Mic size={13} aria-hidden='true' />{' '}
                    {t('workspace.voiceClone.createNewBtn')}
                  </button>
                  <button
                    type='button'
                    className='tool-pill'
                    onClick={() => openMediaProcessor()}
                  >
                    <Wand2 size={13} aria-hidden='true' />{' '}
                    {t('workspace.mediaTools.toolbarBtn')}
                  </button>

                  <div className='media-composer-actions'>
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
                triggerLabel={`⚡ ${t('workspace.audioStudio.billingRuleBtn')}`}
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

      <LyricsGeneratorDialog
        open={lyricsModalOpen}
        onOpenChange={setLyricsModalOpen}
        chatModels={chatModels}
        initialTitle={musicTitle}
        initialLyrics={lyrics}
        initialStyle={style}
        routingStrategy={props.prefs.routing_strategy}
        onApply={(res) => {
          if (res.title) setMusicTitle(res.title)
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
        onSelectPreset={(voice) => {
          setSelectedVoiceId(voice.id)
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
