import { Check, Play, Plus, Search } from 'lucide-react'
import { useRef, useState } from 'react'

import { VOICES, type VoiceProfile } from '../data/voices'
import { voiceCategoryLabel } from '../lib/param-display'
import { useDemoStore } from '../store'
import { useT } from './common'
import { Dialog } from './dialog'

function expiryLabel(
  voice: VoiceProfile,
  t: ReturnType<typeof useT>['t']
): string {
  if (!voice.expiresAt) return t('audio.clonePermanent')
  if (voice.expiresAt < Date.now()) return t('audio.cloneExpired')
  return `${t('audio.cloneValidity')} · ${new Date(voice.expiresAt).toLocaleDateString()}`
}

export function VoicePicker({
  open,
  onOpenChange,
  value,
  onChange,
  onCreate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string
  onChange: (voice: VoiceProfile) => void
  onCreate: () => void
}) {
  const { t, language } = useT()
  const customVoices = useDemoStore((state) => state.customVoices)
  const [category, setCategory] = useState('全部')
  const [query, setQuery] = useState('')
  const [gender, setGender] = useState<'all' | 'female' | 'male'>('all')
  const audioRef = useRef<HTMLAudioElement>(null)
  const voices = [...customVoices, ...VOICES]
  const categories = ['全部', ...new Set(voices.map((voice) => voice.category))]
  const filtered = voices.filter((voice) => {
    if (category !== '全部' && voice.category !== category) return false
    if (gender !== 'all' && voice.gender !== gender) return false
    if (query.trim() && !voice.name.includes(query.trim())) return false
    return true
  })

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('audio.voiceLibrary')}
      description={t('audio.voiceHint')}
      contentClassName='sm:max-w-3xl'
      footer={
        <div className='stack-row'>
          <span className='settings-footer-note'>
            {t('audio.voiceSummary', {
              count: filtered.length,
              categories: new Set(voices.map((voice) => voice.category)).size,
            })}
          </span>
          <button
            type='button'
            className='secondary-button'
            style={{ marginLeft: 'auto' }}
            onClick={onCreate}
          >
            <Plus size={12} /> {t('audio.cloneTitle')}
          </button>
          <button
            type='button'
            className='primary-button'
            onClick={() => onOpenChange(false)}
          >
            {t('common.close')}
          </button>
        </div>
      }
    >
      <div className='skill-toolbar'>
        <label className='model-search' style={{ maxWidth: 220 }}>
          <Search size={13} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('common.search')}
            aria-label={t('common.search')}
          />
        </label>
        <select
          className='filter-select'
          style={{ width: 100 }}
          value={gender}
          onChange={(event) =>
            setGender(event.target.value as 'all' | 'female' | 'male')
          }
          aria-label={t('audio.gender')}
        >
          <option value='all'>{t('common.all')}</option>
          <option value='female'>{t('audio.female')}</option>
          <option value='male'>{t('audio.male')}</option>
        </select>
      </div>
      <div className='skill-categories'>
        {categories.map((item) => (
          <button
            key={item}
            type='button'
            className='chip'
            aria-pressed={category === item}
            onClick={() => setCategory(item)}
          >
            {item === '全部'
              ? t('common.all')
              : voiceCategoryLabel(item, language)}
          </button>
        ))}
      </div>
      <audio ref={audioRef} hidden />
      <div className='voice-grid'>
        {filtered.map((voice) => (
          <div
            className='voice-card'
            key={voice.id}
            data-active={value === voice.name}
          >
            <button
              type='button'
              className='voice-play'
              aria-label={t('common.preview')}
              onClick={() => {
                if (!audioRef.current) return
                audioRef.current.src = voice.url
                audioRef.current.currentTime = 0
                void audioRef.current.play()
              }}
            >
              <Play size={11} />
            </button>
            <div className='grow'>
              <div className='voice-name'>{voice.name}</div>
              <div className='voice-meta'>
                {voiceCategoryLabel(voice.category, language)} · {voice.style} ·{' '}
                {voice.languages}
              </div>
              {voice.custom ? (
                <div
                  className='voice-meta'
                  data-expired={Boolean(
                    voice.expiresAt && voice.expiresAt < Date.now()
                  )}
                >
                  {expiryLabel(voice, t)}
                </div>
              ) : null}
            </div>
            <button
              type='button'
              className='check-circle'
              aria-checked={value === voice.name}
              disabled={Boolean(
                voice.expiresAt && voice.expiresAt < Date.now()
              )}
              onClick={() => {
                if (voice.expiresAt && voice.expiresAt < Date.now()) return
                onChange(voice)
                onOpenChange(false)
              }}
              aria-label={t('common.select')}
            >
              <Check size={10} />
            </button>
          </div>
        ))}
      </div>
    </Dialog>
  )
}
