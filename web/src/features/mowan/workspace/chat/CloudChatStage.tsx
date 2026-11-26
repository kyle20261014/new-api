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
import { useQueryClient } from '@tanstack/react-query'
import { Lightbulb, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

import '../agent/register'
import { EVENT_OPEN_CONVERSATION } from '../agent/api'
import { assetToAttachmentRef } from '../assets/api'
import { AssetsDialog } from '../assets/AssetsDialog'
import { ModelAvatar } from '../components/shared'
import type { WorkspaceStageProps } from '../components/WorkspaceStage'
import type { WorkspaceModelItem } from '../types'
import {
  batchDeleteWorkspaceTurns,
  createWorkspaceConversation,
  deleteWorkspaceMessage,
  getWorkspaceConversation,
  stopWorkspaceMessageStream,
  streamConversationMessage,
} from './api'
import { validateAttachmentAddition } from './attachment-validation'
import { ChatComposer } from './ChatComposer'
import { ChatMessageCard } from './ChatMessageCard'
import { CompareDialog } from './CompareDialog'
import { HistoryDrawer } from './HistoryDrawer'
import { TurnNavigator } from './TurnNavigator'
import type {
  ChatDraftState,
  WorkspaceConversationItem,
  WorkspaceMessageItem,
} from './types'

const ACTIVE_CONV_STORAGE_KEY = 'mowan-workspace-active-conversation'

function createEmptyDraft(): ChatDraftState {
  return {
    text: '',
    attachments: [],
    speedTier: '',
    quotedMessage: null,
  }
}

function generateClientMessageId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `cmsg_${crypto.randomUUID()}`
  }
  return `cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Full Cloud Multi-Conversation Streaming Chat Stage (A5, A6, A7, A8).
 * Registered into `<WorkspaceStage />` via Wave-1's `registerWorkspaceStageRenderer` seam
 * for `category === 'chat'` models while delegating non-chat models cleanly to Wave-3 studios.
 */
export function CloudChatStage(props: WorkspaceStageProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const model = props.activeModel
  const allModels = useMemo(() => props.models ?? [], [props.models])
  const chatModels = useMemo(
    () => allModels.filter((m) => m.category === 'chat'),
    [allModels]
  )

  const [conversation, setConversation] =
    useState<WorkspaceConversationItem | null>(null)
  const [messages, setMessages] = useState<WorkspaceMessageItem[]>([])
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null)

  // Per-model independent unsent drafts (A7): switching Model A -> Model B -> Model A restores exact draft!
  const [draftsByModel, setDraftsByModel] = useState<
    Record<string, ChatDraftState>
  >({})

  const [historyOpen, setHistoryOpen] = useState(false)
  const [assetsOpen, setAssetsOpen] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)

  const abortRef = useRef<AbortController | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const lastEpochRef = useRef(props.sessionEpoch)
  const hydratedConvRef = useRef(false)

  const activeModelName = model?.model_name ?? ''
  const currentDraft = draftsByModel[activeModelName] ?? createEmptyDraft()

  const updateCurrentDraft = useCallback(
    (updater: (prev: ChatDraftState) => ChatDraftState) => {
      if (!activeModelName) return
      setDraftsByModel((prev) => {
        const base = prev[activeModelName] ?? createEmptyDraft()
        return { ...prev, [activeModelName]: updater(base) }
      })
    },
    [activeModelName]
  )

  const persistActiveConversationId = (convId: string | null) => {
    if (typeof window === 'undefined') return
    if (convId) {
      window.sessionStorage.setItem(ACTIVE_CONV_STORAGE_KEY, convId)
    } else {
      window.sessionStorage.removeItem(ACTIVE_CONV_STORAGE_KEY)
    }
  }

  // Refresh / Reconnect Recovery (A6): query server state ONLY — NEVER auto-resend a billable POST!
  const loadConversationFromServer = useCallback(async (convId: string) => {
    try {
      const detail = await getWorkspaceConversation(convId)
      setConversation(detail.conversation)
      setMessages(detail.messages ?? [])
      persistActiveConversationId(detail.conversation.id)
      const activeId = detail.active_stream_ids?.[0] ?? null
      setStreamingMsgId(activeId)
    } catch {
      persistActiveConversationId(null)
    }
  }, [])

  useEffect(() => {
    if (hydratedConvRef.current || !model) return
    hydratedConvRef.current = true
    if (typeof window === 'undefined') return
    const savedId = window.sessionStorage.getItem(ACTIVE_CONV_STORAGE_KEY)
    if (!savedId) return
    let cancelled = false
    void getWorkspaceConversation(savedId)
      .then((detail) => {
        if (cancelled) return
        setConversation(detail.conversation)
        setMessages(detail.messages ?? [])
        persistActiveConversationId(detail.conversation.id)
        const activeId = detail.active_stream_ids?.[0] ?? null
        setStreamingMsgId(activeId)
      })
      .catch(() => {
        if (cancelled) return
        persistActiveConversationId(null)
      })
    return () => {
      cancelled = true
    }
  }, [model])

  // Topbar "+ New Chat" increments sessionEpoch -> reset active conversation cleanly.
  useEffect(() => {
    if (props.sessionEpoch === lastEpochRef.current) return
    lastEpochRef.current = props.sessionEpoch
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
    setStreamingMsgId(null)
    setConversation(null)
    setMessages([])
    persistActiveConversationId(null)
  }, [props.sessionEpoch])

  useEffect(() => {
    const onOpenConv = (event: Event) => {
      const convId = (event as CustomEvent<{ conversationId?: string }>).detail
        ?.conversationId
      if (convId) {
        void loadConversationFromServer(convId)
      }
    }
    window.addEventListener(EVENT_OPEN_CONVERSATION, onOpenConv)
    return () => {
      window.removeEventListener(EVENT_OPEN_CONVERSATION, onOpenConv)
    }
  }, [loadConversationFromServer])

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort()
        abortRef.current = null
      }
    }
  }, [])

  if (!model) {
    return (
      <div className='flex h-full flex-col items-center justify-center p-8 text-center'>
        <Sparkles className='mb-3 size-10 text-sky-500/70' aria-hidden='true' />
        <h2 className='text-base font-semibold'>
          {t('workspace.stage.noActiveModelTitle')}
        </h2>
        <p className='mowan-workspace-muted mt-1 max-w-md text-xs'>
          {t('workspace.stage.noActiveModelDesc')}
        </p>
      </div>
    )
  }

  const startStreamExecution = async (options: {
    convId: string
    prompt: string
    attachmentIds: string[]
    quotedMessageId?: string
    speedTier?: string
    editMessageId?: string
    regenerateMessageId?: string
  }) => {
    const clientMsgId = generateClientMessageId()
    const ctrl = new AbortController()
    abortRef.current = ctrl

    let liveAsstId = ''

    try {
      await streamConversationMessage(
        options.convId,
        {
          prompt: options.prompt,
          client_message_id: clientMsgId,
          attachment_ids:
            options.attachmentIds.length > 0
              ? options.attachmentIds
              : undefined,
          quoted_message_id: options.quotedMessageId,
          speed_tier: options.speedTier || undefined,
          edit_message_id: options.editMessageId,
          regenerate_message_id: options.regenerateMessageId,
        },
        (ev) => {
          const d = ev.data
          if (ev.event === 'turn_started') {
            const userMsg = d.user_message as WorkspaceMessageItem | undefined
            const asstMsg = d.assistant_message as
              | WorkspaceMessageItem
              | undefined
            const title =
              typeof d.conversation_title === 'string'
                ? d.conversation_title
                : undefined
            if (title) {
              setConversation((prev) => (prev ? { ...prev, title } : prev))
            }
            if (asstMsg) {
              liveAsstId = asstMsg.id
              setStreamingMsgId(asstMsg.id)
            }
            setMessages((prev) => {
              let next = [...prev]
              if (options.editMessageId && userMsg) {
                next = next.filter((m) => m.turn_index < userMsg.turn_index)
              } else if (options.regenerateMessageId && userMsg) {
                next = next.filter(
                  (m) =>
                    m.turn_index < userMsg.turn_index ||
                    (m.turn_index === userMsg.turn_index && m.role === 'user')
                )
              }
              if (userMsg && !next.some((m) => m.id === userMsg.id)) {
                next.push(userMsg)
              }
              if (asstMsg && !next.some((m) => m.id === asstMsg.id)) {
                next.push(asstMsg)
              }
              return next
            })
            return
          }

          if (ev.event === 'reasoning_delta') {
            const id = String(d.message_id || liveAsstId)
            const delta = typeof d.delta === 'string' ? d.delta : ''
            setMessages((prev) =>
              prev.map((m) =>
                m.id === id
                  ? {
                      ...m,
                      reasoning_content: (m.reasoning_content || '') + delta,
                    }
                  : m
              )
            )
            return
          }

          if (ev.event === 'content_delta') {
            const id = String(d.message_id || liveAsstId)
            const delta = typeof d.delta === 'string' ? d.delta : ''
            setMessages((prev) =>
              prev.map((m) =>
                m.id === id ? { ...m, content: (m.content || '') + delta } : m
              )
            )
            return
          }

          if (ev.event === 'usage') {
            const id = String(d.message_id || liveAsstId)
            setMessages((prev) =>
              prev.map((m) =>
                m.id === id
                  ? {
                      ...m,
                      prompt_tokens: Number(d.prompt_tokens ?? m.prompt_tokens),
                      completion_tokens: Number(
                        d.completion_tokens ?? m.completion_tokens
                      ),
                      reasoning_tokens: Number(
                        d.reasoning_tokens ?? m.reasoning_tokens
                      ),
                      total_tokens: Number(d.total_tokens ?? m.total_tokens),
                      quota_cost: Number(d.quota_cost ?? m.quota_cost),
                      channel_id: Number(d.channel_id ?? m.channel_id),
                      channel_name:
                        typeof d.channel_name === 'string'
                          ? d.channel_name
                          : m.channel_name,
                      latency_ms: Number(d.latency_ms ?? m.latency_ms),
                    }
                  : m
              )
            )
            return
          }

          if (ev.event === 'artifact' && d.artifact) {
            const id = String(d.message_id || liveAsstId)
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== id) return m
                const existing = Array.isArray(m.meta?.artifacts)
                  ? m.meta.artifacts
                  : []
                return {
                  ...m,
                  meta: {
                    ...m.meta,
                    artifacts: [...existing, d.artifact],
                  },
                }
              })
            )
            return
          }

          if (ev.event === 'tool_result') {
            const id = String(d.message_id || liveAsstId)
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== id) return m
                const existing = Array.isArray(m.meta?.tool_events)
                  ? m.meta.tool_events
                  : []
                return {
                  ...m,
                  meta: {
                    ...m.meta,
                    tool_events: [
                      ...existing,
                      {
                        id: d.tool_id,
                        name: d.name,
                        summary: d.summary,
                        error: d.error,
                      },
                    ],
                  },
                }
              })
            )
            return
          }

          if (ev.event === 'budget_wrapup') {
            const id = String(d.message_id || liveAsstId)
            setMessages((prev) =>
              prev.map((m) =>
                m.id === id
                  ? { ...m, meta: { ...m.meta, budget_wrapup: true } }
                  : m
              )
            )
            return
          }

          if (
            ev.event === 'done' ||
            ev.event === 'interrupted' ||
            ev.event === 'error'
          ) {
            const finalMsg = d.message as WorkspaceMessageItem | undefined
            if (finalMsg) {
              setMessages((prev) =>
                prev.map((m) => (m.id === finalMsg.id ? finalMsg : m))
              )
            }
            setStreamingMsgId(null)
            void queryClient.invalidateQueries({
              queryKey: ['workspace', 'conversations'],
            })
          }
        },
        ctrl.signal
      )
    } catch (err) {
      if (ctrl.signal.aborted) {
        if (liveAsstId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === liveAsstId && m.status === 'streaming'
                ? { ...m, status: 'interrupted' }
                : m
            )
          )
        }
      } else {
        handleServerError(err)
      }
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null
      }
      setStreamingMsgId(null)
    }
  }

  const handleSend = async () => {
    const trimmed = currentDraft.text.trim()
    if (!trimmed && currentDraft.attachments.length === 0) return

    let conv = conversation
    if (!conv || conv.model_name !== model.model_name) {
      try {
        conv = await createWorkspaceConversation({
          model_name: model.model_name,
          speed_tier: currentDraft.speedTier || undefined,
        })
        setConversation(conv)
        setMessages([])
        persistActiveConversationId(conv.id)
      } catch (err) {
        handleServerError(err)
        return
      }
    }

    const attachmentIds = currentDraft.attachments.map((a) => a.asset_id)
    const quotedId = currentDraft.quotedMessage?.id
    const speedTier = currentDraft.speedTier

    // Clear composer draft immediately upon submission (keeping speedTier)
    updateCurrentDraft((prev) => ({
      ...createEmptyDraft(),
      speedTier: prev.speedTier,
    }))

    await startStreamExecution({
      convId: conv.id,
      prompt: trimmed,
      attachmentIds,
      quotedMessageId: quotedId,
      speedTier,
    })
  }

  const handleStop = async () => {
    const activeId = streamingMsgId
    const convId = conversation?.id
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
    setStreamingMsgId(null)
    if (convId && activeId) {
      await stopWorkspaceMessageStream(convId, activeId).catch(() => {
        // best effort
      })
      // Immediately re-fetch authoritative server state so settled partial tokens/quota appear without reload.
      await loadConversationFromServer(convId)
    }
  }

  const handleEditResend = async (
    msg: WorkspaceMessageItem,
    newPrompt: string
  ) => {
    if (!conversation) return
    await startStreamExecution({
      convId: conversation.id,
      prompt: newPrompt,
      attachmentIds: (msg.attachments ?? []).map((a) => a.asset_id),
      speedTier: currentDraft.speedTier,
      editMessageId: msg.id,
    })
  }

  const handleRegenerate = async (msg: WorkspaceMessageItem) => {
    if (!conversation) return
    await startStreamExecution({
      convId: conversation.id,
      prompt: '',
      attachmentIds: [],
      speedTier: currentDraft.speedTier,
      regenerateMessageId: msg.id,
    })
  }

  const handleDeleteMessage = async (msg: WorkspaceMessageItem) => {
    if (!conversation) return
    try {
      await deleteWorkspaceMessage(conversation.id, msg.id)
      setMessages((prev) => prev.filter((item) => item.id !== msg.id))
      toast.success(t('workspace.chat.messageDeletedToast'))
    } catch (err) {
      handleServerError(err)
    }
  }

  const handleBatchDeleteTurns = async (turnIndices: number[]) => {
    if (!conversation) return
    try {
      await batchDeleteWorkspaceTurns(conversation.id, turnIndices)
      setMessages((prev) =>
        prev.filter((m) => !turnIndices.includes(m.turn_index))
      )
      toast.success(t('workspace.history.turnsDeletedToast'))
    } catch (err) {
      handleServerError(err)
    }
  }

  const handleJumpToTurn = (turnIndex: number) => {
    const container = messagesContainerRef.current
    if (!container) return
    const target = container.querySelector<HTMLElement>(
      `[data-turn-index="${turnIndex}"]`
    )
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleSelectConversation = (conv: WorkspaceConversationItem) => {
    if (conv.model_name !== model.model_name && props.onSelectModel) {
      props.onSelectModel(conv.model_name)
    }
    void loadConversationFromServer(conv.id)
  }

  const handleNewConversation = () => {
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
    setStreamingMsgId(null)
    setConversation(null)
    setMessages([])
    persistActiveConversationId(null)
  }

  const activeModelObj: WorkspaceModelItem =
    chatModels.find((m) => m.model_name === conversation?.model_name) ?? model

  return (
    <div
      data-testid='cloud-chat-stage'
      className='relative flex h-full w-full overflow-hidden'
    >
      {/* Left History Drawer + Edge Pull Handle (A8) */}
      <HistoryDrawer
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        activeConversationId={conversation?.id ?? null}
        activeModelName={model.model_name}
        chatModels={chatModels.length > 0 ? chatModels : [model]}
        onSelectConversation={handleSelectConversation}
        onNewConversation={handleNewConversation}
        onConversationDeleted={(ids) => {
          if (conversation && ids.includes(conversation.id)) {
            handleNewConversation()
          }
        }}
      />

      {/* Center Message Stream + Composer Column */}
      <div className='flex min-w-0 flex-1 flex-col overflow-hidden'>
        <div
          ref={messagesContainerRef}
          className='min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8'
        >
          <div className='mx-auto flex w-full max-w-4xl flex-col gap-5'>
            {messages.length === 0 ? (
              <div className='flex min-h-[42vh] flex-col items-center justify-center'>
                <section
                  aria-label={model.display_name}
                  className='mowan-workspace-card w-full max-w-2xl rounded-2xl border p-6 shadow-sm'
                >
                  <div className='flex flex-wrap items-start justify-between gap-3'>
                    <div className='flex items-center gap-3'>
                      <ModelAvatar
                        iconUrl={model.icon_url}
                        displayName={model.display_name}
                        className='size-12 rounded-2xl text-lg'
                      />
                      <div>
                        <div className='flex flex-wrap items-center gap-2'>
                          <h1 className='text-lg font-bold tracking-tight'>
                            {model.display_name}
                          </h1>
                          {model.is_new ? (
                            <span className='rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-500'>
                              NEW
                            </span>
                          ) : null}
                          <span className='border-border mowan-workspace-muted rounded-full border px-2 py-0.5 text-[11px]'>
                            {model.vendor}
                          </span>
                        </div>
                        <div className='mowan-workspace-muted mt-0.5 text-xs'>
                          {model.model_name}
                          {model.success_rate !== null
                            ? ` · ${t('workspace.catalog.successRateLabel')} ${formatNumber(model.success_rate, locale)}%`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <Button
                      type='button'
                      variant='outline'
                      size='sm'
                      onClick={props.onOpenGuide}
                      className='h-8 gap-1.5 rounded-full text-xs'
                    >
                      <Lightbulb className='size-3.5 text-amber-500' />
                      <span>{t('workspace.guide.title')}</span>
                    </Button>
                  </div>

                  <p className='mowan-workspace-muted mt-4 text-sm leading-relaxed'>
                    {model.summary}
                  </p>
                </section>
              </div>
            ) : (
              messages.map((msg) => (
                <ChatMessageCard
                  key={msg.id}
                  message={msg}
                  model={activeModelObj}
                  privacyMode={props.prefs.privacy_mode}
                  isStreaming={streamingMsgId === msg.id}
                  onQuote={(target) =>
                    updateCurrentDraft((prev) => ({
                      ...prev,
                      quotedMessage: target,
                    }))
                  }
                  onEditResend={(target, newPrompt) =>
                    void handleEditResend(target, newPrompt)
                  }
                  onRegenerate={(target) => void handleRegenerate(target)}
                  onDelete={(target) => void handleDeleteMessage(target)}
                />
              ))
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Sticky Bottom Composer */}
        <div className='shrink-0 px-4 pt-2 pb-4 sm:px-8'>
          <div className='mx-auto w-full max-w-4xl'>
            <ChatComposer
              model={model}
              conversationId={conversation?.id ?? null}
              draft={currentDraft}
              enterToSend={props.prefs.enter_to_send}
              isStreaming={streamingMsgId !== null}
              canCompare={chatModels.length >= 2}
              onDraftChange={updateCurrentDraft}
              onToggleEnterToSend={props.onToggleEnterToSend}
              onSend={() => void handleSend()}
              onStop={() => void handleStop()}
              onOpenAssetsHub={() => setAssetsOpen(true)}
              onOpenCompare={() => setCompareOpen(true)}
            />
          </div>
        </div>
      </div>

      {/* Right-Hand Collapsible Turn Navigator (A8) — keyed by conversation ID so selection/search resets cleanly */}
      <TurnNavigator
        key={conversation?.id ?? 'none'}
        conversation={conversation}
        messages={messages}
        onJumpToTurn={handleJumpToTurn}
        onBatchDeleteTurns={handleBatchDeleteTurns}
      />

      {/* Unified Asset Library Hub Dialog (A5) */}
      <AssetsDialog
        open={assetsOpen}
        onOpenChange={setAssetsOpen}
        onSelectAsset={(asset) => {
          if (asset.kind === 'text') {
            updateCurrentDraft((prev) => ({
              ...prev,
              text: prev.text
                ? `${prev.text}\n${asset.text_content ?? ''}`
                : (asset.text_content ?? ''),
            }))
          } else {
            const ref = assetToAttachmentRef(asset)
            if (
              currentDraft.attachments.some((a) => a.asset_id === ref.asset_id)
            ) {
              return
            }
            const validationErr = validateAttachmentAddition(
              ref,
              currentDraft.attachments,
              model.attachment_limits,
              t,
              locale
            )
            if (validationErr) {
              toast.error(validationErr)
              return
            }
            updateCurrentDraft((prev) => {
              if (prev.attachments.some((a) => a.asset_id === ref.asset_id)) {
                return prev
              }
              return { ...prev, attachments: [...prev.attachments, ref] }
            })
          }
        }}
      />

      {/* Multi-Model Side-by-Side Compare Dialog (A8) */}
      <CompareDialog
        open={compareOpen}
        onOpenChange={setCompareOpen}
        chatModels={chatModels}
        defaultModelName={model.model_name}
        privacyMode={props.prefs.privacy_mode}
      />
    </div>
  )
}
