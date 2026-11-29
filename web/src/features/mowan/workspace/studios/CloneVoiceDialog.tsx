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
import { AlertTriangle, FileAudio, Loader2, Upload, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { PrototypeDialog as Dialog } from '../components/shared'
import { createClonedVoice } from './api'
import { probeMediaDuration } from './media-probe'
import type { ClonedVoiceItem, VoiceCloneFeeConfig } from './types'

const MAX_CLONE_FILE_BYTES = 20 * 1024 * 1024
const SOURCE_MIN_DURATION_SEC = 10
const SOURCE_MAX_DURATION_SEC = 300
const PROMPT_MAX_DURATION_SEC = 8
const ACCEPTED_AUDIO_EXTS = ['.mp3', '.m4a', '.wav']

export interface CloneVoiceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  fees: VoiceCloneFeeConfig
  onCreated: (voice: ClonedVoiceItem) => void
}

function isAcceptedCloneFile(file: File): boolean {
  const lower = file.name.toLowerCase()
  return ACCEPTED_AUDIO_EXTS.some((ext) => lower.endsWith(ext))
}

/**
 * Dual-Slot Custom Voice Cloning Modal (W-42 / A15):
 * - Purple theme palette + `⚡` billing unit (replaces hardcoded `$` & generic cyan)
 * - Voice Name (<= 50 chars)
 * - Required Source Audio (10s–300s pre-checked via `new Audio()`, <= 20MB, MP3/M4A/WAV)
 * - Optional Prompt Audio (<= 8s pre-checked via `new Audio()`, <= 20MB, MP3/M4A/WAV)
 * - Prominent Mandatory Risk Warning Banner regarding prompt-audio repeat-playback
 */
export function CloneVoiceDialog(props: CloneVoiceDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const sourceRef = useRef<HTMLInputElement>(null)
  const promptRef = useRef<HTMLInputElement>(null)
  const sourceProbeSeqRef = useRef(0)
  const promptProbeSeqRef = useRef(0)

  const [name, setName] = useState('')
  const [sourceFile, setSourceFile] = useState<File | null>(null)
  const [sourceDurationSec, setSourceDurationSec] = useState<number | null>(
    null
  )
  const [sourceDurationError, setSourceDurationError] = useState<string | null>(
    null
  )

  const [promptFile, setPromptFile] = useState<File | null>(null)
  const [promptDurationSec, setPromptDurationSec] = useState<number | null>(
    null
  )
  const [promptDurationError, setPromptDurationError] = useState<string | null>(
    null
  )
  const [promptWarningAcked, setPromptWarningAcked] = useState(false)

  const validateFileBasics = (file: File): boolean => {
    if (!isAcceptedCloneFile(file)) {
      toast.error(t('workspace.voiceClone.invalidFormatError'))
      return false
    }
    if (file.size > MAX_CLONE_FILE_BYTES) {
      toast.error(t('workspace.voiceClone.fileTooLargeError'))
      return false
    }
    return true
  }

  const handleSelectSourceFile = (file: File) => {
    if (!validateFileBasics(file)) return
    const seq = ++sourceProbeSeqRef.current
    setSourceFile(file)
    setSourceDurationSec(null)
    setSourceDurationError(null)

    void probeMediaDuration(file, 'audio').then((dur) => {
      if (sourceProbeSeqRef.current !== seq || dur === null) return
      setSourceDurationSec(dur)
      if (dur < SOURCE_MIN_DURATION_SEC || dur > SOURCE_MAX_DURATION_SEC) {
        const msg = t('workspace.voiceClone.sourceDurationError', {
          duration: formatNumber(dur, locale),
          min: formatNumber(SOURCE_MIN_DURATION_SEC, locale),
          max: formatNumber(SOURCE_MAX_DURATION_SEC, locale),
          defaultValue:
            'Source audio duration ({{duration}}s) must be between {{min}}s and {{max}}s',
        })
        setSourceDurationError(msg)
        toast.error(msg)
      }
    })
  }

  const handleSelectPromptFile = (file: File) => {
    if (!validateFileBasics(file)) return
    const seq = ++promptProbeSeqRef.current
    setPromptFile(file)
    setPromptWarningAcked(false)
    setPromptDurationSec(null)
    setPromptDurationError(null)

    void probeMediaDuration(file, 'audio').then((dur) => {
      if (promptProbeSeqRef.current !== seq || dur === null) return
      setPromptDurationSec(dur)
      if (dur > PROMPT_MAX_DURATION_SEC) {
        const msg = t('workspace.voiceClone.promptDurationError', {
          duration: formatNumber(dur, locale),
          max: formatNumber(PROMPT_MAX_DURATION_SEC, locale),
          defaultValue:
            'Reference prompt audio ({{duration}}s) must be {{max}}s or shorter',
        })
        setPromptDurationError(msg)
        toast.error(msg)
      }
    })
  }

  const mutation = useMutation({
    mutationFn: () => {
      if (!sourceFile) {
        return Promise.reject(
          new Error(t('workspace.voiceClone.sourceRequiredError'))
        )
      }
      if (sourceDurationError) {
        return Promise.reject(new Error(sourceDurationError))
      }
      if (promptDurationError) {
        return Promise.reject(new Error(promptDurationError))
      }
      return createClonedVoice({
        name: name.trim(),
        sourceFile,
        promptFile,
        promptWarningAcked,
      })
    },
    onSuccess: (created) => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'studios', 'voices'],
      })
      toast.success(t('workspace.voiceClone.createdSuccessToast'))
      setName('')
      setSourceFile(null)
      setSourceDurationSec(null)
      setSourceDurationError(null)
      setPromptFile(null)
      setPromptDurationSec(null)
      setPromptDurationError(null)
      setPromptWarningAcked(false)
      props.onCreated(created)
      props.onOpenChange(false)
    },
    onError: (err) => handleServerError(err),
  })

  const canSubmit =
    name.trim().length > 0 &&
    name.trim().length <= 50 &&
    Boolean(sourceFile) &&
    !sourceDurationError &&
    !promptDurationError &&
    (!promptFile || promptWarningAcked) &&
    !mutation.isPending

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.voiceClone.dialogTitle')}
      description={t('workspace.voiceClone.dialogDesc')}
      contentClassName='sm:max-w-xl'
      footer={
        <>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => props.onOpenChange(false)}
          >
            {t('workspace.common.cancel')}
          </Button>
          <Button
            type='button'
            size='sm'
            data-testid='clone-voice-submit-btn'
            disabled={!canSubmit}
            onClick={() => mutation.mutate()}
            className='gap-1.5 bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50'
          >
            {mutation.isPending ? (
              <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
            ) : null}
            <span>{t('workspace.voiceClone.submitBtn')}</span>
          </Button>
        </>
      }
    >
      <div className='space-y-3.5 text-xs'>
        {/* Voice Name */}
        <div className='space-y-1'>
          <label
            htmlFor='clone-voice-name'
            className='text-foreground font-medium'
          >
            {t('workspace.voiceClone.nameLabel')}
          </label>
          <Input
            id='clone-voice-name'
            maxLength={50}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('workspace.voiceClone.namePlaceholder')}
            className='h-9 text-xs focus-visible:ring-violet-500/40'
          />
        </div>

        {/* Slot 1: Required Source Audio (10s - 300s) */}
        <div className='clone-drop border-violet-500/25 bg-violet-500/[0.04] space-y-1.5 rounded-xl border p-3'>
          <div className='flex items-center justify-between gap-2'>
            <span className='text-foreground font-semibold'>
              {t('workspace.voiceClone.sourceSlotTitle')}
            </span>
            <span className='text-muted-foreground text-[11px]'>
              {t('workspace.voiceClone.sourceSlotRules')}
            </span>
          </div>
          {sourceFile ? (
            <div className='bg-card border-violet-500/30 flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2'>
              <div className='flex min-w-0 items-center gap-2'>
                <FileAudio
                  className='size-4 shrink-0 text-violet-500'
                  aria-hidden='true'
                />
                <span className='truncate font-medium'>{sourceFile.name}</span>
                {sourceDurationSec !== null ? (
                  <span className='shrink-0 rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:text-violet-300'>
                    {formatNumber(sourceDurationSec, locale)}s
                  </span>
                ) : null}
              </div>
              <button
                type='button'
                aria-label={t('workspace.voiceClone.removeFileAria')}
                onClick={() => {
                  sourceProbeSeqRef.current += 1
                  setSourceFile(null)
                  setSourceDurationSec(null)
                  setSourceDurationError(null)
                }}
                className='text-muted-foreground hover:text-foreground'
              >
                <X className='size-3.5' aria-hidden='true' />
              </button>
            </div>
          ) : (
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => sourceRef.current?.click()}
              className='w-full gap-1.5 border-dashed border-violet-500/40 text-xs hover:bg-violet-500/10'
            >
              <Upload
                className='size-3.5 text-violet-500'
                aria-hidden='true'
              />
              <span>{t('workspace.voiceClone.uploadSourceBtn')}</span>
            </Button>
          )}
          {sourceDurationError ? (
            <p
              role='alert'
              data-testid='clone-source-duration-error'
              className='text-destructive text-[11px] font-medium'
            >
              {sourceDurationError}
            </p>
          ) : null}
          <input
            ref={sourceRef}
            type='file'
            accept='.mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/wav'
            data-testid='clone-source-file-input'
            className='hidden'
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) {
                handleSelectSourceFile(file)
              }
              e.target.value = ''
            }}
          />
        </div>

        {/* Slot 2: Optional Prompt Audio (<= 8s) */}
        <div className='clone-drop border-border bg-muted/20 space-y-2 rounded-xl border p-3'>
          <div className='flex items-center justify-between gap-2'>
            <span className='text-foreground font-semibold'>
              {t('workspace.voiceClone.promptSlotTitle')}
            </span>
            <span className='text-muted-foreground text-[11px]'>
              {t('workspace.voiceClone.promptSlotRules')}
            </span>
          </div>

          {promptFile ? (
            <div className='bg-card border-border flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2'>
              <div className='flex min-w-0 items-center gap-2'>
                <FileAudio
                  className='size-4 shrink-0 text-amber-500'
                  aria-hidden='true'
                />
                <span className='truncate font-medium'>{promptFile.name}</span>
                {promptDurationSec !== null ? (
                  <span className='shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300'>
                    {formatNumber(promptDurationSec, locale)}s
                  </span>
                ) : null}
              </div>
              <button
                type='button'
                aria-label={t('workspace.voiceClone.removeFileAria')}
                onClick={() => {
                  promptProbeSeqRef.current += 1
                  setPromptFile(null)
                  setPromptDurationSec(null)
                  setPromptDurationError(null)
                  setPromptWarningAcked(false)
                }}
                className='text-muted-foreground hover:text-foreground'
              >
                <X className='size-3.5' aria-hidden='true' />
              </button>
            </div>
          ) : (
            <Button
              type='button'
              variant='outline'
              size='sm'
              onClick={() => promptRef.current?.click()}
              className='w-full gap-1.5 border-dashed text-xs'
            >
              <Upload className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.voiceClone.uploadPromptBtn')}</span>
            </Button>
          )}
          {promptDurationError ? (
            <p
              role='alert'
              data-testid='clone-prompt-duration-error'
              className='text-destructive text-[11px] font-medium'
            >
              {promptDurationError}
            </p>
          ) : null}
          <input
            ref={promptRef}
            type='file'
            accept='.mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/wav'
            data-testid='clone-prompt-file-input'
            className='hidden'
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) {
                handleSelectPromptFile(file)
              }
              e.target.value = ''
            }}
          />

          {/* Mandatory Risk Warning Banner (A15) */}
          <div
            role='alert'
            data-testid='clone-prompt-risk-warning'
            className='rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-amber-700 dark:text-amber-300'
          >
            <div className='flex items-start gap-2'>
              <AlertTriangle
                className='mt-0.5 size-4 shrink-0'
                aria-hidden='true'
              />
              <div className='space-y-1 text-[11px] leading-relaxed'>
                <div className='font-semibold'>
                  {t('workspace.voiceClone.promptWarningTitle')}
                </div>
                <p>{t('workspace.voiceClone.promptWarningBody')}</p>
              </div>
            </div>
            {promptFile ? (
              <label className='mt-2 flex cursor-pointer items-center gap-2 border-t border-amber-500/30 pt-2 text-[11px] font-medium'>
                <input
                  type='checkbox'
                  data-testid='clone-prompt-warning-ack'
                  checked={promptWarningAcked}
                  onChange={(e) => setPromptWarningAcked(e.target.checked)}
                />
                <span>{t('workspace.voiceClone.promptWarningAckLabel')}</span>
              </label>
            ) : null}
          </div>
        </div>

        {/* Two-stage Billing & 7-Day Lifecycle Card (Purple palette + ⚡ billing unit, no hardcoded $) */}
        <div
          data-testid='clone-voice-billing-card'
          className='border-violet-500/30 bg-violet-500/[0.05] space-y-1 rounded-xl border p-3 text-[11px]'
        >
          <div className='font-semibold text-violet-700 dark:text-violet-300'>
            {t('workspace.voiceClone.billingTitle')}
          </div>
          <p className='text-muted-foreground'>
            {t('workspace.voiceClone.billingCreationFeeBolt', {
              amount: formatNumber(props.fees.creation_usd, locale),
              defaultValue:
                'Creation fee: ⚡ {{amount}} (deducted on submission).',
            })}
          </p>
          <p className='text-muted-foreground'>
            {t('workspace.voiceClone.billingActivationFeeBolt', {
              amount: formatNumber(props.fees.activation_usd, locale),
              days: formatNumber(props.fees.expiry_days || 7, locale),
              defaultValue:
                'First-synthesis activation fee: ⚡ {{amount}} (one-time charge on first use, then permanent; expires automatically if unused for {{days}} days).',
            })}
          </p>
        </div>
      </div>
    </Dialog>
  )
}
