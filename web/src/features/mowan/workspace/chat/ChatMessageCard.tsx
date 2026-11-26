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
import {
  AlertTriangle,
  Brain,
  ChevronDown,
  ChevronUp,
  FileAudio,
  FileText,
  FileVideo,
  Film,
  Image as ImageIcon,
  Pencil,
  Quote,
  RotateCcw,
  Trash2,
  Zap,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Response } from '@/components/ai-elements/response'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { formatAssetBytes } from '../assets/api'
import type { AssetKind } from '../assets/types'
import { ModelAvatar } from '../components/shared'
import type { WorkspaceModelItem } from '../types'
import {
  getChatMessageActions,
  getChatMessageArtifactRendererEntries,
  hasMediaToolsHandler,
  openMediaTools,
} from './extensions'
import type { WorkspaceMessageItem } from './types'

function renderAttachmentKindIcon(kind: AssetKind) {
  switch (kind) {
    case 'image':
      return <ImageIcon className='size-3.5 text-sky-500' aria-hidden='true' />
    case 'video':
      return (
        <FileVideo className='size-3.5 text-purple-500' aria-hidden='true' />
      )
    case 'audio':
      return (
        <FileAudio className='size-3.5 text-emerald-500' aria-hidden='true' />
      )
    default:
      return <FileText className='size-3.5 text-amber-500' aria-hidden='true' />
  }
}

export interface ChatMessageCardProps {
  message: WorkspaceMessageItem
  model: WorkspaceModelItem
  privacyMode: boolean
  isStreaming: boolean
  onQuote: (message: WorkspaceMessageItem) => void
  onEditResend: (message: WorkspaceMessageItem, newPrompt: string) => void
  onRegenerate: (message: WorkspaceMessageItem) => void
  onDelete: (message: WorkspaceMessageItem) => void
}

export function ChatMessageCard(props: ChatMessageCardProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const msg = props.message
  const isUser = msg.role === 'user'
  const isActivelyStreaming =
    props.isStreaming &&
    (msg.status === 'streaming' || msg.status === 'pending')

  const [reasoningOpen, setReasoningOpen] = useState(isActivelyStreaming)
  const [usageOpen, setUsageOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editDraft, setEditDraft] = useState(msg.content)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const quotedPreview =
    typeof msg.meta?.quoted_message_preview === 'string'
      ? msg.meta.quoted_message_preview
      : ''
  const errorMessage =
    typeof msg.meta?.error_message === 'string' ? msg.meta.error_message : ''
  const speedTier =
    typeof msg.meta?.speed_tier === 'string' ? msg.meta.speed_tier : ''

  const customActions = getChatMessageActions()
  const artifactRendererEntries = getChatMessageArtifactRendererEntries()

  const renderMessageBody = () => {
    if (editing) {
      return (
        <div className='space-y-2'>
          <Textarea
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            aria-label={t('workspace.chat.editMessageAria')}
            className='min-h-[84px] text-sm'
          />
          <div className='flex justify-end gap-1.5'>
            <Button
              type='button'
              size='sm'
              variant='ghost'
              onClick={() => {
                setEditing(false)
                setEditDraft(msg.content)
              }}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              size='sm'
              disabled={!editDraft.trim()}
              onClick={() => {
                setEditing(false)
                props.onEditResend(msg, editDraft.trim())
              }}
            >
              {t('workspace.chat.saveAndResendBtn')}
            </Button>
          </div>
        </div>
      )
    }
    if (isUser) {
      return (
        <div className='break-words whitespace-pre-wrap'>{msg.content}</div>
      )
    }
    return (
      <div className='prose prose-sm dark:prose-invert max-w-none break-words'>
        {msg.content ? (
          <Response final={!isActivelyStreaming}>{msg.content}</Response>
        ) : null}
        {!msg.content && isActivelyStreaming ? (
          <span className='text-muted-foreground animate-pulse text-xs'>
            {t('workspace.chat.generatingPlaceholder')}
          </span>
        ) : null}
      </div>
    )
  }
  const mediaToolsReady = hasMediaToolsHandler()

  const quotaDisplay = props.privacyMode
    ? '🔒••••'
    : formatQuotaWithCurrency(msg.quota_cost, { locale })

  return (
    <article
      data-testid={`chat-message-${msg.id}`}
      data-turn-index={msg.turn_index}
      data-role={msg.role}
      className={cn(
        'group flex w-full gap-3',
        isUser ? 'justify-end' : 'justify-start'
      )}
    >
      {!isUser ? (
        <ModelAvatar
          iconUrl={props.model.icon_url}
          displayName={props.model.display_name}
          className='mt-0.5 size-8 shrink-0 rounded-xl text-xs'
        />
      ) : null}

      <div
        className={cn(
          'min-w-0 space-y-2',
          isUser ? 'max-w-[85%] sm:max-w-[78%]' : 'max-w-[92%] flex-1'
        )}
      >
        <div
          className={cn(
            'rounded-2xl border px-4 py-3 text-sm leading-relaxed shadow-xs',
            isUser
              ? 'border-sky-500/30 bg-sky-500/10 text-foreground'
              : 'mowan-workspace-card border-border/80'
          )}
        >
          {/* Header metadata for assistant */}
          {!isUser ? (
            <div className='mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]'>
              <div className='flex flex-wrap items-center gap-1.5'>
                <span className='text-foreground font-semibold'>
                  {props.model.display_name}
                </span>
                {speedTier ? (
                  <Badge
                    variant='secondary'
                    className='px-1.5 py-0 text-[10px]'
                  >
                    {speedTier}
                  </Badge>
                ) : null}
                {msg.status === 'interrupted' ? (
                  <Badge
                    variant='outline'
                    className='border-amber-500/40 bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-600 dark:text-amber-300'
                  >
                    {t('workspace.chat.statusInterrupted')}
                  </Badge>
                ) : null}
                {msg.status === 'error' ? (
                  <Badge
                    variant='destructive'
                    className='px-1.5 py-0 text-[10px]'
                  >
                    {t('workspace.chat.statusError')}
                  </Badge>
                ) : null}
              </div>
              <span className='mowan-workspace-muted'>
                #{formatNumber(msg.turn_index, locale)}
              </span>
            </div>
          ) : null}

          {/* Quoted reference chip */}
          {quotedPreview ? (
            <div className='border-border/80 bg-muted/40 text-muted-foreground mb-2 flex items-start gap-1.5 rounded-lg border-l-2 border-l-sky-500 px-2.5 py-1.5 text-xs'>
              <Quote className='mt-0.5 size-3 shrink-0' aria-hidden='true' />
              <span className='line-clamp-2'>{quotedPreview}</span>
            </div>
          ) : null}

          {/* Attached files */}
          {msg.attachments && msg.attachments.length > 0 ? (
            <div className='mb-2.5 flex flex-wrap gap-1.5'>
              {msg.attachments.map((att) => (
                <div
                  key={att.asset_id}
                  className='border-border bg-background/70 flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs'
                >
                  {renderAttachmentKindIcon(att.kind)}
                  {att.url ? (
                    <a
                      href={att.url}
                      target='_blank'
                      rel='noreferrer'
                      className='max-w-[160px] truncate hover:underline'
                    >
                      {att.name}
                    </a>
                  ) : (
                    <span className='max-w-[160px] truncate'>{att.name}</span>
                  )}
                  <span className='text-muted-foreground text-[10px]'>
                    {formatAssetBytes(att.size_bytes, locale)}
                  </span>
                  {mediaToolsReady &&
                  (att.kind === 'image' ||
                    att.kind === 'audio' ||
                    att.kind === 'video') ? (
                    <button
                      type='button'
                      aria-label={t('workspace.assets.openMediaTools')}
                      onClick={() =>
                        openMediaTools({
                          assetId: att.asset_id,
                          kind: att.kind,
                          url: att.url,
                          name: att.name,
                          conversationId: msg.conversation_id,
                          messageId: msg.id,
                          sourceOrigin: 'chat_attachment',
                        })
                      }
                      className='hover:text-sky-500'
                    >
                      <Film className='size-3' aria-hidden='true' />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {/* Collapsible Deep Reasoning Panel (A6) */}
          {!isUser && msg.reasoning_content ? (
            <div
              data-testid={`reasoning-box-${msg.id}`}
              className='border-border/70 bg-muted/30 mb-3 rounded-xl border px-3 py-2 text-xs'
            >
              <button
                type='button'
                aria-expanded={reasoningOpen}
                onClick={() => setReasoningOpen((v) => !v)}
                className='text-muted-foreground hover:text-foreground flex w-full items-center justify-between gap-2 font-medium'
              >
                <span className='inline-flex items-center gap-1.5'>
                  <Brain
                    className='size-3.5 text-purple-500'
                    aria-hidden='true'
                  />
                  <span>
                    {isActivelyStreaming
                      ? t('workspace.chat.reasoningStreaming')
                      : t('workspace.chat.reasoningTitle')}
                  </span>
                </span>
                {reasoningOpen ? (
                  <ChevronUp className='size-3.5' aria-hidden='true' />
                ) : (
                  <ChevronDown className='size-3.5' aria-hidden='true' />
                )}
              </button>
              {reasoningOpen ? (
                <div className='border-border/60 text-muted-foreground mt-2 border-t pt-2 text-xs leading-relaxed whitespace-pre-wrap'>
                  {msg.reasoning_content}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Message Body or Inline User Edit Mode */}
          {renderMessageBody()}

          {/* Error detail banner */}
          {errorMessage ? (
            <div
              role='alert'
              className='border-destructive/40 bg-destructive/10 text-destructive mt-2 flex items-start gap-1.5 rounded-lg border px-2.5 py-2 text-xs'
            >
              <AlertTriangle
                className='mt-0.5 size-3.5 shrink-0'
                aria-hidden='true'
              />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {/* Wave 3 Rich Artifacts Extension Seam */}
          {!isUser && artifactRendererEntries.length > 0 ? (
            <div className='mt-3 space-y-2'>
              {artifactRendererEntries.map(([artifactId, renderFn]) => (
                <div key={artifactId}>
                  {renderFn({ message: msg, isStreaming: isActivelyStreaming })}
                </div>
              ))}
            </div>
          ) : null}

          {/* Assistant Disclaimer + Clickable Expandable Usage Footer (A6) */}
          {!isUser && !isActivelyStreaming ? (
            <div className='border-border/50 mt-3 border-t pt-2 text-[11px]'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <span className='mowan-workspace-muted'>
                  {t('workspace.chat.aiDisclaimer')}
                </span>

                <button
                  type='button'
                  data-testid={`usage-toggle-${msg.id}`}
                  aria-expanded={usageOpen}
                  onClick={() => setUsageOpen((v) => !v)}
                  className='mowan-workspace-muted hover:text-foreground inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 transition-colors'
                >
                  <span>{formatNumber(msg.total_tokens, locale)} tokens</span>
                  <span className='inline-flex items-center gap-0.5 font-medium text-amber-500'>
                    <Zap className='size-3' aria-hidden='true' />
                    <span>{quotaDisplay}</span>
                  </span>
                  {usageOpen ? (
                    <ChevronUp className='size-3' aria-hidden='true' />
                  ) : (
                    <ChevronDown className='size-3' aria-hidden='true' />
                  )}
                </button>
              </div>

              {usageOpen ? (
                <div
                  data-testid={`usage-details-${msg.id}`}
                  className='border-border/60 bg-muted/30 text-muted-foreground mt-2 grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg border p-2.5 text-[11px] sm:grid-cols-3'
                >
                  <div>
                    <span>{t('workspace.chat.usagePromptTokens')}: </span>
                    <strong className='text-foreground'>
                      {formatNumber(msg.prompt_tokens, locale)}
                    </strong>
                  </div>
                  <div>
                    <span>{t('workspace.chat.usageCompletionTokens')}: </span>
                    <strong className='text-foreground'>
                      {formatNumber(msg.completion_tokens, locale)}
                    </strong>
                  </div>
                  {msg.reasoning_tokens > 0 ? (
                    <div>
                      <span>{t('workspace.chat.usageReasoningTokens')}: </span>
                      <strong className='text-foreground'>
                        {formatNumber(msg.reasoning_tokens, locale)}
                      </strong>
                    </div>
                  ) : null}
                  <div>
                    <span>{t('workspace.chat.usageTotalCost')}: </span>
                    <strong className='text-foreground'>{quotaDisplay}</strong>
                  </div>
                  <div>
                    <span>{t('workspace.chat.usageLatency')}: </span>
                    <strong className='text-foreground'>
                      {formatNumber(msg.latency_ms, locale)} ms
                    </strong>
                  </div>
                  {msg.channel_name ? (
                    <div className='truncate'>
                      <span>{t('workspace.chat.usageChannel')}: </span>
                      <strong className='text-foreground'>
                        {msg.channel_name}
                      </strong>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Per-Message Action Bar (A7) */}
        {!isActivelyStreaming && !editing ? (
          <div
            className={cn(
              'flex flex-wrap items-center gap-1 px-1',
              isUser ? 'justify-end' : 'justify-start'
            )}
          >
            <CopyButton
              value={msg.content}
              size='icon'
              variant='ghost'
              className='size-7'
              iconClassName='size-3.5'
              aria-label={t('workspace.chat.actionCopy')}
            />
            <Button
              type='button'
              size='icon'
              variant='ghost'
              className='size-7'
              aria-label={t('workspace.chat.actionQuote')}
              onClick={() => props.onQuote(msg)}
            >
              <Quote className='size-3.5' aria-hidden='true' />
            </Button>
            {isUser ? (
              <Button
                type='button'
                size='icon'
                variant='ghost'
                className='size-7'
                aria-label={t('workspace.chat.actionEdit')}
                onClick={() => {
                  setEditDraft(msg.content)
                  setEditing(true)
                }}
              >
                <Pencil className='size-3.5' aria-hidden='true' />
              </Button>
            ) : (
              <Button
                type='button'
                size='icon'
                variant='ghost'
                className='size-7'
                aria-label={t('workspace.chat.actionRegenerate')}
                onClick={() => props.onRegenerate(msg)}
              >
                <RotateCcw className='size-3.5' aria-hidden='true' />
              </Button>
            )}
            {customActions.map((act) => (
              <span key={act.id}>
                {act.render({
                  message: msg,
                  model: props.model,
                  conversationId: msg.conversation_id,
                })}
              </span>
            ))}
            <Button
              type='button'
              size='icon'
              variant='ghost'
              className='text-muted-foreground hover:text-destructive size-7'
              aria-label={t('workspace.chat.actionDelete')}
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className='size-3.5' aria-hidden='true' />
            </Button>
          </div>
        ) : null}
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        destructive
        title={t('workspace.chat.deleteMsgConfirmTitle')}
        desc={t('workspace.chat.deleteMsgConfirmDesc')}
        handleConfirm={() => {
          setDeleteOpen(false)
          props.onDelete(msg)
        }}
      />
    </article>
  )
}
