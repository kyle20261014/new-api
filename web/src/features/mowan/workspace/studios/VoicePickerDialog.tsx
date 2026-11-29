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
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { EmptyState } from '@/components/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { PrototypeDialog as Dialog } from '../components/shared'
import { deleteClonedVoice } from './api'
import type { ClonedVoiceItem, PresetVoiceItem } from './types'
import {
  FALLBACK_PRESET_VOICES,
  VOICE_SCENARIO_CATEGORIES,
} from './voice-presets'

export interface VoicePickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  presetVoices: PresetVoiceItem[]
  clonedVoices: ClonedVoiceItem[]
  selectedVoiceId: string
  selectedClonedVoiceId: string
  onSelectPreset: (voice: PresetVoiceItem) => void
  onSelectCloned: (voice: ClonedVoiceItem) => void
  onOpenCloneDialog: () => void
}

function getClonedBadgeVariant(
  status: ClonedVoiceItem['status']
): 'default' | 'destructive' | 'secondary' {
  if (status === 'active_permanent') return 'default'
  if (status === 'expired') return 'destructive'
  return 'secondary'
}

/**
 * 7-Category 38+ (40) Preset Voice Picker + "My Cloned Voices" Tab (W-42 / A15):
 * - Prototype `.voice-grid`/`.voice-card` styling with soft gender gradient tinting
 * - Scenario category tabs with per-category item counts + gender filter + search
 * - Real human voice preview via `voice.sample_url` with waveform animation & error Toast (never swallows errors)
 * - 7-day expiry / permanent activation status indicator for cloned voices
 */
export function VoicePickerDialog(props: VoicePickerDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const [activeTab, setActiveTab] = useState<'presets' | 'cloned'>('presets')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [genderFilter, setGenderFilter] = useState<'all' | 'female' | 'male'>(
    'all'
  )
  const [keyword, setKeyword] = useState('')
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ClonedVoiceItem | null>(null)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const blobCacheRef = useRef<Map<string, string>>(new Map())
  const previewSeqRef = useRef(0)

  const presets =
    props.presetVoices.length > 0 ? props.presetVoices : FALLBACK_PRESET_VOICES

  useEffect(() => {
    if (!props.open && audioRef.current) {
      previewSeqRef.current += 1
      audioRef.current.pause()
      setPlayingId(null)
      setLoadingPreviewId(null)
    }
  }, [props.open])

  useEffect(() => {
    const cache = blobCacheRef.current
    return () => {
      if (audioRef.current) {
        audioRef.current.pause()
      }
      for (const url of cache.values()) {
        URL.revokeObjectURL(url)
      }
      cache.clear()
    }
  }, [])

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>()
    counts.set('all', presets.length)
    for (const v of presets) {
      counts.set(v.category, (counts.get(v.category) ?? 0) + 1)
    }
    return counts
  }, [presets])

  const toggleSamplePreview = async (voice: PresetVoiceItem) => {
    if (playingId === voice.id) {
      previewSeqRef.current += 1
      audioRef.current?.pause()
      setPlayingId(null)
      setLoadingPreviewId(null)
      return
    }
    if (!voice.sample_url) {
      toast.error(
        t('workspace.audioStudio.voicePreviewUnavailable', {
          defaultValue: 'Voice preview is currently unavailable',
        })
      )
      return
    }

    const reqSeq = ++previewSeqRef.current
    audioRef.current?.pause()
    setPlayingId(null)
    setLoadingPreviewId(voice.id)

    try {
      let playbackUrl = blobCacheRef.current.get(voice.id) ?? ''
      if (!playbackUrl) {
        const isRelativeApi = voice.sample_url.startsWith('/')
        if (isRelativeApi && typeof fetch === 'function') {
          const res = await fetch(voice.sample_url, {
            credentials: 'include',
          })
          if (previewSeqRef.current !== reqSeq) return
          if (!res.ok) {
            let serverMsg = ''
            try {
              const json = (await res.json()) as { message?: string }
              serverMsg = json?.message ?? ''
            } catch {
              // ignore non-JSON error body
            }
            toast.error(
              serverMsg ||
                t('workspace.audioStudio.voicePreviewFailed', {
                  defaultValue: 'Failed to play voice preview',
                })
            )
            setLoadingPreviewId(null)
            return
          }
          const blob = await res.blob()
          if (previewSeqRef.current !== reqSeq) return
          if (blob.size === 0) {
            toast.error(
              t('workspace.audioStudio.voicePreviewUnavailable', {
                defaultValue: 'Voice preview is currently unavailable',
              })
            )
            setLoadingPreviewId(null)
            return
          }
          playbackUrl = URL.createObjectURL(blob)
          blobCacheRef.current.set(voice.id, playbackUrl)
        } else {
          playbackUrl = voice.sample_url
        }
      }

      if (!audioRef.current) {
        const audio = new Audio()
        audio.addEventListener('ended', () => {
          setPlayingId(null)
        })
        audio.addEventListener('error', () => {
          setPlayingId(null)
          setLoadingPreviewId(null)
          toast.error(
            t('workspace.audioStudio.voicePreviewFailed', {
              defaultValue: 'Failed to play voice preview',
            })
          )
        })
        audioRef.current = audio
      }

      audioRef.current.src = playbackUrl
      audioRef.current.currentTime = 0
      await audioRef.current.play()
      if (previewSeqRef.current !== reqSeq) {
        audioRef.current.pause()
        return
      }
      setLoadingPreviewId(null)
      setPlayingId(voice.id)
    } catch {
      if (previewSeqRef.current === reqSeq) {
        setPlayingId(null)
        setLoadingPreviewId(null)
        toast.error(
          t('workspace.audioStudio.voicePreviewFailed', {
            defaultValue: 'Failed to play voice preview',
          })
        )
      }
    }
  }

  const filteredPresets = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    return presets.filter((v) => {
      if (categoryFilter !== 'all' && v.category !== categoryFilter) {
        return false
      }
      if (genderFilter !== 'all' && v.gender !== genderFilter) {
        return false
      }
      if (q) {
        const hay =
          `${v.name} ${v.category} ${v.style} ${v.languages}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [presets, categoryFilter, genderFilter, keyword])

  const filteredCloned = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    return props.clonedVoices.filter((v) =>
      q ? v.name.toLowerCase().includes(q) : true
    )
  }, [props.clonedVoices, keyword])

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteClonedVoice(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'voices'],
      })
      toast.success(t('workspace.voiceClone.deletedToast'))
      setDeleteTarget(null)
    },
    onError: (err) => handleServerError(err),
  })

  const renderClonedVoiceNotice = (cv: ClonedVoiceItem) => {
    if (cv.status === 'active_permanent') {
      return t('workspace.voiceClone.permanentNoticeShort')
    }
    if (cv.status === 'expired') {
      return t('workspace.voiceClone.expiredNoticeShort')
    }
    let formattedDate = '--'
    if (cv.expires_at) {
      const dateObj =
        typeof cv.expires_at === 'number'
          ? new Date(cv.expires_at * 1000)
          : new Date(cv.expires_at)
      formattedDate = new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
      }).format(dateObj)
    }
    return t('workspace.voiceClone.pendingExpiryNotice', {
      date: formattedDate,
    })
  }

  const renderClonedTabBody = () => {
    if (filteredCloned.length === 0) {
      return (
        <EmptyState
          title={t('workspace.voiceClone.emptyClonedTitle')}
          description={t('workspace.voiceClone.emptyClonedDesc')}
        />
      )
    }
    return (
      <div className='voice-grid grid max-h-[360px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2'>
        {filteredCloned.map((cv) => {
          const selected = props.selectedClonedVoiceId === cv.id
          const expired = cv.status === 'expired'
          return (
            <div
              key={cv.id}
              data-testid={`cloned-voice-item-${cv.id}`}
              data-active={selected}
              className={cn(
                'voice-card flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors',
                selected
                  ? 'border-violet-500 bg-violet-500/12'
                  : 'border-border bg-gradient-to-br from-violet-500/[0.06] via-transparent to-transparent',
                expired && 'opacity-60'
              )}
            >
              <button
                type='button'
                disabled={expired}
                onClick={() => {
                  props.onSelectCloned(cv)
                  props.onOpenChange(false)
                }}
                className='min-w-0 flex-1 text-left disabled:cursor-not-allowed'
              >
                <div className='flex items-center gap-1.5'>
                  <Mic
                    className='size-3.5 shrink-0 text-violet-500'
                    aria-hidden='true'
                  />
                  <span className='voice-name text-foreground truncate font-semibold'>
                    {cv.name}
                  </span>
                  <Badge
                    variant={getClonedBadgeVariant(cv.status)}
                    className='px-1.5 py-0 text-[10px]'
                  >
                    {t(`workspace.voiceClone.status.${cv.status}`)}
                  </Badge>
                </div>
                <div className='voice-meta text-muted-foreground mt-0.5 text-[11px]'>
                  {renderClonedVoiceNotice(cv)}
                </div>
              </button>

              <Button
                type='button'
                size='icon'
                variant='ghost'
                aria-label={t('workspace.voiceClone.deleteAria', {
                  name: cv.name,
                })}
                onClick={() => setDeleteTarget(cv)}
                className='text-muted-foreground hover:text-destructive size-8 shrink-0'
              >
                <Trash2 className='size-3.5' aria-hidden='true' />
              </Button>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <>
      <Dialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title={t('workspace.audioStudio.voicePickerTitle')}
        description={t('workspace.audioStudio.voicePickerDesc', {
          count: formatNumber(presets.length, locale),
        })}
        contentClassName='sm:max-w-3xl'
        footer={
          <div className='flex w-full items-center justify-between gap-2'>
            <Button
              type='button'
              variant='outline'
              size='sm'
              data-testid='voice-picker-open-clone-btn'
              onClick={() => {
                props.onOpenChange(false)
                props.onOpenCloneDialog()
              }}
              className='gap-1.5 border-violet-500/40 text-xs text-violet-600 hover:bg-violet-500/10 dark:text-violet-300'
            >
              <Plus className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.voiceClone.createNewBtn')}</span>
            </Button>
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => props.onOpenChange(false)}
            >
              {t('workspace.audioStudio.closeBtn')}
            </Button>
          </div>
        }
      >
        <div className='space-y-3 text-xs'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='flex items-center gap-1.5'>
              <button
                type='button'
                data-testid='voice-tab-presets'
                onClick={() => setActiveTab('presets')}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  activeTab === 'presets'
                    ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                    : 'border-border text-muted-foreground hover:bg-accent'
                )}
              >
                {t('workspace.audioStudio.presetVoicesTab', {
                  count: formatNumber(presets.length, locale),
                })}
              </button>
              <button
                type='button'
                data-testid='voice-tab-cloned'
                onClick={() => setActiveTab('cloned')}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  activeTab === 'cloned'
                    ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                    : 'border-border text-muted-foreground hover:bg-accent'
                )}
              >
                {t('workspace.audioStudio.clonedVoicesTab', {
                  count: formatNumber(props.clonedVoices.length, locale),
                })}
              </button>
            </div>

            <div className='flex items-center gap-2'>
              {activeTab === 'presets' ? (
                <div className='flex items-center gap-1'>
                  {(['all', 'female', 'male'] as const).map((g) => {
                    let chipTone = 'border-border text-muted-foreground'
                    if (genderFilter === g) {
                      if (g === 'female') {
                        chipTone =
                          'border-rose-400/70 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                      } else if (g === 'male') {
                        chipTone =
                          'border-indigo-400/70 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                      } else {
                        chipTone =
                          'border-violet-500 bg-violet-500/12 text-violet-700 dark:text-violet-300'
                      }
                    }
                    return (
                      <button
                        key={g}
                        type='button'
                        onClick={() => setGenderFilter(g)}
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-[11px] transition-colors',
                          chipTone
                        )}
                      >
                        {t(`workspace.audioStudio.gender.${g}`)}
                      </button>
                    )
                  })}
                </div>
              ) : null}

              <div className='relative w-44'>
                <Search
                  className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
                  aria-hidden='true'
                />
                <Input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder={t(
                    'workspace.audioStudio.voiceSearchPlaceholder'
                  )}
                  className='h-8 pl-8 text-xs'
                />
              </div>
            </div>
          </div>

          {activeTab === 'presets' ? (
            <>
              {/* Category tabs with per-category counts (W-42) */}
              <div className='flex flex-wrap items-center gap-1.5'>
                {VOICE_SCENARIO_CATEGORIES.map((cat) => {
                  const catCount = categoryCounts.get(cat.value) ?? 0
                  return (
                    <button
                      key={cat.id}
                      type='button'
                      data-testid={`voice-cat-${cat.id}`}
                      onClick={() => setCategoryFilter(cat.value)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors',
                        categoryFilter === cat.value
                          ? 'border-violet-500 bg-violet-500/15 font-medium text-violet-700 dark:text-violet-300'
                          : 'border-border text-muted-foreground hover:bg-accent'
                      )}
                    >
                      <span>{t(cat.labelKey)}</span>
                      <span className='opacity-70'>
                        ({formatNumber(catCount, locale)})
                      </span>
                    </button>
                  )
                })}
              </div>

              {filteredPresets.length === 0 ? (
                <EmptyState
                  title={t('workspace.audioStudio.noVoicesTitle')}
                  description={t('workspace.audioStudio.noVoicesDesc')}
                />
              ) : (
                <div className='voice-grid grid max-h-[360px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2'>
                  {filteredPresets.map((voice) => {
                    const selected =
                      !props.selectedClonedVoiceId &&
                      props.selectedVoiceId === voice.id
                    const isPlaying = playingId === voice.id
                    const isLoadingPreview = loadingPreviewId === voice.id
                    const isFemale = voice.gender === 'female'
                    const idleCardTone = isFemale
                      ? 'border-border bg-gradient-to-br from-rose-500/[0.07] via-pink-500/[0.03] to-transparent hover:border-rose-400/50'
                      : 'border-border bg-gradient-to-br from-indigo-500/[0.07] via-sky-500/[0.03] to-transparent hover:border-indigo-400/50'

                    let previewIcon = (
                      <Play className='size-3.5' aria-hidden='true' />
                    )
                    if (isLoadingPreview) {
                      previewIcon = (
                        <Loader2
                          className='size-3.5 animate-spin'
                          aria-hidden='true'
                        />
                      )
                    } else if (isPlaying) {
                      previewIcon = (
                        <Pause className='size-3.5' aria-hidden='true' />
                      )
                    }

                    return (
                      <div
                        key={voice.id}
                        data-testid={`voice-item-${voice.id}`}
                        data-active={selected}
                        data-gender={voice.gender}
                        className={cn(
                          'voice-card flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors',
                          selected
                            ? 'border-violet-500 bg-violet-500/12 ring-1 ring-violet-500/30'
                            : idleCardTone
                        )}
                      >
                        <button
                          type='button'
                          onClick={() => {
                            props.onSelectPreset(voice)
                            props.onOpenChange(false)
                          }}
                          className='min-w-0 flex-1 text-left'
                        >
                          <div className='flex items-center gap-1.5'>
                            <span className='voice-name text-foreground truncate font-semibold'>
                              {voice.name}
                            </span>
                            <span
                              className={cn(
                                'rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                                isFemale
                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                  : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                              )}
                            >
                              {t(`workspace.audioStudio.gender.${voice.gender}`)}
                            </span>
                            {selected ? (
                              <Check
                                className='size-3.5 shrink-0 text-violet-500'
                                aria-hidden='true'
                              />
                            ) : null}
                          </div>
                          <div className='voice-meta text-muted-foreground mt-0.5 truncate text-[11px]'>
                            {voice.category} · {voice.style} · {voice.languages}
                          </div>
                        </button>

                        <div className='flex shrink-0 items-center gap-1.5'>
                          {isPlaying ? (
                            <span
                              data-testid={`voice-wave-${voice.id}`}
                              aria-hidden='true'
                              className='inline-flex h-4 items-end gap-[2px]'
                            >
                              <span className='h-2 w-[2.5px] rounded-full bg-violet-500 motion-safe:animate-pulse' />
                              <span className='h-3.5 w-[2.5px] rounded-full bg-violet-500 [animation-delay:150ms] motion-safe:animate-pulse' />
                              <span className='h-2.5 w-[2.5px] rounded-full bg-violet-500 [animation-delay:300ms] motion-safe:animate-pulse' />
                            </span>
                          ) : null}
                          <Button
                            type='button'
                            size='icon'
                            variant={isPlaying ? 'default' : 'outline'}
                            data-testid={`voice-preview-btn-${voice.id}`}
                            disabled={isLoadingPreview}
                            aria-label={t(
                              'workspace.audioStudio.previewVoiceAria',
                              {
                                name: voice.name,
                              }
                            )}
                            onClick={() => void toggleSamplePreview(voice)}
                            className={cn(
                              'voice-play size-8 shrink-0 rounded-full',
                              isPlaying &&
                                'bg-violet-600 text-white hover:bg-violet-700'
                            )}
                          >
                            {previewIcon}
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          ) : (
            renderClonedTabBody()
          )}
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        destructive
        isLoading={deleteMutation.isPending}
        title={t('workspace.voiceClone.deleteConfirmTitle')}
        desc={t('workspace.voiceClone.deleteConfirmDesc', {
          name: deleteTarget?.name ?? '',
        })}
        handleConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id)
          }
        }}
      />
    </>
  )
}
