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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AudioLines,
  Lightbulb,
  Loader2,
  Mic,
  Music,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Volume2,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import {
  BillingRuleModal,
  HelpPopover,
  ModelAvatar,
} from '../components/shared'
import { SmartRoutingPicker } from '../components/SmartRoutingControls'
import type { WorkspaceStageProps } from '../components/WorkspaceStage'
import { openMediaProcessor } from '../media-tools'
import type { WorkspaceModelItem } from '../types'
import { generateStudioMusic, generateStudioTTS, listStudioVoices } from './api'
import { CloneVoiceDialog } from './CloneVoiceDialog'
import { LyricsGeneratorDialog } from './LyricsGeneratorDialog'
import {
  AUDIO_MAX_COUNT,
  HAILUO_VALID_BITRATES,
  resolveAudioSubMode,
  resolveMusicVersions,
  TTS_PITCH_OPTIONS,
  TTS_SFX_OPTIONS,
} from './studio-schemas'
import { TaskPanel } from './TaskPanel'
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

  // Preserve restored form state across cross-model Re-Edit while updating subMode on normal model switches.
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

  const musicMutation = useMutation({
    mutationFn: (payload: AudioMusicGeneratePayload) =>
      generateStudioMusic(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'tasks'],
      })
      toast.success(t('workspace.audioStudio.musicSubmittedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const ttsMutation = useMutation({
    mutationFn: (payload: AudioTTSGeneratePayload) =>
      generateStudioTTS(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'tasks'],
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'voices'],
      })
      toast.success(t('workspace.audioStudio.ttsSubmittedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const handleSubmitMusic = () => {
    musicMutation.mutate({
      model_name: model.model_name,
      mode: musicMode,
      title: musicTitle.trim() || undefined,
      lyrics: musicMode === 'song' ? lyrics.trim() : undefined,
      style: style.trim(),
      version: musicVersion || undefined,
      vocal_gender: vocalGender || undefined,
      sample_rate: sampleRate,
      bitrate,
      count: Math.max(
        1,
        Math.min(AUDIO_MAX_COUNT, Math.trunc(musicCount) || 1)
      ),
    })
  }

  const handleSubmitTTS = () => {
    const pv = presetVoices.find((v) => v.id === selectedVoiceId)
    ttsMutation.mutate({
      model_name: model.model_name,
      text: ttsText.trim(),
      voice_id: selectedClonedVoiceId ? undefined : selectedVoiceId,
      cloned_voice_id: selectedClonedVoiceId || undefined,
      voice_gender: selectedClonedVoiceId ? undefined : pv?.gender,
      speed,
      pitch,
      emotion,
      sound_effect: soundEffect,
      quality_tier: qualityTier,
      output_format: outputFormat,
    })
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
      ttsMutation.mutate({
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
      musicMutation.mutate({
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

  return (
    <div
      data-testid='audio-studio-stage'
      className='mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 sm:px-6'
    >
      {/* Header Card */}
      <section className='mowan-workspace-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-sm'>
        <div className='flex items-center gap-3'>
          <ModelAvatar
            iconUrl={model.icon_url}
            displayName={model.display_name}
            className='size-11 rounded-xl text-base'
          />
          <div>
            <div className='flex flex-wrap items-center gap-2'>
              <h1 className='text-base font-bold tracking-tight'>
                {model.display_name}
              </h1>
              <Badge variant='secondary' className='text-[10px]'>
                {model.vendor}
              </Badge>
            </div>
            <p className='mowan-workspace-muted mt-0.5 text-xs'>
              {model.summary || model.model_name}
            </p>
          </div>
        </div>

        <div className='flex flex-wrap items-center gap-2'>
          <SmartRoutingPicker model={model} />
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={() => openMediaProcessor()}
            className='h-8 gap-1 rounded-full px-3 text-xs'
          >
            <SlidersHorizontal className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.mediaTools.toolbarBtn')}</span>
          </Button>
          <Button
            type='button'
            size='sm'
            variant='outline'
            onClick={props.onOpenGuide}
            className='h-8 gap-1 rounded-full px-3 text-xs'
          >
            <Lightbulb className='size-3.5 text-amber-500' aria-hidden='true' />
            <span>{t('workspace.guide.title')}</span>
          </Button>
        </div>
      </section>

      {/* Studio Composer Card */}
      <section className='mowan-workspace-card space-y-4 rounded-2xl border p-4 shadow-sm'>
        {/* Sub-Mode Tabs: Music Creation vs Speech Synthesis (TTS) */}
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-1.5'>
            <button
              type='button'
              data-testid='audio-submode-music'
              onClick={() => setSubMode('music')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                subMode === 'music'
                  ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                  : 'border-border text-muted-foreground hover:bg-accent'
              )}
            >
              <Music className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.audioStudio.tabMusic')}</span>
            </button>
            <button
              type='button'
              data-testid='audio-submode-tts'
              onClick={() => setSubMode('tts')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                subMode === 'tts'
                  ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                  : 'border-border text-muted-foreground hover:bg-accent'
              )}
            >
              <AudioLines className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.audioStudio.tabTTS')}</span>
            </button>
          </div>
        </div>

        {subMode === 'music' ? (
          /* ================= MUSIC CREATION (Suno + Hailuo Music 2.5/2.5+) ================= */
          <div className='space-y-4 text-xs'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <div className='flex items-center gap-1.5'>
                {(['song', 'instrumental'] as const).map((m) => (
                  <button
                    key={m}
                    type='button'
                    onClick={() => setMusicMode(m)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs',
                      musicMode === m
                        ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                        : 'border-border text-muted-foreground'
                    )}
                  >
                    {m === 'song'
                      ? t('workspace.audioStudio.modeSong')
                      : t('workspace.audioStudio.modeInstrumental')}
                  </button>
                ))}
              </div>

              {musicMode === 'song' ? (
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  data-testid='audio-open-lyrics-modal-btn'
                  onClick={() => setLyricsModalOpen(true)}
                  className='h-7 gap-1.5 rounded-full border-sky-500/40 bg-sky-500/10 px-3 text-xs text-sky-600 hover:bg-sky-500/20 dark:text-sky-300'
                >
                  <Sparkles className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.audioStudio.aiLyricsBtn')}</span>
                </Button>
              ) : null}
            </div>

            {/* Dual-Column Lyrics + Style Composer */}
            <div className='grid grid-cols-1 gap-3 md:grid-cols-2'>
              <div className='space-y-2'>
                <div className='flex items-center gap-1 font-medium'>
                  <span>{t('workspace.audioStudio.lyricsColumnTitle')}</span>
                  <HelpPopover
                    ariaLabel={t('workspace.audioStudio.help.lyricsTitle')}
                    title={t('workspace.audioStudio.help.lyricsTitle')}
                  >
                    <p>{t('workspace.audioStudio.help.lyricsBody')}</p>
                  </HelpPopover>
                </div>
                <Input
                  value={musicTitle}
                  onChange={(e) => setMusicTitle(e.target.value)}
                  placeholder={t('workspace.audioStudio.songTitlePlaceholder')}
                  className='h-8 text-xs'
                />
                <Textarea
                  data-testid='audio-lyrics-textarea'
                  disabled={musicMode === 'instrumental'}
                  value={lyrics}
                  onChange={(e) => setLyrics(e.target.value)}
                  placeholder={
                    musicMode === 'instrumental'
                      ? t('workspace.audioStudio.instrumentalLyricsDisabled')
                      : t('workspace.audioStudio.lyricsPlaceholder')
                  }
                  className='min-h-[140px] text-xs'
                />
              </div>

              <div className='space-y-2'>
                <div className='flex items-center gap-1 font-medium'>
                  <span>{t('workspace.audioStudio.styleColumnTitle')}</span>
                  <HelpPopover
                    ariaLabel={t('workspace.audioStudio.help.styleTitle')}
                    title={t('workspace.audioStudio.help.styleTitle')}
                  >
                    <p>{t('workspace.audioStudio.help.styleBody')}</p>
                  </HelpPopover>
                </div>
                <Textarea
                  data-testid='audio-style-textarea'
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  placeholder={t('workspace.audioStudio.stylePlaceholder')}
                  className='min-h-[180px] text-xs'
                />
              </div>
            </div>

            {/* Audio Quality & Music Version/Count Capsules */}
            <div className='grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5'>
              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <span className='font-medium'>
                  {t('workspace.audioStudio.versionLabel')}
                </span>
                <select
                  data-testid='audio-music-version-select'
                  value={musicVersion}
                  onChange={(e) => setMusicVersion(e.target.value)}
                  className='border-input bg-background h-7 rounded-md border px-2 text-xs'
                >
                  {availableMusicVersions.map((ver) => (
                    <option key={ver} value={ver}>
                      {ver}
                    </option>
                  ))}
                </select>
              </div>

              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <span className='font-medium'>
                  {t('workspace.audioStudio.countLabel')}
                </span>
                <Input
                  type='number'
                  data-testid='audio-music-count-input'
                  min={1}
                  max={AUDIO_MAX_COUNT}
                  value={musicCount}
                  onChange={(e) => {
                    const n = Number(e.target.value)
                    setMusicCount(
                      Number.isFinite(n)
                        ? Math.max(1, Math.min(AUDIO_MAX_COUNT, Math.trunc(n)))
                        : 1
                    )
                  }}
                  className='h-7 w-16 text-right text-xs'
                />
              </div>

              <div className='border-border/70 bg-muted/20 flex items-center justify-between rounded-xl border px-3 py-2'>
                <span className='font-medium'>
                  {t('workspace.audioStudio.vocalGenderLabel')}
                </span>
                <select
                  data-testid='audio-music-gender-select'
                  value={vocalGender}
                  onChange={(e) =>
                    setVocalGender(normalizeStudioGender(e.target.value))
                  }
                  className='border-input bg-background h-7 rounded-md border px-2 text-xs'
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

              <div className='border-border/70 bg-muted/20 flex items-center justify-between rounded-xl border px-3 py-2'>
                <span className='font-medium'>
                  {t('workspace.audioStudio.sampleRateLabel')}
                </span>
                <select
                  data-testid='audio-music-samplerate-select'
                  value={sampleRate}
                  onChange={(e) => setSampleRate(Number(e.target.value))}
                  className='border-input bg-background h-7 rounded-md border px-2 text-xs'
                >
                  <option value={32000}>32 kHz</option>
                  <option value={44100}>44.1 kHz</option>
                  <option value={48000}>48 kHz</option>
                </select>
              </div>

              <div className='border-border/70 bg-muted/20 flex items-center justify-between rounded-xl border px-3 py-2'>
                <span className='font-medium'>
                  {t('workspace.audioStudio.bitrateLabel')}
                </span>
                <select
                  data-testid='audio-music-bitrate-select'
                  value={bitrate}
                  onChange={(e) => setBitrate(Number(e.target.value))}
                  className='border-input bg-background h-7 rounded-md border px-2 text-xs'
                >
                  {HAILUO_VALID_BITRATES.map((br) => (
                    <option key={br} value={br}>
                      {Math.round(br / 1000)} kbps
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className='border-border/60 flex flex-wrap items-center justify-between gap-2 border-t pt-3'>
              <BillingRuleModal
                triggerLabel={t('workspace.audioStudio.billingRuleBtn')}
                title={t('workspace.audioStudio.billingModalTitle')}
                description={t('workspace.audioStudio.billingModalDesc')}
              />
              <Button
                type='button'
                size='sm'
                data-testid='audio-music-submit-btn'
                disabled={
                  (!lyrics.trim() && !style.trim()) || musicMutation.isPending
                }
                onClick={handleSubmitMusic}
                className='h-9 gap-1.5 rounded-full px-5 text-xs'
              >
                {musicMutation.isPending ? (
                  <Loader2
                    className='size-3.5 animate-spin'
                    aria-hidden='true'
                  />
                ) : (
                  <Music className='size-3.5' aria-hidden='true' />
                )}
                <span>{t('workspace.audioStudio.generateMusicBtn')}</span>
              </Button>
            </div>
          </div>
        ) : (
          /* ================= FINE-GRAINED TTS + 40 VOICES + VOICE CLONE ================= */
          <div className='space-y-4 text-xs'>
            {/* Selected Voice Bar + Clone CTA */}
            <div className='border-border/70 bg-muted/20 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5'>
              <div className='flex items-center gap-2'>
                <Volume2 className='size-4 text-sky-500' aria-hidden='true' />
                <div>
                  <div className='text-muted-foreground text-[11px]'>
                    {t('workspace.audioStudio.activeVoiceLabel')}
                  </div>
                  <div
                    data-testid='audio-active-voice-name'
                    className='text-foreground font-semibold'
                  >
                    {activeVoiceLabel}
                  </div>
                </div>
              </div>
              <div className='flex items-center gap-1.5'>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  data-testid='audio-open-voice-picker-btn'
                  onClick={() => setVoicePickerOpen(true)}
                  className='h-8 gap-1.5 rounded-full text-xs'
                >
                  <Mic className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.audioStudio.chooseVoiceBtn')}</span>
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  data-testid='audio-open-clone-voice-btn'
                  onClick={() => setCloneDialogOpen(true)}
                  className='h-8 gap-1 rounded-full text-xs'
                >
                  <Plus className='size-3.5' aria-hidden='true' />
                  <span>{t('workspace.voiceClone.createNewBtn')}</span>
                </Button>
              </div>
            </div>

            {/* TTS Text Input with 1 CJK ≈ 2 Chars Counter */}
            <div className='space-y-1.5'>
              <div className='flex items-center justify-between'>
                <span className='font-medium'>
                  {t('workspace.audioStudio.ttsTextLabel')}
                </span>
                <span
                  data-testid='tts-billable-char-counter'
                  className='text-muted-foreground text-[11px]'
                >
                  {t('workspace.audioStudio.ttsCharCounter', {
                    chars: formatNumber(billableChars, locale),
                  })}
                </span>
              </div>
              <Textarea
                data-testid='audio-tts-textarea'
                value={ttsText}
                onChange={(e) => setTtsText(e.target.value)}
                placeholder={t('workspace.audioStudio.ttsPlaceholder')}
                className='min-h-[120px] text-sm'
              />
            </div>

            {/* Fine-Grained Speech Capsules */}
            <div className='grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3'>
              {/* Speed 0.5x - 2.0x */}
              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <div className='flex items-center gap-1'>
                  <span className='font-medium'>
                    {t('workspace.audioStudio.speedLabel')}
                  </span>
                  <HelpPopover
                    ariaLabel={t('workspace.audioStudio.help.speedTitle')}
                    title={t('workspace.audioStudio.help.speedTitle')}
                  >
                    <p>{t('workspace.audioStudio.help.speedBody')}</p>
                  </HelpPopover>
                </div>
                <div className='flex items-center gap-2'>
                  <input
                    type='range'
                    min={0.5}
                    max={2.0}
                    step={0.1}
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    className='w-20'
                  />
                  <span className='w-9 text-right font-mono'>
                    {speed.toFixed(1)}x
                  </span>
                </div>
              </div>

              {/* Pitch */}
              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <span className='font-medium'>
                  {t('workspace.audioStudio.pitchLabel')}
                </span>
                <select
                  data-testid='audio-tts-pitch-select'
                  value={pitch}
                  onChange={(e) => setPitch(e.target.value)}
                  className='border-input bg-background h-7 rounded-md border px-2 text-xs'
                >
                  {TTS_PITCH_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {t(`workspace.audioStudio.pitches.${p}`)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Emotion */}
              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <span className='font-medium'>
                  {t('workspace.audioStudio.emotionLabel')}
                </span>
                <select
                  value={emotion}
                  onChange={(e) => setEmotion(e.target.value)}
                  className='border-input bg-background h-7 rounded-md border px-2 text-xs'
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
              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <span className='font-medium'>
                  {t('workspace.audioStudio.soundEffectLabel')}
                </span>
                <select
                  data-testid='audio-tts-sfx-select'
                  value={soundEffect}
                  onChange={(e) => setSoundEffect(e.target.value)}
                  className='border-input bg-background h-7 rounded-md border px-2 text-xs'
                >
                  {TTS_SFX_OPTIONS.map((fx) => (
                    <option key={fx} value={fx}>
                      {t(`workspace.audioStudio.effects.${fx}`)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Quality Tier (Turbo / HD) */}
              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <span className='font-medium'>
                  {t('workspace.audioStudio.qualityTierLabel')}
                </span>
                <select
                  value={qualityTier}
                  onChange={(e) =>
                    setQualityTier(e.target.value === 'turbo' ? 'turbo' : 'hd')
                  }
                  className='border-input bg-background h-7 rounded-md border px-2 text-xs'
                >
                  <option value='hd'>HD</option>
                  <option value='turbo'>Turbo</option>
                </select>
              </div>

              {/* Output Format (MP3 / WAV / OGG) */}
              <div className='border-border/70 bg-muted/20 flex items-center justify-between gap-2 rounded-xl border px-3 py-2'>
                <span className='font-medium'>
                  {t('workspace.imageStudio.formatLabel')}
                </span>
                <select
                  value={outputFormat}
                  onChange={(e) => {
                    const v = e.target.value
                    setOutputFormat(v === 'wav' || v === 'ogg' ? v : 'mp3')
                  }}
                  className='border-input bg-background h-7 rounded-md border px-2 text-xs'
                >
                  <option value='mp3'>MP3</option>
                  <option value='wav'>WAV</option>
                  <option value='ogg'>OGG</option>
                </select>
              </div>
            </div>

            <div className='border-border/60 flex flex-wrap items-center justify-between gap-2 border-t pt-3'>
              <BillingRuleModal
                triggerLabel={t('workspace.audioStudio.billingRuleBtn')}
                title={t('workspace.audioStudio.billingModalTitle')}
                description={t('workspace.audioStudio.billingModalDesc')}
              >
                <div className='text-muted-foreground space-y-2 text-xs leading-relaxed'>
                  <p>{t('workspace.audioStudio.ttsBillingRuleBody')}</p>
                </div>
              </BillingRuleModal>
              <Button
                type='button'
                size='sm'
                data-testid='audio-tts-submit-btn'
                disabled={!ttsText.trim() || ttsMutation.isPending}
                onClick={handleSubmitTTS}
                className='h-9 gap-1.5 rounded-full px-5 text-xs'
              >
                {ttsMutation.isPending ? (
                  <Loader2
                    className='size-3.5 animate-spin'
                    aria-hidden='true'
                  />
                ) : (
                  <AudioLines className='size-3.5' aria-hidden='true' />
                )}
                <span>{t('workspace.audioStudio.synthesizeBtn')}</span>
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Unified Async Task Center */}
      <TaskPanel
        category='audio'
        activeModelName={model.model_name}
        onReEdit={handleReEdit}
        onRegenerate={handleRegenerate}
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
