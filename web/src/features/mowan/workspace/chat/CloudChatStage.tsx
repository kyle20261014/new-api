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
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDownToLine,
  ChevronDown,
  Keyboard,
  Loader2,
  Sparkles,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { toIntlLocale } from '@/i18n/languages'
import { handleServerError } from '@/lib/handle-server-error'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import '../agent/register'
import {
  EVENT_ADVANCED_SETTINGS_SAVED,
  EVENT_OPEN_CONVERSATION,
  getAdvancedSettings,
} from '../agent/api'
import { DEFAULT_ADVANCED_SETTINGS } from '../agent/types'
import { assetToAttachmentRef } from '../assets/api'
import { AssetsDialog } from '../assets/AssetsDialog'
import { ModelAvatar, resolveModelBrandIcon } from '../components/shared'
import type { WorkspaceStageProps } from '../components/WorkspaceStage'
import { WORKSPACE_ACTIVE_CONV_STORAGE_KEY } from '../constants'
import type { WorkspaceModelItem } from '../types'
import {
  batchDeleteWorkspaceTurns,
  deleteWorkspaceMessage,
  getWorkspaceConversation,
  stopWorkspaceMessageStream,
  streamConversationMessage,
  streamNewConversationMessage,
} from './api'
import { validateAttachmentAddition } from './attachment-validation'
import { ChatComposer } from './ChatComposer'
import { ChatMessageCard } from './ChatMessageCard'
import { CompareDialog } from './CompareDialog'
import type { ChatMessageArtifactSettings } from './extensions'
import { HistoryDrawer } from './HistoryDrawer'
import { TurnNavigator } from './TurnNavigator'
import type { MessageAttachmentRef } from '../assets/types'
import type {
  ChatDraftState,
  FailedSendRetryPayload,
  WorkspaceConversationItem,
  WorkspaceMessageItem,
} from './types'

const INTRO_SCOPE = { 'data-v-aef30e7d': '' } as const
const AUTO_SCROLL_BOTTOM_THRESHOLD_PX = 48
const SCROLL_TOP_SHOW_THRESHOLD_PX = 180
const SCROLL_TOP_HIDE_UPWARD_DELTA_PX = 200
const COMPOSER_AUTO_COLLAPSE_DIST_PX = 200
const COMPOSER_AUTO_EXPAND_DIST_PX = 160
const COMPANION_BOTTOM_MIN_DIST_PX = 280
const COMPANION_BOTTOM_MAX_DIST_PX = 480

function smoothScrollElementTo(el: HTMLElement, top: number): void {
  if (typeof el.scrollTo === 'function') {
    el.scrollTo({ top, behavior: 'smooth' })
  } else {
    el.scrollTop = top
  }
}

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

function mergeMessagesPreservingLocalKeys(
  prev: WorkspaceMessageItem[],
  incoming: WorkspaceMessageItem[]
): WorkspaceMessageItem[] {
  if (prev.length === 0) return incoming
  const keyById = new Map<string, string>()
  for (const item of prev) {
    if (item.local_key) {
      keyById.set(item.id, item.local_key)
    }
  }
  if (keyById.size === 0) return incoming
  return incoming.map((item) => {
    const existingKey = keyById.get(item.id)
    return existingKey ? { ...item, local_key: existingKey } : item
  })
}

function resolveBaselineMessages(
  list: WorkspaceMessageItem[]
): WorkspaceMessageItem[] {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const retry = list[i]?.meta?._retry_payload as
      | FailedSendRetryPayload
      | undefined
    if (retry?.preMutationMessages) {
      return retry.preMutationMessages
    }
  }
  return list.filter((m) => !m.meta?._optimistic && !m.id.startsWith('opt_'))
}

function canSafelyRestoreSnapshot(
  current: WorkspaceMessageItem[],
  snapshot: WorkspaceMessageItem[]
): boolean {
  const snapshotServerIds = new Set(
    snapshot
      .filter((m) => !m.meta?._optimistic && !m.id.startsWith('opt_'))
      .map((m) => m.id)
  )
  for (const item of current) {
    if (item.meta?._optimistic || item.id.startsWith('opt_')) continue
    if (!snapshotServerIds.has(item.id)) {
      return false
    }
  }
  return true
}

/**
 * Prototype-exact centered 128px brand icon + collapsible description hero
 * rendered when a chat conversation has zero messages (`model-introduction-source.css`).
 */
function ChatModelHero(props: { model: WorkspaceModelItem }) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)
  const [imgFailed, setImgFailed] = useState(false)
  const textRef = useRef<HTMLDivElement>(null)

  const heroSrc =
    props.model.icon_url?.trim() ||
    resolveModelBrandIcon(
      props.model.display_name,
      props.model.model_name,
      props.model.vendor
    ) ||
    ''

  useEffect(() => {
    setExpanded(false)
    setImgFailed(false)
  }, [props.model.model_name])

  useLayoutEffect(() => {
    if (expanded) return
    const measure = () => {
      const el = textRef.current
      setOverflowing(Boolean(el && el.scrollHeight > el.clientHeight + 1))
    }
    measure()
    window.addEventListener('resize', measure)
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (textRef.current) observer?.observe(textRef.current)
    return () => {
      window.removeEventListener('resize', measure)
      observer?.disconnect()
    }
  }, [props.model.summary, expanded])

  return (
    <div className='tubiao-container' {...INTRO_SCOPE}>
      <div className='icon-wrapper' {...INTRO_SCOPE}>
        {heroSrc && !imgFailed ? (
          <img
            className='icon-img'
            src={heroSrc}
            alt={props.model.display_name}
            style={{ width: 128, height: 128 }}
            onError={() => setImgFailed(true)}
            {...INTRO_SCOPE}
          />
        ) : (
          <ModelAvatar
            iconUrl={props.model.icon_url}
            displayName={props.model.display_name}
            modelName={props.model.model_name}
            vendor={props.model.vendor}
            size='hero'
            className='!size-28 !rounded-[28px] !text-4xl'
          />
        )}
      </div>

      {props.model.summary ? (
        <div
          className={`detail-box${expanded ? ' is-expanded' : ''}`}
          {...INTRO_SCOPE}
        >
          <div
            ref={textRef}
            className={`detail-text${expanded ? '' : ' is-clamped'}`}
            {...INTRO_SCOPE}
          >
            {props.model.summary}
          </div>
          {overflowing ? (
            <button
              type='button'
              className='detail-toggle'
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              {...INTRO_SCOPE}
            >
              <span>
                {expanded
                  ? t('workspace.common.collapse')
                  : t('workspace.common.expand')}
              </span>
              <ChevronDown
                className={`toggle-icon${expanded ? ' is-open' : ''}`}
                size={14}
                strokeWidth={2}
                aria-hidden='true'
                {...INTRO_SCOPE}
              />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Full Cloud Multi-Conversation Streaming Chat Stage (A5, A6, A7, A8)
 * aligned 1:1 with the prototype `.chat-layout.chat-container` / `.chat-stage.main-content` visual architecture.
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
  const [recoveringRun, setRecoveringRun] = useState(false)

  // Per-model independent unsent drafts (A7)
  const [draftsByModel, setDraftsByModel] = useState<
    Record<string, ChatDraftState>
  >({})

  const [historyOpen, setHistoryOpen] = useState(false)
  const [turnNavOpen, setTurnNavOpen] = useState(false)
  const [assetsOpen, setAssetsOpen] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)

  const advancedSettingsQuery = useQuery({
    queryKey: ['workspace', 'agent', 'settings'],
    queryFn: ({ signal }) => getAdvancedSettings(false, signal),
    staleTime: 60_000,
    retry: false,
  })
  const effectiveMaxSubmitTokens =
    advancedSettingsQuery.data?.settings?.max_submit_tokens ??
    DEFAULT_ADVANCED_SETTINGS.max_submit_tokens
  const artifactSettings = useMemo<ChatMessageArtifactSettings>(
    () => ({
      mindmap: advancedSettingsQuery.data?.settings?.mindmap ?? true,
      chart: advancedSettingsQuery.data?.settings?.chart ?? true,
      webpage: advancedSettingsQuery.data?.settings?.webpage ?? true,
    }),
    [
      advancedSettingsQuery.data?.settings?.chart,
      advancedSettingsQuery.data?.settings?.mindmap,
      advancedSettingsQuery.data?.settings?.webpage,
    ]
  )

  const handleHistoryOpenChange = useCallback((next: boolean) => {
    setHistoryOpen(next)
    if (next) {
      setTurnNavOpen(false)
    }
  }, [])

  const handleTurnNavOpenChange = useCallback((next: boolean) => {
    setTurnNavOpen(next)
    if (next) {
      setHistoryOpen(false)
    }
  }, [])
  const [showScrollTop, setShowScrollTop] = useState(false)
  const [composerCollapsed, setComposerCollapsed] = useState(false)
  const [showScrollBottomExpanded, setShowScrollBottomExpanded] =
    useState(false)
  const [showScrollBottomCompanion, setShowScrollBottomCompanion] =
    useState(false)
  const [composerFocusNonce, setComposerFocusNonce] = useState(0)

  const abortRef = useRef<AbortController | null>(null)
  const sendingLockRef = useRef(false)
  const activeStreamRunRef = useRef(0)
  const activeRetryContextRef = useRef<FailedSendRetryPayload | null>(null)
  const activeServerConvIdRef = useRef<string | null>(null)
  const activeServerAsstIdRef = useRef<string | null>(null)
  const messagesRef = useRef<WorkspaceMessageItem[]>(messages)
  messagesRef.current = messages
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const messageListRef = useRef<HTMLDivElement>(null)
  const isPinnedToBottomRef = useRef(true)
  const lastScrollTopRef = useRef(0)
  const upwardScrollDeltaRef = useRef(0)
  const autoScrollingRef = useRef(false)
  const programmaticScrollRef = useRef<'top' | 'bottom' | null>(null)
  const programmaticTimerRef = useRef<number | null>(null)
  const manualExpandedWhileScrolledRef = useRef(false)
  const composerCollapsedRef = useRef(false)
  composerCollapsedRef.current = composerCollapsed
  const messagesCountRef = useRef(0)
  messagesCountRef.current = messages.length
  const hasComposerDraftRef = useRef(false)
  const lastEpochRef = useRef(props.sessionEpoch)
  const hydratedConvRef = useRef(false)
  const prevModelNameRef = useRef(props.activeModel?.model_name ?? '')
  const activeModelNameRef = useRef(props.activeModel?.model_name ?? '')
  activeModelNameRef.current = props.activeModel?.model_name ?? ''
  const pendingConversationModelRef = useRef<string | null>(null)
  const convLoadSeqRef = useRef(0)
  const onSelectModelRef = useRef(props.onSelectModel)
  onSelectModelRef.current = props.onSelectModel

  const resetScrollControls = useCallback(() => {
    if (programmaticTimerRef.current !== null) {
      window.clearTimeout(programmaticTimerRef.current)
      programmaticTimerRef.current = null
    }
    programmaticScrollRef.current = null
    upwardScrollDeltaRef.current = 0
    manualExpandedWhileScrolledRef.current = false
    setComposerCollapsed(false)
    setShowScrollTop(false)
    setShowScrollBottomExpanded(false)
    setShowScrollBottomCompanion(false)
  }, [])

  // Sync topbar "Back to top" orb visibility with WorkspaceApp topbar.
  useEffect(() => {
    if (typeof window === 'undefined') return
    window.dispatchEvent(
      new CustomEvent('mowan-workspace:chat-scroll-top-visibility', {
        detail: { visible: showScrollTop && messages.length > 0 },
      })
    )
  }, [showScrollTop, messages.length])

  useEffect(() => {
    return () => {
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current)
        programmaticTimerRef.current = null
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('mowan-workspace:chat-scroll-top-visibility', {
            detail: { visible: false },
          })
        )
      }
    }
  }, [])

  useEffect(() => {
    if (messages.length === 0) {
      resetScrollControls()
    }
  }, [messages.length, resetScrollControls])

  useEffect(() => {
    const nextModelName = props.activeModel?.model_name ?? ''
    if (
      prevModelNameRef.current &&
      nextModelName &&
      nextModelName !== prevModelNameRef.current
    ) {
      setCompareOpen(false)
      if (pendingConversationModelRef.current === nextModelName) {
        pendingConversationModelRef.current = null
      } else {
        // User explicitly switched to another model: detach any conversation belonging to the old model
        // so the stage resets cleanly and a page refresh stays on the newly selected model.
        pendingConversationModelRef.current = null
        convLoadSeqRef.current += 1
        activeStreamRunRef.current += 1
        sendingLockRef.current = false
        activeRetryContextRef.current = null
        activeServerConvIdRef.current = null
        activeServerAsstIdRef.current = null
        if (abortRef.current) {
          abortRef.current.abort()
          abortRef.current = null
        }
        setRecoveringRun(false)
        setStreamingMsgId(null)
        setConversation(null)
        setMessages([])
        resetScrollControls()
        if (typeof window !== 'undefined') {
          window.sessionStorage.removeItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY)
          window.dispatchEvent(
            new CustomEvent('mowan-workspace:active-conversation-changed', {
              detail: { conversationId: null },
            })
          )
        }
      }
    }
    prevModelNameRef.current = nextModelName
  }, [props.activeModel?.model_name, resetScrollControls])

  const scrollToBottom = useCallback(() => {
    const el = messagesContainerRef.current
    if (!el) return
    autoScrollingRef.current = true
    el.scrollTop = el.scrollHeight
    lastScrollTopRef.current = el.scrollTop
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight)
    setShowScrollBottomExpanded(false)
    setShowScrollBottomCompanion(false)
    setShowScrollTop(
      messagesCountRef.current > 0 && maxScroll >= SCROLL_TOP_SHOW_THRESHOLD_PX
    )
    if (
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function'
    ) {
      window.requestAnimationFrame(() => {
        autoScrollingRef.current = false
        if (messagesContainerRef.current) {
          lastScrollTopRef.current = messagesContainerRef.current.scrollTop
        }
      })
    } else {
      autoScrollingRef.current = false
    }
  }, [])

  const handleScrollToTop = useCallback(() => {
    const el = messagesContainerRef.current
    if (!el) return
    isPinnedToBottomRef.current = false
    upwardScrollDeltaRef.current = 0
    setShowScrollTop(false)
    if (programmaticTimerRef.current !== null) {
      window.clearTimeout(programmaticTimerRef.current)
    }
    programmaticScrollRef.current = 'top'
    programmaticTimerRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = null
      programmaticTimerRef.current = null
    }, 900)
    smoothScrollElementTo(el, 0)
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight)
    if (maxScroll > 2) {
      const willCollapse =
        maxScroll >= COMPOSER_AUTO_COLLAPSE_DIST_PX &&
        !hasComposerDraftRef.current &&
        !manualExpandedWhileScrolledRef.current
      if (willCollapse) {
        setComposerCollapsed(true)
        const companionThreshold = Math.min(
          Math.max(el.clientHeight * 0.45, COMPANION_BOTTOM_MIN_DIST_PX),
          COMPANION_BOTTOM_MAX_DIST_PX
        )
        setShowScrollBottomCompanion(maxScroll >= companionThreshold)
        setShowScrollBottomExpanded(false)
      } else {
        setShowScrollBottomExpanded(
          maxScroll >= AUTO_SCROLL_BOTTOM_THRESHOLD_PX
        )
        setShowScrollBottomCompanion(false)
      }
    }
  }, [])

  const handleScrollToBottom = useCallback(() => {
    const el = messagesContainerRef.current
    if (!el) return
    isPinnedToBottomRef.current = true
    manualExpandedWhileScrolledRef.current = false
    upwardScrollDeltaRef.current = 0
    setComposerCollapsed(false)
    setShowScrollBottomExpanded(false)
    setShowScrollBottomCompanion(false)
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight)
    if (
      messagesCountRef.current > 0 &&
      maxScroll >= SCROLL_TOP_SHOW_THRESHOLD_PX
    ) {
      setShowScrollTop(true)
    }
    if (programmaticTimerRef.current !== null) {
      window.clearTimeout(programmaticTimerRef.current)
    }
    programmaticScrollRef.current = 'bottom'
    programmaticTimerRef.current = window.setTimeout(() => {
      programmaticScrollRef.current = null
      programmaticTimerRef.current = null
    }, 900)
    smoothScrollElementTo(el, el.scrollHeight)
  }, [])

  const handleExpandComposer = useCallback(() => {
    const el = messagesContainerRef.current
    const maxScroll = el ? Math.max(0, el.scrollHeight - el.clientHeight) : 0
    const distFromBottom = el ? Math.max(0, maxScroll - el.scrollTop) : 0
    manualExpandedWhileScrolledRef.current =
      distFromBottom > COMPOSER_AUTO_EXPAND_DIST_PX
    setComposerCollapsed(false)
    setShowScrollBottomCompanion(false)
    setShowScrollBottomExpanded(
      messagesCountRef.current > 0 &&
        maxScroll > 2 &&
        distFromBottom >= AUTO_SCROLL_BOTTOM_THRESHOLD_PX
    )
    setComposerFocusNonce((n) => n + 1)
  }, [])

  const handleMessagesScroll = useCallback(() => {
    const el = messagesContainerRef.current
    if (!el || autoScrollingRef.current) return
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight)
    const scrollTop = el.scrollTop
    const distanceFromBottom = Math.max(0, maxScroll - scrollTop)
    const delta = scrollTop - lastScrollTopRef.current

    if (distanceFromBottom <= AUTO_SCROLL_BOTTOM_THRESHOLD_PX) {
      isPinnedToBottomRef.current = true
    } else if (delta < -2) {
      isPinnedToBottomRef.current = false
    }

    if (programmaticScrollRef.current === 'bottom') {
      if (distanceFromBottom <= AUTO_SCROLL_BOTTOM_THRESHOLD_PX) {
        programmaticScrollRef.current = null
        if (programmaticTimerRef.current !== null) {
          window.clearTimeout(programmaticTimerRef.current)
          programmaticTimerRef.current = null
        }
      }
      lastScrollTopRef.current = scrollTop
      return
    }

    if (programmaticScrollRef.current === 'top') {
      if (scrollTop <= 2) {
        programmaticScrollRef.current = null
        if (programmaticTimerRef.current !== null) {
          window.clearTimeout(programmaticTimerRef.current)
          programmaticTimerRef.current = null
        }
      }
      setShowScrollTop(false)
      lastScrollTopRef.current = scrollTop
      return
    }

    if (messagesCountRef.current === 0 || maxScroll <= 2) {
      upwardScrollDeltaRef.current = 0
      manualExpandedWhileScrolledRef.current = false
      setShowScrollTop(false)
      setComposerCollapsed(false)
      setShowScrollBottomExpanded(false)
      setShowScrollBottomCompanion(false)
      lastScrollTopRef.current = scrollTop
      return
    }

    // 1. Topbar Back-to-Top orb (matches 雪狼AI: show on scrollDown >= 180px, hide after ~200px upward scroll or < 180px)
    if (scrollTop < SCROLL_TOP_SHOW_THRESHOLD_PX) {
      upwardScrollDeltaRef.current = 0
      setShowScrollTop(false)
    } else if (delta > 0) {
      upwardScrollDeltaRef.current = 0
      setShowScrollTop(true)
    } else if (delta < 0) {
      upwardScrollDeltaRef.current += Math.abs(delta)
      if (upwardScrollDeltaRef.current >= SCROLL_TOP_HIDE_UPWARD_DELTA_PX) {
        setShowScrollTop(false)
      }
    }

    // 2. Auto-collapse / auto-expand composer (matches 雪狼AI: collapse on upward scroll >= 200px if no draft & not manually expanded; auto-expand <= 160px)
    let nextCollapsed = composerCollapsedRef.current
    if (distanceFromBottom <= COMPOSER_AUTO_EXPAND_DIST_PX) {
      nextCollapsed = false
      manualExpandedWhileScrolledRef.current = false
    } else if (
      delta < 0 &&
      distanceFromBottom >= COMPOSER_AUTO_COLLAPSE_DIST_PX &&
      !hasComposerDraftRef.current &&
      !manualExpandedWhileScrolledRef.current
    ) {
      nextCollapsed = true
    }
    if (nextCollapsed !== composerCollapsedRef.current) {
      setComposerCollapsed(nextCollapsed)
    }

    // 3. Back-to-bottom buttons (expanded external ↓ vs collapsed companion ↓ beside ⌨)
    if (nextCollapsed) {
      const companionThreshold = Math.min(
        Math.max(el.clientHeight * 0.45, COMPANION_BOTTOM_MIN_DIST_PX),
        COMPANION_BOTTOM_MAX_DIST_PX
      )
      setShowScrollBottomExpanded(false)
      setShowScrollBottomCompanion(distanceFromBottom >= companionThreshold)
    } else {
      setShowScrollBottomCompanion(false)
      setShowScrollBottomExpanded(
        distanceFromBottom >= AUTO_SCROLL_BOTTOM_THRESHOLD_PX
      )
    }

    lastScrollTopRef.current = scrollTop
  }, [])

  const handleMessagesWheel = useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      const el = messagesContainerRef.current
      if (!el) return
      if (programmaticScrollRef.current !== null) {
        programmaticScrollRef.current = null
        if (programmaticTimerRef.current !== null) {
          window.clearTimeout(programmaticTimerRef.current)
          programmaticTimerRef.current = null
        }
      }
      if (event.deltaY < 0 && el.scrollHeight > el.clientHeight + 2) {
        isPinnedToBottomRef.current = false
      }
    },
    []
  )

  const activeModelName = model?.model_name ?? ''
  const currentDraft = draftsByModel[activeModelName] ?? createEmptyDraft()
  hasComposerDraftRef.current = Boolean(
    currentDraft.text.trim() ||
      currentDraft.attachments.length > 0 ||
      currentDraft.quotedMessage
  )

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
      window.sessionStorage.setItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY, convId)
    } else {
      window.sessionStorage.removeItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY)
    }
    window.dispatchEvent(
      new CustomEvent('mowan-workspace:active-conversation-changed', {
        detail: { conversationId: convId },
      })
    )
  }

  // Refresh / Reconnect Recovery (A6): query server state ONLY — NEVER auto-resend a billable POST!
  const loadConversationFromServer = useCallback(
    async (convId: string, notifyError = false) => {
      const seq = ++convLoadSeqRef.current
      activeStreamRunRef.current += 1
      sendingLockRef.current = false
      activeRetryContextRef.current = null
      activeServerAsstIdRef.current = null
      if (abortRef.current) {
        abortRef.current.abort()
        abortRef.current = null
      }
      setRecoveringRun(false)
      setStreamingMsgId(null)
      try {
        const detail = await getWorkspaceConversation(convId)
        if (seq !== convLoadSeqRef.current) return
        isPinnedToBottomRef.current = true
        resetScrollControls()
        activeServerConvIdRef.current = detail.conversation.id
        const activeId = detail.active_stream_ids?.[0] ?? null
        activeServerAsstIdRef.current = activeId
        setConversation(detail.conversation)
        setMessages((prev) =>
          mergeMessagesPreservingLocalKeys(prev, detail.messages ?? [])
        )
        persistActiveConversationId(detail.conversation.id)
        if (
          detail.conversation.model_name &&
          detail.conversation.model_name !== activeModelNameRef.current
        ) {
          pendingConversationModelRef.current = detail.conversation.model_name
          onSelectModelRef.current?.(detail.conversation.model_name)
        }
        setStreamingMsgId(activeId)
        setRecoveringRun(Boolean(activeId && !abortRef.current))
      } catch (err) {
        if (seq !== convLoadSeqRef.current) return
        if (notifyError) {
          handleServerError(err)
        } else {
          persistActiveConversationId(null)
        }
      }
    },
    [resetScrollControls]
  )

  useEffect(() => {
    if (hydratedConvRef.current || !model) return
    if (typeof window === 'undefined') return
    const savedId = window.sessionStorage.getItem(
      WORKSPACE_ACTIVE_CONV_STORAGE_KEY
    )
    if (!savedId) {
      hydratedConvRef.current = true
      return
    }
    let cancelled = false
    const seq = ++convLoadSeqRef.current
    void getWorkspaceConversation(savedId)
      .then((detail) => {
        if (cancelled || seq !== convLoadSeqRef.current) return
        hydratedConvRef.current = true
        isPinnedToBottomRef.current = true
        resetScrollControls()
        activeServerConvIdRef.current = detail.conversation.id
        const activeId = detail.active_stream_ids?.[0] ?? null
        activeServerAsstIdRef.current = activeId
        setConversation(detail.conversation)
        setMessages(detail.messages ?? [])
        persistActiveConversationId(detail.conversation.id)
        if (detail.conversation.model_name) {
          if (detail.conversation.model_name !== model.model_name) {
            pendingConversationModelRef.current = detail.conversation.model_name
          }
          onSelectModelRef.current?.(detail.conversation.model_name)
        }
        setStreamingMsgId(activeId)
        setRecoveringRun(Boolean(activeId && !abortRef.current))
      })
      .catch(() => {
        if (cancelled || seq !== convLoadSeqRef.current) return
        hydratedConvRef.current = true
        persistActiveConversationId(null)
      })
    return () => {
      cancelled = true
    }
  }, [model, resetScrollControls])

  // Poll live server state when recovering an in-flight background generation after reload or transient disconnect.
  useEffect(() => {
    if (!recoveringRun || !conversation?.id) return
    const convId = conversation.id
    let cancelled = false
    const timer = window.setInterval(() => {
      if (cancelled || abortRef.current) return
      void getWorkspaceConversation(convId)
        .then((detail) => {
          if (cancelled || abortRef.current) return
          activeServerConvIdRef.current = detail.conversation.id
          const activeId = detail.active_stream_ids?.[0] ?? null
          activeServerAsstIdRef.current = activeId
          setConversation(detail.conversation)
          setMessages((prev) =>
            mergeMessagesPreservingLocalKeys(prev, detail.messages ?? [])
          )
          setStreamingMsgId(activeId)
          if (!activeId) {
            setRecoveringRun(false)
            void queryClient.invalidateQueries({
              queryKey: ['workspace', 'conversations'],
            })
          }
        })
        .catch(() => {
          // keep polling transiently until reload/stop settles
        })
    }, 1500)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [recoveringRun, conversation?.id, queryClient])

  // Topbar "+ New Chat" increments sessionEpoch -> reset active conversation cleanly.
  useEffect(() => {
    if (props.sessionEpoch === lastEpochRef.current) return
    lastEpochRef.current = props.sessionEpoch
    convLoadSeqRef.current += 1
    activeStreamRunRef.current += 1
    pendingConversationModelRef.current = null
    sendingLockRef.current = false
    activeRetryContextRef.current = null
    activeServerConvIdRef.current = null
    activeServerAsstIdRef.current = null
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
    setRecoveringRun(false)
    setStreamingMsgId(null)
    setConversation(null)
    setMessages([])
    resetScrollControls()
    persistActiveConversationId(null)
  }, [props.sessionEpoch, resetScrollControls])

  useEffect(() => {
    const onOpenConv = (event: Event) => {
      const convId = (event as CustomEvent<{ conversationId?: string }>).detail
        ?.conversationId
      if (convId) {
        void loadConversationFromServer(convId)
      }
    }
    const onOpenHistory = () => handleHistoryOpenChange(true)
    const onOpenCompare = () => setCompareOpen(true)
    const onOpenAssets = () => setAssetsOpen(true)
    const onAdvSettingsSaved = () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'agent', 'settings'],
      })
    }
    const onFillPrompt = (event: Event) => {
      const detail = (
        event as CustomEvent<{ prompt?: string; modelName?: string }>
      ).detail
      const nextPrompt = detail?.prompt?.trim()
      if (!nextPrompt) return
      const targetModel = detail?.modelName?.trim() || activeModelNameRef.current
      if (
        detail?.modelName &&
        detail.modelName !== activeModelNameRef.current
      ) {
        onSelectModelRef.current?.(detail.modelName)
      }
      if (targetModel) {
        setDraftsByModel((prev) => {
          const base = prev[targetModel] ?? createEmptyDraft()
          return {
            ...prev,
            [targetModel]: {
              ...base,
              text: nextPrompt,
            },
          }
        })
      }
      handleExpandComposer()
    }
    window.addEventListener(EVENT_OPEN_CONVERSATION, onOpenConv)
    window.addEventListener(EVENT_ADVANCED_SETTINGS_SAVED, onAdvSettingsSaved)
    window.addEventListener('mowan-workspace:open-history', onOpenHistory)
    window.addEventListener('mowan-workspace:open-compare', onOpenCompare)
    window.addEventListener('mowan-workspace:open-assets', onOpenAssets)
    window.addEventListener('mowan-workspace:fill-prompt', onFillPrompt)
    window.addEventListener(
      'mowan-workspace:scroll-chat-to-top',
      handleScrollToTop
    )
    return () => {
      window.removeEventListener(EVENT_OPEN_CONVERSATION, onOpenConv)
      window.removeEventListener(
        EVENT_ADVANCED_SETTINGS_SAVED,
        onAdvSettingsSaved
      )
      window.removeEventListener('mowan-workspace:open-history', onOpenHistory)
      window.removeEventListener('mowan-workspace:open-compare', onOpenCompare)
      window.removeEventListener('mowan-workspace:open-assets', onOpenAssets)
      window.removeEventListener('mowan-workspace:fill-prompt', onFillPrompt)
      window.removeEventListener(
        'mowan-workspace:scroll-chat-to-top',
        handleScrollToTop
      )
    }
  }, [
    handleExpandComposer,
    handleHistoryOpenChange,
    handleScrollToTop,
    loadConversationFromServer,
    queryClient,
  ])

  useEffect(() => {
    return () => {
      convLoadSeqRef.current += 1
      activeStreamRunRef.current += 1
      if (abortRef.current) {
        abortRef.current.abort()
        abortRef.current = null
      }
    }
  }, [])

  // Sticky auto-scroll: follow bottom when content overflows/grows unless user actively scrolled up.
  const lastMsg = messages.at(-1)
  const lastActiveToolBytes =
    lastMsg?.meta?.active_tool && typeof lastMsg.meta.active_tool === 'object'
      ? Number(
          (lastMsg.meta.active_tool as { bytes?: unknown }).bytes ?? 0
        )
      : 0
  const lastArtifactsCount = Array.isArray(lastMsg?.meta?.artifacts)
    ? lastMsg.meta.artifacts.length
    : 0
  const lastToolEventsCount = Array.isArray(lastMsg?.meta?.tool_events)
    ? lastMsg.meta.tool_events.length
    : 0
  const autoScrollSignal = `${lastMsg?.id ?? ''}:${lastMsg?.status ?? ''}:${lastMsg?.content.length ?? 0}:${lastMsg?.reasoning_content.length ?? 0}:${lastActiveToolBytes}:${lastArtifactsCount}:${lastToolEventsCount}`

  useLayoutEffect(() => {
    if (messages.length === 0 || !isPinnedToBottomRef.current) return
    scrollToBottom()
  }, [conversation?.id, messages.length, autoScrollSignal, scrollToBottom])

  useEffect(() => {
    const listEl = messageListRef.current
    if (!listEl || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (isPinnedToBottomRef.current) {
        scrollToBottom()
      }
    })
    observer.observe(listEl)
    return () => observer.disconnect()
  }, [messages.length, scrollToBottom])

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
    convId: string | null
    modelName: string
    prompt: string
    attachments: MessageAttachmentRef[]
    quotedMessage: WorkspaceMessageItem | null
    speedTier?: string
    editMessageId?: string
    regenerateMessageId?: string
    reuseClientMessageId?: string
    reuseUserLocalKey?: string
    reuseAsstLocalKey?: string
    preMutationMessages?: WorkspaceMessageItem[]
  }) => {
    if (sendingLockRef.current) return
    sendingLockRef.current = true

    const runSeq = ++convLoadSeqRef.current
    const runId = ++activeStreamRunRef.current
    const clientMsgId = options.reuseClientMessageId || generateClientMessageId()
    const optimisticUserId = `opt_u_${clientMsgId}`
    const optimisticAsstId = `opt_a_${clientMsgId}`
    const userLocalKey = options.reuseUserLocalKey || `lk_u_${clientMsgId}`
    const asstLocalKey = options.reuseAsstLocalKey || `lk_a_${clientMsgId}`
    const existingConvId = options.convId
    const isNewConv = !existingConvId
    const effectiveQuotedMessage = isNewConv ? null : options.quotedMessage
    const nowSec = Math.floor(Date.now() / 1000)

    const isRetryAttempt = Boolean(options.reuseClientMessageId)
    const currentMessagesSnapshot = isRetryAttempt
      ? messagesRef.current
      : resolveBaselineMessages(messagesRef.current)
    const preMutationSnapshot =
      options.editMessageId || options.regenerateMessageId
        ? (options.preMutationMessages ?? currentMessagesSnapshot)
        : undefined
    const turnLookupSource = preMutationSnapshot ?? currentMessagesSnapshot

    const retryPayload: FailedSendRetryPayload = {
      convId: existingConvId,
      modelName: options.modelName,
      prompt: options.prompt,
      attachments: options.attachments,
      quotedMessage: effectiveQuotedMessage,
      speedTier: options.speedTier || '',
      clientMessageId: clientMsgId,
      editMessageId: options.editMessageId,
      regenerateMessageId: options.regenerateMessageId,
      userLocalKey,
      optimisticUserId,
      preMutationMessages: preMutationSnapshot,
    }
    activeRetryContextRef.current = retryPayload

    const quotedPreview = effectiveQuotedMessage?.content
      ? effectiveQuotedMessage.content.trim().slice(0, 300)
      : ''

    const nextTurnIndex = (() => {
      if (options.editMessageId) {
        const target = turnLookupSource.find(
          (m) => m.id === options.editMessageId
        )
        if (target) return target.turn_index
      }
      if (options.regenerateMessageId) {
        const target = turnLookupSource.find(
          (m) => m.id === options.regenerateMessageId
        )
        if (target) return target.turn_index
      }
      return (
        (isNewConv
          ? []
          : currentMessagesSnapshot.filter(
              (m) => !m.meta?._optimistic && !m.id.startsWith('opt_')
            )
        ).reduce((max, m) => Math.max(max, m.turn_index), 0) + 1
      )
    })()

    const optimisticUserMsg: WorkspaceMessageItem = {
      id: optimisticUserId,
      local_key: userLocalKey,
      conversation_id: existingConvId ?? '',
      user_id: 0,
      turn_index: nextTurnIndex,
      role: 'user',
      status: 'complete',
      client_message_id: clientMsgId,
      origin_message_id: optimisticUserId,
      content: options.prompt,
      reasoning_content: '',
      attachments: options.attachments,
      meta: {
        _optimistic: true,
        ...(quotedPreview ? { quoted_message_preview: quotedPreview } : {}),
        ...(options.speedTier ? { speed_tier: options.speedTier } : {}),
      },
      prompt_tokens: 0,
      completion_tokens: 0,
      reasoning_tokens: 0,
      total_tokens: 0,
      quota_cost: 0,
      channel_id: 0,
      channel_name: '',
      model_name: options.modelName,
      latency_ms: 0,
      created_at: nowSec,
      updated_at: nowSec,
    }

    const optimisticAsstMsg: WorkspaceMessageItem = {
      id: optimisticAsstId,
      local_key: asstLocalKey,
      conversation_id: existingConvId ?? '',
      user_id: 0,
      turn_index: nextTurnIndex,
      role: 'assistant',
      status: 'pending',
      origin_message_id: optimisticAsstId,
      content: '',
      reasoning_content: '',
      attachments: [],
      meta: {
        _optimistic: true,
        stream_phase: 'connecting',
        ...(options.speedTier ? { speed_tier: options.speedTier } : {}),
      },
      prompt_tokens: 0,
      completion_tokens: 0,
      reasoning_tokens: 0,
      total_tokens: 0,
      quota_cost: 0,
      channel_id: 0,
      channel_name: '',
      model_name: options.modelName,
      latency_ms: 0,
      created_at: nowSec,
      updated_at: nowSec,
    }

    const ctrl = new AbortController()
    abortRef.current = ctrl
    activeServerConvIdRef.current = existingConvId
    activeServerAsstIdRef.current = null
    isPinnedToBottomRef.current = true
    setComposerCollapsed(false)
    setRecoveringRun(false)
    setStreamingMsgId(optimisticAsstId)

    // Synchronously insert optimistic bubbles in the exact click/Enter frame (0ms perceived latency)
    setMessages((prev) => {
      let next: WorkspaceMessageItem[]
      if (isNewConv) {
        next = []
      } else if (isRetryAttempt) {
        next = [...prev]
      } else {
        // Strip stale unpersisted failed optimistic turns (and restore any uncleaned preMutation snapshot)
        // before starting a fresh turn so turn_index never collides with persisted history.
        next = [...resolveBaselineMessages(prev)]
      }
      next = next.filter(
        (m) =>
          m.local_key !== userLocalKey &&
          m.local_key !== asstLocalKey &&
          m.id !== optimisticUserId &&
          m.id !== optimisticAsstId
      )
      if (options.editMessageId) {
        const target =
          next.find((m) => m.id === options.editMessageId) ??
          preMutationSnapshot?.find((m) => m.id === options.editMessageId)
        if (target) {
          next = next.filter((m) => m.turn_index < target.turn_index)
          next.push({
            ...target,
            content: options.prompt,
            attachments: options.attachments,
            meta: {
              ...target.meta,
              _optimistic: true,
            },
          })
          next.push(optimisticAsstMsg)
          return next
        }
      } else if (options.regenerateMessageId) {
        const target = next.find((m) => m.id === options.regenerateMessageId)
        if (target) {
          next = next.filter(
            (m) =>
              m.turn_index < target.turn_index ||
              (m.turn_index === target.turn_index && m.role === 'user')
          )
          next.push(optimisticAsstMsg)
          return next
        }
        // Retry after a failed regenerate where the original assistant bubble was already truncated
        const fallbackTurn = preMutationSnapshot?.find(
          (m) => m.id === options.regenerateMessageId
        )?.turn_index
        if (fallbackTurn !== undefined) {
          next = next.filter(
            (m) =>
              m.turn_index < fallbackTurn ||
              (m.turn_index === fallbackTurn && m.role === 'user')
          )
          next.push(optimisticAsstMsg)
          return next
        }
      }
      next.push(optimisticUserMsg, optimisticAsstMsg)
      return next
    })

    let liveConvId = existingConvId ?? ''
    let liveAsstId = ''
    let turnStartedReceived = false
    let terminalEventReceived = false
    let transitionedToRecovery = false
    const attachmentIds = options.attachments.map((a) => a.asset_id)

    const onStreamEvent = (ev: {
      event: string
      data: Record<string, unknown>
    }) => {
      if (
        runSeq !== convLoadSeqRef.current ||
        runId !== activeStreamRunRef.current
      ) {
        return
      }
      const d = ev.data

      if (ev.event === 'turn_started') {
        turnStartedReceived = true
        activeRetryContextRef.current = null
        const alreadyStreaming = Boolean(d.already_streaming)
        const isIdempotentReplay = Boolean(d.idempotent_replay)
        const serverConv = d.conversation as
          | WorkspaceConversationItem
          | undefined
        const serverConvId =
          (typeof d.conversation_id === 'string' && d.conversation_id) ||
          serverConv?.id ||
          liveConvId
        const userMsg = d.user_message as WorkspaceMessageItem | undefined
        const asstMsg = d.assistant_message as WorkspaceMessageItem | undefined
        const title =
          typeof d.conversation_title === 'string'
            ? d.conversation_title
            : undefined

        if (serverConvId) {
          liveConvId = serverConvId
          activeServerConvIdRef.current = serverConvId
          persistActiveConversationId(serverConvId)
        }
        if (serverConv) {
          setConversation(serverConv)
          if (
            serverConv.model_name &&
            serverConv.model_name !== activeModelNameRef.current
          ) {
            pendingConversationModelRef.current = serverConv.model_name
            onSelectModelRef.current?.(serverConv.model_name)
          } else if (isNewConv) {
            onSelectModelRef.current?.(serverConv.model_name)
          }
        } else if (serverConvId && isNewConv) {
          setConversation({
            id: serverConvId,
            user_id: userMsg?.user_id ?? 0,
            model_name: options.modelName,
            title: title || options.prompt.slice(0, 40),
            pinned: false,
            system_prompt: '',
            speed_tier: options.speedTier || '',
            routing_strategy: '',
            channel_id: 0,
            meta: {},
            last_message_at: nowSec,
            created_at: nowSec,
            updated_at: nowSec,
          })
          onSelectModelRef.current?.(options.modelName)
        } else if (title) {
          setConversation((prev) => (prev ? { ...prev, title } : prev))
        }

        if (asstMsg) {
          liveAsstId = asstMsg.id
          activeServerAsstIdRef.current = asstMsg.id
          if (alreadyStreaming && serverConvId) {
            transitionedToRecovery = true
            setStreamingMsgId(asstMsg.id)
            setRecoveringRun(true)
          } else {
            setStreamingMsgId(asstMsg.id)
          }
        } else if (alreadyStreaming && serverConvId) {
          transitionedToRecovery = true
          setRecoveringRun(true)
        }

        setMessages((prev) => {
          let next = [...prev]
          if (options.editMessageId && userMsg) {
            next = next.filter(
              (m) =>
                m.turn_index < userMsg.turn_index ||
                m.id === optimisticAsstId ||
                m.local_key === asstLocalKey
            )
            const asstIdx = next.findIndex(
              (m) => m.id === optimisticAsstId || m.local_key === asstLocalKey
            )
            const existingEditUser = prev.find((m) => m.id === userMsg.id)
            const reconciledUser: WorkspaceMessageItem = {
              ...userMsg,
              local_key:
                existingEditUser?.local_key ?? userMsg.local_key ?? userMsg.id,
            }
            if (asstIdx >= 0) {
              next.splice(asstIdx, 0, reconciledUser)
            } else {
              next.push(reconciledUser)
            }
          } else if (options.regenerateMessageId && userMsg) {
            next = next.filter(
              (m) =>
                m.turn_index < userMsg.turn_index ||
                (m.turn_index === userMsg.turn_index && m.role === 'user') ||
                m.id === optimisticAsstId ||
                m.local_key === asstLocalKey
            )
          } else if (userMsg) {
            const optUserIdx = next.findIndex(
              (m) => m.id === optimisticUserId || m.local_key === userLocalKey
            )
            const reconciledUser: WorkspaceMessageItem = {
              ...userMsg,
              local_key: userLocalKey,
            }
            if (optUserIdx >= 0) {
              next[optUserIdx] = reconciledUser
            } else if (!next.some((m) => m.id === userMsg.id)) {
              next.push(reconciledUser)
            }
          }

          if (asstMsg) {
            const optAsstIdx = next.findIndex(
              (m) => m.id === optimisticAsstId || m.local_key === asstLocalKey
            )
            const initialContent = isIdempotentReplay ? '' : asstMsg.content
            const initialReasoning = isIdempotentReplay
              ? ''
              : asstMsg.reasoning_content
            const reconciledAsst: WorkspaceMessageItem = {
              ...asstMsg,
              content: initialContent,
              reasoning_content: initialReasoning,
              local_key: asstLocalKey,
              meta: {
                ...asstMsg.meta,
                ...(initialContent
                  ? { stream_phase: undefined }
                  : { stream_phase: 'thinking' }),
              },
            }
            if (optAsstIdx >= 0) {
              next[optAsstIdx] = reconciledAsst
            } else if (!next.some((m) => m.id === asstMsg.id)) {
              next.push(reconciledAsst)
            }
          }
          return next
        })
        return
      }

      if (ev.event === 'status') {
        const id = String(d.message_id || liveAsstId || optimisticAsstId)
        const phase = typeof d.phase === 'string' ? d.phase : undefined
        setMessages((prev) =>
          prev.map((m) =>
            m.id === id
              ? {
                  ...m,
                  meta: { ...m.meta, stream_phase: phase },
                }
              : m
          )
        )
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
                  meta: m.meta?.stream_phase
                    ? { ...m.meta, stream_phase: undefined }
                    : m.meta,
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
          prev.map((m) => {
            if (m.id !== id) return m
            const nextMeta =
              m.meta?.active_tool || m.meta?.stream_phase
                ? { ...m.meta, active_tool: undefined, stream_phase: undefined }
                : m.meta
            return {
              ...m,
              content: (m.content || '') + delta,
              meta: nextMeta,
            }
          })
        )
        return
      }

      if (ev.event === 'tool_call_progress') {
        const id = String(d.message_id || liveAsstId)
        setMessages((prev) =>
          prev.map((m) =>
            m.id === id
              ? {
                  ...m,
                  meta: {
                    ...m.meta,
                    stream_phase: undefined,
                    active_tool: {
                      id: typeof d.tool_id === 'string' ? d.tool_id : undefined,
                      name: typeof d.name === 'string' ? d.name : 'tool',
                      bytes: Number(d.bytes ?? 0),
                      status: 'generating',
                    },
                  },
                }
              : m
          )
        )
        return
      }

      if (ev.event === 'tool_call') {
        const id = String(d.message_id || liveAsstId)
        setMessages((prev) =>
          prev.map((m) =>
            m.id === id
              ? {
                  ...m,
                  meta: {
                    ...m.meta,
                    stream_phase: undefined,
                    active_tool: {
                      id: typeof d.tool_id === 'string' ? d.tool_id : undefined,
                      name: typeof d.name === 'string' ? d.name : 'tool',
                      display_args:
                        typeof d.display_args === 'string'
                          ? d.display_args
                          : undefined,
                      status: 'running',
                    },
                  },
                }
              : m
          )
        )
        return
      }

      if (ev.event === 'usage') {
        const id = String(d.message_id || liveAsstId)
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== id) return m
            const nextMeta = { ...m.meta }
            if (
              typeof d.cache_read_tokens === 'number' &&
              d.cache_read_tokens > 0
            ) {
              nextMeta.cache_read_tokens = d.cache_read_tokens
            }
            if (
              typeof d.cache_creation_tokens === 'number' &&
              d.cache_creation_tokens > 0
            ) {
              nextMeta.cache_creation_tokens = d.cache_creation_tokens
            }
            if (typeof d.relay_protocol === 'string' && d.relay_protocol) {
              nextMeta.relay_protocol = d.relay_protocol
            }
            return {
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
              meta: nextMeta,
            }
          })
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
                active_tool: undefined,
                tool_events: [
                  ...existing,
                  {
                    id: d.tool_id,
                    name: d.name,
                    summary: d.summary,
                    display_args: d.display_args,
                    item_count: d.item_count,
                    sources: d.sources,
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
        terminalEventReceived = true
        const finalMsg = d.message as WorkspaceMessageItem | undefined
        if (finalMsg) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === finalMsg.id
                ? {
                    ...finalMsg,
                    local_key: m.local_key ?? asstLocalKey,
                    meta: {
                      ...m.meta,
                      ...finalMsg.meta,
                      active_tool: undefined,
                      stream_phase: undefined,
                    },
                  }
                : m
            )
          )
        } else if (ev.event === 'error') {
          const errTargetId = String(
            d.message_id || liveAsstId || optimisticAsstId
          )
          const errText =
            typeof d.error === 'string' && d.error
              ? d.error
              : t('workspace.chat.statusError')
          setMessages((prev) =>
            prev.map((m) =>
              m.id === errTargetId || m.local_key === asstLocalKey
                ? {
                    ...m,
                    status: 'error',
                    meta: {
                      ...m.meta,
                      active_tool: undefined,
                      stream_phase: undefined,
                      error_message: errText,
                    },
                  }
                : m
            )
          )
        } else if (ev.event === 'done' && !liveAsstId) {
          // Edge case: idempotent replay of a turn whose assistant message was deleted -> drop blank placeholder.
          setMessages((prev) =>
            prev.filter(
              (m) => m.id !== optimisticAsstId && m.local_key !== asstLocalKey
            )
          )
        }
        activeServerAsstIdRef.current = null
        setStreamingMsgId(null)
        void queryClient.invalidateQueries({
          queryKey: ['workspace', 'conversations'],
        })
      }
    }

    try {
      if (!existingConvId) {
        await streamNewConversationMessage(
          {
            model_name: options.modelName,
            prompt: options.prompt,
            client_message_id: clientMsgId,
            attachment_ids:
              attachmentIds.length > 0 ? attachmentIds : undefined,
            speed_tier: options.speedTier || undefined,
          },
          onStreamEvent,
          ctrl.signal
        )
      } else {
        await streamConversationMessage(
          existingConvId,
          {
            prompt: options.prompt,
            client_message_id: clientMsgId,
            attachment_ids:
              attachmentIds.length > 0 ? attachmentIds : undefined,
            quoted_message_id: effectiveQuotedMessage?.id,
            speed_tier: options.speedTier || undefined,
            edit_message_id: options.editMessageId,
            regenerate_message_id: options.regenerateMessageId,
          },
          onStreamEvent,
          ctrl.signal
        )
      }
      // Guard against silent proxy EOF / truncated 200 stream without any terminal event.
      if (
        runSeq === convLoadSeqRef.current &&
        runId === activeStreamRunRef.current &&
        !terminalEventReceived &&
        !transitionedToRecovery &&
        !ctrl.signal.aborted
      ) {
        throw new Error(t('workspace.chat.statusError'))
      }
    } catch (err) {
      if (
        runSeq !== convLoadSeqRef.current ||
        runId !== activeStreamRunRef.current
      ) {
        return
      }
      if (ctrl.signal.aborted) {
        if (!turnStartedReceived && preMutationSnapshot) {
          setMessages(preMutationSnapshot)
        } else {
          const targetId = liveAsstId || optimisticAsstId
          setMessages((prev) =>
            prev.map((m) =>
              m.id === targetId &&
              (m.status === 'streaming' || m.status === 'pending')
                ? {
                    ...m,
                    status: 'interrupted',
                    meta: {
                      ...m.meta,
                      active_tool: undefined,
                      stream_phase: undefined,
                      ...(!turnStartedReceived
                        ? { _retry_payload: retryPayload }
                        : {}),
                    },
                  }
                : m
            )
          )
        }
      } else if (!turnStartedReceived) {
        const errText = getServerErrorMessage(
          err,
          t('workspace.chat.statusError')
        )
        setMessages((prev) =>
          prev.map((m) =>
            m.id === optimisticAsstId || m.local_key === asstLocalKey
              ? {
                  ...m,
                  status: 'error',
                  meta: {
                    ...m.meta,
                    active_tool: undefined,
                    stream_phase: undefined,
                    error_message: errText,
                    _retry_payload: retryPayload,
                  },
                }
              : m
          )
        )
        handleServerError(err)
      } else if (liveConvId) {
        // Transient network/proxy drop after turn_started: check if the detached server run is still completing cleanly!
        try {
          const detail = await getWorkspaceConversation(liveConvId)
          if (
            runSeq !== convLoadSeqRef.current ||
            runId !== activeStreamRunRef.current
          ) {
            return
          }
          activeServerConvIdRef.current = detail.conversation.id
          setConversation(detail.conversation)
          setMessages((prev) =>
            mergeMessagesPreservingLocalKeys(prev, detail.messages ?? [])
          )
          const activeId = detail.active_stream_ids?.[0] ?? null
          activeServerAsstIdRef.current = activeId
          if (activeId) {
            transitionedToRecovery = true
            setStreamingMsgId(activeId)
            setRecoveringRun(true)
          } else {
            const latest = detail.messages?.find((m) => m.id === liveAsstId)
            if (!latest || latest.status === 'error') {
              handleServerError(err)
            }
          }
        } catch {
          if (
            runSeq !== convLoadSeqRef.current ||
            runId !== activeStreamRunRef.current
          ) {
            return
          }
          if (liveAsstId) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === liveAsstId &&
                (m.status === 'streaming' || m.status === 'pending')
                  ? {
                      ...m,
                      status: 'interrupted',
                      meta: {
                        ...m.meta,
                        active_tool: undefined,
                        stream_phase: undefined,
                      },
                    }
                  : m
              )
            )
          }
          handleServerError(err)
        }
      } else {
        handleServerError(err)
      }
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null
      }
      if (
        runSeq === convLoadSeqRef.current &&
        runId === activeStreamRunRef.current
      ) {
        sendingLockRef.current = false
        activeRetryContextRef.current = null
        if (!transitionedToRecovery) {
          activeServerAsstIdRef.current = null
          setStreamingMsgId(null)
        }
      }
    }
  }

  const handleSend = () => {
    if (sendingLockRef.current || streamingMsgId !== null) return
    const trimmed = currentDraft.text.trim()
    if (!trimmed && currentDraft.attachments.length === 0) return

    const existingConv =
      conversation && conversation.model_name === model.model_name
        ? conversation
        : null
    const attachments = [...currentDraft.attachments]
    const quotedMessage = currentDraft.quotedMessage
    const speedTier = currentDraft.speedTier

    // Clear composer draft synchronously in the same frame (keeping speedTier)
    updateCurrentDraft((prev) => ({
      ...createEmptyDraft(),
      speedTier: prev.speedTier,
    }))

    if (!existingConv && conversation) {
      setConversation(null)
      persistActiveConversationId(null)
    }

    void startStreamExecution({
      convId: existingConv?.id ?? null,
      modelName: model.model_name,
      prompt: trimmed,
      attachments,
      quotedMessage,
      speedTier,
    })
  }

  const handleStop = async () => {
    const stopRunId = ++activeStreamRunRef.current
    const activeId = activeServerAsstIdRef.current || streamingMsgId
    const convId = activeServerConvIdRef.current || conversation?.id
    const isServerMsg = Boolean(activeId && !activeId.startsWith('opt_a_'))
    const pendingRetryCtx = activeRetryContextRef.current
    activeRetryContextRef.current = null
    activeServerAsstIdRef.current = null
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
    sendingLockRef.current = false
    setRecoveringRun(false)
    setStreamingMsgId(null)
    if (!isServerMsg && activeId) {
      const earlySnapshot = pendingRetryCtx?.preMutationMessages
      if (earlySnapshot) {
        setMessages((prev) =>
          canSafelyRestoreSnapshot(prev, earlySnapshot)
            ? earlySnapshot
            : prev.filter((m) => m.id !== activeId)
        )
        return
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === activeId &&
          (m.status === 'streaming' || m.status === 'pending')
            ? {
                ...m,
                status: 'interrupted',
                meta: {
                  ...m.meta,
                  active_tool: undefined,
                  stream_phase: undefined,
                  ...(pendingRetryCtx ? { _retry_payload: pendingRetryCtx } : {}),
                },
              }
            : m
        )
      )
      return
    }
    if (convId && activeId && isServerMsg) {
      // Optimistically mark interrupted immediately so rapid send-after-stop never leaves a stale streaming badge.
      setMessages((prev) =>
        prev.map((m) =>
          m.id === activeId &&
          (m.status === 'streaming' || m.status === 'pending')
            ? {
                ...m,
                status: 'interrupted',
                meta: {
                  ...m.meta,
                  active_tool: undefined,
                  stream_phase: undefined,
                },
              }
            : m
        )
      )
      await stopWorkspaceMessageStream(convId, activeId).catch(() => {
        // best effort
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'conversations'],
      })
      if (stopRunId === activeStreamRunRef.current) {
        await loadConversationFromServer(convId)
      }
    }
  }

  const handleEditResend = async (
    msg: WorkspaceMessageItem,
    newPrompt: string
  ) => {
    if (!conversation || sendingLockRef.current || streamingMsgId !== null) return
    await startStreamExecution({
      convId: conversation.id,
      modelName: conversation.model_name || model.model_name,
      prompt: newPrompt,
      attachments: msg.attachments ?? [],
      quotedMessage: null,
      speedTier: currentDraft.speedTier,
      editMessageId: msg.id,
    })
  }

  const handleRegenerate = async (msg: WorkspaceMessageItem) => {
    if (!conversation || sendingLockRef.current || streamingMsgId !== null) return
    await startStreamExecution({
      convId: conversation.id,
      modelName: conversation.model_name || model.model_name,
      prompt: '',
      attachments: [],
      quotedMessage: null,
      speedTier: currentDraft.speedTier,
      regenerateMessageId: msg.id,
    })
  }

  const handleRetryFailedSend = (msg: WorkspaceMessageItem) => {
    if (sendingLockRef.current || streamingMsgId !== null) return
    const retry = msg.meta?._retry_payload as FailedSendRetryPayload | undefined
    if (!retry) return
    const pairedUser = messages.find(
      (m) =>
        (retry.optimisticUserId && m.id === retry.optimisticUserId) ||
        (retry.userLocalKey && m.local_key === retry.userLocalKey) ||
        (m.role === 'user' &&
          m.turn_index === msg.turn_index &&
          Boolean(m.meta?._optimistic))
    )
    void startStreamExecution({
      convId: retry.convId,
      modelName: retry.modelName,
      prompt: retry.prompt,
      attachments: retry.attachments,
      quotedMessage: retry.quotedMessage,
      speedTier: retry.speedTier,
      editMessageId: retry.editMessageId,
      regenerateMessageId: retry.regenerateMessageId,
      reuseClientMessageId: retry.clientMessageId,
      reuseUserLocalKey: retry.userLocalKey ?? pairedUser?.local_key,
      reuseAsstLocalKey: msg.local_key,
      preMutationMessages: retry.preMutationMessages,
    })
  }

  const handleRestoreFailedDraft = (msg: WorkspaceMessageItem) => {
    if (sendingLockRef.current || streamingMsgId !== null) return
    const retry = msg.meta?._retry_payload as FailedSendRetryPayload | undefined
    if (!retry) return
    if (retry.regenerateMessageId) {
      const snapshot = retry.preMutationMessages
      setMessages((prev) =>
        snapshot && canSafelyRestoreSnapshot(prev, snapshot)
          ? snapshot
          : prev.filter((m) => m.id !== msg.id)
      )
      return
    }
    const targetModel = retry.modelName || activeModelName
    if (targetModel) {
      setDraftsByModel((prev) => ({
        ...prev,
        [targetModel]: {
          text: retry.prompt,
          attachments: retry.attachments,
          speedTier: retry.speedTier || prev[targetModel]?.speedTier || '',
          quotedMessage: retry.quotedMessage,
        },
      }))
    }
    const snapshot = retry.preMutationMessages
    setMessages((prev) => {
      if (snapshot && canSafelyRestoreSnapshot(prev, snapshot)) {
        return snapshot
      }
      return prev.filter((m) => {
        if (m.id === msg.id) return false
        if (
          !retry.editMessageId &&
          !retry.regenerateMessageId &&
          ((retry.optimisticUserId && m.id === retry.optimisticUserId) ||
            (retry.userLocalKey && m.local_key === retry.userLocalKey) ||
            (m.role === 'user' &&
              m.turn_index === msg.turn_index &&
              Boolean(m.meta?._optimistic)))
        ) {
          return false
        }
        return true
      })
    })
    handleExpandComposer()
  }

  const handleDeleteMessage = async (msg: WorkspaceMessageItem) => {
    if (msg.meta?._optimistic || msg.id.startsWith('opt_')) {
      const retry = msg.meta?._retry_payload as
        | FailedSendRetryPayload
        | undefined
      const snapshot = retry?.preMutationMessages
      setMessages((prev) => {
        if (
          snapshot &&
          !sendingLockRef.current &&
          streamingMsgId === null &&
          canSafelyRestoreSnapshot(prev, snapshot)
        ) {
          return snapshot
        }
        return prev.filter((item) => {
          if (item.id === msg.id) return false
          if (
            msg.role === 'assistant' &&
            !retry?.editMessageId &&
            !retry?.regenerateMessageId &&
            ((retry?.optimisticUserId && item.id === retry.optimisticUserId) ||
              (retry?.userLocalKey && item.local_key === retry.userLocalKey) ||
              (item.role === 'user' &&
                item.turn_index === msg.turn_index &&
                Boolean(item.meta?._optimistic)))
          ) {
            return false
          }
          return true
        })
      })
      return
    }
    if (!conversation) return
    try {
      await deleteWorkspaceMessage(conversation.id, msg.id)
      setMessages((prev) =>
        prev
          .filter((item) => item.id !== msg.id)
          .map((item) => {
            const retry = item.meta?._retry_payload as
              | FailedSendRetryPayload
              | undefined
            if (!retry?.preMutationMessages) return item
            return {
              ...item,
              meta: {
                ...item.meta,
                _retry_payload: {
                  ...retry,
                  preMutationMessages: retry.preMutationMessages.filter(
                    (s) => s.id !== msg.id
                  ),
                },
              },
            }
          })
      )
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'conversations'],
      })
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
        prev
          .filter((m) => !turnIndices.includes(m.turn_index))
          .map((item) => {
            const retry = item.meta?._retry_payload as
              | FailedSendRetryPayload
              | undefined
            if (!retry?.preMutationMessages) return item
            return {
              ...item,
              meta: {
                ...item.meta,
                _retry_payload: {
                  ...retry,
                  preMutationMessages: retry.preMutationMessages.filter(
                    (s) => !turnIndices.includes(s.turn_index)
                  ),
                },
              },
            }
          })
      )
      void queryClient.invalidateQueries({
        queryKey: ['workspace', 'conversations'],
      })
      toast.success(t('workspace.history.turnsDeletedToast'))
    } catch (err) {
      handleServerError(err)
    }
  }

  const handleJumpToTurn = (turnIndex: number) => {
    const container = messagesContainerRef.current
    if (!container) return
    isPinnedToBottomRef.current = false
    const target = container.querySelector<HTMLElement>(
      `[data-turn-index="${turnIndex}"]`
    )
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleSelectConversation = (conv: WorkspaceConversationItem) => {
    if (conv.model_name !== model.model_name && props.onSelectModel) {
      pendingConversationModelRef.current = conv.model_name
      props.onSelectModel(conv.model_name)
    } else if (conv.model_name && props.onSelectModel) {
      props.onSelectModel(conv.model_name)
    }
    void loadConversationFromServer(conv.id, true)
  }

  const handleNewConversation = () => {
    convLoadSeqRef.current += 1
    activeStreamRunRef.current += 1
    pendingConversationModelRef.current = null
    sendingLockRef.current = false
    activeRetryContextRef.current = null
    activeServerConvIdRef.current = null
    activeServerAsstIdRef.current = null
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
    setRecoveringRun(false)
    setStreamingMsgId(null)
    setConversation(null)
    setMessages([])
    resetScrollControls()
    persistActiveConversationId(null)
  }

  const activeModelObj: WorkspaceModelItem =
    chatModels.find((m) => m.model_name === conversation?.model_name) ?? model

  let latestAssistantMsgId: string | null = null
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === 'assistant') {
      latestAssistantMsgId = messages[i].id
      break
    }
  }

  return (
    <div
      data-testid='cloud-chat-stage'
      className='chat-layout chat-container'
      data-v-45502dfd=''
    >
      {/* Left History Drawer + Prototype Vertical Pull Rail (A8, single-model chat only) */}
      {!compareOpen ? (
        <HistoryDrawer
          open={historyOpen}
          onOpenChange={handleHistoryOpenChange}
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
      ) : null}

      {/* Center Prototype `.chat-stage.main-content` */}
      <div className='chat-stage main-content' data-v-45502dfd=''>
        {/* Centered Welcome Brand Hero when conversation is empty */}
        {messages.length === 0 ? (
          <div className='top-model-info' data-v-45502dfd=''>
            <ChatModelHero model={model} />
          </div>
        ) : null}

        {/* Prototype Top-Center Floating Clickable Model Chip (W-45) */}
        <button
          type='button'
          data-testid='chat-model-chip'
          className='moxing-biaoqian model-chip is-clickable'
          data-v-f9656665=''
          data-v-45502dfd=''
          title={`${model.display_name} · ${t('workspace.guide.title')}`}
          onClick={props.onOpenGuide}
        >
          <span className='mxbq-icon-wrap' data-v-f9656665=''>
            <span className='mxbq-icon mxbq-icon-svg' data-v-f9656665=''>
              <ModelAvatar
                iconUrl={model.icon_url}
                displayName={model.display_name}
                modelName={model.model_name}
                vendor={model.vendor}
                size='small'
              />
            </span>
          </span>
          <span className='mxbq-name' data-v-f9656665=''>
            {model.display_name}
          </span>
        </button>

        {/* Background Run Recovery Banner (W-51) */}
        {recoveringRun ? (
          <div
            data-testid='chat-recovering-banner'
            role='status'
            aria-live='polite'
            className='border-border bg-card/90 text-foreground mx-auto mt-12 mb-1 flex w-fit items-center gap-2 rounded-full border px-3 py-1 text-xs shadow-sm backdrop-blur-sm'
          >
            <Loader2
              size={13}
              className='text-primary animate-spin'
              aria-hidden='true'
            />
            <span>{t('workspace.chat.recoveringRunStatus')}</span>
          </div>
        ) : null}

        {/* Scrollable Message List */}
        <div
          ref={messagesContainerRef}
          data-testid='chat-scroll-container'
          className='chat-scroll'
          onScroll={handleMessagesScroll}
          onWheel={handleMessagesWheel}
        >
          {messages.length > 0 ? (
            <div ref={messageListRef} className='message-list'>
              {messages.map((msg) => (
                <ChatMessageCard
                  key={msg.local_key ?? msg.id}
                  message={msg}
                  model={activeModelObj}
                  privacyMode={props.prefs.privacy_mode}
                  isStreaming={streamingMsgId === msg.id}
                  isLatestAssistant={msg.id === latestAssistantMsgId}
                  artifactSettings={artifactSettings}
                  onQuote={(target) => {
                    updateCurrentDraft((prev) => ({
                      ...prev,
                      quotedMessage: target,
                    }))
                    handleExpandComposer()
                  }}
                  onEditResend={(target, newPrompt) =>
                    void handleEditResend(target, newPrompt)
                  }
                  onRegenerate={(target) => void handleRegenerate(target)}
                  onDelete={(target) => void handleDeleteMessage(target)}
                  onRetryFailedSend={handleRetryFailedSend}
                  onRestoreFailedDraft={handleRestoreFailedDraft}
                />
              ))}
              <div ref={messagesEndRef} />
            </div>
          ) : null}
        </div>

        {/* Collapsed Composer Bottom Floating Controls (`⌨` Expand + companion `↓` Back to Bottom, matches 雪狼AI) */}
        <div
          className={cn(
            'ws-collapsed-composer-fabs',
            composerCollapsed && 'is-visible',
            showScrollBottomCompanion && 'has-companion'
          )}
          aria-hidden={!composerCollapsed}
        >
          <button
            type='button'
            data-testid='composer-expand-fab'
            className='ws-composer-fab ws-composer-fab-keyboard'
            aria-label={t('workspace.chat.expandComposerAria')}
            title={t('workspace.chat.expandComposerAria')}
            tabIndex={composerCollapsed ? 0 : -1}
            onClick={handleExpandComposer}
          >
            <Keyboard size={20} strokeWidth={2.2} aria-hidden='true' />
          </button>

          <button
            type='button'
            data-testid='chat-scroll-bottom-companion'
            className={cn(
              'ws-composer-fab ws-composer-fab-bottom',
              composerCollapsed && showScrollBottomCompanion && 'is-visible'
            )}
            aria-label={t('workspace.chat.scrollToBottomAria')}
            title={t('workspace.chat.scrollToBottomAria')}
            aria-hidden={!composerCollapsed || !showScrollBottomCompanion}
            tabIndex={composerCollapsed && showScrollBottomCompanion ? 0 : -1}
            onClick={handleScrollToBottom}
          >
            <ArrowDownToLine size={20} strokeWidth={2.3} aria-hidden='true' />
          </button>
        </div>

        {/* Prototype Floating Composer Dock (smooth bottom-center scale + fade collapse/expand animation) */}
        <div
          data-testid='chat-composer-dock'
          data-collapsed={composerCollapsed}
          className={cn(
            'ws-chat-composer-dock',
            composerCollapsed && 'is-collapsed'
          )}
          aria-hidden={composerCollapsed}
        >
          <ChatComposer
            model={model}
            conversationId={conversation?.id ?? null}
            draft={currentDraft}
            enterToSend={props.prefs.enter_to_send}
            isStreaming={streamingMsgId !== null}
            canCompare={chatModels.length >= 2}
            maxSubmitTokens={effectiveMaxSubmitTokens}
            collapsed={composerCollapsed}
            focusNonce={composerFocusNonce}
            showScrollToBottom={showScrollBottomExpanded}
            onScrollToBottom={handleScrollToBottom}
            onDraftChange={updateCurrentDraft}
            onToggleEnterToSend={props.onToggleEnterToSend}
            onSend={() => void handleSend()}
            onStop={() => void handleStop()}
            onOpenAssetsHub={() => setAssetsOpen(true)}
            onOpenCompare={() => setCompareOpen(true)}
            onOpenGuide={props.onOpenGuide}
          />
        </div>
      </div>

      {/* Right-Edge Collapsible Turn Navigator Rail + Floating Panel (A8, single-model chat only) */}
      {!compareOpen ? (
        <TurnNavigator
          key={conversation?.id ?? 'none'}
          defaultOpen={false}
          open={turnNavOpen}
          onOpenChange={handleTurnNavOpenChange}
          conversation={conversation}
          messages={messages}
          onJumpToTurn={handleJumpToTurn}
          onBatchDeleteTurns={handleBatchDeleteTurns}
        />
      ) : null}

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

      {/* Multi-Model Side-by-Side Compare Workspace (A8) */}
      <CompareDialog
        open={compareOpen}
        onOpenChange={setCompareOpen}
        chatModels={chatModels}
        defaultModelName={model.model_name}
        privacyMode={props.prefs.privacy_mode}
        sessionEpoch={props.sessionEpoch}
        artifactSettings={artifactSettings}
      />
    </div>
  )
}
