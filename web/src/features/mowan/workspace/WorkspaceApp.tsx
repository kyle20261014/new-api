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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowUpToLine,
  ChevronRight,
  HelpCircle,
  History,
  LayoutGrid,
  Lightbulb,
  ListTodo,
  Plus,
  X,
} from 'lucide-react'
import {
  Suspense,
  lazy,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { LoadingState } from '@/components/loading-state'
import { normalizeInterfaceLanguage } from '@/i18n/languages'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { applySourceRemBase } from '../llm-demo/lib/source-rem'
import {
  dispatchOpenAdvancedSettings,
  dispatchOpenConversation,
} from './agent/api'
import { getWorkspaceBootstrap, updateWorkspacePrefs } from './api'
import { ModelGuideDialog } from './components/ModelGuideDialog'
import { ModelPickerDialog } from './components/ModelPickerDialog'
import { ProfileCenterView } from './components/ProfileCenterView'
import {
  TopMenuDialogs,
  type ActiveTopDialog,
} from './components/TopMenuDialogs'
import { TopMoreMenu } from './components/TopMoreMenu'
import { WorkspaceSidebar } from './components/WorkspaceSidebar'
import { WorkspaceStage } from './components/WorkspaceStage'
import {
  WORKSPACE_ACTIVE_CONV_STORAGE_KEY,
  WORKSPACE_ACTIVE_MODEL_STORAGE_KEY,
  WORKSPACE_THEME_CACHE_STORAGE_KEY,
  isWorkspaceViewTemporarilyClosed,
  storedLocaleToUiCode,
} from './constants'
import { resolveWorkspaceAgentId } from './lib/agent-catalog'
import { resolveWorkspacePalette } from './lib/theme'
import { MediaProcessorHost } from './media-tools'
import { resolveAudioSubMode } from './studios/studio-schemas'
import { TaskPanel } from './studios/TaskPanel'
import type {
  AuthorizedTopMenuItemId,
  SupportConfig,
  UserPrefs,
  WorkspaceCategoryTab,
  WorkspaceMainView,
  WorkspaceStoredLocale,
  WorkspaceThemePreset,
} from './types'
import './agent/register'
import './chat/register'
import './studios/register'

// Exact prototype stylesheet cascade (prototype-core.css is scoped to :has(.demo-shell) so admin console is unaffected)
import './prototype-core.css'
import '../llm-demo/source-light-theme.css'
import '../llm-demo/source-llm-polish.css'
import '../llm-demo/top-menu.css'
import '../llm-demo/channel-source.css'
import '../llm-demo/chat-parent-source.css'
import '../llm-demo/model-chip-source.css'
import '../llm-demo/model-guide-source.css'
import '../llm-demo/model-introduction-source.css'
import '../llm-demo/skills-portal-source.css'
import '../llm-demo/skills-portal-adapter.css'
import '../llm-demo/source-collapse.css'
import '../llm-demo/dialog-flow.css'
import '../llm-demo/workspaces.css'
import '../llm-demo/source-independent-music.css'
import './studios/camera-plaza.css'
import './workspace.css'

const LazyDemoPreviewBridge = lazy(async () => {
  const mod = await import('./components/DemoPreviewBridge')
  return { default: mod.DemoPreviewBridge }
})

const DEFAULT_PREFS: UserPrefs = {
  user_id: 0,
  theme_preset: 'dark',
  custom_bg_color: '',
  custom_bg_url: '',
  locale: 'zh',
  sidebar_collapsed: false,
  privacy_mode: false,
  low_balance_alert: false,
  pinned_models: [],
  mine_models: [],
  enter_to_send: true,
  routing_strategy: 'balanced',
  manual_channels: {},
  channel_exclusions: {},
  updated_at: 0,
}

const DEFAULT_SUPPORT: SupportConfig = {
  online_enabled: true,
  hours: '09:30 - 22:00',
  channels: [],
  contact_wechat: '',
  contact_email: '',
  qr_url: '',
  notice: '',
}

const BODY_HOST_THEME_ATTRS = [
  'data-theme-preset',
  'data-theme-font',
  'data-theme-radius',
  'data-theme-scale',
  'data-theme-content-layout',
] as const

const ALLOWED_THEME_PRESETS = new Set<WorkspaceThemePreset>([
  'dark',
  'light',
  'mint',
  'sky',
  'system',
])

function readCachedWorkspaceTheme(): Partial<
  Pick<UserPrefs, 'theme_preset' | 'custom_bg_color' | 'custom_bg_url'>
> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(WORKSPACE_THEME_CACHE_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const result: Partial<
      Pick<UserPrefs, 'theme_preset' | 'custom_bg_color' | 'custom_bg_url'>
    > = {}
    if (
      typeof parsed.theme_preset === 'string' &&
      ALLOWED_THEME_PRESETS.has(parsed.theme_preset as WorkspaceThemePreset)
    ) {
      result.theme_preset = parsed.theme_preset as WorkspaceThemePreset
    }
    if (typeof parsed.custom_bg_color === 'string') {
      result.custom_bg_color = parsed.custom_bg_color
    }
    if (typeof parsed.custom_bg_url === 'string') {
      result.custom_bg_url = parsed.custom_bg_url
    }
    return result
  } catch {
    return {}
  }
}

function writeCachedWorkspaceTheme(
  prefs: Pick<UserPrefs, 'theme_preset' | 'custom_bg_color' | 'custom_bg_url'>
): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      WORKSPACE_THEME_CACHE_STORAGE_KEY,
      JSON.stringify({
        theme_preset: prefs.theme_preset,
        custom_bg_color: prefs.custom_bg_color,
        custom_bg_url: prefs.custom_bg_url,
      })
    )
  } catch {
    // ignore restricted storage
  }
}

function readStoredActiveModel(): string {
  if (typeof window === 'undefined') return ''
  try {
    return (
      window.sessionStorage.getItem(WORKSPACE_ACTIVE_MODEL_STORAGE_KEY) ?? ''
    )
  } catch {
    return ''
  }
}

function persistActiveModel(modelName: string): void {
  if (typeof window === 'undefined') return
  try {
    if (modelName) {
      window.sessionStorage.setItem(
        WORKSPACE_ACTIVE_MODEL_STORAGE_KEY,
        modelName
      )
    } else {
      window.sessionStorage.removeItem(WORKSPACE_ACTIVE_MODEL_STORAGE_KEY)
    }
  } catch {
    // ignore restricted storage
  }
}

function readStoredConversation(): string {
  if (typeof window === 'undefined') return ''
  try {
    return (
      window.sessionStorage.getItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY) ?? ''
    )
  } catch {
    return ''
  }
}

function persistConversation(convId: string): void {
  if (typeof window === 'undefined') return
  try {
    if (convId) {
      window.sessionStorage.setItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY, convId)
    } else {
      window.sessionStorage.removeItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY)
    }
  } catch {
    // ignore restricted storage
  }
}

function clearPersistedConversation(): void {
  persistConversation('')
}

export interface WorkspaceSearchSync {
  view?: WorkspaceMainView
  tab?: WorkspaceCategoryTab
  model?: string
  conv?: string
  audioMode?: 'tts' | 'music'
  agent?: string
}

export interface WorkspaceAppProps {
  onNavigateToConsole?: () => void
  onSyncSearch?: (search: WorkspaceSearchSync) => void
  initialView?: WorkspaceMainView
  initialTab?: WorkspaceCategoryTab
  initialModel?: string
  initialConv?: string
  initialAudioMode?: 'tts' | 'music'
  initialAgentId?: string
}

export function WorkspaceApp(props?: WorkspaceAppProps) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const authUser = useAuthStore((s) => s.auth.user)
  const updateUserInStore = useAuthStore((s) => s.auth.setUser)
  const uiLang = normalizeInterfaceLanguage(
    i18n.resolvedLanguage || i18n.language
  )

  const requestedClosedInitialView = isWorkspaceViewTemporarilyClosed(
    props?.initialView
  )
  const initialView: WorkspaceMainView = requestedClosedInitialView
    ? 'llm'
    : (props?.initialView ?? 'llm')
  const initialTab: WorkspaceCategoryTab = props?.initialTab ?? 'all'
  const normalizedInitialModel = props?.initialModel?.trim() ?? ''
  const normalizedInitialConv = props?.initialConv?.trim() ?? ''
  const initialAudioMode = props?.initialAudioMode
  const hasExplicitModelOrCategoryTarget = Boolean(
    normalizedInitialModel ||
    initialAudioMode ||
    (props?.initialTab &&
      props.initialTab !== 'all' &&
      props.initialTab !== 'mine')
  )
  const deepLinkKey = JSON.stringify([
    props?.initialView ?? null,
    props?.initialTab ?? null,
    normalizedInitialModel || null,
    normalizedInitialConv || null,
    props?.initialAudioMode ?? null,
    props?.initialAgentId ?? null,
  ])

  const [mainView, setMainView] = useState<WorkspaceMainView>(initialView)
  const [previousView, setPreviousView] = useState<
    Exclude<WorkspaceMainView, 'profile'>
  >(initialView === 'profile' ? 'llm' : initialView)
  const [categoryTab, setCategoryTab] =
    useState<WorkspaceCategoryTab>(initialTab)
  const [requestedAudioMode, setRequestedAudioMode] = useState<
    'tts' | 'music' | undefined
  >(initialAudioMode)
  const [activeConvId, setActiveConvId] = useState(() => {
    if (normalizedInitialConv) {
      persistConversation(normalizedInitialConv)
      return normalizedInitialConv
    }
    if (hasExplicitModelOrCategoryTarget) {
      return ''
    }
    return readStoredConversation()
  })
  const [selectedModelName, setSelectedModelName] = useState(() => {
    if (normalizedInitialModel) {
      if (
        !normalizedInitialConv &&
        normalizedInitialModel !== readStoredActiveModel()
      ) {
        clearPersistedConversation()
      }
      return normalizedInitialModel
    }
    if (hasExplicitModelOrCategoryTarget && !normalizedInitialConv) {
      clearPersistedConversation()
      return ''
    }
    return readStoredActiveModel()
  })
  const [activeAgentId, setActiveAgentId] = useState(() =>
    props?.initialAgentId
      ? resolveWorkspaceAgentId(props.initialAgentId)
      : 'ppt'
  )
  const [sessionEpoch, setSessionEpoch] = useState(1)
  const deepLinkKeyRef = useRef(deepLinkKey)
  const pendingSelfSyncKeyRef = useRef<string | null>(null)
  const lastNotifiedClosedDeepLinkRef = useRef<string | null>(null)
  const onSyncSearchRef = useRef(props?.onSyncSearch)
  onSyncSearchRef.current = props?.onSyncSearch

  const [isMobileViewport, setIsMobileViewport] = useState(() => {
    if (typeof window === 'undefined') return false
    return (
      window.matchMedia?.('(max-width: 760px)').matches ??
      window.innerWidth <= 760
    )
  })
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === 'undefined') return false
    return (
      window.innerWidth >= 1367 &&
      window.localStorage.getItem('mowan-workspace-sidebar-collapsed') === '1'
    )
  })
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false)
  const [mobileFabOpen, setMobileFabOpen] = useState(false)

  const [guideOpen, setGuideOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [taskPanelOpen, setTaskPanelOpen] = useState(false)
  const [activeDialog, setActiveDialog] = useState<ActiveTopDialog>(null)
  const [chatScrollTopVisible, setChatScrollTopVisible] = useState(false)

  const floatingExpandRef = useRef<HTMLButtonElement>(null)
  const mobileFabRef = useRef<HTMLButtonElement>(null)
  const mobileMenuRef = useRef<HTMLDivElement>(null)
  const pendingFocusExpandRef = useRef(false)
  const hydratedPrefsRef = useRef(false)
  const cachedThemeRef = useRef(readCachedWorkspaceTheme())

  // Track narrow-screen viewport (`<= 760px`) via matchMedia so mobile drawer stays completely decoupled from desktop collapse state (W-02).
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(max-width: 760px)')
    const onChange = (event: MediaQueryListEvent) => {
      setIsMobileViewport(event.matches)
      if (!event.matches) {
        setMobileDrawerOpen(false)
      }
    }
    setIsMobileViewport(mq.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  // Match prototype root rem scaling while mounted on /workspace, restoring host rem on unmount.
  useEffect(() => {
    if (typeof document === 'undefined') return
    return applySourceRemBase(
      document.documentElement,
      typeof screen === 'undefined' ? undefined : screen.width
    )
  }, [])

  // Sync body.sidebar-open class used by prototype collapse button CSS (decoupled on mobile <=760px).
  const effectiveSidebarOpen = isMobileViewport ? mobileDrawerOpen : !collapsed
  useEffect(() => {
    if (typeof document === 'undefined') return
    const prev = document.body.classList.contains('sidebar-open')
    document.body.classList.toggle('sidebar-open', effectiveSidebarOpen)
    return () => {
      document.body.classList.toggle('sidebar-open', prev)
    }
  }, [effectiveSidebarOpen])

  // Dismiss mobile quick shortcut menu on Escape or outside click.
  useEffect(() => {
    if (!mobileFabOpen) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        mobileFabRef.current?.contains(target) ||
        mobileMenuRef.current?.contains(target)
      ) {
        return
      }
      setMobileFabOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileFabOpen(false)
        mobileFabRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [mobileFabOpen])

  const [systemDark, setSystemDark] = useState(() => {
    if (typeof window === 'undefined') return true
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true
  })

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return
    const listener = (event: MediaQueryListEvent) =>
      setSystemDark(event.matches)
    mq.addEventListener?.('change', listener)
    return () => mq.removeEventListener?.('change', listener)
  }, [])

  const bootstrapQuery = useQuery({
    queryKey: ['workspace', 'bootstrap'],
    queryFn: ({ signal }) => getWorkspaceBootstrap(signal),
  })

  const fallbackPrefs = useMemo<UserPrefs>(
    () => ({
      ...DEFAULT_PREFS,
      ...cachedThemeRef.current,
    }),
    []
  )
  const prefs = bootstrapQuery.data?.prefs ?? fallbackPrefs
  const models = useMemo(
    () => bootstrapQuery.data?.models ?? [],
    [bootstrapQuery.data?.models]
  )
  const vendors = useMemo(
    () => bootstrapQuery.data?.vendors ?? [],
    [bootstrapQuery.data?.vendors]
  )
  const support = bootstrapQuery.data?.support ?? DEFAULT_SUPPORT
  const unreadCount = bootstrapQuery.data?.unread_message_count ?? 0

  // Track chat scroll-to-top orb visibility and active conversation changes emitted by CloudChatStage.
  useEffect(() => {
    const onVisibility = (event: Event) => {
      const visible = Boolean(
        (event as CustomEvent<{ visible?: boolean }>).detail?.visible
      )
      setChatScrollTopVisible(visible)
    }
    const onConvChanged = (event: Event) => {
      const convId =
        (event as CustomEvent<{ conversationId?: string | null }>).detail
          ?.conversationId ?? ''
      setActiveConvId(convId || '')
    }
    window.addEventListener(
      'mowan-workspace:chat-scroll-top-visibility',
      onVisibility
    )
    window.addEventListener(
      'mowan-workspace:active-conversation-changed',
      onConvChanged
    )
    return () => {
      window.removeEventListener(
        'mowan-workspace:chat-scroll-top-visibility',
        onVisibility
      )
      window.removeEventListener(
        'mowan-workspace:active-conversation-changed',
        onConvChanged
      )
    }
  }, [])

  // Sync persisted preferences once on initial bootstrap
  useEffect(() => {
    if (!bootstrapQuery.data || hydratedPrefsRef.current) return
    hydratedPrefsRef.current = true
    const loadedPrefs = bootstrapQuery.data.prefs
    writeCachedWorkspaceTheme(loadedPrefs)
    if (typeof window !== 'undefined' && window.innerWidth >= 1367) {
      setCollapsed(Boolean(loadedPrefs.sidebar_collapsed))
      window.localStorage.setItem(
        'mowan-workspace-sidebar-collapsed',
        loadedPrefs.sidebar_collapsed ? '1' : '0'
      )
    }
    const targetUiLang = storedLocaleToUiCode(loadedPrefs.locale)
    const currentLang = i18n.resolvedLanguage || i18n.language
    if (currentLang !== targetUiLang) {
      void i18n.changeLanguage(targetUiLang)
    }
  }, [bootstrapQuery.data, i18n])

  // Focus floating expand button when sidebar collapses (A1)
  useEffect(() => {
    if (collapsed && pendingFocusExpandRef.current) {
      pendingFocusExpandRef.current = false
      floatingExpandRef.current?.focus()
    }
  }, [collapsed])

  const prefsMutation = useMutation({
    mutationFn: (patch: Partial<UserPrefs>) => updateWorkspacePrefs(patch),
    onSuccess: (saved) => {
      writeCachedWorkspaceTheme(saved)
      queryClient.setQueryData(
        ['workspace', 'bootstrap'],
        (old: typeof bootstrapQuery.data) =>
          old ? { ...old, prefs: saved } : old
      )
    },
    onError: (err) => handleServerError(err),
  })

  const handleUpdatePrefs = (patch: Partial<UserPrefs>) => {
    const nextMerged = { ...prefs, ...patch }
    if (
      patch.theme_preset !== undefined ||
      patch.custom_bg_color !== undefined ||
      patch.custom_bg_url !== undefined
    ) {
      writeCachedWorkspaceTheme(nextMerged)
    }
    queryClient.setQueryData(
      ['workspace', 'bootstrap'],
      (old: typeof bootstrapQuery.data) =>
        old ? { ...old, prefs: { ...old.prefs, ...patch } } : old
    )
    prefsMutation.mutate(patch)
  }

  const handleChangeLocale = (
    stored: WorkspaceStoredLocale,
    uiCode: string
  ) => {
    void i18n.changeLanguage(uiCode)
    handleUpdatePrefs({ locale: stored })
  }

  useEffect(() => {
    if (!requestedClosedInitialView) {
      lastNotifiedClosedDeepLinkRef.current = null
      return
    }
    if (lastNotifiedClosedDeepLinkRef.current === deepLinkKey) return
    // Defer to the next macrotask so sibling <Toaster /> in __root.tsx has subscribed,
    // and record the dedupe key only when the toast fires (safe under React StrictMode double-invoke).
    const timer = window.setTimeout(() => {
      if (lastNotifiedClosedDeepLinkRef.current === deepLinkKey) return
      lastNotifiedClosedDeepLinkRef.current = deepLinkKey
      toast.info(t('workspace.shell.entryNotOpen'))
    }, 0)
    return () => window.clearTimeout(timer)
  }, [deepLinkKey, requestedClosedInitialView, t])

  useEffect(() => {
    if (pendingSelfSyncKeyRef.current === deepLinkKey) {
      pendingSelfSyncKeyRef.current = null
      deepLinkKeyRef.current = deepLinkKey
      return
    }
    if (deepLinkKeyRef.current === deepLinkKey) return
    deepLinkKeyRef.current = deepLinkKey
    setMainView(initialView)
    if (initialView !== 'profile') {
      setPreviousView(initialView)
    }
    setCategoryTab(initialTab)
    setRequestedAudioMode(initialAudioMode)
    if (props?.initialAgentId) {
      setActiveAgentId(resolveWorkspaceAgentId(props.initialAgentId))
    }
    if (normalizedInitialConv) {
      persistConversation(normalizedInitialConv)
      setActiveConvId(normalizedInitialConv)
      dispatchOpenConversation(normalizedInitialConv)
    }
    if (normalizedInitialModel) {
      if (
        !normalizedInitialConv &&
        normalizedInitialModel !== readStoredActiveModel()
      ) {
        clearPersistedConversation()
        setActiveConvId('')
      }
      setSelectedModelName(normalizedInitialModel)
      persistActiveModel(normalizedInitialModel)
    } else if (hasExplicitModelOrCategoryTarget && !normalizedInitialConv) {
      clearPersistedConversation()
      setActiveConvId('')
      setSelectedModelName('')
    }
  }, [
    deepLinkKey,
    hasExplicitModelOrCategoryTarget,
    initialAudioMode,
    initialTab,
    initialView,
    normalizedInitialConv,
    normalizedInitialModel,
    props?.initialAgentId,
  ])

  const activeModel = useMemo(() => {
    if (models.length === 0) return null
    if (selectedModelName) {
      const exact = models.find((m) => m.model_name === selectedModelName)
      if (exact) return exact
      const lower = selectedModelName.toLowerCase()
      const caseInsensitive = models.find(
        (m) => m.model_name.toLowerCase() === lower
      )
      if (caseInsensitive) return caseInsensitive
    }
    if (
      categoryTab === 'chat' ||
      categoryTab === 'image' ||
      categoryTab === 'video' ||
      categoryTab === 'audio'
    ) {
      if (categoryTab === 'audio' && requestedAudioMode) {
        const subMatch = models.find(
          (m) =>
            m.category === 'audio' &&
            resolveAudioSubMode(m) === requestedAudioMode
        )
        if (subMatch) return subMatch
      }
      const categoryMatch = models.find((m) => m.category === categoryTab)
      if (categoryMatch) return categoryMatch
    }
    return models[0]
  }, [categoryTab, models, requestedAudioMode, selectedModelName])

  useEffect(() => {
    if (!activeModel || !hasExplicitModelOrCategoryTarget) return
    persistActiveModel(activeModel.model_name)
    if (!selectedModelName) {
      setSelectedModelName(activeModel.model_name)
    }
  }, [activeModel, hasExplicitModelOrCategoryTarget, selectedModelName])

  const activeModelName = activeModel?.model_name ?? ''
  const activeCategory = activeModel?.category ?? 'chat'
  const isMedia =
    mainView === 'llm' &&
    (activeCategory === 'image' ||
      activeCategory === 'video' ||
      activeCategory === 'audio')

  const handleUserSelectModel = (modelName: string) => {
    if (modelName !== activeModelName) {
      clearPersistedConversation()
      setActiveConvId('')
    }
    setRequestedAudioMode(undefined)
    setSelectedModelName(modelName)
    persistActiveModel(modelName)
  }

  const handleConversationSyncModel = (modelName: string) => {
    setRequestedAudioMode(undefined)
    setSelectedModelName(modelName)
    persistActiveModel(modelName)
  }

  // Bidirectional URL deep-link sync (W-14): reflect active view/tab/model/conv/agent back to URL query.
  useEffect(() => {
    const syncFn = onSyncSearchRef.current
    if (!syncFn) return
    if (mainView === 'llm' && !bootstrapQuery.data) return
    const nextSearch: WorkspaceSearchSync = {
      view: mainView === 'llm' ? undefined : mainView,
      tab:
        mainView === 'llm' && categoryTab !== 'all' ? categoryTab : undefined,
      model:
        mainView === 'llm' && activeModelName ? activeModelName : undefined,
      conv:
        mainView === 'llm' && !isMedia && activeConvId
          ? activeConvId
          : undefined,
      audioMode:
        mainView === 'llm' && activeCategory === 'audio' && requestedAudioMode
          ? requestedAudioMode
          : undefined,
      agent: mainView === 'agents' && activeAgentId ? activeAgentId : undefined,
    }
    const nextKey = JSON.stringify([
      nextSearch.view ?? null,
      nextSearch.tab ?? null,
      nextSearch.model ?? null,
      nextSearch.conv ?? null,
      nextSearch.audioMode ?? null,
      nextSearch.agent ?? null,
    ])
    if (nextKey === deepLinkKeyRef.current) return
    pendingSelfSyncKeyRef.current = nextKey
    deepLinkKeyRef.current = nextKey
    syncFn(nextSearch)
  }, [
    activeAgentId,
    activeCategory,
    activeConvId,
    activeModelName,
    bootstrapQuery.data,
    categoryTab,
    isMedia,
    mainView,
    requestedAudioMode,
  ])

  // When switching category tabs in sidebar, auto-select the first available model of that category (matching prototype)
  const handleSelectCategoryTab = (tab: WorkspaceCategoryTab) => {
    setRequestedAudioMode(undefined)
    setCategoryTab(tab)
    if (
      tab === 'chat' ||
      tab === 'image' ||
      tab === 'video' ||
      tab === 'audio'
    ) {
      if (activeModel?.category !== tab) {
        const first = models.find((m) => m.category === tab)
        if (first) handleUserSelectModel(first.model_name)
      }
    }
  }

  const handleToggleSidebar = () => {
    const next = !collapsed
    if (next) {
      pendingFocusExpandRef.current = true
    }
    setCollapsed(next)
    if (typeof window !== 'undefined' && window.innerWidth >= 1367) {
      window.localStorage.setItem(
        'mowan-workspace-sidebar-collapsed',
        next ? '1' : '0'
      )
      handleUpdatePrefs({ sidebar_collapsed: next })
    }
  }

  const handleTogglePin = (modelName: string) => {
    const current = prefs.pinned_models ?? []
    const next = current.includes(modelName)
      ? current.filter((id) => id !== modelName)
      : [...current, modelName]
    handleUpdatePrefs({ pinned_models: next })
  }

  const handleToggleMine = (modelName: string) => {
    const current = prefs.mine_models ?? []
    const next = current.includes(modelName)
      ? current.filter((id) => id !== modelName)
      : [...current, modelName]
    handleUpdatePrefs({ mine_models: next })
  }

  const handleSelectMainView = (view: WorkspaceMainView) => {
    if (isWorkspaceViewTemporarilyClosed(view)) {
      toast.info(t('workspace.shell.entryNotOpen'))
      return
    }
    if (view !== 'profile') {
      setPreviousView(view)
    } else if (mainView !== 'profile') {
      setPreviousView(mainView)
    }
    setMainView(view)
  }

  const handleTopMenuAction = (item: AuthorizedTopMenuItemId) => {
    if (item === 'profile') {
      handleSelectMainView('profile')
      return
    }
    if (item === 'privacy') {
      const next = !prefs.privacy_mode
      handleUpdatePrefs({ privacy_mode: next })
      toast.success(
        next
          ? t('workspace.menu.privacyEnabledToast')
          : t('workspace.menu.privacyDisabledToast')
      )
      return
    }
    setActiveDialog(item)
  }

  const handleNewChat = () => {
    handleSelectMainView('llm')
    clearPersistedConversation()
    setActiveConvId('')
    if (activeModel && activeModel.category !== 'chat') {
      const firstChat = models.find((m) => m.category === 'chat')
      if (firstChat) {
        setSelectedModelName(firstChat.model_name)
        persistActiveModel(firstChat.model_name)
      }
      if (categoryTab !== 'all' && categoryTab !== 'mine') {
        setCategoryTab('chat')
      }
    }
    setSessionEpoch((e) => e + 1)
  }

  const handleOpenConsole = () => {
    setMobileDrawerOpen(false)
    setMobileFabOpen(false)
    if (props?.onNavigateToConsole) {
      props.onNavigateToConsole()
      return
    }
    if (typeof window !== 'undefined') {
      window.location.assign('/dashboard')
    }
  }

  const palette = useMemo(
    () =>
      resolveWorkspacePalette({
        preset: prefs.theme_preset,
        customBgColor: prefs.custom_bg_color,
        customBgUrl: prefs.custom_bg_url,
        systemPrefersDark: systemDark,
      }),
    [prefs.custom_bg_color, prefs.custom_bg_url, prefs.theme_preset, systemDark]
  )

  // Snapshot and isolate host document & body theme attributes cleanly on mount/unmount (W-01).
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    const body = document.body
    const wasDark = root.classList.contains('dark')
    const prevTheme = root.getAttribute('data-theme')
    const prevHtmlThemePreset = root.getAttribute('data-theme-preset')
    const prevWorkspacePreset = root.getAttribute('data-workspace-preset')
    const prevTint = root.getAttribute('data-tint')
    const prevTintPage = root.style.getPropertyValue('--tint-page')
    const prevCustomBg = root.style.getPropertyValue('--mowan-custom-bg')
    const prevCustomImg = root.style.getPropertyValue('--mowan-custom-bg-image')

    const savedBodyAttrs = new Map<string, string | null>()
    for (const attr of BODY_HOST_THEME_ATTRS) {
      savedBodyAttrs.set(attr, body.getAttribute(attr))
    }

    root.removeAttribute('data-theme-preset')
    for (const attr of BODY_HOST_THEME_ATTRS) {
      body.removeAttribute(attr)
    }

    // Host ThemeCustomizationProvider applies data-theme-* to <body> in useEffect
    // (after child useLayoutEffect). Strip any re-applied host attributes while
    // WorkspaceApp is mounted, remembering the latest host value to restore on unmount.
    let bodyObserver: MutationObserver | null = null
    if (typeof MutationObserver !== 'undefined') {
      bodyObserver = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
          if (mutation.type !== 'attributes' || !mutation.attributeName)
            continue
          const attr = mutation.attributeName
          const nextVal = body.getAttribute(attr)
          if (nextVal !== null) {
            savedBodyAttrs.set(attr, nextVal)
            body.removeAttribute(attr)
          }
        }
      })
      bodyObserver.observe(body, {
        attributes: true,
        attributeFilter: [...BODY_HOST_THEME_ATTRS],
      })
    }

    return () => {
      bodyObserver?.disconnect()
      root.classList.toggle('dark', wasDark)
      if (prevTheme === null) root.removeAttribute('data-theme')
      else root.setAttribute('data-theme', prevTheme)
      if (prevHtmlThemePreset === null)
        root.removeAttribute('data-theme-preset')
      else root.setAttribute('data-theme-preset', prevHtmlThemePreset)
      if (prevWorkspacePreset === null) {
        root.removeAttribute('data-workspace-preset')
      } else {
        root.setAttribute('data-workspace-preset', prevWorkspacePreset)
      }
      if (prevTint === null) root.removeAttribute('data-tint')
      else root.setAttribute('data-tint', prevTint)
      if (prevTintPage) root.style.setProperty('--tint-page', prevTintPage)
      else root.style.removeProperty('--tint-page')
      if (prevCustomBg) {
        root.style.setProperty('--mowan-custom-bg', prevCustomBg)
      } else {
        root.style.removeProperty('--mowan-custom-bg')
      }
      if (prevCustomImg) {
        root.style.setProperty('--mowan-custom-bg-image', prevCustomImg)
      } else {
        root.style.removeProperty('--mowan-custom-bg-image')
      }
      for (const [attr, prevVal] of savedBodyAttrs.entries()) {
        if (prevVal === null) body.removeAttribute(attr)
        else body.setAttribute(attr, prevVal)
      }
    }
  }, [])

  // Keep workspace document attributes & CSS variables synced before paint (W-01 & W-47).
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    root.classList.toggle('dark', palette.mode === 'dark')
    root.setAttribute('data-theme', palette.mode)
    root.setAttribute('data-workspace-preset', prefs.theme_preset)
    root.removeAttribute('data-theme-preset')
    if (palette.tint) {
      root.setAttribute('data-tint', palette.tint)
    } else {
      root.removeAttribute('data-tint')
    }
    if (palette.tintPage) {
      root.style.setProperty('--tint-page', palette.tintPage)
    } else {
      root.style.removeProperty('--tint-page')
    }
    const customColor = prefs.custom_bg_color.trim()
    if (customColor && palette.mode === 'dark') {
      root.style.setProperty('--mowan-custom-bg', customColor)
    } else {
      root.style.removeProperty('--mowan-custom-bg')
    }
    const rawBgUrl = prefs.custom_bg_url.trim()
    if (rawBgUrl) {
      const bgVal =
        rawBgUrl.startsWith('radial-gradient(') ||
        rawBgUrl.startsWith('linear-gradient(') ||
        rawBgUrl.startsWith('url(')
          ? rawBgUrl
          : `url("${rawBgUrl}")`
      root.style.setProperty('--mowan-custom-bg-image', bgVal)
    } else {
      root.style.removeProperty('--mowan-custom-bg-image')
    }
  }, [
    palette.mode,
    palette.tint,
    palette.tintPage,
    prefs.custom_bg_color,
    prefs.custom_bg_url,
    prefs.theme_preset,
  ])

  const userDisplayName =
    authUser?.display_name?.trim() || authUser?.username || 'User'
  const username = authUser?.username || 'user'
  const userQuota = authUser?.quota ?? 0

  const topbarWorkspaceMode = mainView === 'llm' ? 'models' : mainView

  if (bootstrapQuery.isLoading) {
    return (
      <div
        data-theme={palette.mode}
        data-workspace-preset={prefs.theme_preset}
        style={{ backgroundColor: palette.bgHex, color: palette.fgHex }}
        className='flex h-dvh w-full items-center justify-center'
      >
        <LoadingState />
      </div>
    )
  }

  return (
    <div
      data-testid='mowan-workspace-shell'
      data-compact={collapsed}
      data-language={uiLang}
      data-theme={palette.mode}
      data-tint={palette.tint ?? undefined}
      data-theme-mode={palette.mode}
      data-workspace-preset={prefs.theme_preset}
      style={palette.style}
      className='demo-shell mowan-workspace-root'
    >
      <WorkspaceSidebar
        collapsed={collapsed}
        mobileOpen={mobileDrawerOpen}
        isMobileViewport={isMobileViewport}
        mainView={mainView}
        categoryTab={categoryTab}
        activeModelName={activeModelName}
        activeAgentId={activeAgentId}
        models={models}
        vendors={vendors}
        pinnedModels={prefs.pinned_models}
        mineModels={prefs.mine_models}
        privacyMode={prefs.privacy_mode}
        userDisplayName={userDisplayName}
        userQuota={userQuota}
        onToggleCollapse={() => {
          if (isMobileViewport || mobileDrawerOpen) {
            setMobileDrawerOpen(false)
            return
          }
          handleToggleSidebar()
        }}
        onCloseMobile={() => {
          setMobileDrawerOpen(false)
        }}
        onSelectMainView={handleSelectMainView}
        onOpenOpenApi={handleOpenConsole}
        onOpenProfile={() => {
          if (mainView !== 'profile') {
            setPreviousView(mainView)
          }
          setMainView('profile')
          setMobileDrawerOpen(false)
        }}
        onSelectCategoryTab={handleSelectCategoryTab}
        onSelectModel={(modelName) => {
          handleUserSelectModel(modelName)
          if (mainView !== 'llm') {
            handleSelectMainView('llm')
          }
        }}
        onTogglePinModel={handleTogglePin}
        onOpenModelPicker={() => setPickerOpen(true)}
        onSelectAgent={(id) => setActiveAgentId(resolveWorkspaceAgentId(id))}
      />

      {/* Prototype Floating Expand Button when Left Sidebar is Collapsed on Desktop (A1) */}
      {!isMobileViewport && collapsed ? (
        <button
          ref={floatingExpandRef}
          type='button'
          data-testid='sidebar-floating-expand-btn'
          className='logo-collapse-btn sidebar-floating-collapse-btn'
          data-v-8762b927=''
          data-v-8e2f2519=''
          aria-label={t('workspace.shell.expandSidebar')}
          title={t('workspace.shell.expandSidebar')}
          onClick={handleToggleSidebar}
        >
          <span className='logo-collapse-btn-glow' data-v-8762b927='' />
          <svg
            width='17'
            height='17'
            viewBox='0 0 24 24'
            fill='none'
            stroke='currentColor'
            strokeWidth='2.4'
            strokeLinecap='round'
            strokeLinejoin='round'
            aria-hidden='true'
          >
            <path d='m9 18 6-6-6-6' />
          </svg>
        </button>
      ) : null}

      {/* Global viewport-pinned top-right 4-dot action menu (aligned 1:1 with 雪狼AI across all views & drawers) */}
      <div className='topbar-right ws-global-action-menu'>
        <TopMoreMenu
          prefs={prefs}
          privacyMode={prefs.privacy_mode}
          unreadMessageCount={unreadCount}
          onSelectMenuItem={handleTopMenuAction}
          onUpdatePrefs={handleUpdatePrefs}
          onChangeLocale={handleChangeLocale}
          onOpenBgImage={() => setActiveDialog('bgImage')}
        />
      </div>

      {/* Main Column — matches prototype `<main className="main">` + `<header className="topbar">` + `<div className="stage">` */}
      <main className='main'>
        <header className='topbar' data-workspace={topbarWorkspaceMode}>
          <button
            type='button'
            className='mobile-menu-button icon-button'
            aria-label={t('workspace.shell.openMobileDrawer')}
            onClick={() => {
              setMobileDrawerOpen(true)
            }}
          >
            <ChevronRight size={16} strokeWidth={2.5} aria-hidden='true' />
          </button>

          {isMedia ? (
            <button
              type='button'
              className='new-chat'
              data-media='true'
              data-testid='topbar-task-list-btn'
              onClick={() => setTaskPanelOpen(true)}
            >
              <ListTodo size={14} aria-hidden='true' />{' '}
              {t('workspace.studios.taskListTitle')}
            </button>
          ) : null}

          {!isMedia && mainView !== 'profile' ? (
            <button type='button' className='new-chat' onClick={handleNewChat}>
              <Plus size={18} strokeWidth={3.333} aria-hidden='true' />{' '}
              {t('workspace.topbar.newChat')}
            </button>
          ) : null}

          {!isMedia && mainView === 'llm' ? (
            <button
              type='button'
              className='topbar-orb topbar-orb-clock'
              aria-label={t('workspace.chat.historyTitle')}
              title={t('workspace.chat.historyTitle')}
              onClick={() =>
                window.dispatchEvent(new Event('mowan-workspace:open-history'))
              }
            >
              <History size={14} aria-hidden='true' />
            </button>
          ) : null}

          {mainView === 'llm' && activeModel ? (
            <button
              type='button'
              className='topbar-orb topbar-orb-gold topbar-orb-bulb'
              aria-label={t('workspace.guide.title')}
              title={t('workspace.guide.title')}
              onClick={() => setGuideOpen(true)}
            >
              <Lightbulb size={14} aria-hidden='true' />
            </button>
          ) : null}

          {!isMedia && mainView === 'llm' && activeModel ? (
            <button
              type='button'
              data-testid='chat-scroll-top-btn'
              className={cn(
                'topbar-orb topbar-orb-scroll-top',
                chatScrollTopVisible && 'is-visible'
              )}
              aria-label={t('workspace.chat.scrollToTopAria')}
              title={t('workspace.chat.scrollToTopAria')}
              aria-hidden={!chatScrollTopVisible}
              tabIndex={chatScrollTopVisible ? 0 : -1}
              onClick={() =>
                window.dispatchEvent(
                  new Event('mowan-workspace:scroll-chat-to-top')
                )
              }
            >
              <ArrowUpToLine size={15} strokeWidth={2.6} aria-hidden='true' />
            </button>
          ) : null}
        </header>

        <div className='stage'>
          {mainView === 'profile' ? (
            <ProfileCenterView
              prefs={prefs}
              username={username}
              displayName={userDisplayName}
              userQuota={userQuota}
              onBack={() => setMainView(previousView)}
              onUpdatePrefs={handleUpdatePrefs}
              onChangeLocale={handleChangeLocale}
              onDisplayNameUpdated={(newName) => {
                if (authUser) {
                  updateUserInStore({ ...authUser, display_name: newName })
                }
              }}
            />
          ) : null}

          {(mainView === 'agents' || mainView === 'inspiration') &&
          !isWorkspaceViewTemporarilyClosed(mainView) ? (
            <Suspense
              fallback={
                <div className='flex h-full items-center justify-center'>
                  <LoadingState />
                </div>
              }
            >
              <LazyDemoPreviewBridge
                mode={mainView}
                activeAgentId={activeAgentId}
              />
            </Suspense>
          ) : null}

          {mainView === 'llm' ? (
            <WorkspaceStage
              activeModel={activeModel}
              models={models}
              prefs={prefs}
              sessionEpoch={sessionEpoch}
              onOpenGuide={() => setGuideOpen(true)}
              onToggleEnterToSend={(enterToSend) =>
                handleUpdatePrefs({ enter_to_send: enterToSend })
              }
              onSelectModel={handleConversationSyncModel}
            />
          ) : null}
        </div>
      </main>

      {/* Ultra-wide >=1880px Viewport Bottom-Right Guide FAB (`.yhsc-fab`), kept at shell root so composer `transform`/`backdrop-filter` cannot trap `position: fixed` */}
      {mainView === 'llm' && activeModel ? (
        <button
          type='button'
          data-testid='workspace-guide-fab'
          className='yhsc-fab'
          aria-label={t('workspace.guide.title')}
          onClick={() => setGuideOpen(true)}
        >
          <span className='yhsc-fab-halo' aria-hidden='true' />
          <span className='yhsc-fab-core'>
            <span className='yhsc-fab-shine' aria-hidden='true' />
            <span className='yhsc-fab-label'>{t('workspace.guide.title')}</span>
            <span className='yhsc-fab-icon-wrap'>
              <HelpCircle
                className='yhsc-fab-icon'
                size={20}
                aria-hidden='true'
              />
            </span>
          </span>
        </button>
      ) : null}

      {/* Narrow-Screen Floating Quick Menu (`mobile-quick-fab`, A1 / W-15) */}
      <button
        ref={mobileFabRef}
        type='button'
        data-testid='mobile-quick-fab'
        className='mobile-quick-fab'
        aria-label={t('workspace.shell.mobileQuickMenuAria')}
        aria-expanded={mobileFabOpen}
        aria-haspopup='menu'
        onClick={() => setMobileFabOpen((v) => !v)}
      >
        {mobileFabOpen ? (
          <X size={15} aria-hidden='true' />
        ) : (
          <LayoutGrid size={15} aria-hidden='true' />
        )}
      </button>

      {mobileFabOpen ? (
        <div
          ref={mobileMenuRef}
          role='menu'
          className='mobile-shortcut-menu'
          aria-label={t('workspace.shell.mobileQuickMenuAria')}
        >
          {mainView === 'llm' && !isMedia ? (
            <>
              <button
                type='button'
                role='menuitem'
                onClick={() => {
                  setMobileFabOpen(false)
                  dispatchOpenAdvancedSettings()
                }}
              >
                {t('workspace.advancedSettings.pillLabel')}
              </button>
              <button
                type='button'
                role='menuitem'
                onClick={() => {
                  setMobileFabOpen(false)
                  window.dispatchEvent(new Event('mowan-workspace:open-memory'))
                }}
              >
                {t('workspace.memory.pillLabel')}
              </button>
              <button
                type='button'
                role='menuitem'
                onClick={() => {
                  setMobileFabOpen(false)
                  window.dispatchEvent(new Event('mowan-workspace:open-skills'))
                }}
              >
                {t('workspace.skills.pillLabel')}
              </button>
              <button
                type='button'
                role='menuitem'
                onClick={() => {
                  setMobileFabOpen(false)
                  window.dispatchEvent(
                    new Event('mowan-workspace:open-compare')
                  )
                }}
              >
                {t('workspace.compare.openBtn')}
              </button>
              <button
                type='button'
                role='menuitem'
                onClick={() => {
                  setMobileFabOpen(false)
                  window.dispatchEvent(new Event('mowan-workspace:open-assets'))
                }}
              >
                {t('workspace.assets.dialogTitle')}
              </button>
            </>
          ) : null}
          <button
            type='button'
            role='menuitem'
            onClick={() => {
              setMobileFabOpen(false)
              setPickerOpen(true)
            }}
          >
            {t('workspace.catalog.manageMineShort')}
          </button>
          {isMedia ? (
            <button
              type='button'
              role='menuitem'
              onClick={() => {
                setMobileFabOpen(false)
                setTaskPanelOpen(true)
              }}
            >
              {t('workspace.studios.taskListTitle')}
            </button>
          ) : null}
          <button type='button' role='menuitem' onClick={handleOpenConsole}>
            {t('workspace.tiles.openApi')}
          </button>
          {mainView === 'llm' && activeModel ? (
            <button
              type='button'
              role='menuitem'
              onClick={() => {
                setMobileFabOpen(false)
                setGuideOpen(true)
              }}
            >
              {t('workspace.guide.title')}
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Floating Task List Dialog triggered by topbar `任务列表` button in Image/Video/Audio studios */}
      {isMedia && activeModel ? (
        <TaskPanel
          open={taskPanelOpen}
          onOpenChange={setTaskPanelOpen}
          category={activeModel.category as 'image' | 'video' | 'audio'}
          activeModelName={activeModel.model_name}
          models={models}
          privacyMode={prefs.privacy_mode}
          onSelectModel={(modelName) => {
            handleUserSelectModel(modelName)
            setTaskPanelOpen(false)
          }}
        />
      ) : null}

      <ModelGuideDialog
        open={guideOpen}
        onOpenChange={setGuideOpen}
        model={activeModel}
        onTryPrompt={(prompt) => {
          window.dispatchEvent(
            new CustomEvent('mowan-workspace:fill-prompt', {
              detail: { prompt, modelName: activeModelName },
            })
          )
        }}
      />

      <ModelPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        models={models}
        activeModelName={activeModelName}
        pinnedModels={prefs.pinned_models}
        mineModels={prefs.mine_models}
        onTogglePin={handleTogglePin}
        onToggleMine={handleToggleMine}
        onSelectModel={handleUserSelectModel}
      />

      <TopMenuDialogs
        activeDialog={activeDialog}
        onClose={() => setActiveDialog(null)}
        onSwitchDialog={setActiveDialog}
        prefs={prefs}
        support={support}
        userDisplayName={userDisplayName}
        privacyMode={prefs.privacy_mode}
        onUpdatePrefs={handleUpdatePrefs}
      />

      <MediaProcessorHost />
    </div>
  )
}
