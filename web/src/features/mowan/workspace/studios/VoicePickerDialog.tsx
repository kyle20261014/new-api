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
import { Check, Mic, Pause, Play, Plus, Search, Trash2 } from 'lucide-react'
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
 * 7-Category 38+ (40) Preset Voice Picker + "My Cloned Voices" Tab (A15):
 * - Scenario category tabs + gender filter + keyword search
 * - Local audio preview playback (`sample_url`)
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
  const [deleteTarget, setDeleteTarget] = useState<ClonedVoiceItem | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const presets =
    props.presetVoices.length > 0 ? props.presetVoices : FALLBACK_PRESET_VOICES

  useEffect(() => {
    if (!props.open && audioRef.current) {
      audioRef.current.pause()
      setPlayingId(null)
    }
  }, [props.open])

  const toggleSamplePreview = (voice: PresetVoiceItem) => {
    if (playingId === voice.id) {
      audioRef.current?.pause()
      setPlayingId(null)
      return
    }
    if (!audioRef.current) {
      const audio = new Audio()
      const handleStop = () => setPlayingId(null)
      audio.addEventListener('ended', handleStop)
      audio.addEventListener('error', handleStop)
      audioRef.current = audio
    }
    audioRef.current.src = voice.sample_url
    setPlayingId(voice.id)
    void audioRef.current.play().catch(() => {
      setPlayingId(null)
    })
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
      <div className='grid max-h-[360px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2'>
        {filteredCloned.map((cv) => {
          const selected = props.selectedClonedVoiceId === cv.id
          const expired = cv.status === 'expired'
          return (
            <div
              key={cv.id}
              data-testid={`cloned-voice-item-${cv.id}`}
              className={cn(
                'flex items-center justify-between gap-2 rounded-xl border p-2.5',
                selected
                  ? 'border-sky-500 bg-sky-500/10'
                  : 'border-border bg-card',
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
                    className='size-3.5 shrink-0 text-sky-500'
                    aria-hidden='true'
                  />
                  <span className='text-foreground truncate font-semibold'>
                    {cv.name}
                  </span>
                  <Badge
                    variant={getClonedBadgeVariant(cv.status)}
                    className='px-1.5 py-0 text-[10px]'
                  >
                    {t(`workspace.voiceClone.status.${cv.status}`)}
                  </Badge>
                </div>
                <div className='text-muted-foreground mt-0.5 text-[11px]'>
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
              className='gap-1.5 text-xs'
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
                    ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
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
                    ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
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
                  {(['all', 'female', 'male'] as const).map((g) => (
                    <button
                      key={g}
                      type='button'
                      onClick={() => setGenderFilter(g)}
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[11px]',
                        genderFilter === g
                          ? 'border-sky-500 bg-sky-500/10 text-sky-600 dark:text-sky-300'
                          : 'border-border text-muted-foreground'
                      )}
                    >
                      {t(`workspace.audioStudio.gender.${g}`)}
                    </button>
                  ))}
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
              <div className='flex flex-wrap items-center gap-1.5'>
                {VOICE_SCENARIO_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type='button'
                    data-testid={`voice-cat-${cat.id}`}
                    onClick={() => setCategoryFilter(cat.value)}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[11px] transition-colors',
                      categoryFilter === cat.value
                        ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                        : 'border-border text-muted-foreground hover:bg-accent'
                    )}
                  >
                    {t(cat.labelKey)}
                  </button>
                ))}
              </div>

              {filteredPresets.length === 0 ? (
                <EmptyState
                  title={t('workspace.audioStudio.noVoicesTitle')}
                  description={t('workspace.audioStudio.noVoicesDesc')}
                />
              ) : (
                <div className='grid max-h-[360px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2'>
                  {filteredPresets.map((voice) => {
                    const selected =
                      !props.selectedClonedVoiceId &&
                      props.selectedVoiceId === voice.id
                    const isPlaying = playingId === voice.id
                    return (
                      <div
                        key={voice.id}
                        data-testid={`voice-item-${voice.id}`}
                        className={cn(
                          'flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors',
                          selected
                            ? 'border-sky-500 bg-sky-500/10'
                            : 'border-border bg-card hover:bg-accent/40'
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
                            <span className='text-foreground truncate font-semibold'>
                              {voice.name}
                            </span>
                            {selected ? (
                              <Check
                                className='size-3.5 shrink-0 text-sky-500'
                                aria-hidden='true'
                              />
                            ) : null}
                          </div>
                          <div className='text-muted-foreground mt-0.5 truncate text-[11px]'>
                            {voice.category} · {voice.style} · {voice.languages}
                          </div>
                        </button>

                        <Button
                          type='button'
                          size='icon'
                          variant='outline'
                          aria-label={t(
                            'workspace.audioStudio.previewVoiceAria',
                            {
                              name: voice.name,
                            }
                          )}
                          onClick={() => toggleSamplePreview(voice)}
                          className='size-8 shrink-0 rounded-full'
                        >
                          {isPlaying ? (
                            <Pause className='size-3.5' aria-hidden='true' />
                          ) : (
                            <Play className='size-3.5' aria-hidden='true' />
                          )}
                        </Button>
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
