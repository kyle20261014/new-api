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
import { useMutation } from '@tanstack/react-query'
import { Loader2, Sparkles } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import { PrototypeDialog as Dialog } from '../components/shared'
import type { WorkspaceModelItem } from '../types'
import { generateStructuredLyrics } from './api'
import { formatCatalogQuote } from './studio-quote'

export interface LyricsGeneratorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  chatModels: WorkspaceModelItem[]
  initialTitle: string
  initialLyrics: string
  initialStyle: string
  routingStrategy?: string
  onApply: (result: { title: string; lyrics: string; style?: string }) => void
}

/**
 * Structured `AI 生成歌词` Modal (A15):
 * - Description (optional)
 * - Title (optional, blank -> auto-generate)
 * - Existing Lyrics (optional, blank -> write full song; filled -> polish/continue)
 * - Permitted chat writing model picker + live estimated cost display
 */
export function LyricsGeneratorDialog(props: LyricsGeneratorDialogProps) {
  if (!props.open) return null
  return <LyricsGeneratorDialogContent {...props} />
}

function LyricsGeneratorDialogContent(props: LyricsGeneratorDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const [description, setDescription] = useState('')
  const [title, setTitle] = useState(props.initialTitle)
  const [existingLyrics, setExistingLyrics] = useState(props.initialLyrics)
  const [selectedModel, setSelectedModel] = useState(
    props.chatModels[0]?.model_name ?? ''
  )

  const activeChatModel = useMemo(
    () =>
      props.chatModels.find((m) => m.model_name === selectedModel) ??
      props.chatModels[0] ??
      null,
    [props.chatModels, selectedModel]
  )

  const estimatedChars =
    description.trim().length +
    title.trim().length +
    existingLyrics.trim().length
  const estimatedTokens = Math.max(250, Math.ceil(estimatedChars * 1.4) + 320)
  const estimatedQuote = useMemo(
    () =>
      formatCatalogQuote(activeChatModel?.quote, {
        estimatedInputTokens: Math.round(estimatedTokens * 0.4),
        estimatedOutputTokens: Math.round(estimatedTokens * 0.6),
        locale,
      }),
    [activeChatModel?.quote, estimatedTokens, locale]
  )

  const mutation = useMutation({
    mutationFn: () =>
      generateStructuredLyrics({
        model_name: activeChatModel?.model_name ?? selectedModel,
        description: description.trim() || undefined,
        title: title.trim() || undefined,
        existing_lyrics: existingLyrics.trim() || undefined,
        style: props.initialStyle.trim() || undefined,
        routing_strategy: props.routingStrategy,
      }),
    onSuccess: (res) => {
      props.onApply({
        title: res.title,
        lyrics: res.lyrics,
        style: res.style || undefined,
      })
      toast.success(t('workspace.audioStudio.lyricsGeneratedToast'))
      props.onOpenChange(false)
    },
    onError: (err) => handleServerError(err),
  })

  const canSubmit =
    Boolean(activeChatModel?.model_name || selectedModel.trim()) &&
    (description.trim().length > 0 ||
      title.trim().length > 0 ||
      existingLyrics.trim().length > 0)

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('workspace.audioStudio.lyricsModalTitle')}
      description={t('workspace.audioStudio.lyricsModalDesc')}
      contentClassName='sm:max-w-xl'
      footer={
        <div className='flex w-full flex-wrap items-center justify-between gap-2'>
          <span
            data-testid='lyrics-cost-estimate'
            className='text-muted-foreground text-xs'
          >
            {t('workspace.audioStudio.lyricsCostEstimate', {
              tokens: formatNumber(estimatedTokens, locale),
            })}
            {estimatedQuote ? ` · ⚡ ${estimatedQuote}` : ''}
          </span>
          <div className='flex items-center gap-2'>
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
              data-testid='lyrics-generate-submit-btn'
              disabled={!canSubmit || mutation.isPending}
              onClick={() => mutation.mutate()}
              className='gap-1.5'
            >
              {mutation.isPending ? (
                <Loader2 className='size-3.5 animate-spin' aria-hidden='true' />
              ) : (
                <Sparkles className='size-3.5' aria-hidden='true' />
              )}
              <span>{t('workspace.audioStudio.lyricsGenerateBtn')}</span>
            </Button>
          </div>
        </div>
      }
    >
      <div className='space-y-3 text-xs'>
        <div className='space-y-1'>
          <label
            htmlFor='lyrics-writing-model'
            className='text-foreground font-medium'
          >
            {t('workspace.audioStudio.lyricsWritingModelLabel')}
          </label>
          <select
            id='lyrics-writing-model'
            value={activeChatModel?.model_name ?? selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className='ws-native-select border-input bg-background text-foreground h-9 w-full rounded-lg border px-2.5 text-xs'
          >
            {props.chatModels.map((m) => (
              <option key={m.model_name} value={m.model_name}>
                {m.display_name} ({m.model_name})
              </option>
            ))}
          </select>
        </div>

        <div className='space-y-1'>
          <label
            htmlFor='lyrics-description-input'
            className='text-foreground font-medium'
          >
            {t('workspace.audioStudio.lyricsDescFieldLabel')}
          </label>
          <Textarea
            id='lyrics-description-input'
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('workspace.audioStudio.lyricsDescPlaceholder')}
            className='min-h-[72px] text-xs'
          />
        </div>

        <div className='space-y-1'>
          <label
            htmlFor='lyrics-title-input'
            className='text-foreground font-medium'
          >
            {t('workspace.audioStudio.lyricsTitleFieldLabel')}
          </label>
          <Input
            id='lyrics-title-input'
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('workspace.audioStudio.lyricsTitlePlaceholder')}
            className='h-9 text-xs'
          />
        </div>

        <div className='space-y-1'>
          <label
            htmlFor='lyrics-existing-input'
            className='text-foreground font-medium'
          >
            {t('workspace.audioStudio.lyricsExistingFieldLabel')}
          </label>
          <Textarea
            id='lyrics-existing-input'
            value={existingLyrics}
            onChange={(e) => setExistingLyrics(e.target.value)}
            placeholder={t('workspace.audioStudio.lyricsExistingPlaceholder')}
            className='min-h-[120px] text-xs'
          />
        </div>
      </div>
    </Dialog>
  )
}
