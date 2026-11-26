import {
  ArrowLeftRight,
  ChevronDown,
  Clock,
  Copy,
  CornerUpLeft,
  Download,
  GitMerge,
  Globe,
  History,
  MessagesSquare,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { toIntlLocale } from '@/i18n/languages'

import { ConfirmDialog } from '../../../../components/confirm-dialog'
import { MODELS } from '../data/catalog'
import {
  historyFor,
  restoreChatSnapshot,
  takeSnapshot,
  runAssistantReply,
  stopReply,
} from '../lib/chat-engine'
import { usedSkillNames } from '../lib/chat-meta'
import { newId, truncate } from '../lib/format'
import { inferMediaIntent, type MediaIntent } from '../lib/media-intent'
import { useSourceHistory } from '../lib/use-source-history'
import { useDemoStore } from '../store'
import type { ArtifactRef, ChatMessage, ChatThread } from '../types'
import { ArtifactView } from './ArtifactView'
import { ModelIcon, ModelIntroduction, useT } from './common'
import { ChatComposer } from './Composer'
import type { MediaProcessPlan } from './MediaProcessing'
import { MediaProcessingConfirmDialog } from './MediaProcessingConfirmDialog'

import '../model-chip-source.css'
import '../chat-parent-source.css'
import '../source-collapse.css'
import { RichText } from './RichText'

const MESSAGE_STATUS_KEY = {
  done: 'chat.messageDone',
  stopped: 'chat.messageStopped',
  error: 'chat.messageError',
  streaming: 'chat.messageStreaming',
} as const

interface ChatRound {
  id: string
  messages: ChatMessage[]
  prompt: string
  reply: string
}

function buildRounds(messages: ChatMessage[]): ChatRound[] {
  const rounds: ChatRound[] = []
  for (const message of messages) {
    if (message.role === 'user') {
      rounds.push({
        id: message.id,
        messages: [message],
        prompt: message.content,
        reply: '',
      })
      continue
    }
    const current = rounds.at(-1)
    if (current) {
      current.messages.push(message)
      current.reply = message.content
    } else {
      rounds.push({
        id: message.id,
        messages: [message],
        prompt: '',
        reply: message.content,
      })
    }
  }
  return rounds
}

export function ChatView({
  onOpenPanel,
  onOpenProcessing,
}: {
  onOpenPanel: (
    panel:
      | 'advanced'
      | 'memory'
      | 'skills'
      | 'channels'
      | 'compare'
      | 'assets'
      | 'guide'
  ) => void
  onOpenProcessing: () => void
}) {
  const { t, language } = useT()
  const historyContainer = useRef<HTMLDivElement | null>(null)
  const history = useSourceHistory(
    historyContainer,
    () =>
      !renamingId &&
      !confirmDelete &&
      !document.querySelector(
        '[role="dialog"], [role="alertdialog"], [role="menu"]'
      )
  )
  const historyOpen = history.visible
  const setHistoryOpen = history.setOpen
  const historyRoot = useRef<HTMLDivElement | null>(null)
  const [historyLayer] = useState(() => {
    const layer = document.createElement('div')
    layer.className = 'celan-layer'
    layer.setAttribute('data-v-6ad33da3', '')
    return layer
  })
  const historySheet = history.mode === 'sheet'
  useLayoutEffect(() => {
    const target = historySheet ? document.body : historyRoot.current
    target?.append(historyLayer)
    return () => {
      historyLayer.remove()
    }
  }, [historyLayer, historySheet])
  const [historyDrag, setHistoryDrag] = useState(0)
  const historyTouch = useRef<number | null>(null)
  useEffect(() => {
    setHistoryDrag(0)
    historyTouch.current = null
  }, [history.mode])
  const [messagesOpen, setMessagesOpen] = useState(false)
  const messagesPanelRef = useRef<HTMLElement | null>(null)
  const messagesRailRef = useRef<HTMLButtonElement | null>(null)
  const [quoted, setQuoted] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [threadQuery, setThreadQuery] = useState('')
  const [messageQuery, setMessageQuery] = useState('')
  const [selectedThreadIds, setSelectedThreadIds] = useState<string[]>([])
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([])
  const [mediaConfirm, setMediaConfirm] = useState<{
    text: string
    attachments: NonNullable<ChatMessage['attachments']>
    intent: MediaIntent
    inputAssetId?: string
  } | null>(null)
  const resetEpoch = useDemoStore((state) => state.epoch)

  useEffect(() => {
    setQuoted('')
    setMediaConfirm(null)
    setSelectedMessageIds([])
    setSelectedThreadIds([])
    setThreadQuery('')
    setMessageQuery('')
    setHistoryOpen(false)
    setMessagesOpen(false)
  }, [resetEpoch, setHistoryOpen])

  useEffect(() => {
    const openHistory = () => {
      setMessagesOpen(false)
      setHistoryOpen(true)
    }
    window.addEventListener('llm-demo:open-history', openHistory)
    return () =>
      window.removeEventListener('llm-demo:open-history', openHistory)
  }, [setHistoryOpen])
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [exportMenu, setExportMenu] = useState<{
    thread: ChatThread
    top: number
    left: number
  } | null>(null)
  const exportMenuRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!historyOpen) setExportMenu(null)
  }, [historyOpen])
  useEffect(() => {
    if (!exportMenu) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (
        exportMenuRef.current?.contains(target) ||
        target?.closest('.thread-icon.is-export')
      ) {
        return
      }
      setExportMenu(null)
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setExportMenu(null)
    }
    const onScroll = () => setExportMenu(null)
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', onScroll)
    }
  }, [exportMenu])
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'thread' | 'message'
    id: string
  } | null>(null)
  const activeModelId = useDemoStore((state) => state.activeModelId)
  const activeThreadId = useDemoStore((state) => state.activeThreadId)
  const threads = useDemoStore((state) => state.threads)
  const chatSpeed = useDemoStore((state) => state.chatSpeed)
  const mediaProcessingEnabled = useDemoStore(
    (state) => state.settings.mediaProcess
  )
  const createThread = useDemoStore((state) => state.createThread)
  const addMessage = useDemoStore((state) => state.addMessage)
  const setActiveModel = useDemoStore((state) => state.setActiveModel)
  const deleteMessage = useDemoStore((state) => state.deleteMessage)
  const setActiveThread = useDemoStore((state) => state.setActiveThread)
  const deleteThread = useDemoStore((state) => state.deleteThread)
  const renameThread = useDemoStore((state) => state.renameThread)
  const pinThread = useDemoStore((state) => state.pinThread)
  const mergeThreads = useDemoStore((state) => state.mergeThreads)
  const transferThread = useDemoStore((state) => state.transferThread)
  const setToast = useDemoStore((state) => state.setToast)
  const model = MODELS.find((item) => item.id === activeModelId)
  const thread = threads.find((item) => item.id === activeThreadId)
  const messages = thread?.messages ?? []
  const streaming = messages.find((message) => message.status === 'streaming')
  const scrollRef = useRef<HTMLDivElement>(null)
  const lastMessageContent = messages.at(-1)?.content

  useEffect(() => {
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [activeThreadId, messages.length, lastMessageContent])

  const performSend = (
    text: string,
    attachments: ChatMessage['attachments'],
    mediaPlan?: MediaProcessPlan
  ): boolean => {
    if (streaming) return false
    const snapshot = takeSnapshot(chatSpeed)
    snapshot.history = historyFor(thread, snapshot.settings)
    if (mediaPlan) {
      snapshot.mediaProcessing = {
        operationId: mediaPlan.operationId,
        title: mediaPlan.title,
        url: mediaPlan.url,
        mime: mediaPlan.mime,
        inputName: mediaPlan.inputName,
        params: { ...mediaPlan.params },
      }
    }
    const userId = newId('msg')
    snapshot.request = {
      requestId: userId,
      prompt: text,
      modelId: activeModelId,
      attachments: attachments ?? [],
    }
    const userMessage: ChatMessage = {
      id: userId,
      role: 'user',
      content: text,
      createdAt: Date.now(),
      status: 'done',
      attachments: attachments ?? [],
    }
    let threadId = thread?.id
    if (!threadId || thread?.modelId !== activeModelId) {
      threadId = createThread(activeModelId, userMessage)
    } else {
      addMessage(threadId, userMessage)
    }
    runAssistantReply(
      threadId,
      text,
      activeModelId,
      attachments ?? [],
      snapshot
    )
    setHistoryOpen(false)
    return true
  }

  const send = (
    text: string,
    attachments: ChatMessage['attachments']
  ): boolean => {
    if (streaming) return false
    if (mediaProcessingEnabled) {
      const intent = inferMediaIntent(text)
      if (intent) {
        const input = (attachments ?? []).find(
          (item) =>
            item.assetId &&
            (item.kind === 'image' ||
              item.kind === 'video' ||
              item.kind === 'audio')
        )
        setMediaConfirm({
          text,
          attachments: attachments ?? [],
          intent,
          inputAssetId: input?.assetId,
        })
        return false
      }
    }
    return performSend(text, attachments)
  }

  const confirmMediaProcessing = (plan: MediaProcessPlan) => {
    const pending = mediaConfirm
    if (!pending) return
    setMediaConfirm(null)
    performSend(pending.text, pending.attachments, plan)
    setQuoted('')
    window.dispatchEvent(new Event('llm-demo:clear-composer'))
  }

  const stop = () => {
    if (thread && streaming) stopReply(thread.id, streaming.id)
  }

  const copyMessage = async (message: ChatMessage) => {
    await navigator.clipboard?.writeText(message.content)
    setCopiedId(message.id)
    window.setTimeout(() => setCopiedId(null), 1500)
  }

  const retry = (message: ChatMessage) => {
    if (
      !thread ||
      thread.messages.some((item) => item.status === 'streaming')
    ) {
      return
    }
    const index = thread.messages.findIndex((item) => item.id === message.id)
    const previousUser = thread.messages
      .slice(0, index)
      .reverse()
      .find((item) => item.role === 'user')
    if (!previousUser) return
    const saved = message.meta?.snapshot
    const snapshot = saved
      ? restoreChatSnapshot(saved)
      : takeSnapshot(chatSpeed)
    runAssistantReply(
      thread.id,
      previousUser.content,
      thread.modelId,
      previousUser.attachments ?? [],
      snapshot
    )
  }

  const filteredThreads = threads
    .filter((item) => {
      if (!threadQuery.trim()) return true
      const query = threadQuery.trim().toLowerCase()
      return (
        item.title.toLowerCase().includes(query) ||
        item.messages.some((message) =>
          message.content.toLowerCase().includes(query)
        )
      )
    })
    .sort(
      (left, right) =>
        Number(Boolean(right.pinned)) - Number(Boolean(left.pinned)) ||
        right.updatedAt - left.updatedAt
    )
  const rounds = buildRounds(messages)
  const filteredRounds = rounds.filter((round) => {
    if (!messageQuery.trim()) return true
    const query = messageQuery.trim().toLowerCase()
    return round.prompt.toLowerCase().includes(query)
  })
  const allRoundMessageIds = rounds.flatMap((round) =>
    round.messages.map((message) => message.id)
  )
  const allRoundsSelected =
    allRoundMessageIds.length > 0 &&
    allRoundMessageIds.every((id) => selectedMessageIds.includes(id))

  useEffect(() => {
    setSelectedMessageIds([])
  }, [activeThreadId])

  useEffect(() => {
    if (!messagesOpen) return
    const closeFromOutside = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (!target) return
      if (
        messagesPanelRef.current?.contains(target) ||
        messagesRailRef.current?.contains(target) ||
        target.closest('[role="alertdialog"], [role="dialog"]')
      ) {
        return
      }
      setMessagesOpen(false)
    }
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || confirmDelete) return
      setMessagesOpen(false)
      messagesRailRef.current?.focus()
    }
    document.addEventListener('pointerdown', closeFromOutside)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeFromOutside)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [messagesOpen, confirmDelete])

  const toggleId = (ids: string[], id: string) =>
    ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]
  const toggleRound = (round: ChatRound) => {
    const ids = round.messages.map((message) => message.id)
    const selected = ids.every((id) => selectedMessageIds.includes(id))
    setSelectedMessageIds((current) =>
      selected
        ? current.filter((id) => !ids.includes(id))
        : [...new Set([...current, ...ids])]
    )
  }

  const mergeSelected = () => {
    if (selectedThreadIds.length < 2) return
    const merged = mergeThreads(selectedThreadIds, activeModelId)
    if (merged) {
      setSelectedThreadIds([])
      setHistoryOpen(false)
      setToast({
        id: newId('toast'),
        title: t('chat.mergeDone'),
        description: t('chat.mergeDoneDesc'),
        variant: 'success',
      })
    }
  }

  const transferSelected = () => {
    if (selectedThreadIds.length !== 1) return
    const transferred = transferThread(selectedThreadIds[0], activeModelId)
    if (transferred) {
      setSelectedThreadIds([])
      setHistoryOpen(false)
    }
  }

  const exportSelectedMessages = () => {
    const chosen = messages.filter((message) =>
      selectedMessageIds.includes(message.id)
    )
    if (chosen.length === 0) return
    const markdown = chosen
      .map(
        (message) =>
          `## ${message.role === 'user' ? 'User' : 'Assistant'}\n\n${message.content}`
      )
      .join('\n\n')
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `messages-${Date.now()}.md`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const exportThread = (target: ChatThread) => {
    const markdown = target.messages
      .map(
        (message) =>
          `## ${message.role === 'user' ? 'User' : 'Assistant'}\n\n${message.content}`
      )
      .join('\n\n')
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${target.title}.md`
    anchor.click()
    URL.revokeObjectURL(url)
    setToast({
      id: newId('toast'),
      title: t('chat.exportMd'),
      description: target.title,
      variant: 'success',
    })
  }

  const exportThreadAs = (target: ChatThread, format: 'txt' | 'json') => {
    const content =
      format === 'json'
        ? JSON.stringify(target, null, 2)
        : target.messages
            .map(
              (message) =>
                `${message.role === 'user' ? t('chat.userRole') : t('chat.assistantRole')}：\n${message.content}`
            )
            .join('\n\n')
    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json' : 'text/plain',
    })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${target.title}.${format}`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div
      ref={historyContainer}
      className='chat-layout chat-container'
      data-v-45502dfd=''
    >
      <div
        ref={historyRoot}
        className={`celan-root ${history.mode === 'dock' && history.dockOpen ? 'is-dock-open' : ''}`}
        data-v-6ad33da3=''
      >
        <button
          ref={history.triggerRef}
          type='button'
          className='celan-rail'
          data-v-6ad33da3=''
          aria-label={t('nav.history')}
          title={t('nav.history')}
          aria-expanded={historyOpen}
          aria-hidden={historyOpen || history.mode === 'sheet'}
          tabIndex={historyOpen || history.mode === 'sheet' ? -1 : 0}
          style={{
            opacity: historyOpen || history.mode === 'sheet' ? 0 : 1,
            pointerEvents:
              historyOpen || history.mode === 'sheet' ? 'none' : 'auto',
          }}
          onMouseEnter={history.cancelClose}
          onMouseLeave={() => {
            if (history.overlayOpen) history.scheduleClose()
          }}
          onClick={() => {
            setHistoryOpen(true)
            setMessagesOpen(false)
          }}
        >
          <span className='celan-rail__icon' data-v-6ad33da3=''>
            <History size={15} strokeWidth={2} />
          </span>
          <span className='celan-rail__label' data-v-6ad33da3=''>
            {t('nav.history')}
          </span>
          <span className='celan-rail__divider' data-v-6ad33da3='' />
          {threads.length > 0 && (
            <span className='celan-rail__count' data-v-6ad33da3=''>
              {threads.length > 99 ? '99+' : threads.length}
            </span>
          )}
        </button>
        {createPortal(
          <>
            <div
              className='celan-backdrop'
              data-v-6ad33da3=''
              style={{
                opacity: history.mode === 'sheet' && historyOpen ? 1 : 0,
                visibility:
                  history.mode === 'sheet' && historyOpen
                    ? 'visible'
                    : 'hidden',
              }}
              onClick={() => setHistoryOpen(false)}
            />
            <aside
              ref={history.panelRef}
              className={`chat-side-panel celan-panel ${history.mode === 'dock' ? 'celan-panel--dock' : ''} ${history.mode === 'rail' || (history.mode === 'dock' && !history.dockOpen) ? 'celan-panel--overlay' : ''} ${history.mode === 'sheet' ? 'celan-panel--sheet' : ''} ${historyOpen ? 'is-open' : ''}`}
              data-v-6ad33da3=''
              aria-label={t('nav.history')}
              aria-hidden={!historyOpen}
              inert={!historyOpen}
              onMouseEnter={history.cancelClose}
              onMouseLeave={() => {
                if (history.mode !== 'sheet' && historyOpen) {
                  history.scheduleClose()
                }
              }}
              style={
                historyDrag
                  ? {
                      transform: `translateY(${historyDrag}px)`,
                      transition: 'none',
                    }
                  : undefined
              }
            >
              {history.mode === 'sheet' && (
                <div
                  className='celan-sheet-grip'
                  data-v-6ad33da3=''
                  onTouchStart={(event) => {
                    historyTouch.current = event.touches[0]?.clientY ?? 0
                  }}
                  onTouchMove={(event) => {
                    if (historyTouch.current !== null) {
                      setHistoryDrag(
                        Math.max(
                          0,
                          (event.touches[0]?.clientY ?? 0) -
                            historyTouch.current
                        )
                      )
                    }
                  }}
                  onTouchEnd={() => {
                    if (historyDrag > 90) setHistoryOpen(false)
                    historyTouch.current = null
                    setHistoryDrag(0)
                  }}
                >
                  <span className='celan-sheet-grip__bar' data-v-6ad33da3='' />
                </div>
              )}
              <div
                className='side-panel-head celan-panel__header'
                data-v-6ad33da3=''
              >
                <span className='celan-panel__heading' data-v-6ad33da3=''>
                  <History size={15} strokeWidth={2} />
                  <strong className='celan-panel__title' data-v-6ad33da3=''>
                    {t('nav.history')}
                  </strong>
                  <span
                    className='celan-panel__count side-panel-count'
                    data-v-6ad33da3=''
                  >
                    {threads.length}
                  </span>
                </span>
                <button
                  type='button'
                  className='icon-button celan-icon-btn'
                  data-v-6ad33da3=''
                  aria-label={t('common.close')}
                  onClick={() => setHistoryOpen(false)}
                >
                  <X size={16} strokeWidth={2} />
                </button>
              </div>
              <div className='celan-panel__actions' data-v-6ad33da3=''>
                <button
                  type='button'
                  className='history-new-chat celan-new-btn'
                  data-v-6ad33da3=''
                  onClick={() => {
                    createThread(activeModelId)
                    setHistoryOpen(false)
                  }}
                >
                  <Plus size={13} /> {t('nav.newChat')}
                </button>
              </div>
              <label className='celan-panel__search' data-v-6ad33da3=''>
                <Search size={13} />
                <input
                  data-v-6ad33da3=''
                  placeholder={t('chat.searchThreads')}
                  aria-label={t('chat.searchThreads')}
                  value={threadQuery}
                  onFocus={history.cancelClose}
                  onChange={(event) => setThreadQuery(event.target.value)}
                />
                {threadQuery ? (
                  <button
                    type='button'
                    className='celan-search-clear'
                    data-v-6ad33da3=''
                    aria-label={t('common.clear')}
                    onClick={() => setThreadQuery('')}
                  >
                    <X size={11} />
                  </button>
                ) : null}
              </label>
              <div className='thread-tools'>
                <span>
                  {t('chat.selectedCount', { count: selectedThreadIds.length })}
                </span>
                <button
                  type='button'
                  className='text-button'
                  onClick={() =>
                    setSelectedThreadIds(
                      selectedThreadIds.length === filteredThreads.length
                        ? []
                        : filteredThreads.map((item) => item.id)
                    )
                  }
                >
                  {selectedThreadIds.length === filteredThreads.length &&
                  filteredThreads.length > 0
                    ? t('common.clearSelection')
                    : t('common.selectAll')}
                </button>
                <button
                  type='button'
                  className='text-button'
                  disabled={selectedThreadIds.length === 0}
                  onClick={() =>
                    setConfirmDelete({
                      kind: 'thread',
                      id: selectedThreadIds.join(','),
                    })
                  }
                >
                  <Trash2 size={11} /> {t('common.delete')}
                </button>
                <button
                  type='button'
                  className='text-button'
                  disabled={selectedThreadIds.length < 2}
                  onClick={mergeSelected}
                >
                  <GitMerge size={11} /> {t('chat.mergeThreads')}
                </button>
                <button
                  type='button'
                  className='text-button'
                  disabled={selectedThreadIds.length !== 1}
                  onClick={transferSelected}
                >
                  <GitMerge size={11} /> {t('chat.transfer')}
                </button>
              </div>
              <div className='thread-list'>
                {filteredThreads.length === 0 ? (
                  <p className='settings-footer-note' style={{ padding: 12 }}>
                    {t('chat.emptyThreads')}
                  </p>
                ) : null}
                {filteredThreads.map((item) => (
                  <div
                    key={item.id}
                    className='thread-row'
                    data-active={item.id === activeThreadId}
                    data-menu-open={exportMenu?.thread.id === item.id}
                    role='button'
                    tabIndex={0}
                    onClick={() => {
                      setActiveThread(item.id)
                      setActiveModel(item.modelId)
                      setExportMenu(null)
                      history.closeAfterSelect()
                    }}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setActiveThread(item.id)
                        setActiveModel(item.modelId)
                        setExportMenu(null)
                        history.closeAfterSelect()
                      }
                    }}
                  >
                    <input
                      type='checkbox'
                      className='thread-check'
                      aria-label={t('chat.selectThread')}
                      checked={selectedThreadIds.includes(item.id)}
                      onClick={(event) => event.stopPropagation()}
                      onChange={() =>
                        setSelectedThreadIds((ids) => toggleId(ids, item.id))
                      }
                    />
                    <span className='thread-avatar'>
                      <ModelIcon modelId={item.modelId} size='22px' />
                    </span>
                    <span className='thread-body'>
                      <span className='thread-head'>
                        {renamingId === item.id ? (
                          <input
                            className='thread-rename'
                            value={renameValue}
                            autoFocus
                            onClick={(event) => event.stopPropagation()}
                            onChange={(event) =>
                              setRenameValue(event.target.value)
                            }
                            onBlur={() => {
                              renameThread(
                                item.id,
                                renameValue.trim() || item.title
                              )
                              setRenamingId(null)
                            }}
                            onKeyDown={(event) => {
                              event.stopPropagation()
                              if (event.key === 'Enter') {
                                renameThread(
                                  item.id,
                                  renameValue.trim() || item.title
                                )
                                setRenamingId(null)
                              }
                              if (event.key === 'Escape') setRenamingId(null)
                            }}
                          />
                        ) : (
                          <span className='thread-title'>
                            {item.pinned ? '置顶 · ' : ''}
                            {item.title}
                          </span>
                        )}
                        <span className='thread-type-tag'>chat</span>
                      </span>
                      <span className='thread-foot'>
                        <span className='thread-meta'>
                          {t('chat.rounds', {
                            count: Math.max(
                              1,
                              Math.ceil(item.messages.length / 2)
                            ),
                          })}
                        </span>
                        <span className='thread-time'>
                          {new Intl.DateTimeFormat(
                            toIntlLocale(language) ?? 'zh-CN',
                            {
                              month: '2-digit',
                              day: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: false,
                            }
                          ).format(item.updatedAt)}
                        </span>
                      </span>
                    </span>
                    <span className='thread-actions'>
                      <button
                        type='button'
                        className='thread-icon is-pin'
                        data-active={item.pinned}
                        aria-label={t('chat.pinThread')}
                        title={t('chat.pinThread')}
                        onClick={(event) => {
                          event.stopPropagation()
                          pinThread(item.id)
                        }}
                      >
                        <Pin size={12} />
                      </button>
                      <button
                        type='button'
                        className='thread-icon is-transfer'
                        aria-label={t('chat.transfer')}
                        title={t('chat.transfer')}
                        onClick={(event) => {
                          event.stopPropagation()
                          transferThread(item.id, activeModelId)
                        }}
                      >
                        <ArrowLeftRight size={12} />
                      </button>
                      <button
                        type='button'
                        className='thread-icon is-export'
                        aria-label={t('chat.exportMd')}
                        aria-haspopup='menu'
                        aria-expanded={exportMenu?.thread.id === item.id}
                        title={t('chat.exportMd')}
                        onClick={(event) => {
                          event.stopPropagation()
                          if (exportMenu?.thread.id === item.id) {
                            setExportMenu(null)
                            return
                          }
                          const rect =
                            event.currentTarget.getBoundingClientRect()
                          const menuWidth = 124
                          const menuHeight = 104
                          const openBelow =
                            rect.bottom + menuHeight + 8 <= window.innerHeight
                          setExportMenu({
                            thread: item,
                            top: openBelow
                              ? rect.bottom + 6
                              : Math.max(8, rect.top - menuHeight - 6),
                            left: Math.max(
                              8,
                              Math.min(
                                rect.right - menuWidth,
                                window.innerWidth - menuWidth - 8
                              )
                            ),
                          })
                        }}
                      >
                        <Download size={12} />
                      </button>
                      <button
                        type='button'
                        className='thread-icon is-rename'
                        aria-label={t('chat.renameThread')}
                        title={t('chat.renameThread')}
                        onClick={(event) => {
                          event.stopPropagation()
                          setExportMenu(null)
                          setRenamingId(item.id)
                          setRenameValue(item.title)
                        }}
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type='button'
                        className='thread-icon is-delete'
                        aria-label={t('chat.deleteThread')}
                        title={t('chat.deleteThread')}
                        onClick={(event) => {
                          event.stopPropagation()
                          setExportMenu(null)
                          setConfirmDelete({ kind: 'thread', id: item.id })
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </span>
                  </div>
                ))}
              </div>
              {exportMenu
                ? createPortal(
                    <div
                      ref={exportMenuRef}
                      className='thread-export-menu'
                      role='menu'
                      aria-label={t('chat.exportMd')}
                      style={{
                        position: 'fixed',
                        top: exportMenu.top,
                        left: exportMenu.left,
                      }}
                      onClick={(event) => event.stopPropagation()}
                    >
                      <button
                        type='button'
                        role='menuitem'
                        onClick={() => {
                          exportThread(exportMenu.thread)
                          setExportMenu(null)
                        }}
                      >
                        Markdown (.md)
                      </button>
                      <button
                        type='button'
                        role='menuitem'
                        onClick={() => {
                          exportThreadAs(exportMenu.thread, 'txt')
                          setExportMenu(null)
                        }}
                      >
                        TXT (.txt)
                      </button>
                      <button
                        type='button'
                        role='menuitem'
                        onClick={() => {
                          exportThreadAs(exportMenu.thread, 'json')
                          setExportMenu(null)
                        }}
                      >
                        JSON (.json)
                      </button>
                    </div>,
                    document.body
                  )
                : null}
            </aside>
          </>,
          historyLayer
        )}
      </div>

      <div className='chat-stage main-content' data-v-45502dfd=''>
        {messages.length === 0 ? (
          <div className='top-model-info' data-v-45502dfd=''>
            <ModelIntroduction
              key={activeModelId}
              modelId={activeModelId}
              detail={model?.description}
            />
          </div>
        ) : null}
        {model ? (
          <div
            className='moxing-biaoqian model-chip'
            data-v-f9656665=''
            data-v-45502dfd=''
            title={model.name}
          >
            <span className='mxbq-icon-wrap' data-v-f9656665=''>
              <span className='mxbq-icon mxbq-icon-svg' data-v-f9656665=''>
                <ModelIcon modelId={activeModelId} size='small' />
              </span>
            </span>
            <span className='mxbq-name' data-v-f9656665=''>
              {model.name}
            </span>
          </div>
        ) : null}
        <div className='chat-scroll' ref={scrollRef}>
          {messages.length > 0 ? (
            <div className='message-list'>
              {messages.map((message, index) => (
                <MessageItem
                  key={message.id}
                  message={message}
                  prompt={
                    message.role === 'user'
                      ? ''
                      : (messages
                          .slice(0, index)
                          .reverse()
                          .find((item) => item.role === 'user')?.content ?? '')
                  }
                  modelName={
                    MODELS.find((item) => item.id === message.modelId)?.name ??
                    model?.name ??
                    ''
                  }
                  copied={copiedId === message.id}
                  language={language}
                  onCopy={() => void copyMessage(message)}
                  onQuote={() => setQuoted(truncate(message.content, 120))}
                  onReuse={() =>
                    window.dispatchEvent(
                      new CustomEvent('llm-demo:fill-composer', {
                        detail: message.content,
                      })
                    )
                  }
                  onDelete={() =>
                    setConfirmDelete({ kind: 'message', id: message.id })
                  }
                  onRetry={() => retry(message)}
                  onProcess={onOpenProcessing}
                />
              ))}
            </div>
          ) : null}
        </div>
        <ChatComposer
          streaming={Boolean(streaming)}
          onSend={send}
          onStop={stop}
          onOpenPanel={onOpenPanel}
          quoted={quoted}
          onClearQuote={() => setQuoted('')}
        />
      </div>

      <div className='floating-tabs msg-quick' data-v-929cd25d=''>
        {messages.length > 0 ? (
          <button
            ref={messagesRailRef}
            type='button'
            className='floating-tab msg-quick__rail'
            data-v-929cd25d=''
            data-active={messagesOpen}
            aria-expanded={messagesOpen}
            aria-label={t('nav.messages')}
            title={t('nav.messages')}
            onClick={() => {
              setMessagesOpen((value) => !value)
              setHistoryOpen(false)
            }}
          >
            <span className='msg-quick__rail-icon' data-v-929cd25d=''>
              <MessagesSquare size={15} strokeWidth={2} />
            </span>
            <span className='msg-quick__rail-label' data-v-929cd25d=''>
              {t('nav.messages')}
            </span>
            <span className='msg-quick__rail-divider' data-v-929cd25d='' />
            <span className='msg-quick__rail-count' data-v-929cd25d=''>
              {rounds.length > 99 ? '99+' : rounds.length}
            </span>
          </button>
        ) : null}
      </div>

      {messagesOpen ? (
        <aside
          ref={messagesPanelRef}
          className='chat-side-panel messages-panel task-dialog-panel msg-quick-dialog'
          data-v-126c7a4a=''
          aria-label={t('nav.messages')}
        >
          <div className='task-dialog-header' data-v-126c7a4a=''>
            <strong className='task-dialog-title' data-v-126c7a4a=''>
              {t('nav.messages')}
            </strong>
            <button
              type='button'
              className='task-dialog-close'
              data-v-126c7a4a=''
              aria-label={t('common.close')}
              onClick={() => {
                setMessagesOpen(false)
                messagesRailRef.current?.focus()
              }}
            >
              <X size={16} strokeWidth={2} />
            </button>
          </div>
          <label className='task-search-box' data-v-126c7a4a=''>
            <Search size={13} />
            <input
              placeholder={t('chat.searchPrompts')}
              aria-label={t('chat.searchPrompts')}
              value={messageQuery}
              onChange={(event) => setMessageQuery(event.target.value)}
            />
          </label>
          <div className='task-list-toolbar' data-v-126c7a4a=''>
            <label className='task-list-check-all' data-v-126c7a4a=''>
              <input
                type='checkbox'
                className='task-list-checkbox'
                disabled={rounds.length === 0}
                checked={allRoundsSelected}
                aria-label={
                  allRoundsSelected
                    ? t('chat.clearSelection')
                    : t('chat.selectAll')
                }
                onChange={() =>
                  setSelectedMessageIds(
                    allRoundsSelected ? [] : allRoundMessageIds
                  )
                }
              />
              <span>{t('chat.selectAll')}</span>
            </label>
            <span className='task-list-toolbar__selected' data-v-126c7a4a=''>
              {selectedMessageIds.length > 0
                ? t('chat.selectedCount', {
                    count: rounds.filter((round) =>
                      round.messages.every((message) =>
                        selectedMessageIds.includes(message.id)
                      )
                    ).length,
                  })
                : null}
            </span>
            <button
              type='button'
              className='task-list-tool'
              data-v-126c7a4a=''
              data-tip={t('chat.exportSelected')}
              aria-label={t('chat.exportSelected')}
              disabled={selectedMessageIds.length === 0}
              onClick={exportSelectedMessages}
            >
              <Download size={13} />
            </button>
            <button
              type='button'
              className='task-list-tool is-danger'
              data-v-126c7a4a=''
              data-tip={t('common.delete')}
              aria-label={t('common.delete')}
              disabled={selectedMessageIds.length === 0}
              onClick={() =>
                setConfirmDelete({
                  kind: 'message',
                  id: selectedMessageIds.join(','),
                })
              }
            >
              <Trash2 size={13} />
            </button>
          </div>
          <div className='task-list-caption' data-v-126c7a4a=''>
            <span>{t('nav.messages')}</span>
            <span>
              {t('chat.shownCount', { count: filteredRounds.length })}
            </span>
          </div>
          <div className='message-index task-list' data-v-126c7a4a=''>
            {filteredRounds.map((round) => {
              const index = rounds.indexOf(round)
              const checked = round.messages.every((message) =>
                selectedMessageIds.includes(message.id)
              )
              const createdAt = round.messages[0]?.createdAt ?? Date.now()
              return (
                <div
                  key={round.id}
                  className={`task-list-option message-index-row ${checked ? 'is-active' : ''}`}
                  data-v-126c7a4a=''
                >
                  <input
                    type='checkbox'
                    className='task-list-checkbox'
                    aria-label={t('chat.selectRound', { index: index + 1 })}
                    checked={checked}
                    onChange={() => toggleRound(round)}
                  />
                  <button
                    type='button'
                    className='task-list-option__title message-index-jump'
                    data-v-126c7a4a=''
                    title={round.prompt || round.reply}
                    onClick={() =>
                      document
                        .querySelector(
                          `[id="${CSS.escape(`message-${round.id}`)}"]`
                        )
                        ?.scrollIntoView({ behavior: 'smooth' })
                    }
                  >
                    {round.prompt || round.reply || '…'}
                  </button>
                  <span className='task-list-option__time' data-v-126c7a4a=''>
                    {new Intl.DateTimeFormat(
                      toIntlLocale(language) ?? 'zh-CN',
                      {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      }
                    ).format(createdAt)}
                  </span>
                </div>
              )
            })}
          </div>
        </aside>
      ) : null}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null)
        }}
        title={t('common.delete')}
        desc={
          confirmDelete?.kind === 'thread'
            ? t('chat.deleteThreadConfirm')
            : t('chat.deleteMessageConfirm')
        }
        cancelBtnText={t('common.cancel')}
        confirmText={t('common.delete')}
        destructive
        handleConfirm={() => {
          if (!confirmDelete) return
          if (confirmDelete.kind === 'thread') {
            for (const id of confirmDelete.id.split(',')) deleteThread(id)
            setSelectedThreadIds([])
          } else {
            if (!thread) return
            for (const id of confirmDelete.id.split(',')) {
              deleteMessage(thread.id, id)
            }
            setSelectedMessageIds([])
          }
          setConfirmDelete(null)
        }}
      />
      {mediaConfirm ? (
        <MediaProcessingConfirmDialog
          open
          kind={mediaConfirm.intent.inputKind ?? mediaConfirm.intent.kind}
          inputAssetId={mediaConfirm.inputAssetId}
          initialOperationId={mediaConfirm.intent.operationId}
          initialParams={mediaConfirm.intent.initialParams}
          onCancel={() => setMediaConfirm(null)}
          onConfirm={confirmMediaProcessing}
        />
      ) : null}
    </div>
  )
}

const SEARCH_BADGE_SEEDS = [
  { letter: 'W', color: '#3b82f6', domain: 'wiki.demo.local' },
  { letter: 'D', color: '#06b6d4', domain: 'docs.mowan.local' },
  { letter: 'S', color: '#f59e0b', domain: 'stats.demo.local' },
  { letter: 'A', color: '#8b5cf6', domain: 'archive.demo.local' },
] as const

function buildDemoSearchSources(query: string, count: number) {
  const topic = truncate(query.trim() || '本地模拟主题', 26)
  const total = Math.max(1, Math.min(count, 6))
  return Array.from({ length: total }, (_, index) => {
    const seed = SEARCH_BADGE_SEEDS[index % SEARCH_BADGE_SEEDS.length]
    return {
      id: `${index}-${seed.domain}`,
      letter: seed.letter,
      color: seed.color,
      domain: seed.domain,
      title: `${topic} · 模拟参考资料 ${index + 1}`,
      snippet: `本地离线检索样例条目（#${index + 1}），用于演示网页搜索展开与来源核对视图。`,
    }
  })
}

function MessageItem({
  message,
  prompt,
  modelName,
  copied,
  language,
  onCopy,
  onQuote,
  onReuse,
  onDelete,
  onRetry,
  onProcess,
}: {
  message: ChatMessage
  prompt: string
  modelName: string
  copied: boolean
  language: string
  onCopy: () => void
  onQuote: () => void
  onReuse: () => void
  onDelete: () => void
  onRetry: () => void
  onProcess: () => void
}) {
  const { t } = useT()
  const [reasoningOpen, setReasoningOpen] = useState(false)
  const [openSearches, setOpenSearches] = useState<Record<string, boolean>>({})
  const [cardExpanded, setCardExpanded] = useState(false)
  const [needsCollapse, setNeedsCollapse] = useState(false)
  const [usageOpen, setUsageOpen] = useState(false)
  const contentRef = useRef<HTMLDivElement>(null)
  const user = message.role === 'user'
  const artifacts: ArtifactRef[] = message.artifacts ?? []
  const meta = message.meta
  const copyLabel = copied ? t('common.copied') : t('common.copy')
  const metaId = `message-${message.id}`

  useLayoutEffect(() => {
    if (user || message.status === 'streaming') {
      setNeedsCollapse(false)
      return
    }
    const element = contentRef.current
    if (!element) return
    const checkOverflow = () => {
      setNeedsCollapse(element.scrollHeight > 286)
    }
    checkOverflow()
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(checkOverflow)
    observer?.observe(element)
    return () => observer?.disconnect()
  }, [
    user,
    message.status,
    message.content,
    reasoningOpen,
    openSearches,
    artifacts.length,
  ])

  const formatRelative = (timestamp: number) => {
    const diff = Math.max(0, Date.now() - timestamp)
    if (diff < 60_000) return t('chat.timeJustNow')
    if (diff < 3_600_000) {
      return t('chat.timeMinutesAgo', { count: Math.floor(diff / 60_000) })
    }
    if (diff < 86_400_000) {
      return t('chat.timeHoursAgo', { count: Math.floor(diff / 3_600_000) })
    }
    return t('chat.timeDaysAgo', { count: Math.floor(diff / 86_400_000) })
  }

  if (user) {
    return (
      <div
        className='message-block wo-qipao-wrapper'
        id={metaId}
        data-role='user'
      >
        <div className='wo-qipao-main'>
          <div className='wo-qipao'>
            {message.attachments && message.attachments.length > 0 ? (
              <div className='message-attachments'>
                {message.attachments.map((attachment) => (
                  <span key={attachment.id} className='message-attachment'>
                    {attachment.name}
                  </span>
                ))}
              </div>
            ) : null}
            <div className='wo-content message-content'>
              <RichText text={message.content} />
            </div>
          </div>
          <div className='wo-bottom-bar'>
            <button
              type='button'
              className='wo-action-btn wo-icon-action'
              onClick={onQuote}
            >
              <CornerUpLeft size={13} /> {t('chat.quote')}
            </button>
            <button type='button' className='wo-action-btn' onClick={onCopy}>
              <Copy size={13} /> {copyLabel}
            </button>
            <button
              type='button'
              className='wo-action-btn wo-action-secondary'
              onClick={onReuse}
            >
              <RotateCcw size={12} /> {t('chat.reuse')}
            </button>
            <button
              type='button'
              className='wo-action-btn wo-action-secondary'
              onClick={onDelete}
              aria-label={t('common.delete')}
            >
              <Trash2 size={12} />
            </button>
            <span className='wo-time'>{formatRelative(message.createdAt)}</span>
          </div>
        </div>
      </div>
    )
  }

  const allSteps = message.reasoning ?? []
  const searchSteps = allSteps.filter(
    (step) => step.labelKey === 'chat.searched'
  )
  const readPageStep = allSteps.find(
    (step) => step.labelKey === 'chat.pagesRead'
  )
  const firstThinkStep = allSteps.find(
    (step) =>
      step.labelKey !== 'chat.searched' && step.labelKey !== 'chat.pagesRead'
  )
  let effectiveSearchSteps = searchSteps
  if (effectiveSearchSteps.length === 0 && meta && meta.searched > 0) {
    effectiveSearchSteps = [
      {
        id: 'meta-search',
        labelKey: 'chat.searched',
        count: meta.searched,
        detail: prompt || modelName,
        status: 'done',
      },
    ]
  }
  const queryExcerpt = truncate(
    prompt.trim() || modelName || '本地模拟检索',
    28
  )
  const thinkSnippet =
    firstThinkStep?.detail ?? allSteps[0]?.detail ?? modelName
  const showCollapsed =
    needsCollapse && !cardExpanded && message.status !== 'streaming'
  const showCollapseBar = needsCollapse && message.status !== 'streaming'
  let statusTone = 'status-streaming'
  if (message.status === 'done') statusTone = 'status-success'
  else if (message.status === 'error') statusTone = 'status-error'
  else if (message.status === 'stopped') statusTone = 'status-stopped'
  const simulatedCost = meta ? (meta.usage * 0.000004).toFixed(4) : null

  return (
    <div
      className='message-block qipao-wrapper qipao-ai'
      id={metaId}
      data-role='assistant'
    >
      <div className='qipao-avatar' title={modelName}>
        <div className='qipao-avatar-visual'>
          <ModelIcon modelId={message.modelId ?? 'chat-002'} size='2rem' />
        </div>
      </div>
      <div className='qipao-main'>
        <div className={`qipao${showCollapsed ? ' needs-collapse' : ''}`}>
          <div ref={contentRef} className='qipao-content'>
            {allSteps.length > 0 ? (
              <div className='seg-think'>
                <button
                  type='button'
                  className='seg-think-header reasoning-head'
                  aria-expanded={reasoningOpen}
                  onClick={() => setReasoningOpen((value) => !value)}
                >
                  <Clock size={14} className='seg-think-icon' />
                  <span className='seg-think-title'>
                    {message.reasoningDone
                      ? t('chat.deepThoughtLabel')
                      : t('chat.reasoning')}
                  </span>
                  {!reasoningOpen ? (
                    <span className='seg-think-snippet'>{thinkSnippet}</span>
                  ) : null}
                  <ChevronDown
                    size={12}
                    className={`seg-think-chevron${reasoningOpen ? ' rotated' : ''}`}
                  />
                </button>
                {reasoningOpen ? (
                  <div className='think-content seg-think-body'>
                    <div className='think-content-inner'>
                      {(allSteps.some(
                        (step) =>
                          step.labelKey !== 'chat.searched' &&
                          step.labelKey !== 'chat.pagesRead'
                      )
                        ? allSteps.filter(
                            (step) =>
                              step.labelKey !== 'chat.searched' &&
                              step.labelKey !== 'chat.pagesRead'
                          )
                        : allSteps
                      ).map((step) => (
                        <p className='think-para' key={step.id}>
                          {step.detail}
                        </p>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {effectiveSearchSteps.map((step, index) => {
              const count = step.count ?? meta?.searched ?? 3
              const isOpen = Boolean(openSearches[step.id])
              const stepQuery =
                index === 0 ? queryExcerpt : `${queryExcerpt} 详情`
              const sources = buildDemoSearchSources(stepQuery, count)
              return (
                <div
                  key={step.id}
                  className={`sousuo-ka sousuo-searched${isOpen ? ' expanded' : ''}`}
                >
                  <button
                    type='button'
                    className='sousuo-header'
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenSearches((current) => ({
                        ...current,
                        [step.id]: !current[step.id],
                      }))
                    }
                  >
                    <Search size={13} className='sousuo-icon' />
                    <span className='sousuo-title'>
                      {t('chat.searchedWeb', { count })}
                    </span>
                    <span className='sousuo-query'>「{stepQuery}」</span>
                    <span className='sousuo-sites' aria-hidden='true'>
                      {sources.slice(0, 3).map((source) => (
                        <span
                          key={source.id}
                          className='sousuo-site-wrap'
                          style={{ background: source.color }}
                        >
                          <span className='sousuo-site-fallback'>
                            {source.letter}
                          </span>
                        </span>
                      ))}
                    </span>
                    <ChevronDown
                      size={12}
                      className={`sousuo-chevron${isOpen ? ' rotated' : ''}`}
                    />
                  </button>
                  {isOpen ? (
                    <div className='sousuo-body'>
                      {sources.map((source) => (
                        <div key={source.id} className='sousuo-result'>
                          <span
                            className='sousuo-result-badge'
                            style={{ background: source.color }}
                            aria-hidden='true'
                          >
                            {source.letter}
                          </span>
                          <span className='sousuo-result-main'>
                            <span className='sousuo-result-title'>
                              {source.title}
                            </span>
                            <span className='sousuo-result-snippet'>
                              {source.snippet}
                            </span>
                          </span>
                          <span className='sousuo-result-domain'>
                            {source.domain}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              )
            })}

            {readPageStep || (meta?.pagesRead && meta.pagesRead > 0) ? (
              <div className='wangye-ka'>
                <Globe size={13} className='wangye-icon' />
                <span className='wangye-title'>{t('chat.readWebPage')}</span>
                <span className='wangye-detail'>
                  {readPageStep?.detail ??
                    t('chat.pagesRead', { count: meta?.pagesRead ?? 1 })}
                </span>
              </div>
            ) : null}

            {message.attachments && message.attachments.length > 0 ? (
              <div className='message-attachments'>
                {message.attachments.map((attachment) => (
                  <span key={attachment.id} className='message-attachment'>
                    {attachment.name}
                  </span>
                ))}
              </div>
            ) : null}

            <div className='message-content'>
              <RichText text={message.content} />
              <span
                className='stream-caret'
                data-active={message.status === 'streaming'}
              />
            </div>

            {message.status === 'stopped' ? (
              <div className='message-status'>{t('chat.messageStopped')}</div>
            ) : null}
            {message.status === 'error' ? (
              <div className='error-card'>
                {message.error ?? t('chat.messageError')}
              </div>
            ) : null}
            {artifacts.length > 0 ? (
              <div className='artifact-grid'>
                {artifacts.map((artifact) => (
                  <ArtifactView
                    key={artifact.id}
                    artifact={artifact}
                    onProcess={onProcess}
                  />
                ))}
              </div>
            ) : null}

            {meta &&
            (meta.memoryIds.length > 0 ||
              usedSkillNames(meta).length > 0 ||
              meta.usedHistory > 0 ||
              (meta.snapshot?.context?.recall &&
                meta.snapshot.context.recall.used.length > 0) ||
              meta.channel ||
              meta.docTruncated ||
              meta.budgetStop) ? (
              <div className='qipao-context-tags'>
                {meta.memoryIds.length > 0 ? (
                  <span>
                    {t('chat.memoryUsed', { count: meta.memoryIds.length })}
                  </span>
                ) : null}
                {usedSkillNames(meta).length > 0 ? (
                  <span>
                    {t('chat.skillUsed', {
                      names: usedSkillNames(meta).join(
                        language === 'zhCN' || language === 'zhTW' ? '、' : ', '
                      ),
                    })}
                  </span>
                ) : null}
                {meta.usedHistory > 0 ? (
                  <span>
                    {t('chat.historyUsed', { count: meta.usedHistory })}
                  </span>
                ) : null}
                {meta.snapshot?.context?.recall &&
                meta.snapshot.context.recall.used.length > 0 ? (
                  <span
                    title={meta.snapshot.context.recall.used
                      .map((source) => source.label)
                      .join(' · ')}
                  >
                    {t('chat.recallDetail', {
                      used: meta.snapshot.context.recall.used.length,
                      candidates:
                        meta.snapshot.context.recall.candidates.length,
                      tokens: meta.snapshot.context.recall.tokens,
                    })}
                  </span>
                ) : null}
                {meta.channel ? (
                  <span>{t('chat.channelUsed', { name: meta.channel })}</span>
                ) : null}
                {meta.docTruncated ? <span>{t('chat.docChunked')}</span> : null}
                {meta.budgetStop ? (
                  <span>{t('chat.budgetStopped')}</span>
                ) : null}
              </div>
            ) : null}
          </div>

          {showCollapseBar ? (
            <button
              type='button'
              className='collapse-btn'
              aria-expanded={cardExpanded}
              onClick={() => setCardExpanded((value) => !value)}
            >
              <span>
                {cardExpanded ? t('common.collapse') : t('chat.expandShort')}
              </span>
              <ChevronDown
                size={13}
                className={cardExpanded ? 'rotated' : undefined}
              />
            </button>
          ) : null}
        </div>

        <div className='ai-biaoshi qipao-ai-biaoshi'>
          <span className='ai-biaoshi-text'>{t('chat.aiDisclaimer')}</span>
        </div>

        <div className='qipao-bottom'>
          <div className='qipao-actions'>
            <button type='button' className='action-btn' onClick={onCopy}>
              <Copy size={13} /> {copyLabel}
            </button>
            <button type='button' className='action-btn' onClick={onDelete}>
              <Trash2 size={13} /> {t('common.delete')}
            </button>
            {message.status !== 'streaming' ? (
              <button
                type='button'
                className='action-btn action-btn-secondary'
                onClick={onRetry}
              >
                <RotateCcw size={13} /> {t('common.retry')}
              </button>
            ) : null}
          </div>
          <div className='qipao-meta'>
            {meta ? (
              <button
                type='button'
                className='meta-usage'
                aria-expanded={usageOpen}
                onClick={() => setUsageOpen((value) => !value)}
              >
                <span className='meta-item meta-tokens message-tokens'>
                  {t('chat.tokens', { count: meta.usage })}
                </span>
                {usageOpen && simulatedCost ? (
                  <span className='meta-cost'>⚡ {simulatedCost}</span>
                ) : null}
              </button>
            ) : null}
            <span className={`meta-status message-done ${statusTone}`}>
              {t(MESSAGE_STATUS_KEY[message.status])}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
