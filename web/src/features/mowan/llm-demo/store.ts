import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { FIXTURES } from './data/artifacts'
import {
  CHANNELS,
  DEFAULT_MEDIA_CHANNEL_IDS,
  getDemoChannels,
} from './data/channels'
import { DEFAULT_SETTINGS } from './data/settings'
import { SKILLS } from './data/skills'
import type { SourceIndependentSnapshot } from './data/source-independent-state'
import type { VoiceProfile } from './data/voices'
import type { DemoLanguage } from './i18n/messages'
import { clearComposerDrafts } from './lib/drafts'
import { newId } from './lib/format'
import {
  noteStorageWriteSuccess,
  reportStorageFailure,
} from './lib/storage-notice'
import type {
  AppearancePreset,
  AssetRecord,
  ChatMessage,
  ChatThread,
  ChannelInfo,
  ComplaintRecord,
  DemoPanel,
  DemoFlags,
  FeedbackRecord,
  LedgerEntry,
  LoginDeviceRecord,
  MediaTask,
  MemoryItem,
  MemoryTidyRecord,
  ModelCategory,
  SettingsState,
  SiteMessageRecord,
  SkillDefinition,
  SkillDraft,
  ToastState,
} from './types'

const safeStorage = {
  getItem: (name: string) => {
    try {
      return typeof localStorage === 'undefined'
        ? null
        : localStorage.getItem(name)
    } catch {
      return null
    }
  },
  setItem: (name: string, value: string) => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(name, value)
        noteStorageWriteSuccess()
      }
    } catch (reason) {
      reportStorageFailure(reason, 'write')
    }
  },
  removeItem: (name: string) => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(name)
        noteStorageWriteSuccess()
      }
    } catch (reason) {
      reportStorageFailure(reason, 'write')
    }
  },
}

const MODEL_CATEGORY_BY_PREFIX: [string, ModelCategory][] = [
  ['chat-', 'chat'],
  ['image-', 'image'],
  ['video-', 'video'],
]

type CategoryFilter = 'all' | ModelCategory | 'mine'

export interface AgentRun {
  id: string
  agentId: string
  input: string
  stage: number
  status: 'pending' | 'complete' | 'error'
  automatic: boolean
  createdAt: number
  pages: number
  reportMeta?: { title: string; pinned: boolean }
  settings?: {
    modelId: string
    outputLanguage: string
    layout: string
    resolution?: string
    template?: string
    subject?: string
    focus?: string
    extent?: string
    ocr?: boolean
    web?: boolean
    questions?: string
    metrics?: string
    form?: Record<string, string | string[]>
    chatModelId?: string
    channelId?: string | null
    imageModelIds?: string[]
    routing?: string
    search?: boolean
    scrape?: boolean
    checkProduct?: boolean
    loops?: number
  }
  materialIds?: string[]
  fixtureIds?: string[]
  independent?: SourceIndependentSnapshot
}

interface DemoStore {
  workspaceView: 'models' | 'agents' | 'inspiration' | 'profile'
  previousWorkspaceView: 'models' | 'agents' | 'inspiration'
  privacyMode: boolean
  appearanceTheme: AppearancePreset
  customBgColor: string | null
  customBgImage: string | null
  userNickname: string
  lowBalanceAlert: boolean
  loginDevices: LoginDeviceRecord[]
  siteMessages: SiteMessageRecord[]
  complaints: ComplaintRecord[]
  feedbacks: FeedbackRecord[]
  activeAgentId: string
  activeAgentRunId: string | null
  agentRuns: AgentRun[]
  favoriteInspirationIds: string[]
  inspirationHistory: string[]
  inspirationMetrics: Record<
    string,
    { uses: number; views: number; revenue: number }
  >
  galleryCategory: string | string[]
  gallerySearch: string
  galleryView: 'square' | 'mine' | 'favorites' | 'history'
  inspirationDraft: {
    modelId: string
    prompt: string
    params: Record<string, string>
  } | null
  setWorkspaceView: (
    view: 'models' | 'agents' | 'inspiration' | 'profile'
  ) => void
  togglePrivacyMode: () => void
  setAppearanceTheme: (theme: AppearancePreset) => void
  setCustomBgColor: (color: string | null) => void
  setCustomBgImage: (image: string | null) => void
  setUserNickname: (nickname: string) => void
  setLowBalanceAlert: (enabled: boolean) => void
  kickDevice: (deviceId: string) => void
  markSiteMessageRead: (id: string) => void
  markAllSiteMessagesRead: () => void
  deleteSiteMessages: (ids: string[]) => void
  addComplaint: (record: ComplaintRecord) => void
  addFeedback: (record: FeedbackRecord) => void
  setActiveAgent: (id: string) => void
  addAgentRun: (run: AgentRun) => void
  updateAgentRun: (id: string, patch: Partial<AgentRun>) => void
  deleteAgentRun: (id: string) => void
  toggleInspirationFavorite: (id: string) => void
  noteInspirationUse: (id: string) => void
  noteInspirationView: (id: string) => void
  setGalleryCategory: (category: string | string[]) => void
  setGallerySearch: (search: string) => void
  setGalleryView: (view: DemoStore['galleryView']) => void
  version: number
  hydrated: boolean
  language: DemoLanguage
  category: CategoryFilter
  activeModelId: string
  activeThreadId: string | null
  channelStrategy: 'auto' | 'price' | 'speed' | 'success'
  channelId: string | null
  enabledChannelIds: string[]
  channelParticipationVersion: number
  chatSpeed: 'standard' | 'turbo'
  customChannels: ChannelInfo[]
  customVoices: VoiceProfile[]
  threads: ChatThread[]
  tasks: MediaTask[]
  ledger: LedgerEntry[]
  assets: AssetRecord[]
  settings: SettingsState
  memories: MemoryItem[]
  tidyRecords: MemoryTidyRecord[]
  selectedSkillIds: string[]
  residentSkillId: string | null
  installedSkillIds: string[]
  customSkills: SkillDefinition[]
  compareModelIds: string[]
  pinnedModelIds: string[]
  myModelIds: string[]
  activePanel: DemoPanel | null
  flags: DemoFlags
  epoch: number
  toast: ToastState | null
  editingTask: MediaTask | null
  setLanguage: (language: DemoLanguage) => void
  setCategory: (category: CategoryFilter) => void
  setActiveModel: (modelId: string) => void
  setChannelStrategy: (strategy: 'auto' | 'price' | 'speed' | 'success') => void
  setChannel: (channelId: string | null) => void
  setEnabledChannels: (channelIds: string[]) => void
  setChatSpeed: (speed: 'standard' | 'turbo') => void
  addChannel: (channel: ChannelInfo) => void
  removeChannel: (channelId: string) => void
  addVoice: (voice: VoiceProfile) => void
  markVoiceUsed: (voiceId: string) => void
  setActivePanel: (panel: DemoPanel | null) => void
  createThread: (modelId: string, firstMessage?: ChatMessage) => string
  setActiveThread: (threadId: string | null) => void
  addMessage: (threadId: string, message: ChatMessage) => void
  updateMessage: (
    threadId: string,
    messageId: string,
    patch: Partial<ChatMessage>
  ) => void
  deleteMessage: (threadId: string, messageId: string) => void
  deleteThread: (threadId: string) => void
  renameThread: (threadId: string, title: string) => void
  pinThread: (threadId: string) => void
  clearThreads: () => void
  mergeThreads: (threadIds: string[], modelId: string) => string | null
  transferThread: (threadId: string, modelId: string) => string | null
  addTask: (task: MediaTask) => void
  updateTask: (taskId: string, patch: Partial<MediaTask>) => void
  markTaskViewed: (taskId: string) => void
  deleteTask: (taskId: string) => void
  clearTasks: (mode: 'failed' | 'all') => void
  beginTaskEdit: (task: MediaTask) => void
  clearTaskEdit: () => void
  addLedger: (entry: LedgerEntry) => void
  refundLedger: (taskId: string, attemptId: string) => void
  addAsset: (asset: AssetRecord) => void
  updateAssetText: (assetId: string, text: string, name?: string) => void
  updateAssetUrl: (assetId: string, url: string) => void
  removeAsset: (assetId: string) => void
  removeAssets: (assetIds: string[]) => void
  saveSettings: (next: SettingsState) => void
  addMemory: (item: MemoryItem) => void
  updateMemory: (id: string, patch: Partial<MemoryItem>) => void
  removeMemory: (id: string) => void
  applyTidy: (record: MemoryTidyRecord) => void
  undoRecord: (record: MemoryTidyRecord) => void
  toggleSkill: (skillId: string) => void
  setResidentSkill: (skillId: string | null) => void
  installSkill: (skillId: string) => void
  createSkill: (draft: SkillDraft) => void
  updateSkill: (skillId: string, draft: SkillDraft) => void
  deleteCustomSkill: (skillId: string) => void
  setCompareModels: (modelIds: string[]) => void
  togglePinnedModel: (modelId: string) => void
  toggleMyModel: (modelId: string) => void
  setFlag: <K extends keyof DemoFlags>(key: K, value: DemoFlags[K]) => void
  setToast: (toast: ToastState | null) => void
  bumpEpoch: () => void
  resetDemo: () => void
}

const seedAssets = (): AssetRecord[] => {
  const picks: {
    fixtureId: string
    kind: AssetRecord['kind']
    name: string
    text?: string
  }[] = [
    { fixtureId: 'image-landscape', kind: 'image', name: '横版图片结果.png' },
    { fixtureId: 'image-portrait', kind: 'image', name: '竖版图片结果.jpg' },
    { fixtureId: 'video-landscape', kind: 'video', name: '演示短片.mp4' },
    { fixtureId: 'audio-song', kind: 'audio', name: '合成旋律.mp3' },
    { fixtureId: 'doc-xlsx', kind: 'document', name: '143 型号统计.xlsx' },
    { fixtureId: 'doc-docx', kind: 'document', name: '产品演示说明.docx' },
  ]
  const assets: AssetRecord[] = picks.flatMap((pick) => {
    const fixture = FIXTURES.find((item) => item.id === pick.fixtureId)
    if (!fixture) return []
    return [
      {
        id: newId('asset'),
        name: pick.name,
        mime: fixture.mime,
        size: fixture.bytes,
        kind: pick.kind,
        createdAt: Date.now() - Math.random() * 86_400_000,
        url: fixture.url,
        source: 'sample',
      },
    ]
  })
  assets.push({
    id: 'asset-seed-text',
    name: '演示旁白.txt',
    mime: 'text/plain',
    size: 220,
    kind: 'text',
    createdAt: Date.now() - 3_600_000,
    text: '这是一段可编辑的本地文本资产。\n\n它不会上传到服务器，修改只保存在浏览器 localStorage。\n\n用于验证文本资产的新建、编辑、删除与批量操作。',
    source: 'sample',
  })
  return assets
}

const seedDevices = (): LoginDeviceRecord[] => [
  {
    id: 'device-current',
    deviceName: 'Chrome · Windows',
    ip: '127.0.0.1',
    location: '本地演示环境 · 离线会话',
    lastActiveAt: '2026-11-26 00:40:54',
    isCurrent: true,
  },
  {
    id: 'device-mac-demo',
    deviceName: 'Safari · macOS',
    ip: '198.51.100.24',
    location: '中国 四川省 成都市 电信（演示示例）',
    lastActiveAt: '2026-11-24 19:15:08',
    isCurrent: false,
  },
  {
    id: 'device-edge-demo',
    deviceName: 'Edge · Windows',
    ip: '203.0.113.88',
    location: '中国 北京市 联通（演示示例）',
    lastActiveAt: '2026-11-21 11:02:33',
    isCurrent: false,
  },
]

const seedSiteMessages = (): SiteMessageRecord[] => [
  {
    id: 'msg-demo-01',
    category: 'fund',
    tag: '通知',
    title: '演示算力初始化完成',
    content:
      '本机演示账户已初始化 10.24 演示算力，所有对话、图片、视频与音频生成仅在本地浏览器模拟，不会发生任何真实扣费。',
    createdAt: '2026-11-20 09:35',
    read: false,
  },
  {
    id: 'msg-demo-02',
    category: 'package',
    tag: '资源包',
    title: '本地样例资产库已就绪',
    content:
      '已内置横竖版图片、演示短片、合成旋律、Office 示例文档及文本资产，可在输入框左右资产选择器中随时复用。',
    createdAt: '2026-11-22 14:12',
    read: false,
  },
  {
    id: 'msg-demo-03',
    category: 'account',
    tag: '安全',
    title: '隐私模式与外观主题已支持本地保存',
    content:
      '可在右上角更多操作菜单中一键开启隐私模式遮罩余额，或切换深色/浅色/淡绿/淡蓝/自定义底色与背景图片。',
    createdAt: '2026-11-24 18:20',
    read: true,
  },
  {
    id: 'msg-demo-04',
    category: 'task',
    tag: '任务',
    title: '演示产物文件保留说明',
    content:
      '本地演示生成的作品与上传文件保存在当前浏览器存储中，重装浏览器或清理缓存前请及时下载保存。',
    createdAt: '2026-11-25 10:05',
    read: true,
  },
]

const seedFeedbacks = (): FeedbackRecord[] => [
  {
    id: 'fb-seed-01',
    title: '希望支持快捷键快速打开技能广场与历史会话',
    description:
      '在长对话场景中，希望能更快切换对话历史与技能面板，减少鼠标来回移动。',
    images: [],
    status: '已收到（本地演示）',
    createdAt: Date.now() - 86_400_000 * 2,
  },
]

const initialState = (language: DemoLanguage) => ({
  workspaceView: 'models' as 'models' | 'agents' | 'inspiration' | 'profile',
  previousWorkspaceView: 'models' as 'models' | 'agents' | 'inspiration',
  privacyMode: false,
  appearanceTheme: 'dark' as AppearancePreset,
  customBgColor: null as string | null,
  customBgImage: null as string | null,
  userNickname: '',
  lowBalanceAlert: false,
  loginDevices: seedDevices(),
  siteMessages: seedSiteMessages(),
  complaints: [] as ComplaintRecord[],
  feedbacks: seedFeedbacks(),
  activeAgentId: 'ppt',
  activeAgentRunId: null as string | null,
  agentRuns: [] as AgentRun[],
  favoriteInspirationIds: [] as string[],
  inspirationHistory: [] as string[],
  inspirationMetrics: {} as Record<
    string,
    { uses: number; views: number; revenue: number }
  >,
  galleryCategory: '' as string | string[],
  gallerySearch: '',
  galleryView: 'square' as const,
  inspirationDraft: null as {
    modelId: string
    prompt: string
    params: Record<string, string>
  } | null,
  version: 1,
  hydrated: false,
  language,
  category: 'chat' as CategoryFilter,
  activeModelId: 'chat-002',
  activeThreadId: null as string | null,
  channelStrategy: 'auto' as const,
  channelId: null as string | null,
  enabledChannelIds: [
    ...CHANNELS.map((channel) => channel.id),
    ...DEFAULT_MEDIA_CHANNEL_IDS,
  ],
  channelParticipationVersion: 2,
  chatSpeed: 'standard' as const,
  customChannels: [] as ChannelInfo[],
  customVoices: [] as VoiceProfile[],
  threads: [] as ChatThread[],
  tasks: [] as MediaTask[],
  ledger: [] as LedgerEntry[],
  assets: seedAssets(),
  settings: { ...DEFAULT_SETTINGS },
  memories: [] as MemoryItem[],
  tidyRecords: [] as MemoryTidyRecord[],
  selectedSkillIds: [] as string[],
  residentSkillId: null as string | null,
  installedSkillIds: [] as string[],
  customSkills: [] as SkillDefinition[],
  compareModelIds: [] as string[],
  pinnedModelIds: ['chat-002', 'chat-003'],
  myModelIds: [] as string[],
  activePanel: null as DemoPanel | null,
  flags: {
    failNextTask: false,
    failNextChat: false,
    timeoutNextChat: false,
    disconnectNextChat: false,
    quotaNextTask: false,
    slowNetwork: false,
    refunds: 0,
    failedRefunded: 0,
  } satisfies DemoFlags,
  epoch: 1,
  toast: null as ToastState | null,
  editingTask: null as MediaTask | null,
})

function readInitialLanguage(): DemoLanguage {
  if (typeof window === 'undefined') return 'zhCN'
  try {
    const stored = window.localStorage.getItem('mowan-llm-demo-language')
    const allowed: DemoLanguage[] = [
      'zhCN',
      'zhTW',
      'en',
      'ja',
      'fr',
      'ru',
      'vi',
    ]
    return allowed.includes(stored as DemoLanguage)
      ? (stored as DemoLanguage)
      : 'zhCN'
  } catch {
    return 'zhCN'
  }
}

export const useDemoStore = create<DemoStore>()(
  persist(
    (set, get) => ({
      ...initialState(readInitialLanguage()),
      setWorkspaceView: (workspaceView) =>
        set((state) => {
          let previousWorkspaceView = state.previousWorkspaceView
          if (workspaceView !== 'profile') {
            previousWorkspaceView = workspaceView
          } else if (state.workspaceView !== 'profile') {
            previousWorkspaceView = state.workspaceView
          }
          return { workspaceView, previousWorkspaceView }
        }),
      togglePrivacyMode: () =>
        set((state) => ({ privacyMode: !state.privacyMode })),
      setAppearanceTheme: (appearanceTheme) => set({ appearanceTheme }),
      setCustomBgColor: (customBgColor) => set({ customBgColor }),
      setCustomBgImage: (customBgImage) => set({ customBgImage }),
      setUserNickname: (userNickname) =>
        set({ userNickname: userNickname.trim().slice(0, 24) }),
      setLowBalanceAlert: (lowBalanceAlert) => set({ lowBalanceAlert }),
      kickDevice: (deviceId) =>
        set((state) => ({
          loginDevices: state.loginDevices.filter(
            (device) => device.isCurrent || device.id !== deviceId
          ),
        })),
      markSiteMessageRead: (id) =>
        set((state) => ({
          siteMessages: state.siteMessages.map((msg) =>
            msg.id === id ? { ...msg, read: true } : msg
          ),
        })),
      markAllSiteMessagesRead: () =>
        set((state) => ({
          siteMessages: state.siteMessages.map((msg) => ({
            ...msg,
            read: true,
          })),
        })),
      deleteSiteMessages: (ids) =>
        set((state) => ({
          siteMessages: state.siteMessages.filter(
            (msg) => !ids.includes(msg.id)
          ),
        })),
      addComplaint: (record) =>
        set((state) => ({ complaints: [record, ...state.complaints] })),
      addFeedback: (record) =>
        set((state) => ({ feedbacks: [record, ...state.feedbacks] })),
      setActiveAgent: (activeAgentId) => set({ activeAgentId }),
      addAgentRun: (run) =>
        set((state) => ({ agentRuns: [run, ...state.agentRuns] })),
      updateAgentRun: (id, patch) =>
        set((state) => ({
          agentRuns: state.agentRuns.map((run) =>
            run.id === id ? { ...run, ...patch, id: run.id } : run
          ),
        })),
      deleteAgentRun: (id) =>
        set((state) => ({
          agentRuns: state.agentRuns.filter((run) => run.id !== id),
        })),
      toggleInspirationFavorite: (id) =>
        set((state) => ({
          favoriteInspirationIds: state.favoriteInspirationIds.includes(id)
            ? state.favoriteInspirationIds.filter((item) => item !== id)
            : [...state.favoriteInspirationIds, id],
        })),
      noteInspirationUse: (id) =>
        set((state) => {
          const metrics = state.inspirationMetrics[id] ?? {
            uses: 0,
            views: 0,
            revenue: 0,
          }
          return {
            inspirationHistory: [
              id,
              ...state.inspirationHistory.filter((item) => item !== id),
            ],
            inspirationMetrics: {
              ...state.inspirationMetrics,
              [id]: { ...metrics, uses: metrics.uses + 1 },
            },
          }
        }),
      noteInspirationView: (id) =>
        set((state) => {
          const metrics = state.inspirationMetrics[id] ?? {
            uses: 0,
            views: 0,
            revenue: 0,
          }
          return {
            inspirationMetrics: {
              ...state.inspirationMetrics,
              [id]: { ...metrics, views: metrics.views + 1 },
            },
          }
        }),
      setGalleryCategory: (galleryCategory) => set({ galleryCategory }),
      setGallerySearch: (gallerySearch) => set({ gallerySearch }),
      setGalleryView: (galleryView) =>
        set({ galleryView, galleryCategory: '' }),
      setLanguage: (language) => {
        try {
          localStorage.setItem('mowan-llm-demo-language', language)
          noteStorageWriteSuccess()
        } catch (reason) {
          reportStorageFailure(reason, 'write')
        }
        document.documentElement.lang = language
        set({ language })
      },
      setCategory: (category) => set({ category }),
      setActiveModel: (modelId) => {
        const state = get()
        const model =
          MODEL_CATEGORY_BY_PREFIX.find(([prefix]) =>
            modelId.startsWith(prefix)
          )?.[1] ?? 'audio'
        const thread = state.threads.find(
          (item) => item.id === state.activeThreadId
        )
        const keepThread =
          model === 'chat' &&
          thread &&
          thread.modelId === modelId &&
          thread.messages.length > 0
        set({
          activeModelId: modelId,
          category:
            state.category === 'all' || state.category === 'mine'
              ? state.category
              : model,
          activeThreadId: keepThread ? state.activeThreadId : null,
          enabledChannelIds:
            model !== 'chat' &&
            ![...getDemoChannels(modelId), ...state.customChannels].some(
              (channel) => state.enabledChannelIds.includes(channel.id)
            )
              ? [...state.enabledChannelIds, getDemoChannels(modelId)[0].id]
              : state.enabledChannelIds,
          channelId: [
            ...getDemoChannels(modelId),
            ...state.customChannels,
          ].some((channel) => channel.id === state.channelId)
            ? state.channelId
            : null,
        })
      },
      setActivePanel: (activePanel) => set({ activePanel }),
      setChannelStrategy: (channelStrategy) =>
        set({ channelStrategy, channelId: null }),
      setChannel: (channelId) => set({ channelId }),
      setEnabledChannels: (enabledChannelIds) =>
        set((state) => ({
          enabledChannelIds,
          channelId:
            state.channelId && enabledChannelIds.includes(state.channelId)
              ? state.channelId
              : null,
        })),
      setChatSpeed: (chatSpeed) => set({ chatSpeed }),
      addChannel: (channel) =>
        set((state) => ({
          customChannels: [...state.customChannels, channel],
          enabledChannelIds: [
            ...(state.enabledChannelIds ?? CHANNELS.map((item) => item.id)),
            channel.id,
          ],
        })),
      removeChannel: (channelId) =>
        set((state) => ({
          customChannels: state.customChannels.filter(
            (channel) => channel.id !== channelId
          ),
          enabledChannelIds: (
            state.enabledChannelIds ?? CHANNELS.map((channel) => channel.id)
          ).filter((id) => id !== channelId),
          channelId: state.channelId === channelId ? null : state.channelId,
        })),
      addVoice: (voice) =>
        set((state) => ({ customVoices: [voice, ...state.customVoices] })),
      markVoiceUsed: (voiceId) =>
        set((state) => ({
          customVoices: state.customVoices.map((voice) =>
            voice.id === voiceId ? { ...voice, expiresAt: undefined } : voice
          ),
        })),
      createThread: (modelId, firstMessage) => {
        const id = newId('thread')
        const now = Date.now()
        const thread: ChatThread = {
          id,
          title: firstMessage
            ? firstMessage.content.slice(0, 28) || 'New chat'
            : 'New chat',
          modelId,
          messages: firstMessage ? [firstMessage] : [],
          createdAt: now,
          updatedAt: now,
        }
        set((state) => ({
          threads: [thread, ...state.threads],
          activeThreadId: id,
        }))
        return id
      },
      setActiveThread: (activeThreadId) => set({ activeThreadId }),
      addMessage: (threadId, message) =>
        set((state) => ({
          threads: state.threads.map((thread) =>
            thread.id === threadId
              ? {
                  ...thread,
                  messages: [...thread.messages, message],
                  updatedAt: Date.now(),
                }
              : thread
          ),
        })),
      updateMessage: (threadId, messageId, patch) =>
        set((state) => ({
          threads: state.threads.map((thread) =>
            thread.id === threadId
              ? {
                  ...thread,
                  messages: thread.messages.map((message) =>
                    message.id === messageId
                      ? { ...message, ...patch }
                      : message
                  ),
                  updatedAt: Date.now(),
                }
              : thread
          ),
        })),
      deleteMessage: (threadId, messageId) =>
        set((state) => ({
          threads: state.threads.map((thread) =>
            thread.id === threadId
              ? {
                  ...thread,
                  messages: thread.messages.filter(
                    (message) => message.id !== messageId
                  ),
                }
              : thread
          ),
        })),
      deleteThread: (threadId) =>
        set((state) => ({
          threads: state.threads.filter((thread) => thread.id !== threadId),
          activeThreadId:
            state.activeThreadId === threadId ? null : state.activeThreadId,
        })),
      renameThread: (threadId, title) =>
        set((state) => ({
          threads: state.threads.map((thread) =>
            thread.id === threadId
              ? { ...thread, title, updatedAt: Date.now() }
              : thread
          ),
        })),
      pinThread: (threadId) =>
        set((state) => ({
          threads: state.threads.map((thread) =>
            thread.id === threadId
              ? { ...thread, pinned: !thread.pinned }
              : thread
          ),
        })),
      clearThreads: () => set({ threads: [], activeThreadId: null }),
      mergeThreads: (threadIds, modelId) => {
        const state = get()
        const sources = threadIds
          .map((id) => state.threads.find((thread) => thread.id === id))
          .filter((thread): thread is ChatThread => Boolean(thread))
        if (sources.length < 1) return null
        const id = newId('thread')
        const seen = new Set<string>()
        const messages = sources
          .flatMap((thread) =>
            thread.messages
              .filter((message) => {
                const originId = message.originMessageId ?? message.id
                if (seen.has(originId)) return false
                seen.add(originId)
                return true
              })
              .map((message) => ({
                ...message,
                id: newId('msg'),
                originMessageId: message.originMessageId ?? message.id,
                meta: message.meta
                  ? {
                      ...message.meta,
                      tools: message.meta.tools.map(
                        (tool) => `${tool} · ${thread.modelId}`
                      ),
                    }
                  : undefined,
              }))
          )
          .sort((left, right) => left.createdAt - right.createdAt)
        const thread: ChatThread = {
          id,
          title: `合并 · ${sources[0].title}`,
          modelId,
          messages,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }
        set((current) => ({
          threads: [thread, ...current.threads],
          activeThreadId: id,
        }))
        return id
      },
      transferThread: (threadId, modelId) => {
        const source = get().threads.find((thread) => thread.id === threadId)
        if (!source) return null
        const id = newId('thread')
        const thread: ChatThread = {
          ...source,
          id,
          title: `转移 · ${source.title}`,
          modelId,
          messages: source.messages.map((message) => ({
            ...message,
            id: newId('msg'),
            originMessageId: message.originMessageId ?? message.id,
          })),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }
        set((state) => ({
          threads: [thread, ...state.threads],
          activeThreadId: id,
        }))
        return id
      },
      addTask: (task) => set((state) => ({ tasks: [task, ...state.tasks] })),
      updateTask: (taskId, patch) =>
        set((state) => ({
          tasks: state.tasks.map((task) =>
            task.id === taskId ? { ...task, ...patch } : task
          ),
        })),
      markTaskViewed: (taskId) =>
        set((state) => ({
          tasks: state.tasks.map((task) =>
            task.id === taskId ? { ...task, viewedAt: Date.now() } : task
          ),
        })),
      deleteTask: (taskId) =>
        set((state) => ({
          tasks: state.tasks.filter((task) => task.id !== taskId),
        })),
      clearTasks: (mode) =>
        set((state) => ({
          tasks:
            mode === 'all'
              ? []
              : state.tasks.filter(
                  (task) =>
                    task.status !== 'failed' && task.status !== 'cancelled'
                ),
        })),
      beginTaskEdit: (task) => set({ editingTask: task }),
      clearTaskEdit: () => set({ editingTask: null }),
      addLedger: (entry) =>
        set((state) => ({ ledger: [entry, ...state.ledger] })),
      refundLedger: (taskId, attemptId) =>
        set((state) => {
          let changed = false
          const ledger = state.ledger.map((entry) => {
            if (
              entry.taskId !== taskId ||
              entry.attemptId !== attemptId ||
              entry.status !== 'charged'
            ) {
              return entry
            }
            changed = true
            return { ...entry, status: 'refunded' as const }
          })
          if (!changed) return { ledger }
          return {
            ledger,
            flags: {
              ...state.flags,
              refunds: state.flags.refunds + 1,
              failedRefunded: state.flags.failedRefunded + 1,
            },
          }
        }),
      addAsset: (asset) =>
        set((state) => ({ assets: [asset, ...state.assets] })),
      updateAssetText: (assetId, text, name) =>
        set((state) => ({
          assets: state.assets.map((asset) =>
            asset.id === assetId
              ? {
                  ...asset,
                  text,
                  name: name ?? asset.name,
                  size: new Blob([text]).size,
                }
              : asset
          ),
        })),
      updateAssetUrl: (assetId, url) =>
        set((state) => ({
          assets: state.assets.map((asset) =>
            asset.id === assetId ? { ...asset, url } : asset
          ),
          threads: state.threads.map((thread) => ({
            ...thread,
            messages: thread.messages.map((message) => ({
              ...message,
              attachments: message.attachments?.map((item) =>
                item.assetId === assetId ? { ...item, url } : item
              ),
            })),
          })),
          tasks: state.tasks.map((task) => ({
            ...task,
            materials: task.materials.map((item) =>
              item.assetId === assetId ? { ...item, url } : item
            ),
          })),
        })),
      removeAsset: (assetId) =>
        set((state) => ({
          assets: state.assets.filter((asset) => asset.id !== assetId),
        })),
      removeAssets: (assetIds) =>
        set((state) => ({
          assets: state.assets.filter((asset) => !assetIds.includes(asset.id)),
        })),
      saveSettings: (next) => set({ settings: next }),
      addMemory: (item) =>
        set((state) => ({ memories: [item, ...state.memories] })),
      updateMemory: (id, patch) =>
        set((state) => ({
          memories: state.memories.map((item) =>
            item.id === id ? { ...item, ...patch } : item
          ),
        })),
      removeMemory: (id) =>
        set((state) => ({
          memories: state.memories.filter((item) => item.id !== id),
        })),
      applyTidy: (record) =>
        set((state) => ({
          memories: state.memories.filter(
            (item) => !record.removedIds.includes(item.id)
          ),
          tidyRecords: [record, ...state.tidyRecords],
        })),
      undoRecord: (record) =>
        set((state) => {
          const existing = new Set(state.memories.map((item) => item.id))
          const restored = record.removed.filter(
            (item) => !existing.has(item.id)
          )
          return {
            tidyRecords: state.tidyRecords.filter(
              (item) => item.id !== record.id
            ),
            memories: [...restored, ...state.memories],
          }
        }),
      toggleSkill: (skillId) =>
        set((state) => {
          if (state.selectedSkillIds.includes(skillId)) {
            return {
              selectedSkillIds: state.selectedSkillIds.filter(
                (id) => id !== skillId
              ),
            }
          }
          if (state.selectedSkillIds.length >= 30) return {}
          return { selectedSkillIds: [...state.selectedSkillIds, skillId] }
        }),
      setResidentSkill: (skillId) => {
        if (skillId) {
          const state = get()
          const skill = [...SKILLS, ...state.customSkills].find(
            (item) => item.id === skillId
          )
          if (skill && skill.content.length > 30000) return
        }
        set({ residentSkillId: skillId })
      },
      installSkill: (skillId) => {
        const state = get()
        const source = [...SKILLS, ...state.customSkills].find(
          (skill) => skill.id === skillId
        )
        if (!source) return
        if (state.installedSkillIds.includes(skillId)) return
        const copy: SkillDefinition = {
          ...source,
          id: newId('skill-copy'),
          name: `${source.name} · 副本`,
          source: 'mine',
          official: false,
          canInstall: false,
          installs: source.installs,
          uses: 0,
        }
        set((current) => ({
          installedSkillIds: [...current.installedSkillIds, skillId],
          customSkills: [copy, ...current.customSkills],
        }))
      },
      createSkill: (draft) => {
        const skill: SkillDefinition = {
          id: newId('skill'),
          name: draft.name,
          description: draft.trigger || draft.content.slice(0, 80),
          trigger: draft.trigger,
          content: draft.content,
          source: 'mine',
          category: draft.category,
          author: '我',
          installs: 0,
          uses: 0,
          hot: 0,
          canInstall: false,
          official: false,
          avatar: draft.avatar,
          tools: draft.tools,
          modeLimit: draft.mode,
        }
        set((state) => ({
          customSkills: [skill, ...state.customSkills],
          selectedSkillIds:
            draft.mode === 'resident'
              ? state.selectedSkillIds
              : [...state.selectedSkillIds, skill.id].slice(0, 30),
          residentSkillId:
            draft.mode === 'resident' ? skill.id : state.residentSkillId,
        }))
      },
      updateSkill: (skillId, draft) =>
        set((state) => {
          let residentSkillId = state.residentSkillId
          if (draft.mode === 'resident') {
            residentSkillId = draft.content.length <= 30000 ? skillId : null
          } else if (state.residentSkillId === skillId) {
            residentSkillId = null
          }
          return {
            customSkills: state.customSkills.map((skill) =>
              skill.id === skillId
                ? {
                    ...skill,
                    name: draft.name,
                    description: draft.trigger || draft.content.slice(0, 80),
                    trigger: draft.trigger,
                    content: draft.content,
                    category: draft.category,
                    avatar: draft.avatar,
                    tools: draft.tools,
                    modeLimit: draft.mode,
                  }
                : skill
            ),
            residentSkillId,
            selectedSkillIds:
              draft.mode === 'ondemand' &&
              !state.selectedSkillIds.includes(skillId)
                ? [...state.selectedSkillIds, skillId].slice(0, 30)
                : state.selectedSkillIds.filter(
                    (id) => id !== skillId || draft.mode === 'ondemand'
                  ),
          }
        }),
      deleteCustomSkill: (skillId) =>
        set((state) => ({
          customSkills: state.customSkills.filter(
            (skill) => skill.id !== skillId
          ),
          selectedSkillIds: state.selectedSkillIds.filter(
            (id) => id !== skillId
          ),
          residentSkillId:
            state.residentSkillId === skillId ? null : state.residentSkillId,
        })),
      setCompareModels: (compareModelIds) => set({ compareModelIds }),
      togglePinnedModel: (modelId) =>
        set((state) => ({
          pinnedModelIds: state.pinnedModelIds.includes(modelId)
            ? state.pinnedModelIds.filter((id) => id !== modelId)
            : [modelId, ...state.pinnedModelIds],
        })),
      toggleMyModel: (modelId) =>
        set((state) => ({
          myModelIds: state.myModelIds.includes(modelId)
            ? state.myModelIds.filter((id) => id !== modelId)
            : [modelId, ...state.myModelIds],
        })),
      setFlag: (key, value) =>
        set((state) => ({ flags: { ...state.flags, [key]: value } })),
      setToast: (toast) => set({ toast }),
      bumpEpoch: () => set((state) => ({ epoch: state.epoch + 1 })),
      resetDemo: () => {
        const language = get().language
        clearComposerDrafts()
        set({
          ...initialState(language),
          language,
          hydrated: true,
          epoch: get().epoch + 1,
        })
      },
    }),
    {
      name: 'mowan-llm-demo-v1',
      version: 1,
      storage: createJSONStorage(() => safeStorage),
      merge: (persisted, current) => {
        const stored = persisted as Partial<DemoStore> | undefined
        const merged = { ...current, ...stored }
        if (stored?.channelParticipationVersion !== 2) {
          merged.enabledChannelIds = [
            ...new Set([
              ...(stored?.enabledChannelIds ?? current.enabledChannelIds),
              ...DEFAULT_MEDIA_CHANNEL_IDS,
            ]),
          ]
          merged.channelParticipationVersion = 2
        }
        if (
          merged.channelId &&
          ![
            ...getDemoChannels(merged.activeModelId),
            ...merged.customChannels,
          ].some(
            (channel) =>
              channel.id === merged.channelId &&
              merged.enabledChannelIds.includes(channel.id)
          )
        ) {
          merged.channelId = null
        }
        return merged
      },
      partialize: (state) => ({
        workspaceView: state.workspaceView,
        previousWorkspaceView: state.previousWorkspaceView,
        privacyMode: state.privacyMode,
        appearanceTheme: state.appearanceTheme,
        customBgColor: state.customBgColor,
        customBgImage: state.customBgImage,
        userNickname: state.userNickname,
        lowBalanceAlert: state.lowBalanceAlert,
        loginDevices: state.loginDevices,
        siteMessages: state.siteMessages,
        complaints: state.complaints,
        feedbacks: state.feedbacks,
        activeAgentId: state.activeAgentId,
        activeAgentRunId: state.activeAgentRunId,
        agentRuns: state.agentRuns,
        favoriteInspirationIds: state.favoriteInspirationIds,
        inspirationHistory: state.inspirationHistory,
        inspirationMetrics: state.inspirationMetrics,
        galleryCategory: state.galleryCategory,
        version: state.version,
        language: state.language,
        category: state.category,
        activeModelId: state.activeModelId,
        activeThreadId: state.activeThreadId,
        channelStrategy: state.channelStrategy,
        channelId: state.channelId,
        enabledChannelIds: state.enabledChannelIds,
        channelParticipationVersion: state.channelParticipationVersion,
        chatSpeed: state.chatSpeed,
        customChannels: state.customChannels,
        customVoices: state.customVoices,
        threads: state.threads,
        tasks: state.tasks,
        ledger: state.ledger,
        assets: state.assets.map((asset) => ({ ...asset, blob: undefined })),
        settings: state.settings,
        memories: state.memories,
        tidyRecords: state.tidyRecords,
        selectedSkillIds: state.selectedSkillIds,
        residentSkillId: state.residentSkillId,
        installedSkillIds: state.installedSkillIds,
        customSkills: state.customSkills,
        compareModelIds: state.compareModelIds,
        pinnedModelIds: state.pinnedModelIds,
        myModelIds: state.myModelIds,
        flags: state.flags,
        epoch: state.epoch,
      }),
      onRehydrateStorage: () => (state, error) => {
        if (error) reportStorageFailure(error, 'hydrate')
        if (state) {
          state.hydrated = true
        }
      },
    }
  )
)

export type { CategoryFilter, DemoStore }
