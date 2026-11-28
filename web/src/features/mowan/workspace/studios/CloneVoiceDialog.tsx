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
import type { ClonedVoiceItem, VoiceCloneFeeConfig } from './types'

const MAX_CLONE_FILE_BYTES = 20 * 1024 * 1024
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
 * Dual-Slot Custom Voice Cloning Modal (A15):
 * - Voice Name (<= 50 chars)
 * - Required Source Audio (10s–300s, <= 20MB, MP3/M4A/WAV)
 * - Optional Prompt Audio (<= 8s, <= 20MB, MP3/M4A/WAV)
 * - Prominent Mandatory Risk Warning Banner regarding prompt-audio repeat-playback,
 *   irreversibility, non-refundable activation fee, and explicit acknowledgement checkbox
 * - Two-stage pricing & 7-day unused expiry / permanent first-synthesis activation notice
 */
export function CloneVoiceDialog(props: CloneVoiceDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const sourceRef = useRef<HTMLInputElement>(null)
  const promptRef = useRef<HTMLInputElement>(null)

  const [name, setName] = useState('')
  const [sourceFile, setSourceFile] = useState<File | null>(null)
  const [promptFile, setPromptFile] = useState<File | null>(null)
  const [promptWarningAcked, setPromptWarningAcked] = useState(false)

  const validateFile = (file: File): boolean => {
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

  const mutation = useMutation({
    mutationFn: () => {
      if (!sourceFile) {
        return Promise.reject(
          new Error(t('workspace.voiceClone.sourceRequiredError'))
        )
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
      setPromptFile(null)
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
            className='gap-1.5'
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
            className='h-9 text-xs'
          />
        </div>

        {/* Slot 1: Required Source Audio (10s - 300s) */}
        <div className='border-border bg-muted/20 space-y-1.5 rounded-xl border p-3'>
          <div className='flex items-center justify-between gap-2'>
            <span className='text-foreground font-semibold'>
              {t('workspace.voiceClone.sourceSlotTitle')}
            </span>
            <span className='text-muted-foreground text-[11px]'>
              {t('workspace.voiceClone.sourceSlotRules')}
            </span>
          </div>
          {sourceFile ? (
            <div className='bg-card border-border flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2'>
              <div className='flex min-w-0 items-center gap-2'>
                <FileAudio
                  className='size-4 shrink-0 text-sky-500'
                  aria-hidden='true'
                />
                <span className='truncate font-medium'>{sourceFile.name}</span>
              </div>
              <button
                type='button'
                aria-label={t('workspace.voiceClone.removeFileAria')}
                onClick={() => setSourceFile(null)}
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
              className='w-full gap-1.5 border-dashed text-xs'
            >
              <Upload className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.voiceClone.uploadSourceBtn')}</span>
            </Button>
          )}
          <input
            ref={sourceRef}
            type='file'
            accept='.mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/wav'
            data-testid='clone-source-file-input'
            className='hidden'
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file && validateFile(file)) {
                setSourceFile(file)
              }
              e.target.value = ''
            }}
          />
        </div>

        {/* Slot 2: Optional Prompt Audio (<= 8s) */}
        <div className='border-border bg-muted/20 space-y-2 rounded-xl border p-3'>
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
              </div>
              <button
                type='button'
                aria-label={t('workspace.voiceClone.removeFileAria')}
                onClick={() => {
                  setPromptFile(null)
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
          <input
            ref={promptRef}
            type='file'
            accept='.mp3,.m4a,.wav,audio/mpeg,audio/mp4,audio/wav'
            data-testid='clone-prompt-file-input'
            className='hidden'
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file && validateFile(file)) {
                setPromptFile(file)
                setPromptWarningAcked(false)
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

        {/* Two-stage Billing & 7-Day Lifecycle Card */}
        <div className='border-border/70 bg-card space-y-1 rounded-xl border p-3 text-[11px]'>
          <div className='text-foreground font-semibold'>
            {t('workspace.voiceClone.billingTitle')}
          </div>
          <p className='text-muted-foreground'>
            {t('workspace.voiceClone.billingCreationFee', {
              usd: formatNumber(props.fees.creation_usd, locale),
            })}
          </p>
          <p className='text-muted-foreground'>
            {t('workspace.voiceClone.billingActivationFee', {
              usd: formatNumber(props.fees.activation_usd, locale),
              days: formatNumber(props.fees.expiry_days || 7, locale),
            })}
          </p>
        </div>
      </div>
    </Dialog>
  )
}
