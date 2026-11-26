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
  ChevronRight,
  LayoutGrid,
  Lightbulb,
  Menu,
  Plus,
  X,
} from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { getWorkspaceBootstrap, updateWorkspacePrefs } from './api'
import { ModelGuideDialog } from './components/ModelGuideDialog'
import { ModelPickerDialog } from './components/ModelPickerDialog'
import { OpenApiDialog } from './components/OpenApiDialog'
import { ProfileCenterView } from './components/ProfileCenterView'
import {
  TopMenuDialogs,
  type ActiveTopDialog,
} from './components/TopMenuDialogs'
import { TopMoreMenu } from './components/TopMoreMenu'
import { WorkspaceSidebar } from './components/WorkspaceSidebar'
import { WorkspaceStage } from './components/WorkspaceStage'
import { storedLocaleToUiCode } from './constants'
import { resolveWorkspaceAgentId } from './lib/agent-catalog'
import { resolveWorkspacePalette } from './lib/theme'
import { MediaProcessorHost } from './media-tools'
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

export function WorkspaceApp() {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const authUser = useAuthStore((s) => s.auth.user)
  const updateUserInStore = useAuthStore((s) => s.auth.setUser)

  const [mainView, setMainView] = useState<WorkspaceMainView>('llm')
  const [previousView, setPreviousView] =
    useState<Exclude<WorkspaceMainView, 'profile'>>('llm')
  const [categoryTab, setCategoryTab] = useState<WorkspaceCategoryTab>('all')
  const [selectedModelName, setSelectedModelName] = useState('')
  const [activeAgentId, setActiveAgentId] = useState('ppt')
  const [sessionEpoch, setSessionEpoch] = useState(1)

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
  const [openApiOpen, setOpenApiOpen] = useState(false)
  const [activeDialog, setActiveDialog] = useState<ActiveTopDialog>(null)

  const floatingExpandRef = useRef<HTMLButtonElement>(null)
  const pendingFocusExpandRef = useRef(false)
  const hydratedPrefsRef = useRef(false)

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

  const activeModel = useMemo(() => {
    if (models.length === 0) return null
    const exact = models.find((m) => m.model_name === selectedModelName)
    return exact ?? models[0]
  }, [models, selectedModelName])

  const activeModelName = activeModel?.model_name ?? ''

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
    const prevTint = root.getAttribute('data-tint')
    const prevTintPage = root.style.getPropertyValue('--tint-page')
    return () => {
      root.classList.toggle('dark', wasDark)
      if (prevTheme === null) {
        root.removeAttribute('data-theme')
      } else {
        root.setAttribute('data-theme', prevTheme)
      }
      if (prevTint === null) {
        root.removeAttribute('data-tint')
      } else {
        root.setAttribute('data-tint', prevTint)
      }
      if (prevTintPage) {
        root.style.setProperty('--tint-page', prevTintPage)
      } else {
        root.style.removeProperty('--tint-page')
      }
    }
  }, [])

  // Keep document dark class, data-theme, data-tint, and --tint-page synced with resolved palette
  // so portaled Dialogs/Popovers and bridged demo views (Inspiration/Agents) maintain crisp WCAG contrast.
  useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    root.classList.toggle('dark', palette.mode === 'dark')
    root.setAttribute('data-theme', palette.mode)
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
  }, [palette.mode, palette.tint, palette.tintPage])

  const userDisplayName =
    authUser?.display_name?.trim() || authUser?.username || 'User'
  const username = authUser?.username || 'user'
  const userQuota = authUser?.quota ?? 0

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
      data-theme={palette.mode}
      data-tint={palette.tint ?? undefined}
      data-theme-mode={palette.mode}
      data-theme-preset={prefs.theme_preset}
      style={palette.style}
      className={cn(
        'mowan-workspace-root relative flex h-dvh w-full overflow-x-hidden overflow-y-hidden',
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
        onToggleCollapse={handleToggleSidebar}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        onSelectMainView={handleSelectMainView}
        onOpenOpenApi={() => setOpenApiOpen(true)}
        onSelectCategoryTab={setCategoryTab}
        onSelectModel={(modelName) => {
          setSelectedModelName(modelName)
          if (mainView !== 'llm') {
            handleSelectMainView('llm')
          }
        }}
        onTogglePinModel={handleTogglePin}
        onOpenModelPicker={() => setPickerOpen(true)}
        onSelectAgent={(id) => setActiveAgentId(resolveWorkspaceAgentId(id))}
      />

      {/* Floating Expand Button when Left Sidebar is Collapsed on Desktop (A1) */}
      {collapsed ? (
        <button
          ref={floatingExpandRef}
          type='button'
          data-testid='sidebar-floating-expand-btn'
          aria-label={t('workspace.shell.expandSidebar')}
          onClick={handleToggleSidebar}
          className='border-border bg-card text-foreground hover:bg-accent fixed top-3 left-3 z-40 hidden size-9 items-center justify-center rounded-xl border shadow-md transition-colors lg:inline-flex'
        >
          <ChevronRight className='size-4' aria-hidden='true' />
        </button>
      ) : null}

      {/* Main Column */}
      <div className='flex min-w-0 flex-1 flex-col overflow-hidden'>
        {/* Top Context Bar — strictly zero excluded UI */}
        <header className='border-border/60 flex h-14 shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-5'>
          <div className='flex min-w-0 items-center gap-2'>
            <button
              type='button'
              aria-label={t('workspace.shell.openMobileDrawer')}
              onClick={() => setMobileDrawerOpen(true)}
              className='border-border/70 inline-flex size-8 items-center justify-center rounded-lg border lg:hidden'
            >
              <Menu className='size-4' aria-hidden='true' />
            </button>

            <div
              className={cn(collapsed && 'lg:pl-10', 'flex items-center gap-2')}
            >
              <Button
                type='button'
                size='sm'
                onClick={() => {
                  handleSelectMainView('llm')
                  setSessionEpoch((e) => e + 1)
                }}
                className='h-8 gap-1 rounded-full px-3 text-xs'
              >
                <Plus className='size-3.5' aria-hidden='true' />
                <span>{t('workspace.topbar.newChat')}</span>
              </Button>

              {mainView === 'llm' && activeModel ? (
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  onClick={() => setGuideOpen(true)}
                  className='h-8 gap-1 rounded-full px-3 text-xs'
                >
                  <Lightbulb
                    className='size-3.5 text-amber-500'
                    aria-hidden='true'
                  />
                  <span className='hidden sm:inline'>
                    {t('workspace.guide.title')}
                  </span>
                </Button>
              ) : null}
            </div>
          </div>

          <div className='hidden min-w-0 truncate text-xs font-semibold sm:block'>
            {mainView === 'llm' ? (activeModel?.display_name ?? '') : null}
            {mainView === 'agents' ? t('workspace.tiles.agents') : null}
            {mainView === 'inspiration'
              ? t('workspace.tiles.inspiration')
              : null}
            {mainView === 'profile' ? t('workspace.menu.profile') : null}
          </div>

          <div className='flex shrink-0 items-center gap-2'>
            <TopMoreMenu
              privacyMode={prefs.privacy_mode}
              unreadMessageCount={unreadCount}
              onSelectMenuItem={handleTopMenuAction}
              onChangeLocale={handleChangeLocale}
            />
          </div>
        </header>

        {/* Stage Content */}
        <main className='min-h-0 flex-1 overflow-x-hidden overflow-y-auto'>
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
              onSelectModel={(modelName) => setSelectedModelName(modelName)}
            />
          ) : null}
        </main>
      </div>

      {/* Narrow-Screen Floating Quick Menu (`mobile-quick-fab`, A1) */}
      <button
        type='button'
        data-testid='mobile-quick-fab'
        aria-label={t('workspace.shell.mobileQuickMenuAria')}
        onClick={() => setMobileFabOpen((v) => !v)}
        className='mobile-quick-fab border-border bg-card fixed right-3 bottom-24 z-30 inline-flex size-9 items-center justify-center rounded-xl border text-sky-500 shadow-lg lg:hidden'
      >
        {mobileFabOpen ? (
          <X className='size-4' aria-hidden='true' />
        ) : (
          <LayoutGrid className='size-4' aria-hidden='true' />
        )}
      </button>

      {mobileFabOpen ? (
        <div
          role='menu'
          aria-label={t('workspace.shell.mobileQuickMenuAria')}
          className='border-border bg-popover text-popover-foreground fixed right-3 bottom-36 z-40 flex w-44 flex-col gap-1 rounded-xl border p-1.5 text-xs shadow-xl lg:hidden'
        >
          <button
            type='button'
            role='menuitem'
            onClick={() => {
              setMobileFabOpen(false)
              setPickerOpen(true)
            }}
            className='hover:bg-accent rounded-lg px-2.5 py-2 text-left'
          >
            {t('workspace.catalog.manageMineShort')}
          </button>
          <button
            type='button'
            role='menuitem'
            onClick={() => {
              setMobileFabOpen(false)
              setOpenApiOpen(true)
            }}
            className='hover:bg-accent rounded-lg px-2.5 py-2 text-left'
          >
            {t('workspace.tiles.openApi')}
          </button>
          <button
            type='button'
            role='menuitem'
            onClick={() => {
              setMobileFabOpen(false)
              setGuideOpen(true)
            }}
            className='hover:bg-accent rounded-lg px-2.5 py-2 text-left'
          >
            {t('workspace.guide.title')}
          </button>
        </div>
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
        onSelectModel={setSelectedModelName}
      />

      <OpenApiDialog
        open={openApiOpen}
        onOpenChange={setOpenApiOpen}
        activeModelName={activeModelName}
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
