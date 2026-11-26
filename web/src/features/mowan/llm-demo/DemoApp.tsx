import {
  ChevronRight,
  History,
  Lightbulb,
  LayoutGrid,
  Plus,
  HelpCircle,
  ListTodo,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { ThemeProvider, useTheme } from '@/context/theme-provider'

import { AdvancedSettingsDialog } from './components/AdvancedSettingsDialog'
import { ArtifactManifestDialog } from './components/ArtifactManifestDialog'
import { AssetsDialog } from './components/AssetsDialog'
import { ChannelDialog } from './components/ChannelDialog'
import { ChatView } from './components/ChatView'
import { useT } from './components/common'
import { CompareDialog } from './components/CompareDialog'
import { CoverageDialog } from './components/CoverageDialog'
import { Dialog } from './components/dialog'
import { MediaProcessing } from './components/MediaProcessing'
import { MediaView } from './components/MediaView'
import { MemoryDialog } from './components/MemoryDialog'
import { ModelGuideDialog } from './components/ModelGuideDialog'
import { ModelPicker } from './components/ModelPicker'
import { ReferenceAssetPickerDialog } from './components/ReferenceAssetPickerDialog'
import { Sidebar } from './components/Sidebar'
import { SkillsDialog } from './components/SkillsDialog'
import {
  AgentsWorkspace,
  InspirationWorkspace,
} from './components/SourceWorkspaces'
import { TaskPanel } from './components/TaskPanel'
import { TextAssetPickerDialog } from './components/TextAssetPickerDialog'
import { ProfileWorkspace } from './components/top-menu/ProfileWorkspace'
import {
  TopActionMenu,
  type TopMenuModalKind,
} from './components/top-menu/TopActionMenu'
import { TopMenuModals } from './components/top-menu/TopMenuModals'
import { MODELS } from './data/catalog'
import { hydrateAssetUrls } from './lib/asset-store'
import { dispatchReuseAsset } from './lib/asset-use'
import { abortAllChatRuns, resumeInterruptedChats } from './lib/chat-engine'
import { applySourceRemBase } from './lib/source-rem'
import {
  clearPendingStorageFailure,
  peekPendingStorageFailure,
} from './lib/storage-notice'
import { abortAllTimers, resumePendingTasks } from './lib/task-engine'
import { useDemoStore } from './store'

import './source-light-theme.css'
import './source-llm-polish.css'
import './top-menu.css'
import type { AssetRecord, DemoPanel, ToastState } from './types'

function ToastBanner({
  notice,
  closeLabel,
  onClose,
}: {
  notice: ToastState
  closeLabel: string
  onClose: () => void
}) {
  return (
    <div className='toast' data-variant={notice.variant} role='status'>
      <div>
        <strong>{notice.title}</strong>
        {notice.description ? <p>{notice.description}</p> : null}
      </div>
      <button
        type='button'
        className='icon-button'
        aria-label={closeLabel}
        onClick={onClose}
      >
        <X size={12} />
      </button>
    </div>
  )
}

export function DemoApp() {
  return (
    <ThemeProvider defaultTheme='dark' storageKey='mowan-llm-demo-theme'>
      <DemoWorkspace />
    </ThemeProvider>
  )
}

function isLightHexColor(color: string): boolean {
  const match = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(color.trim())
  if (!match) return true
  const raw = match[1]
  const hex =
    raw.length === 3
      ? `${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`
      : raw
  const r = Number.parseInt(hex.slice(0, 2), 16) / 255
  const g = Number.parseInt(hex.slice(2, 4), 16) / 255
  const b = Number.parseInt(hex.slice(4, 6), 16) / 255
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance >= 0.28
}

function DemoWorkspace() {
  const { t, language } = useT()
  useEffect(
    () =>
      applySourceRemBase(
        document.documentElement,
        typeof screen === 'undefined' ? undefined : screen.width
      ),
    []
  )
  const { resolvedTheme, setTheme } = useTheme()
  const appearanceTheme = useDemoStore((state) => state.appearanceTheme)
  const customBgColor = useDemoStore((state) => state.customBgColor)
  const customBgImage = useDemoStore((state) => state.customBgImage)
  const previousWorkspaceView = useDemoStore(
    (state) => state.previousWorkspaceView
  )
  const setWorkspaceView = useDemoStore((state) => state.setWorkspaceView)
  useEffect(() => {
    if (customBgColor) {
      setTheme(isLightHexColor(customBgColor) ? 'light' : 'dark')
    } else if (appearanceTheme === 'dark') {
      setTheme('dark')
    } else if (appearanceTheme === 'system') {
      setTheme('system')
    } else {
      setTheme('light')
    }
  }, [appearanceTheme, customBgColor, setTheme])
  useEffect(() => {
    const root = document.documentElement
    const previousTheme = root.getAttribute('data-theme')
    const previousPreset = root.getAttribute('data-theme-preset')
    const previousTint = root.getAttribute('data-tint')
    let effectiveTheme: 'light' | 'dark' = resolvedTheme
    if (customBgColor) {
      effectiveTheme = isLightHexColor(customBgColor) ? 'light' : 'dark'
    }
    root.setAttribute('data-theme', effectiveTheme)
    root.setAttribute('data-theme-preset', appearanceTheme)
    if (customBgColor && effectiveTheme === 'light') {
      root.setAttribute('data-tint', 'custom')
      root.style.setProperty('--tint-page', customBgColor)
      root.style.removeProperty('--mowan-custom-bg')
    } else if (customBgColor && effectiveTheme === 'dark') {
      root.removeAttribute('data-tint')
      root.style.removeProperty('--tint-page')
      root.style.setProperty('--mowan-custom-bg', customBgColor)
    } else if (effectiveTheme === 'light' && appearanceTheme === 'mint') {
      root.setAttribute('data-tint', 'green')
      root.style.removeProperty('--tint-page')
      root.style.removeProperty('--mowan-custom-bg')
    } else if (effectiveTheme === 'light' && appearanceTheme === 'sky') {
      root.setAttribute('data-tint', 'blue')
      root.style.removeProperty('--tint-page')
      root.style.removeProperty('--mowan-custom-bg')
    } else {
      root.removeAttribute('data-tint')
      root.style.removeProperty('--tint-page')
      root.style.removeProperty('--mowan-custom-bg')
    }
    if (customBgImage) {
      root.style.setProperty('--mowan-custom-bg-image', customBgImage)
    } else {
      root.style.removeProperty('--mowan-custom-bg-image')
    }
    return () => {
      if (previousTheme === null) root.removeAttribute('data-theme')
      else root.setAttribute('data-theme', previousTheme)
      if (previousPreset === null) root.removeAttribute('data-theme-preset')
      else root.setAttribute('data-theme-preset', previousPreset)
      if (previousTint === null) root.removeAttribute('data-tint')
      else root.setAttribute('data-tint', previousTint)
      root.style.removeProperty('--tint-page')
      root.style.removeProperty('--mowan-custom-bg')
      root.style.removeProperty('--mowan-custom-bg-image')
    }
  }, [appearanceTheme, customBgColor, customBgImage, resolvedTheme])
  const category = useDemoStore((state) => state.category)
  const workspaceView = useDemoStore((state) => state.workspaceView)
  const activeAgentId = useDemoStore((state) => state.activeAgentId)
  const activeModelId = useDemoStore((state) => state.activeModelId)
  const setActiveModel = useDemoStore((state) => state.setActiveModel)
  const setCategory = useDemoStore((state) => state.setCategory)
  const setActiveThread = useDemoStore((state) => state.setActiveThread)
  const toast = useDemoStore((state) => state.toast)
  const setToast = useDemoStore((state) => state.setToast)
  const tRef = useRef(t)
  tRef.current = t
  const [storageNotice, setStorageNotice] = useState<ToastState | null>(null)
  const [panel, setPanel] = useState<DemoPanel | null>(null)
  const [assetsTab, setAssetsTab] = useState<'all' | AssetRecord['kind']>('all')
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [compact, setCompact] = useState(() => {
    try {
      return (
        window.innerWidth >= 1367 &&
        localStorage.getItem('app-sidebar-collapsed') === '1'
      )
    } catch {
      return false
    }
  })
  useEffect(() => {
    const previous = document.body.classList.contains('sidebar-open')
    document.body.classList.toggle('sidebar-open', !compact)
    if (compact && document.activeElement?.closest('.sidebar')) {
      document
        .querySelector<HTMLButtonElement>('.sidebar-floating-collapse-btn')
        ?.focus()
    }
    return () => {
      document.body.classList.toggle('sidebar-open', previous)
    }
  }, [compact])
  const toggleSidebar = () => {
    setCompact((value) => {
      const next = !value
      if (window.innerWidth >= 1367) {
        try {
          localStorage.setItem('app-sidebar-collapsed', next ? '1' : '0')
        } catch {
          /* browser storage may be unavailable */
        }
      }
      return next
    })
  }
  const [mobileOpen, setMobileOpen] = useState(false)
  const [processingOpen, setProcessingOpen] = useState(false)
  const [processingAssetId, setProcessingAssetId] = useState<
    string | undefined
  >()
  const [pickerOpen, setPickerOpen] = useState(false)
  const [textPickerOpen, setTextPickerOpen] = useState(false)
  const [referenceOpen, setReferenceOpen] = useState(false)
  const [referenceLimit, setReferenceLimit] = useState(10)
  const [referenceAllowVideo, setReferenceAllowVideo] = useState(false)
  const [topModal, setTopModal] = useState<TopMenuModalKind | null>(null)
  const activeModel = MODELS.find((model) => model.id === activeModelId)
  const visibleToast = storageNotice ?? toast
  const closeToast = () => {
    if (storageNotice) {
      setStorageNotice(null)
      return
    }
    setToast(null)
  }

  useEffect(() => {
    resumePendingTasks()
    resumeInterruptedChats()
    const state = useDemoStore.getState()
    let cancelled = false
    const acceptUrl = (assetId: string, url: string) => {
      const current = useDemoStore
        .getState()
        .assets.find((asset) => asset.id === assetId)
      if (
        cancelled ||
        !current ||
        current.source !== 'upload' ||
        current.text
      ) {
        URL.revokeObjectURL(url)
        return
      }
      try {
        state.updateAssetUrl(assetId, url)
      } catch {
        URL.revokeObjectURL(url)
      }
    }
    void hydrateAssetUrls(acceptUrl, state.assets)
    return () => {
      cancelled = true
      abortAllTimers()
      abortAllChatRuns()
    }
  }, [])

  useEffect(() => {
    const onReferenceAssets = (event: Event) => {
      const detail = (
        event as CustomEvent<{ limit?: number; allowVideo?: boolean }>
      ).detail
      setReferenceLimit(Math.max(1, detail?.limit ?? 10))
      setReferenceAllowVideo(Boolean(detail?.allowVideo))
      setReferenceOpen(true)
    }
    window.addEventListener('llm-demo:open-reference-assets', onReferenceAssets)
    return () =>
      window.removeEventListener(
        'llm-demo:open-reference-assets',
        onReferenceAssets
      )
  }, [])

  useEffect(() => {
    const pending = peekPendingStorageFailure()
    let clearTimer: number | undefined
    if (pending) {
      setStorageNotice({
        id: `storage-startup-${Date.now()}`,
        title: tRef.current(
          pending.stage === 'hydrate'
            ? 'common.storageRecovered'
            : 'common.storageFailed'
        ),
        description:
          pending.stage === 'write' && pending.reason instanceof Error
            ? pending.reason.message
            : undefined,
        variant: 'error',
      })
      clearTimer = window.setTimeout(clearPendingStorageFailure, 0)
    }
    const onStorageError = (event: Event) => {
      clearPendingStorageFailure()
      const detail = (event as CustomEvent<unknown>).detail
      setStorageNotice({
        id: `storage-error-${Date.now()}`,
        title: tRef.current('common.storageFailed'),
        description: detail instanceof Error ? detail.message : undefined,
        variant: 'error',
      })
    }
    window.addEventListener('llm-demo:storage-error', onStorageError)
    return () => {
      if (clearTimer !== undefined) window.clearTimeout(clearTimer)
      window.removeEventListener('llm-demo:storage-error', onStorageError)
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3600)
    return () => window.clearTimeout(timer)
  }, [toast, setToast])

  useEffect(() => {
    if (!storageNotice) return
    const timer = window.setTimeout(() => setStorageNotice(null), 3600)
    return () => window.clearTimeout(timer)
  }, [storageNotice])

  useEffect(() => {
    if (
      category === 'chat' ||
      category === 'image' ||
      category === 'video' ||
      category === 'audio'
    ) {
      if (activeModel?.category !== category) {
        const first = MODELS.find((model) => model.category === category)
        if (first) setActiveModel(first.id)
      }
    }
  }, [category, activeModel?.category, setActiveModel])

  const openPanel = (next: DemoPanel) => {
    setMobileOpen(false)
    setShortcutsOpen(false)
    if (next === 'assets') setAssetsTab('all')
    setPanel(next)
  }

  useEffect(() => {
    const closeDrawer = () => setMobileOpen(false)
    window.addEventListener('llm-demo:close-drawer', closeDrawer)
    return () =>
      window.removeEventListener('llm-demo:close-drawer', closeDrawer)
  }, [])

  useEffect(() => {
    const onTextAssets = () => {
      setAssetsTab('text')
      setTextPickerOpen(true)
    }
    window.addEventListener('llm-demo:open-text-assets', onTextAssets)
    return () =>
      window.removeEventListener('llm-demo:open-text-assets', onTextAssets)
  }, [])

  const activeCategory =
    activeModel?.category ??
    (category === 'image' || category === 'video' || category === 'audio'
      ? category
      : 'chat')

  const isMedia =
    activeCategory === 'image' ||
    activeCategory === 'video' ||
    activeCategory === 'audio'

  const newChat = () => {
    setCategory(category === 'all' || category === 'mine' ? category : 'chat')
    if (activeModel?.category !== 'chat') {
      const firstChat = MODELS.find((model) => model.category === 'chat')
      if (firstChat) setActiveModel(firstChat.id)
    }
    setActiveThread(null)
    setPanel(null)
  }

  const renderMain = () => {
    if (workspaceView === 'agents') {
      return (
        <AgentsWorkspace
          key={activeAgentId}
          onOpenAssets={() => openPanel('assets')}
        />
      )
    }
    if (workspaceView === 'inspiration') return <InspirationWorkspace />
    if (workspaceView === 'profile') {
      return (
        <ProfileWorkspace
          onBack={() => setWorkspaceView(previousWorkspaceView)}
          onOpenPanel={openPanel}
          onOpenTopModal={setTopModal}
        />
      )
    }
    if (isMedia) {
      return (
        <MediaView
          category={activeCategory}
          onOpenProcessing={(assetId) => {
            setProcessingAssetId(assetId)
            setProcessingOpen(true)
          }}
          onOpenGuide={() => openPanel('guide')}
        />
      )
    }
    return (
      <ChatView
        onOpenPanel={openPanel}
        onOpenProcessing={() => {
          setProcessingAssetId(undefined)
          setProcessingOpen(true)
        }}
      />
    )
  }

  return (
    <div className='demo-shell' data-compact={compact} data-language={language}>
      <Sidebar
        compact={compact}
        onToggleCompact={toggleSidebar}
        mobileOpen={mobileOpen}
        onCloseMobile={() => {
          if (window.innerWidth <= 450) setCompact(true)
          setMobileOpen(false)
        }}
        onOpenPanel={openPanel}
        onOpenModelPicker={() => setPickerOpen(true)}
      />
      {compact && (
        <button
          type='button'
          className='logo-collapse-btn sidebar-floating-collapse-btn'
          data-v-8762b927=''
          data-v-8e2f2519=''
          aria-label={t('nav.models')}
          title={t('nav.models')}
          onClick={toggleSidebar}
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
          >
            <path d='m9 18 6-6-6-6' />
          </svg>
        </button>
      )}
      <main className='main'>
        <header className='topbar' data-workspace={workspaceView}>
          <button
            type='button'
            className='mobile-menu-button icon-button'
            aria-label={t('nav.models')}
            onClick={() => {
              setCompact(false)
              setMobileOpen(true)
            }}
          >
            <ChevronRight size={16} strokeWidth={2.5} />
          </button>
          {isMedia ? (
            <button
              type='button'
              className='new-chat'
              data-media='true'
              onClick={() => openPanel('tasks')}
            >
              <ListTodo size={14} /> {t('nav.taskList')}
            </button>
          ) : (
            <button type='button' className='new-chat' onClick={newChat}>
              <Plus size={18} strokeWidth={3.333} /> {t('nav.newChat')}
            </button>
          )}
          {!isMedia ? (
            <>
              <button
                type='button'
                className='topbar-orb topbar-orb-clock'
                aria-label={t('nav.history')}
                onClick={() =>
                  window.dispatchEvent(new Event('llm-demo:open-history'))
                }
              >
                <History size={14} />
              </button>
              <button
                type='button'
                className='topbar-orb topbar-orb-gold topbar-orb-bulb'
                aria-label={t('guide.title')}
                onClick={() => openPanel('guide')}
              >
                <Lightbulb size={14} />
              </button>
            </>
          ) : (
            <button
              type='button'
              className='topbar-orb topbar-orb-gold topbar-orb-bulb'
              aria-label={t('guide.title')}
              onClick={() => openPanel('guide')}
            >
              <Lightbulb size={14} />
            </button>
          )}
          <button
            type='button'
            className='topbar-help'
            aria-label={t('nav.coverage')}
            onClick={() => openPanel('coverage')}
          >
            <HelpCircle size={15} />
          </button>
          <div className='topbar-right'>
            <span className='demo-badge'>{t('common.demoMode')}</span>
            <TopActionMenu onOpenModal={setTopModal} />
          </div>
        </header>
        <div className='stage'>{renderMain()}</div>
      </main>
      <button
        type='button'
        className='mobile-quick-fab'
        aria-label={t('nav.shortcuts')}
        onClick={() => setShortcutsOpen((value) => !value)}
      >
        {shortcutsOpen ? <X size={15} /> : <LayoutGrid size={15} />}
      </button>
      {shortcutsOpen ? (
        <div
          className='mobile-shortcut-menu'
          role='menu'
          aria-label={t('nav.shortcuts')}
        >
          {(
            [
              ['advanced', 'nav.advanced'],
              ['memory', 'nav.memory'],
              ['skills', 'nav.skills'],
              ['compare', 'nav.compare'],
              ['assets', 'asset.title'],
              ['coverage', 'nav.coverage'],
            ] as const
          ).map(([value, key]) => (
            <button
              key={value}
              type='button'
              role='menuitem'
              onClick={() => {
                setShortcutsOpen(false)
                openPanel(value)
              }}
            >
              {t(key)}
            </button>
          ))}
        </div>
      ) : null}

      {visibleToast ? (
        <ToastBanner
          notice={visibleToast}
          closeLabel={t('common.close')}
          onClose={closeToast}
        />
      ) : null}

      <AdvancedSettingsDialog
        open={panel === 'advanced'}
        onOpenChange={(next) => setPanel(next ? 'advanced' : null)}
      />
      <MemoryDialog
        open={panel === 'memory'}
        onOpenChange={(next) => setPanel(next ? 'memory' : null)}
      />
      <SkillsDialog
        open={panel === 'skills'}
        onOpenChange={(next) => setPanel(next ? 'skills' : null)}
      />
      <ChannelDialog
        open={panel === 'channels'}
        onOpenChange={(next) => setPanel(next ? 'channels' : null)}
        modelId={activeModelId}
      />
      <CompareDialog
        open={panel === 'compare'}
        onOpenChange={(next) => setPanel(next ? 'compare' : null)}
      />
      <TaskPanel
        open={panel === 'tasks'}
        onOpenChange={(next) => setPanel(next ? 'tasks' : null)}
        activeModelId={activeModelId}
      />
      <AssetsDialog
        open={panel === 'assets'}
        initialTab={assetsTab}
        onReuse={(asset) => {
          dispatchReuseAsset(asset)
          setPanel(null)
          setAssetsTab('all')
        }}
        onOpenChange={(next) => {
          setPanel(next ? 'assets' : null)
          if (!next) setAssetsTab('all')
        }}
      />
      <TextAssetPickerDialog
        open={textPickerOpen}
        onOpenChange={setTextPickerOpen}
      />
      <ReferenceAssetPickerDialog
        open={referenceOpen}
        onOpenChange={setReferenceOpen}
        limit={referenceLimit}
        allowVideo={referenceAllowVideo}
        onConfirm={(assets) => {
          for (const asset of assets) dispatchReuseAsset(asset)
        }}
      />
      <CoverageDialog
        open={panel === 'coverage'}
        onOpenChange={(next) => setPanel(next ? 'coverage' : null)}
      />
      <Dialog
        open={panel === 'openapi'}
        onOpenChange={(next) => setPanel(next ? 'openapi' : null)}
        title={t('nav.openApi')}
        description={t('nav.openApiDesc')}
      >
        <p className='text-sm leading-relaxed opacity-85'>
          {t('nav.openApiNote')}
        </p>
      </Dialog>
      <ModelGuideDialog
        open={panel === 'guide'}
        onOpenChange={(next) => setPanel(next ? 'guide' : null)}
      />
      <ArtifactManifestDialog
        open={panel === 'artifacts'}
        onOpenChange={(next) => setPanel(next ? 'artifacts' : null)}
      />
      <ModelPicker open={pickerOpen} onOpenChange={setPickerOpen} />
      <TopMenuModals
        activeModal={topModal}
        onClose={() => setTopModal(null)}
        onSwitchModal={setTopModal}
      />
      <Dialog
        open={processingOpen}
        onOpenChange={setProcessingOpen}
        title={t('processing.title')}
        description={t('processing.localOnly')}
        contentClassName='sm:max-w-5xl'
      >
        <MediaProcessing
          key={processingAssetId ?? 'default'}
          initialAssetId={processingAssetId}
        />
      </Dialog>
    </div>
  )
}
