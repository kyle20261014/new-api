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
  History,
  LayoutGrid,
  Lightbulb,
  ListTodo,
  Plus,
  X,
} from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { LoadingState } from '@/components/loading-state'
import { normalizeInterfaceLanguage } from '@/i18n/languages'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { applySourceRemBase } from '../llm-demo/lib/source-rem'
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

function clearPersistedConversation(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(WORKSPACE_ACTIVE_CONV_STORAGE_KEY)
  } catch {
    // ignore restricted storage
  }
}

export interface WorkspaceAppProps {
  onNavigateToConsole?: () => void
  initialView?: Exclude<WorkspaceMainView, 'profile'>
  initialTab?: WorkspaceCategoryTab
  initialModel?: string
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

  const initialView: Exclude<WorkspaceMainView, 'profile'> =
    props?.initialView ?? 'llm'
  const initialTab: WorkspaceCategoryTab = props?.initialTab ?? 'all'
  const normalizedInitialModel = props?.initialModel?.trim() ?? ''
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
    props?.initialAudioMode ?? null,
    props?.initialAgentId ?? null,
  ])

  const [mainView, setMainView] = useState<WorkspaceMainView>(initialView)
  const [previousView, setPreviousView] =
    useState<Exclude<WorkspaceMainView, 'profile'>>(initialView)
  const [categoryTab, setCategoryTab] =
    useState<WorkspaceCategoryTab>(initialTab)
  const [requestedAudioMode, setRequestedAudioMode] = useState<
    'tts' | 'music' | undefined
  >(initialAudioMode)
  const [selectedModelName, setSelectedModelName] = useState(() => {
    if (normalizedInitialModel) {
      if (normalizedInitialModel !== readStoredActiveModel()) {
        clearPersistedConversation()
      }
      return normalizedInitialModel
    }
    if (hasExplicitModelOrCategoryTarget) {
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
  const pendingFocusExpandRef = useRef(false)
  const hydratedPrefsRef = useRef(false)

  // Match prototype root rem scaling while mounted on /workspace, restoring host rem on unmount.
  useEffect(() => {
    if (typeof document === 'undefined') return
    return applySourceRemBase(
      document.documentElement,
      typeof screen === 'undefined' ? undefined : screen.width
    )
  }, [])

  // Sync body.sidebar-open class used by prototype collapse button CSS.
  useEffect(() => {
    if (typeof document === 'undefined') return
    const prev = document.body.classList.contains('sidebar-open')
    document.body.classList.toggle('sidebar-open', !collapsed)
    return () => {
      document.body.classList.toggle('sidebar-open', prev)
    }
  }, [collapsed])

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

  const prefs = bootstrapQuery.data?.prefs ?? DEFAULT_PREFS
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

  // Track chat scroll-to-top orb visibility emitted by CloudChatStage.
  useEffect(() => {
    const onVisibility = (event: Event) => {
      const visible = Boolean(
        (event as CustomEvent<{ visible?: boolean }>).detail?.visible
      )
      setChatScrollTopVisible(visible)
    }
    window.addEventListener(
      'mowan-workspace:chat-scroll-top-visibility',
      onVisibility
    )
    return () => {
      window.removeEventListener(
        'mowan-workspace:chat-scroll-top-visibility',
        onVisibility
      )
    }
  }, [])

  // Sync persisted preferences once on initial bootstrap
  useEffect(() => {
    if (!bootstrapQuery.data || hydratedPrefsRef.current) return
    hydratedPrefsRef.current = true
    const loadedPrefs = bootstrapQuery.data.prefs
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
      queryClient.setQueryData(
        ['workspace', 'bootstrap'],
        (old: typeof bootstrapQuery.data) =>
          old ? { ...old, prefs: saved } : old
      )
    },
    onError: (err) => handleServerError(err),
  })

  const handleUpdatePrefs = (patch: Partial<UserPrefs>) => {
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
    if (deepLinkKeyRef.current === deepLinkKey) return
    deepLinkKeyRef.current = deepLinkKey
    setMainView(initialView)
    setPreviousView(initialView)
    setCategoryTab(initialTab)
    setRequestedAudioMode(initialAudioMode)
    if (props?.initialAgentId) {
      setActiveAgentId(resolveWorkspaceAgentId(props.initialAgentId))
    }
    if (normalizedInitialModel) {
      if (normalizedInitialModel !== readStoredActiveModel()) {
        clearPersistedConversation()
      }
      setSelectedModelName(normalizedInitialModel)
      persistActiveModel(normalizedInitialModel)
    } else if (hasExplicitModelOrCategoryTarget) {
      clearPersistedConversation()
      setSelectedModelName('')
    }
  }, [
    deepLinkKey,
    hasExplicitModelOrCategoryTarget,
    initialAudioMode,
    initialTab,
    initialView,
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

  // Snapshot and restore host document theme attributes cleanly on mount/unmount.
  useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    const wasDark = root.classList.contains('dark')
    const prevTheme = root.getAttribute('data-theme')
    const prevPreset = root.getAttribute('data-theme-preset')
    const prevTint = root.getAttribute('data-tint')
    const prevTintPage = root.style.getPropertyValue('--tint-page')
    const prevCustomBg = root.style.getPropertyValue('--mowan-custom-bg')
    const prevCustomImg = root.style.getPropertyValue('--mowan-custom-bg-image')
    return () => {
      root.classList.toggle('dark', wasDark)
      if (prevTheme === null) root.removeAttribute('data-theme')
      else root.setAttribute('data-theme', prevTheme)
      if (prevPreset === null) root.removeAttribute('data-theme-preset')
      else root.setAttribute('data-theme-preset', prevPreset)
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
    }
  }, [])

  // Keep document attributes & CSS variables synced identically to DemoApp.tsx
  useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    root.classList.toggle('dark', palette.mode === 'dark')
    root.setAttribute('data-theme', palette.mode)
    root.setAttribute('data-theme-preset', prefs.theme_preset)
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
      <div className='bg-background flex h-dvh w-full items-center justify-center'>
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
      data-theme-preset={prefs.theme_preset}
      style={palette.style}
      className={cn(
        'demo-shell mowan-workspace-root',
        palette.mode === 'dark' ? 'dark' : ''
      )}
    >
      <WorkspaceSidebar
        collapsed={collapsed}
        mobileOpen={mobileDrawerOpen}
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
          if (
            mobileDrawerOpen ||
            (typeof window !== 'undefined' && window.innerWidth <= 760)
          ) {
            setMobileDrawerOpen(false)
            setCollapsed(true)
            return
          }
          handleToggleSidebar()
        }}
        onCloseMobile={() => {
          setMobileDrawerOpen(false)
          if (typeof window !== 'undefined' && window.innerWidth <= 760) {
            setCollapsed(true)
          }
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

      {/* Prototype Floating Expand Button when Left Sidebar is Collapsed (A1) */}
      {collapsed ? (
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
              setCollapsed(false)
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
          ) : (
            <button type='button' className='new-chat' onClick={handleNewChat}>
              <Plus size={18} strokeWidth={3.333} aria-hidden='true' />{' '}
              {t('workspace.topbar.newChat')}
            </button>
          )}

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

          {mainView === 'agents' || mainView === 'inspiration' ? (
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

      {/* Narrow-Screen Floating Quick Menu (`mobile-quick-fab`, A1) */}
      <button
        type='button'
        data-testid='mobile-quick-fab'
        className='mobile-quick-fab'
        aria-label={t('workspace.shell.mobileQuickMenuAria')}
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
          role='menu'
          className='mobile-shortcut-menu'
          aria-label={t('workspace.shell.mobileQuickMenuAria')}
        >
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
        prefs={prefs}
        support={support}
        onUpdatePrefs={handleUpdatePrefs}
      />

      <MediaProcessorHost />
    </div>
  )
}
