import { Mic, Upload } from 'lucide-react'
import { useRef, useState } from 'react'

import type { VoiceProfile } from '../data/voices'
import { useDemoStore } from '../store'
import { useT } from './common'
import { Dialog } from './dialog'

interface AudioCheck {
  name: string
  url: string
  duration: number
  size: number
  error?: string
}

export function CloneVoiceDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (voice: VoiceProfile) => void
}) {
  const { t } = useT()
  const addVoice = useDemoStore((state) => state.addVoice)
  const [name, setName] = useState('')
  const [source, setSource] = useState<AudioCheck | null>(null)
  const [reference, setReference] = useState<AudioCheck | null>(null)
  const [creating, setCreating] = useState(false)
  const [pending, setPending] = useState<'source' | 'reference' | null>(null)
  const inspectEpoch = useRef(0)

  const inspect = (file: File, kind: 'source' | 'reference') => {
    const epoch = inspectEpoch.current + 1
    inspectEpoch.current = epoch
    const previous = kind === 'source' ? source : reference
    if (previous?.url.startsWith('blob:')) URL.revokeObjectURL(previous.url)
    if (kind === 'source') setSource(null)
    else setReference(null)
    let basicError: string | undefined
    if (!/\.(mp3|m4a|wav)$/i.test(file.name)) {
      basicError = t('audio.cloneFormatError')
    } else if (file.size > 20 * 1024 * 1024) {
      basicError = t('audio.cloneSizeError')
    }
    if (basicError) {
      const check = {
        name: file.name,
        url: '',
        duration: 0,
        size: file.size,
        error: basicError,
      }
      if (kind === 'source') setSource(check)
      else setReference(check)
      setPending(null)
      return
    }
    setPending(kind)
    const url = URL.createObjectURL(file)
    const audio = new Audio()
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => {
      if (epoch !== inspectEpoch.current) {
        URL.revokeObjectURL(url)
        return
      }
      const duration = audio.duration
      let error: string | undefined
      if (kind === 'source' && (duration < 10 || duration > 300)) {
        error = t('audio.cloneDurationError')
      } else if (kind === 'reference' && duration > 8) {
        error = t('audio.cloneReferenceError')
      }
      const check = { name: file.name, url, duration, size: file.size, error }
      if (kind === 'source') setSource(check)
      else setReference(check)
      setPending(null)
    }
    audio.onerror = () => {
      if (epoch !== inspectEpoch.current) {
        URL.revokeObjectURL(url)
        return
      }
      const check = {
        name: file.name,
        url,
        duration: 0,
        size: file.size,
        error: t('audio.cloneReadError'),
      }
      if (kind === 'source') setSource(check)
      else setReference(check)
      setPending(null)
    }
    audio.src = url
  }

  const create = () => {
    if (
      !name.trim() ||
      !source ||
      source.error ||
      reference?.error ||
      pending
    ) {
      return
    }
    setCreating(true)
    const voice: VoiceProfile = {
      id: `voice-${Date.now()}`,
      name: name.trim(),
      category: '我的音色',
      gender: 'female',
      languages: '中文',
      style: '复刻',
      url: '/llm-demo/fixtures/voice.mp3',
      custom: true,
      createdAt: Date.now(),
      expiresAt: Date.now() + 7 * 86_400_000,
      sourceUrl: source.url,
    }
    addVoice(voice)
    setCreating(false)
    setName('')
    setSource(null)
    setReference(null)
    onCreated(voice)
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('audio.cloneTitle')}
      description={t('audio.cloneRules')}
      contentClassName='sm:max-w-lg'
      footer={
        <div className='stack-row'>
          <span className='settings-footer-note'>{t('audio.cloneFee')}</span>
          <button
            type='button'
            className='secondary-button'
            style={{ marginLeft: 'auto' }}
            onClick={() => onOpenChange(false)}
          >
            {t('common.cancel')}
          </button>
          <button
            type='button'
            className='primary-button'
            onClick={create}
            disabled={
              !name.trim() ||
              !source ||
              Boolean(source.error) ||
              Boolean(reference?.error) ||
              creating ||
              Boolean(pending)
            }
          >
            <Mic size={12} />{' '}
            {creating || pending ? t('common.loading') : t('audio.cloneCreate')}
          </button>
        </div>
      }
    >
      <input
        className='form-input'
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder={t('audio.voiceName')}
        aria-label={t('audio.voiceName')}
      />
      <div className='clone-drop'>
        <label className='secondary-button' style={{ cursor: 'pointer' }}>
          <Upload size={12} /> {t('audio.sourceAudio')}
          <input
            type='file'
            accept='.mp3,.m4a,.wav,audio/*'
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) inspect(file, 'source')
            }}
          />
        </label>
        <span className='settings-footer-note'>
          {t('audio.cloneSourceHint')}
        </span>
        {pending === 'source' ? (
          <div className='settings-footer-note' role='status'>
            {t('common.loading')}
          </div>
        ) : null}
        {source ? (
          <div className={source.error ? 'error-card' : 'settings-footer-note'}>
            {source.name} · {source.duration.toFixed(1)}s {source.error ?? ''}
          </div>
        ) : null}
      </div>
      <div className='clone-drop'>
        <label className='secondary-button' style={{ cursor: 'pointer' }}>
          <Upload size={12} /> {t('audio.referenceAudio')}
          <input
            type='file'
            accept='.mp3,.m4a,.wav,audio/*'
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) inspect(file, 'reference')
            }}
          />
        </label>
        <span className='settings-footer-note'>
          {t('audio.cloneReferenceHint')}
        </span>
        {pending === 'reference' ? (
          <div className='settings-footer-note' role='status'>
            {t('common.loading')}
          </div>
        ) : null}
        {reference ? (
          <div
            className={reference.error ? 'error-card' : 'settings-footer-note'}
          >
            {reference.name} · {reference.duration.toFixed(1)}s{' '}
            {reference.error ?? ''}
          </div>
        ) : null}
      </div>
      <div className='guide-card' style={{ marginTop: 0 }}>
        <strong>{t('audio.cloneValidity')}</strong>
        <br />
        {t('audio.cloneRules')}
      </div>
    </Dialog>
  )
}
