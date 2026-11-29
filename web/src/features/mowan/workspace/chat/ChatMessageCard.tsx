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
  ChevronDown,
  Clock,
  CornerUpLeft,
  FileAudio,
  FileText,
  FileVideo,
  Film,
  Image as ImageIcon,
  Pencil,
  Quote,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Response } from '@/components/ai-elements/response'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'

import { stripRenderedArtifactFences } from '../artifacts/parser'
import { formatAssetBytes } from '../assets/api'
import type { AssetKind } from '../assets/types'
import { ModelAvatar } from '../components/shared'
import type { WorkspaceModelItem } from '../types'
import {
  type ActiveToolMeta,
  ChatActiveToolPill,
  ChatToolCalls,
  type ToolEventMeta,
} from './ChatToolCalls'
import {
  type ChatMessageArtifactSettings,
  getChatMessageActions,
  getChatMessageArtifactRendererEntries,
  hasMediaToolsHandler,
  openMediaTools,
} from './extensions'
import type { FailedSendRetryPayload, WorkspaceMessageItem } from './types'

function renderAttachmentKindIcon(kind: AssetKind) {
  switch (kind) {
    case 'image':
      return (
        <ImageIcon
          size={12}
          className='text-sky-600 dark:text-sky-400'
          aria-hidden='true'
        />
      )
    case 'video':
      return (
        <FileVideo
          size={12}
          className='text-purple-600 dark:text-purple-400'
          aria-hidden='true'
        />
      )
    case 'audio':
      return (
        <FileAudio
          size={12}
          className='text-emerald-600 dark:text-emerald-400'
          aria-hidden='true'
        />
      )
    default:
      return (
        <FileText
          size={12}
          className='text-amber-700 dark:text-amber-400'
          aria-hidden='true'
        />
      )
  }
}

function resolveStatusTone(status: WorkspaceMessageItem['status']): string {
  switch (status) {
    case 'complete':
      return 'status-success'
    case 'error':
      return 'status-error'
    case 'interrupted':
      return 'status-stopped'
    default:
      return 'status-streaming'
  }
}

export interface ChatMessageCardProps {
  message: WorkspaceMessageItem
  model: WorkspaceModelItem
  privacyMode: boolean
  isStreaming: boolean
  isLatestAssistant?: boolean
  artifactSettings?: ChatMessageArtifactSettings
  onQuote: (message: WorkspaceMessageItem) => void
  onEditResend: (message: WorkspaceMessageItem, newPrompt: string) => void
  onRegenerate: (message: WorkspaceMessageItem) => void
  onDelete: (message: WorkspaceMessageItem) => void
  onRetryFailedSend?: (message: WorkspaceMessageItem) => void
  onRestoreFailedDraft?: (message: WorkspaceMessageItem) => void
}

/**
 * Prototype-exact chat message bubble (`.wo-qipao-wrapper` for user, `.qipao-wrapper.qipao-ai`
 * for assistant with auto-collapse `.needs-collapse`, `.seg-think`, `.sousuo-ka`, `.ai-biaoshi`,
 * `.qipao-bottom`, and expandable usage breakdown).
 */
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
  const [cardExpandOverride, setCardExpandOverride] = useState<boolean | null>(
    null
  )
  const cardExpanded = cardExpandOverride ?? Boolean(props.isLatestAssistant)
  const [needsCollapse, setNeedsCollapse] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editDraft, setEditDraft] = useState(msg.content)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const prevStreamingRef = useRef(isActivelyStreaming)

  // Reset per-attempt card UI state when an optimistic/failed card re-enters streaming via Retry (same local_key)
  useEffect(() => {
    if (!prevStreamingRef.current && isActivelyStreaming) {
      setUsageOpen(false)
      setCardExpandOverride(null)
      setReasoningOpen(true)
    }
    prevStreamingRef.current = isActivelyStreaming
  }, [isActivelyStreaming])

  const quotedPreview =
    typeof msg.meta?.quoted_message_preview === 'string'
      ? msg.meta.quoted_message_preview
      : ''
  const errorMessage =
    typeof msg.meta?.error_message === 'string' ? msg.meta.error_message : ''
  const speedTier =
    typeof msg.meta?.speed_tier === 'string' ? msg.meta.speed_tier : ''
  const isOptimistic = Boolean(msg.meta?._optimistic)
  const streamPhase =
    typeof msg.meta?.stream_phase === 'string' ? msg.meta.stream_phase : ''
  const retryPayload: FailedSendRetryPayload | null =
    msg.meta?._retry_payload && typeof msg.meta._retry_payload === 'object'
      ? (msg.meta._retry_payload as FailedSendRetryPayload)
      : null
  const hasRetryPayload = Boolean(retryPayload)
  const canRestoreDraft = Boolean(
    retryPayload && !retryPayload.regenerateMessageId
  )
  const budgetWrapup = Boolean(msg.meta?.budget_wrapup)
  const toolEvents: ToolEventMeta[] = Array.isArray(msg.meta?.tool_events)
    ? (msg.meta.tool_events as ToolEventMeta[])
    : []
  const activeTool: ActiveToolMeta | null =
    msg.meta?.active_tool && typeof msg.meta.active_tool === 'object'
      ? (msg.meta.active_tool as ActiveToolMeta)
      : null
  const artifactsList = Array.isArray(msg.meta?.artifacts)
    ? (msg.meta.artifacts as unknown[])
    : undefined

  const customActions = getChatMessageActions()
  const artifactRendererEntries = getChatMessageArtifactRendererEntries()
  const mediaToolsReady = hasMediaToolsHandler()

  useLayoutEffect(() => {
    if (isUser || isActivelyStreaming) {
      setNeedsCollapse(false)
      return
    }
    const element = contentRef.current
    if (!element) return
    const checkOverflow = () => {
      setNeedsCollapse(element.scrollHeight > 320)
    }
    checkOverflow()
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(checkOverflow)
    observer?.observe(element)
    return () => observer?.disconnect()
  }, [
    isUser,
    isActivelyStreaming,
    msg.content,
    reasoningOpen,
    toolEvents.length,
    artifactRendererEntries.length,
  ])

  const quotaDisplay = props.privacyMode
    ? '🔒••••'
    : formatQuotaWithCurrency(msg.quota_cost, { locale })

  const cacheReadTokens = Number(msg.meta?.cache_read_tokens ?? 0)
  const cacheCreationTokens = Number(msg.meta?.cache_creation_tokens ?? 0)
  const relayProtocol =
    typeof msg.meta?.relay_protocol === 'string' ? msg.meta.relay_protocol : ''
  const cacheHitRatePct = (() => {
    if (cacheReadTokens <= 0) return 0
    const denom =
      relayProtocol === 'claude_messages'
        ? msg.prompt_tokens + cacheReadTokens + cacheCreationTokens
        : Math.max(msg.prompt_tokens, cacheReadTokens)
    if (denom <= 0) return 0
    return Math.min(100, Math.round((cacheReadTokens / denom) * 1000) / 10)
  })()

  const exactTimeTitle = (() => {
    const ts = msg.created_at > 1e12 ? msg.created_at : msg.created_at * 1000
    if (!ts) return ''
    try {
      return new Intl.DateTimeFormat(locale ?? 'zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(ts)
    } catch {
      return ''
    }
  })()

  const formattedTime = (() => {
    const ts = msg.created_at > 1e12 ? msg.created_at : msg.created_at * 1000
    if (!ts) return ''
    const diffMs = Date.now() - ts
    if (diffMs < 60_000 && diffMs >= -60_000) {
      return t('workspace.chat.timeJustNow')
    }
    try {
      const rtf =
        typeof Intl !== 'undefined' &&
        typeof Intl.RelativeTimeFormat === 'function'
          ? new Intl.RelativeTimeFormat(locale ?? 'zh-CN', {
              numeric: 'auto',
              style: 'short',
            })
          : null
      if (rtf && diffMs > 0) {
        const mins = Math.floor(diffMs / 60_000)
        if (mins < 60) return rtf.format(-mins, 'minute')
        const hours = Math.floor(mins / 60)
        if (hours < 24) return rtf.format(-hours, 'hour')
        const days = Math.floor(hours / 24)
        if (days < 7) return rtf.format(-days, 'day')
      }
      return new Intl.DateTimeFormat(locale ?? 'zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(ts)
    } catch {
      return exactTimeTitle
    }
  })()

  // User Message Bubble (`.wo-qipao-wrapper`)
  if (isUser) {
    return (
      <article
        data-testid={`chat-message-${msg.id}`}
        data-turn-index={msg.turn_index}
        data-role='user'
        className='message-block wo-qipao-wrapper'
      >
        <div className='wo-qipao-main'>
          <div className='wo-qipao'>
            {quotedPreview ? (
              <div className='quote-bar mb-2'>
                <Quote size={12} aria-hidden='true' />
                <span>{quotedPreview}</span>
              </div>
            ) : null}

            {msg.attachments && msg.attachments.length > 0 ? (
              <div className='message-attachments'>
                {msg.attachments.map((att) => (
                  <span key={att.asset_id} className='message-attachment'>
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
                    <span className='opacity-65'>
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
                        className='ml-1 hover:text-sky-600 dark:hover:text-sky-400'
                      >
                        <Film size={12} aria-hidden='true' />
                      </button>
                    ) : null}
                  </span>
                ))}
              </div>
            ) : null}

            {editing ? (
              <div className='space-y-2'>
                <textarea
                  className='form-textarea min-h-[84px] w-full text-sm'
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  aria-label={t('workspace.chat.editMessageAria')}
                />
                <div className='flex justify-end gap-1.5'>
                  <button
                    type='button'
                    className='secondary-button !px-2.5 !py-1 !text-xs'
                    onClick={() => {
                      setEditing(false)
                      setEditDraft(msg.content)
                    }}
                  >
                    {t('workspace.common.cancel')}
                  </button>
                  <button
                    type='button'
                    className='primary-button !px-2.5 !py-1 !text-xs'
                    disabled={!editDraft.trim()}
                    onClick={() => {
                      setEditing(false)
                      props.onEditResend(msg, editDraft.trim())
                    }}
                  >
                    {t('workspace.chat.saveAndResendBtn')}
                  </button>
                </div>
              </div>
            ) : (
              <div className='wo-content message-content break-words whitespace-pre-wrap'>
                {msg.content}
              </div>
            )}
          </div>

          {!editing ? (
            <div className='wo-bottom-bar'>
              {!isOptimistic ? (
                <button
                  type='button'
                  className='wo-action-btn wo-icon-action'
                  aria-label={t('workspace.chat.actionQuote')}
                  onClick={() => props.onQuote(msg)}
                >
                  <CornerUpLeft size={13} aria-hidden='true' />
                  <span>{t('workspace.chat.actionQuote')}</span>
                </button>
              ) : null}
              <CopyButton
                value={msg.content}
                size='icon'
                variant='ghost'
                className='wo-action-btn !h-auto !w-auto !p-1'
                iconClassName='size-3.5'
                aria-label={t('workspace.chat.actionCopy')}
              />
              {!isOptimistic ? (
                <button
                  type='button'
                  className='wo-action-btn wo-action-secondary'
                  aria-label={t('workspace.chat.actionEdit')}
                  onClick={() => {
                    setEditDraft(msg.content)
                    setEditing(true)
                  }}
                >
                  <Pencil size={12} aria-hidden='true' />
                </button>
              ) : null}
              {!isOptimistic
                ? customActions.map((act) => (
                    <span key={act.id}>
                      {act.render({
                        message: msg,
                        model: props.model,
                        conversationId: msg.conversation_id,
                      })}
                    </span>
                  ))
                : null}
              {!isOptimistic ? (
                <button
                  type='button'
                  className='wo-action-btn wo-action-secondary'
                  aria-label={t('workspace.chat.actionDelete')}
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 size={12} aria-hidden='true' />
                </button>
              ) : null}
              {formattedTime ? (
                <span className='wo-time' title={exactTimeTitle || undefined}>
                  {formattedTime}
                </span>
              ) : null}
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

  // Assistant Message Bubble (`.qipao-wrapper.qipao-ai`)
  const showCollapsed = needsCollapse && !cardExpanded && !isActivelyStreaming
  const showCollapseBar = needsCollapse && !isActivelyStreaming
  const statusTone = resolveStatusTone(msg.status)

  let streamPhaseLabel = t('workspace.chat.generatingPlaceholder')
  if (streamPhase === 'connecting') {
    streamPhaseLabel = t('workspace.chat.phaseConnecting')
  } else if (streamPhase === 'preparing_attachments') {
    streamPhaseLabel = t('workspace.chat.phasePreparingAttachments')
  } else if (streamPhase === 'routing') {
    streamPhaseLabel = t('workspace.chat.phaseRouting')
  }

  let statusLabel = ''
  if (msg.status === 'complete') {
    statusLabel = t('workspace.chat.statusComplete')
  } else if (msg.status === 'interrupted') {
    statusLabel = t('workspace.chat.statusInterrupted')
  } else if (msg.status === 'error') {
    statusLabel = t('workspace.chat.statusError')
  }

  const displayMarkdownContent =
    artifactRendererEntries.length > 0 && msg.content
      ? stripRenderedArtifactFences(msg.content, props.artifactSettings)
          .cleanedContent
      : msg.content

  const reasoningSnippet = msg.reasoning_content
    ? msg.reasoning_content.trim().slice(0, 64)
    : props.model.display_name

  return (
    <article
      data-testid={`chat-message-${msg.id}`}
      data-turn-index={msg.turn_index}
      data-role='assistant'
      className='message-block qipao-wrapper qipao-ai'
    >
      <div className='qipao-avatar' title={props.model.display_name}>
        <div className='qipao-avatar-visual'>
          <ModelAvatar
            iconUrl={props.model.icon_url}
            displayName={props.model.display_name}
            modelName={props.model.model_name}
            vendor={props.model.vendor}
            className='!size-8 !rounded-full'
          />
        </div>
      </div>

      <div className='qipao-main'>
        <div className={`qipao${showCollapsed ? ' needs-collapse' : ''}`}>
          <div ref={contentRef} className='qipao-content'>
            {/* Collapsible Deep Reasoning Panel (`.seg-think`, A6) */}
            {msg.reasoning_content ? (
              <div
                data-testid={`reasoning-box-${msg.id}`}
                className='seg-think'
              >
                <button
                  type='button'
                  className='seg-think-header reasoning-head'
                  aria-expanded={reasoningOpen}
                  onClick={() => setReasoningOpen((v) => !v)}
                >
                  <Clock
                    size={14}
                    className='seg-think-icon'
                    aria-hidden='true'
                  />
                  <span className='seg-think-title'>
                    {isActivelyStreaming
                      ? t('workspace.chat.reasoningStreaming')
                      : t('workspace.chat.reasoningTitle')}
                  </span>
                  {!reasoningOpen ? (
                    <span className='seg-think-snippet'>
                      {reasoningSnippet}
                    </span>
                  ) : null}
                  <ChevronDown
                    size={12}
                    className={`seg-think-chevron${reasoningOpen ? ' rotated' : ''}`}
                    aria-hidden='true'
                  />
                </button>
                {reasoningOpen ? (
                  <div className='think-content seg-think-body transition-all duration-200'>
                    <div className='think-content-inner whitespace-pre-wrap'>
                      {msg.reasoning_content}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Human-Readable Prototype Tool Execution Cards (`.sousuo-ka` / `.wangye-ka`) */}
            <ChatToolCalls toolEvents={toolEvents} artifacts={artifactsList} />

            {/* Attachments */}
            {msg.attachments && msg.attachments.length > 0 ? (
              <div className='message-attachments'>
                {msg.attachments.map((att) => (
                  <span key={att.asset_id} className='message-attachment'>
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
                        className='ml-1 hover:text-sky-600 dark:hover:text-sky-400'
                      >
                        <Film size={12} aria-hidden='true' />
                      </button>
                    ) : null}
                  </span>
                ))}
              </div>
            ) : null}

            {/* Live Tool Generation / Execution Progress Pill */}
            {isActivelyStreaming && activeTool?.name ? (
              <ChatActiveToolPill
                messageId={msg.id}
                activeTool={activeTool}
                locale={locale}
              />
            ) : null}

            {/* Markdown Streamed Content */}
            <div
              className='message-content'
              data-streaming={isActivelyStreaming ? 'true' : 'false'}
            >
              <div className='prose prose-sm dark:prose-invert max-w-none break-words [&>*:last-child]:inline'>
                {displayMarkdownContent ? (
                  <Response final={!isActivelyStreaming}>
                    {displayMarkdownContent}
                  </Response>
                ) : null}
                {!msg.content && isActivelyStreaming && !activeTool?.name ? (
                  <span
                    data-testid={`stream-phase-${msg.id}`}
                    role='status'
                    aria-live='polite'
                    className='mowan-workspace-muted animate-pulse text-xs'
                  >
                    {streamPhaseLabel}
                  </span>
                ) : null}
                {isActivelyStreaming ? (
                  <span
                    className='stream-caret inline-block align-baseline'
                    data-active='true'
                  />
                ) : null}
              </div>
            </div>

            {msg.status === 'interrupted' ? (
              <div className='message-status flex flex-wrap items-center gap-2'>
                <span>{t('workspace.chat.statusInterrupted')}</span>
                {!errorMessage && hasRetryPayload && !isActivelyStreaming ? (
                  <>
                    {props.onRetryFailedSend ? (
                      <button
                        type='button'
                        data-testid={`retry-failed-send-${msg.id}`}
                        className='primary-button !inline-flex !items-center !gap-1 !px-2 !py-0.5 !text-xs'
                        onClick={() => props.onRetryFailedSend?.(msg)}
                      >
                        <RotateCcw size={11} aria-hidden='true' />
                        <span>{t('workspace.chat.retrySendBtn')}</span>
                      </button>
                    ) : null}
                    {canRestoreDraft && props.onRestoreFailedDraft ? (
                      <button
                        type='button'
                        data-testid={`restore-failed-draft-${msg.id}`}
                        className='secondary-button !inline-flex !items-center !gap-1 !px-2 !py-0.5 !text-xs'
                        onClick={() => props.onRestoreFailedDraft?.(msg)}
                      >
                        <CornerUpLeft size={11} aria-hidden='true' />
                        <span>{t('workspace.chat.restoreDraftBtn')}</span>
                      </button>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : null}

            {errorMessage ? (
              <div role='alert' className='error-card flex flex-col gap-2'>
                <div className='flex items-start gap-1.5'>
                  <AlertTriangle
                    size={14}
                    className='mt-0.5 shrink-0'
                    aria-hidden='true'
                  />
                  <span>{errorMessage}</span>
                </div>
                {hasRetryPayload && !isActivelyStreaming ? (
                  <div className='flex flex-wrap items-center gap-2 pt-0.5'>
                    {props.onRetryFailedSend ? (
                      <button
                        type='button'
                        data-testid={`retry-failed-send-${msg.id}`}
                        className='primary-button !inline-flex !items-center !gap-1 !px-2.5 !py-1 !text-xs'
                        onClick={() => props.onRetryFailedSend?.(msg)}
                      >
                        <RotateCcw size={12} aria-hidden='true' />
                        <span>{t('workspace.chat.retrySendBtn')}</span>
                      </button>
                    ) : null}
                    {canRestoreDraft && props.onRestoreFailedDraft ? (
                      <button
                        type='button'
                        data-testid={`restore-failed-draft-${msg.id}`}
                        className='secondary-button !inline-flex !items-center !gap-1 !px-2.5 !py-1 !text-xs'
                        onClick={() => props.onRestoreFailedDraft?.(msg)}
                      >
                        <CornerUpLeft size={12} aria-hidden='true' />
                        <span>{t('workspace.chat.restoreDraftBtn')}</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Wave 3 Rich Artifacts Extension Seam (Markmap / VChart / WebSandbox / Document) */}
            {artifactRendererEntries.length > 0 ? (
              <div className='mt-3 space-y-2'>
                {artifactRendererEntries.map(([artifactId, renderFn]) => (
                  <div key={artifactId}>
                    {renderFn({
                      message: msg,
                      isStreaming: isActivelyStreaming,
                      artifactSettings: props.artifactSettings,
                    })}
                  </div>
                ))}
              </div>
            ) : null}

            {/* Context Tags (channel / speedTier / budget wrapup) */}
            {speedTier || msg.channel_name || budgetWrapup ? (
              <div className='qipao-context-tags'>
                {msg.channel_name ? <span>{msg.channel_name}</span> : null}
                {speedTier ? <span>{speedTier}</span> : null}
                {budgetWrapup ? (
                  <span>{t('workspace.chat.budgetWrapUpTag')}</span>
                ) : null}
              </div>
            ) : null}
          </div>

          {showCollapseBar ? (
            <button
              type='button'
              className='collapse-btn'
              aria-expanded={cardExpanded}
              onClick={() => setCardExpandOverride(!cardExpanded)}
            >
              <span>
                {cardExpanded
                  ? t('workspace.common.collapse')
                  : t('workspace.common.expand')}
              </span>
              <ChevronDown
                size={13}
                className={cardExpanded ? 'rotated' : undefined}
                aria-hidden='true'
              />
            </button>
          ) : null}
        </div>

        {/* Prototype AI Disclaimer Line */}
        {!isActivelyStreaming ? (
          <div className='ai-biaoshi qipao-ai-biaoshi'>
            <span className='ai-biaoshi-text'>
              {t('workspace.chat.aiDisclaimer')}
            </span>
          </div>
        ) : null}

        {/* Prototype Bottom Action & Usage Row */}
        {!isActivelyStreaming ? (
          <div className='qipao-bottom'>
            <div className='qipao-actions'>
              <CopyButton
                value={msg.content}
                size='icon'
                variant='ghost'
                className='action-btn !h-auto !w-auto !px-2 !py-1'
                iconClassName='size-3.5'
                aria-label={t('workspace.chat.actionCopy')}
              />
              {!isOptimistic ? (
                <button
                  type='button'
                  className='action-btn'
                  aria-label={t('workspace.chat.actionQuote')}
                  onClick={() => props.onQuote(msg)}
                >
                  <CornerUpLeft size={13} aria-hidden='true' />
                  <span>{t('workspace.chat.actionQuote')}</span>
                </button>
              ) : null}
              {!isOptimistic ? (
                <button
                  type='button'
                  className='action-btn action-btn-secondary'
                  aria-label={t('workspace.chat.actionRegenerate')}
                  onClick={() => props.onRegenerate(msg)}
                >
                  <RotateCcw size={13} aria-hidden='true' />
                  <span>{t('workspace.chat.actionRegenerate')}</span>
                </button>
              ) : null}
              {!isOptimistic
                ? customActions.map((act) => (
                    <span key={act.id}>
                      {act.render({
                        message: msg,
                        model: props.model,
                        conversationId: msg.conversation_id,
                      })}
                    </span>
                  ))
                : null}
              <button
                type='button'
                className='action-btn'
                aria-label={t('workspace.chat.actionDelete')}
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 size={13} aria-hidden='true' />
              </button>
            </div>

            <div className='qipao-meta'>
              <button
                type='button'
                className='meta-usage'
                data-testid={`usage-toggle-${msg.id}`}
                aria-expanded={usageOpen}
                onClick={() => setUsageOpen((v) => !v)}
              >
                <span className='meta-item meta-tokens message-tokens'>
                  {formatNumber(msg.total_tokens, locale)} tokens
                </span>
                <span className='meta-item meta-cost'>{quotaDisplay}</span>
              </button>
              {statusLabel ? (
                <span className={`meta-status message-done ${statusTone}`}>
                  {statusLabel}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Expandable Real Usage Breakdown Card (A6) */}
        {!isActivelyStreaming && usageOpen ? (
          <div
            data-testid={`usage-details-${msg.id}`}
            className='mowan-workspace-card mt-2 grid grid-cols-2 gap-x-4 gap-y-1 rounded-xl border p-2.5 text-[11px] sm:grid-cols-3'
          >
            <div>
              <span className='mowan-workspace-muted'>
                {t('workspace.chat.usagePromptTokens')}:{' '}
              </span>
              <strong>{formatNumber(msg.prompt_tokens, locale)}</strong>
            </div>
            <div>
              <span className='mowan-workspace-muted'>
                {t('workspace.chat.usageCompletionTokens')}:{' '}
              </span>
              <strong>{formatNumber(msg.completion_tokens, locale)}</strong>
            </div>
            {msg.reasoning_tokens > 0 ? (
              <div>
                <span className='mowan-workspace-muted'>
                  {t('workspace.chat.usageReasoningTokens')}:{' '}
                </span>
                <strong>{formatNumber(msg.reasoning_tokens, locale)}</strong>
              </div>
            ) : null}
            {cacheReadTokens > 0 ? (
              <div data-testid={`usage-cache-read-${msg.id}`}>
                <span className='mowan-workspace-muted'>
                  {t('workspace.chat.usageCacheReadTokens')}:{' '}
                </span>
                <strong>
                  {formatNumber(cacheReadTokens, locale)}
                  {cacheHitRatePct > 0
                    ? ` (${formatNumber(cacheHitRatePct, locale)}%)`
                    : ''}
                </strong>
              </div>
            ) : null}
            {cacheCreationTokens > 0 ? (
              <div data-testid={`usage-cache-write-${msg.id}`}>
                <span className='mowan-workspace-muted'>
                  {t('workspace.chat.usageCacheCreationTokens')}:{' '}
                </span>
                <strong>{formatNumber(cacheCreationTokens, locale)}</strong>
              </div>
            ) : null}
            <div>
              <span className='mowan-workspace-muted'>
                {t('workspace.chat.usageTotalCost')}:{' '}
              </span>
              <strong>{quotaDisplay}</strong>
            </div>
            <div>
              <span className='mowan-workspace-muted'>
                {t('workspace.chat.usageLatency')}:{' '}
              </span>
              <strong>{formatNumber(msg.latency_ms, locale)} ms</strong>
            </div>
            {msg.channel_name ? (
              <div className='truncate'>
                <span className='mowan-workspace-muted'>
                  {t('workspace.chat.usageChannel')}:{' '}
                </span>
                <strong>{msg.channel_name}</strong>
              </div>
            ) : null}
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
