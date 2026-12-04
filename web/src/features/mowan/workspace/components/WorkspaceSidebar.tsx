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
  ChevronDown,
  ChevronRight,
  Lightbulb,
  Pin,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { LoadingState } from '@/components/loading-state'
import {
  normalizeInterfaceLanguage,
  toIntlLocale,
  type InterfaceLanguageCode,
} from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'

import {
  WORKSPACE_CATEGORY_BADGE_KEYS,
  WORKSPACE_CATEGORY_TABS,
  isWorkspaceViewTemporarilyClosed,
} from '../constants'
import {
  WORKSPACE_VISIBLE_AGENTS,
  getLocalizedAgentCopy,
} from '../lib/agent-catalog'
import type {
  VendorCountItem,
  WorkspaceCategoryTab,
  WorkspaceMainView,
  WorkspaceModelItem,
} from '../types'
import { ModelAvatar } from './shared'

const LazyDemoCategoriesSidebarBridge = lazy(async () => {
  const mod = await import('./DemoCategoriesSidebarBridge')
  return { default: mod.DemoCategoriesSidebarBridge }
})

const VENDOR_DOT_COLORS: Record<string, string> = {
  字节跳动: 'rgb(88, 211, 69)',
  阿里巴巴: 'rgb(69, 211, 119)',
  MiniMax: 'rgb(211, 176, 69)',
  大厂直供: 'rgb(211, 69, 159)',
  快手: 'rgb(69, 211, 88)',
  vidu: 'rgb(211, 117, 69)',
  DeepSeek: 'rgb(136, 211, 69)',
  PixVerse: 'rgb(169, 211, 69)',
  月之暗面: 'rgb(211, 178, 69)',
  智谱AI: 'rgb(211, 69, 185)',
  腾讯: 'rgb(211, 69, 143)',
  Suno: 'rgb(69, 138, 211)',
  小米: 'rgb(211, 69, 173)',
  MidJourney: 'rgb(164, 211, 69)',
  星河智云: 'rgb(69, 211, 133)',
  阶跃星辰: 'rgb(69, 207, 211)',
  OpenAI: 'rgb(16, 185, 129)',
  Anthropic: 'rgb(217, 119, 6)',
}

function vendorDotColor(vendor: string): string {
  if (VENDOR_DOT_COLORS[vendor]) return VENDOR_DOT_COLORS[vendor]
  let hash = 0
  for (let index = 0; index < vendor.length; index += 1) {
    hash = (hash * 31 + vendor.charCodeAt(index)) % 360
  }
  return `hsl(${hash}, 62%, 55%)`
}

function AgentGlyph() {
  return (
    <svg
      viewBox='0 0 24 24'
      width='16'
      height='16'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.5'
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
    >
      <path d='M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0zM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632z' />
    </svg>
  )
}

function OpenApiGlyph() {
  return (
    <span className='quick-api-glyph' aria-hidden='true'>
      <span className='quick-api-text'>API</span>
      <svg className='quick-api-flame huo-miao-jiao-biao' viewBox='0 0 24 24'>
        <path
          fill='url(#wsQuickApiFlame)'
          d='M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67z'
        />
        <path
          fill='#fef08a'
          d='M11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z'
        />
        <defs>
          <linearGradient id='wsQuickApiFlame' x1='0' y1='1' x2='0' y2='0'>
            <stop offset='0%' stopColor='#ef4444' />
            <stop offset='40%' stopColor='#f97316' />
            <stop offset='100%' stopColor='#fbbf24' />
          </linearGradient>
        </defs>
      </svg>
    </span>
  )
}

export interface WorkspaceSidebarProps {
  collapsed: boolean
  mobileOpen: boolean
  isMobileViewport?: boolean
  mainView: WorkspaceMainView
  categoryTab: WorkspaceCategoryTab
  activeModelName: string
  activeAgentId: string
  models: WorkspaceModelItem[]
  vendors: VendorCountItem[]
  pinnedModels: string[]
  mineModels: string[]
  privacyMode: boolean
  userDisplayName: string
  userQuota: number
  onToggleCollapse: () => void
  onCloseMobile: () => void
  onSelectMainView: (view: WorkspaceMainView) => void
  onOpenOpenApi: () => void
  onOpenProfile?: () => void
  onSelectCategoryTab: (tab: WorkspaceCategoryTab) => void
  onSelectModel: (modelName: string) => void
  onTogglePinModel: (modelName: string) => void
  onOpenModelPicker: () => void
  onSelectAgent: (agentId: string) => void
}

const AGENT_FILTER_TABS = [
  { id: 'all', labelKey: 'workspace.catalog.tabAll' },
  { id: 'image', labelKey: 'workspace.catalog.tabImage' },
  { id: 'video', labelKey: 'workspace.catalog.tabVideo' },
  { id: 'document', labelKey: 'workspace.agents.tabDocument' },
  { id: 'multimodal', labelKey: 'workspace.agents.tabMultimodal' },
] as const

export function WorkspaceSidebar(props: WorkspaceSidebarProps) {
  const { t, i18n } = useTranslation()
  const rawLang = i18n.resolvedLanguage || i18n.language
  const locale = toIntlLocale(rawLang)
  const uiLang = normalizeInterfaceLanguage(rawLang) as InterfaceLanguageCode

  const [vendorFilter, setVendorFilter] = useState('all')
  const [vendorMenuOpen, setVendorMenuOpen] = useState(false)
  const [vendorMenuPos, setVendorMenuPos] = useState({ top: 0, left: 0 })
  const [searchQuery, setSearchQuery] = useState('')
  const [visibleCount, setVisibleCount] = useState(20)
  const [agentCat, setAgentCat] = useState('all')
  const [agentSearch, setAgentSearch] = useState('')
  const [flyout, setFlyout] = useState<{
    model: WorkspaceModelItem
    top: number
    left: number
  } | null>(null)

  const vendorRootRef = useRef<HTMLDivElement>(null)
  const vendorBtnRef = useRef<HTMLButtonElement>(null)
  const vendorMenuRef = useRef<HTMLDivElement>(null)
  const modelListRef = useRef<HTMLDivElement>(null)
  const agentListRef = useRef<HTMLDivElement>(null)
  const activeLayerRef = useRef<HTMLDivElement>(null)
  const spotlightRef = useRef<HTMLDivElement>(null)

  let sidebarMode: 'agents' | 'inspiration' | 'models' = 'models'
  if (
    props.mainView === 'agents' &&
    !isWorkspaceViewTemporarilyClosed('agents')
  ) {
    sidebarMode = 'agents'
  } else if (
    props.mainView === 'inspiration' &&
    !isWorkspaceViewTemporarilyClosed('inspiration')
  ) {
    sidebarMode = 'inspiration'
  }

  const { displayedVendors, displayedVendorTotal } = useMemo(() => {
    if (props.categoryTab !== 'mine') {
      return {
        displayedVendors: props.vendors,
        displayedVendorTotal: props.models.length,
      }
    }
    const mineModelsInCatalog = props.models.filter((item) =>
      props.mineModels.includes(item.model_name)
    )
    const counts = new Map<string, number>()
    for (const item of mineModelsInCatalog) {
      counts.set(item.vendor, (counts.get(item.vendor) ?? 0) + 1)
    }
    const items: VendorCountItem[] = [...counts.entries()]
      .map(([vendor, count]) => ({ vendor, count }))
      .sort((a, b) => b.count - a.count || a.vendor.localeCompare(b.vendor))
    return {
      displayedVendors: items,
      displayedVendorTotal: mineModelsInCatalog.length,
    }
  }, [props.categoryTab, props.mineModels, props.models, props.vendors])

  const effectiveVendorFilter =
    vendorFilter === 'all' ||
    displayedVendors.some((v) => v.vendor === vendorFilter)
      ? vendorFilter
      : 'all'

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const base = props.models.filter((item) => {
      if (props.categoryTab === 'mine') {
        if (!props.mineModels.includes(item.model_name)) return false
      } else if (
        props.categoryTab !== 'all' &&
        item.category !== props.categoryTab
      ) {
        return false
      }
      if (
        effectiveVendorFilter !== 'all' &&
        item.vendor !== effectiveVendorFilter
      ) {
        return false
      }
      if (!q) return true
      return (
        item.display_name.toLowerCase().includes(q) ||
        item.model_name.toLowerCase().includes(q) ||
        item.vendor.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q)
      )
    })

    return [...base].sort((a, b) => {
      const aPinned = props.pinnedModels.includes(a.model_name) ? 0 : 1
      const bPinned = props.pinnedModels.includes(b.model_name) ? 0 : 1
      if (aPinned !== bPinned) return aPinned - bPinned
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order
      return a.display_name.localeCompare(b.display_name)
    })
  }, [
    effectiveVendorFilter,
    props.categoryTab,
    props.mineModels,
    props.models,
    props.pinnedModels,
    searchQuery,
  ])

  const activeModelIndex = filteredModels.findIndex(
    (item) => item.model_name === props.activeModelName
  )
  const effectiveVisibleCount =
    activeModelIndex >= visibleCount ? activeModelIndex + 5 : visibleCount
  const visibleModels = filteredModels.slice(0, effectiveVisibleCount)
  const categoryIndex = Math.max(
    0,
    WORKSPACE_CATEGORY_TABS.findIndex((item) => item.id === props.categoryTab)
  )

  const filteredAgents = useMemo(() => {
    const q = agentSearch.trim().toLowerCase()
    return WORKSPACE_VISIBLE_AGENTS.filter((agent) => {
      if (agentCat !== 'all' && !agent.tags.includes(agentCat)) return false
      if (!q) return true
      const copy = getLocalizedAgentCopy(agent, uiLang)
      return (
        copy.name.toLowerCase().includes(q) ||
        copy.description.toLowerCase().includes(q) ||
        agent.id.toLowerCase().includes(q)
      )
    })
  }, [agentCat, agentSearch, uiLang])

  // Sync glassmorphism active highlight layer (prototype `boli-fuceng-active`)
  const syncActiveLayer = useCallback(() => {
    const list = modelListRef.current
    const layer = activeLayerRef.current
    if (!list || !layer) return
    if (props.collapsed || sidebarMode !== 'models') {
      layer.classList.remove('boli-fuceng-xianshi')
      return
    }
    const activeRow = list.querySelector<HTMLElement>(
      ".model-row[data-active='true']"
    )
    if (!activeRow) {
      layer.classList.remove('boli-fuceng-xianshi')
      return
    }
    const listRect = list.getBoundingClientRect()
    const rowRect = activeRow.getBoundingClientRect()
    const x = rowRect.left - listRect.left + list.scrollLeft
    const y = rowRect.top - listRect.top + list.scrollTop
    layer.style.transform = `translate3d(${x}px, ${y}px, 0)`
    layer.style.width = `${rowRect.width}px`
    layer.style.height = `${rowRect.height}px`
    layer.classList.add('boli-fuceng-xianshi')
  }, [props.collapsed, sidebarMode])

  // Reset list scroll position to top whenever category, vendor, search, or directory mode changes
  useLayoutEffect(() => {
    if (modelListRef.current) {
      modelListRef.current.scrollTop = 0
    }
  }, [props.categoryTab, vendorFilter, searchQuery, sidebarMode])

  useLayoutEffect(() => {
    if (agentListRef.current) {
      agentListRef.current.scrollTop = 0
    }
  }, [agentCat, agentSearch, sidebarMode])

  useLayoutEffect(() => {
    syncActiveLayer()
    const list = modelListRef.current
    if (!list) return
    const frame = window.requestAnimationFrame(syncActiveLayer)
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(syncActiveLayer)
    observer?.observe(list)
    window.addEventListener('resize', syncActiveLayer)
    return () => {
      window.cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('resize', syncActiveLayer)
    }
  }, [
    syncActiveLayer,
    props.activeModelName,
    props.categoryTab,
    searchQuery,
    vendorFilter,
    visibleCount,
    props.pinnedModels,
    props.mineModels,
  ])

  useLayoutEffect(() => {
    if (!vendorMenuOpen) return
    let raf = 0
    const updatePosition = () => {
      const rect = vendorBtnRef.current?.getBoundingClientRect()
      if (!rect) return
      const menuWidth = vendorMenuRef.current?.offsetWidth || 176
      const menuHeight = Math.min(
        264,
        vendorMenuRef.current?.offsetHeight || 264
      )
      const spaceBelow = window.innerHeight - rect.bottom - 14
      const spaceAbove = rect.top - 14
      const top =
        spaceBelow < menuHeight && spaceAbove > spaceBelow
          ? Math.max(8, Math.round(rect.top - menuHeight - 6))
          : Math.min(
              Math.round(rect.bottom + 6),
              Math.max(8, window.innerHeight - menuHeight - 8)
            )
      setVendorMenuPos({
        top,
        left: Math.max(
          8,
          Math.min(Math.round(rect.left), window.innerWidth - menuWidth - 8)
        ),
      })
    }
    updatePosition()
    raf = window.requestAnimationFrame(updatePosition)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.cancelAnimationFrame(raf)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [vendorMenuOpen])

  useEffect(() => {
    if (!vendorMenuOpen) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        !vendorRootRef.current?.contains(target) &&
        !vendorMenuRef.current?.contains(target)
      ) {
        setVendorMenuOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setVendorMenuOpen(false)
        vendorBtnRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [vendorMenuOpen])

  const updateSpotlight = (
    row: HTMLElement,
    clientX: number,
    clientY: number,
    isOverActive: boolean
  ) => {
    const list = modelListRef.current
    const layer = spotlightRef.current
    if (!list || !layer) return
    const listRect = list.getBoundingClientRect()
    const rowRect = row.getBoundingClientRect()
    const x = rowRect.left - listRect.left + list.scrollLeft
    const y = rowRect.top - listRect.top + list.scrollTop
    const gx = clientX - rowRect.left
    const gy = clientY - rowRect.top
    layer.style.transform = `translate3d(${x}px, ${y}px, 0)`
    layer.style.width = `${rowRect.width}px`
    layer.style.height = `${rowRect.height}px`
    layer.style.setProperty('--boli-x', `${x}px`)
    layer.style.setProperty('--boli-y', `${y}px`)
    layer.style.setProperty('--boli-gx', `${gx}px`)
    layer.style.setProperty('--boli-gy', `${gy}px`)
    if (isOverActive) {
      layer.dataset.overActive = 'true'
    } else {
      delete layer.dataset.overActive
    }
    layer.classList.add('boli-fuceng-xianshi')
  }

  const hideSpotlight = () => {
    if (spotlightRef.current) {
      spotlightRef.current.classList.remove('boli-fuceng-xianshi')
      delete spotlightRef.current.dataset.overActive
    }
    setFlyout(null)
  }

  const showModelFlyout = (model: WorkspaceModelItem, element: HTMLElement) => {
    if (typeof window === 'undefined' || window.innerWidth <= 760) return
    const rect = element.getBoundingClientRect()
    const top = Math.max(12, Math.min(rect.top, window.innerHeight - 170))
    setFlyout({ model, top, left: rect.right + 12 })
  }

  const isSidebarOpen = props.isMobileViewport
    ? props.mobileOpen
    : props.mobileOpen || !props.collapsed

  return (
    <>
      {props.mobileOpen ? (
        <div
          className='ws-mobile-sidebar-backdrop'
          onClick={props.onCloseMobile}
          aria-hidden='true'
        />
      ) : null}

      <aside
        className={`sidebar sidebar--${sidebarMode}`}
        data-open={isSidebarOpen}
        aria-label={t('workspace.shell.sidebarAria')}
        aria-hidden={!isSidebarOpen}
        inert={!isSidebarOpen || undefined}
        data-v-dcd5d147=''
      >
        {/* Brand Row — exact prototype geometry */}
        <div className='brand-row'>
          <span className='logo-glow' aria-hidden='true' />
          <span className='brand-logo-wrap'>
            <img
              className='brand-logo'
              src='/images/mowan/mowan-icon.png'
              alt={t('workspace.brand.name')}
            />
          </span>
          <div>
            <div className='brand-name'>{t('workspace.brand.name')}</div>
            <div className='brand-sub'>{t('workspace.brand.subtitle')}</div>
          </div>
          <button
            type='button'
            className='logo-collapse-btn'
            data-v-8762b927=''
            aria-label={t('workspace.shell.collapseSidebar')}
            title={t('workspace.shell.collapseSidebar')}
            onClick={() => {
              if (props.mobileOpen) {
                props.onCloseMobile()
              } else {
                props.onToggleCollapse()
              }
            }}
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
              <path d='m15 18-6-6 6-6' />
            </svg>
          </button>
        </div>

        {/* 1×4 Quick Tiles — exact prototype icons + animated API flame */}
        <div
          className='quick-tiles'
          role='navigation'
          aria-label={t('workspace.shell.topTilesAria')}
        >
          <button
            type='button'
            className='quick-tile'
            data-nav='llm'
            data-tile='llm'
            data-active={props.mainView === 'llm'}
            aria-current={props.mainView === 'llm' ? 'page' : undefined}
            onClick={() => {
              props.onSelectMainView('llm')
              setVisibleCount(20)
              if (modelListRef.current) {
                modelListRef.current.scrollTop = 0
              }
            }}
          >
            <span className='quick-tile-icon'>
              <Sparkles size={16} aria-hidden='true' />
            </span>
            {t('workspace.tiles.llm')}
            <span className='quick-tile-indicator' aria-hidden='true' />
          </button>

          <button
            type='button'
            className='quick-tile'
            data-nav='agents'
            data-tile='agents'
            data-active={props.mainView === 'agents'}
            aria-current={props.mainView === 'agents' ? 'page' : undefined}
            onClick={() => {
              props.onSelectMainView('agents')
              setFlyout(null)
              if (!isWorkspaceViewTemporarilyClosed('agents')) {
                props.onCloseMobile()
              }
            }}
          >
            <span className='quick-tile-icon'>
              <AgentGlyph />
            </span>
            {t('workspace.tiles.agents')}
            <span className='quick-tile-indicator' aria-hidden='true' />
          </button>

          <button
            type='button'
            className='quick-tile'
            data-nav='inspiration'
            data-entry='inspiration'
            data-tile='inspiration'
            data-active={props.mainView === 'inspiration'}
            aria-current={props.mainView === 'inspiration' ? 'page' : undefined}
            onClick={() => {
              props.onSelectMainView('inspiration')
              setFlyout(null)
              if (!isWorkspaceViewTemporarilyClosed('inspiration')) {
                props.onCloseMobile()
              }
            }}
          >
            <span className='quick-tile-icon'>
              <Lightbulb size={16} aria-hidden='true' />
            </span>
            {t('workspace.tiles.inspiration')}
            <span className='quick-tile-indicator' aria-hidden='true' />
          </button>

          <button
            type='button'
            className='quick-tile'
            data-nav='openapi'
            data-tile='openapi'
            onClick={props.onOpenOpenApi}
          >
            <span className='quick-tile-icon'>
              <OpenApiGlyph />
            </span>
            {t('workspace.tiles.openApi')}
            <span className='quick-tile-indicator' aria-hidden='true' />
          </button>
        </div>

        {/* Secondary Directory: Models */}
        {sidebarMode === 'models' ? (
          <>
            <div className='sidebar-secondary-band'>
              <div
                className='category-tabs'
                role='tablist'
                aria-label={t('workspace.catalog.categoriesAria')}
              >
                <span
                  className='category-slider'
                  style={{
                    left: `calc(3px + ${categoryIndex} * ((100% - 6px) / 6))`,
                  }}
                  aria-hidden='true'
                />
                {WORKSPACE_CATEGORY_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type='button'
                    role='tab'
                    data-active={props.categoryTab === tab.id}
                    aria-selected={props.categoryTab === tab.id}
                    className='category-tab'
                    onClick={() => {
                      if (modelListRef.current) {
                        modelListRef.current.scrollTop = 0
                      }
                      props.onSelectCategoryTab(tab.id)
                      setVisibleCount(20)
                      setFlyout(null)
                    }}
                  >
                    {t(tab.labelKey)}
                  </button>
                ))}
              </div>
            </div>

            <div className='sidebar-filters'>
              <div ref={vendorRootRef} className='vendor-filter'>
                <button
                  ref={vendorBtnRef}
                  type='button'
                  className={`vendor-filter-btn${effectiveVendorFilter !== 'all' ? ' vendor-filter-btn-on' : ''}${vendorMenuOpen ? ' vendor-filter-btn-open' : ''}`}
                  aria-haspopup='menu'
                  aria-expanded={vendorMenuOpen}
                  title={t('workspace.catalog.allVendors')}
                  onClick={() => setVendorMenuOpen((open) => !open)}
                >
                  <span className='vendor-filter-label'>
                    {effectiveVendorFilter === 'all'
                      ? t('workspace.catalog.allVendors')
                      : effectiveVendorFilter}
                  </span>
                  <ChevronDown
                    className='vendor-filter-arrow'
                    size={12}
                    aria-hidden='true'
                  />
                </button>
                {vendorMenuOpen && typeof document !== 'undefined'
                  ? createPortal(
                      <div
                        ref={vendorMenuRef}
                        className='vendor-menu'
                        role='menu'
                        aria-label={t('workspace.catalog.allVendors')}
                        style={{
                          position: 'fixed',
                          top: vendorMenuPos.top,
                          left: vendorMenuPos.left,
                        }}
                      >
                        <button
                          type='button'
                          role='menuitemradio'
                          aria-checked={effectiveVendorFilter === 'all'}
                          className={`vendor-menu-item${effectiveVendorFilter === 'all' ? ' active' : ''}`}
                          onClick={() => {
                            setVendorFilter('all')
                            setVisibleCount(20)
                            setVendorMenuOpen(false)
                          }}
                        >
                          <span className='vendor-menu-name'>
                            {t('workspace.catalog.allVendors')}
                          </span>
                          <span className='vendor-menu-count'>
                            {formatNumber(displayedVendorTotal, locale)}
                          </span>
                        </button>
                        {displayedVendors.map((v) => (
                          <button
                            key={v.vendor}
                            type='button'
                            role='menuitemradio'
                            aria-checked={effectiveVendorFilter === v.vendor}
                            className={`vendor-menu-item${effectiveVendorFilter === v.vendor ? ' active' : ''}`}
                            onClick={() => {
                              setVendorFilter(v.vendor)
                              setVisibleCount(20)
                              setVendorMenuOpen(false)
                            }}
                          >
                            <span
                              className='vendor-dot'
                              style={{ background: vendorDotColor(v.vendor) }}
                              aria-hidden='true'
                            />
                            <span className='vendor-menu-name'>{v.vendor}</span>
                            <span className='vendor-menu-count'>
                              {formatNumber(v.count, locale)}
                            </span>
                          </button>
                        ))}
                      </div>,
                      document.body
                    )
                  : null}
              </div>

              <label className='model-search'>
                <Search size={13} aria-hidden='true' />
                <input
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value)
                    setVisibleCount(20)
                  }}
                  placeholder={t('workspace.catalog.searchPlaceholder')}
                  aria-label={t('workspace.catalog.searchPlaceholder')}
                />
                {searchQuery ? (
                  <button
                    type='button'
                    className='search-clear'
                    aria-label={t('workspace.catalog.clearSearch')}
                    onClick={() => setSearchQuery('')}
                  >
                    <X size={11} aria-hidden='true' />
                  </button>
                ) : null}
              </label>
            </div>

            {props.categoryTab === 'mine' ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0 12px 6px',
                  fontSize: '11px',
                  color: 'var(--demo-muted)',
                }}
              >
                <span>
                  {t('workspace.catalog.mineCountHint', {
                    count: formatNumber(props.mineModels.length, locale),
                  })}
                </span>
                <button
                  type='button'
                  className='text-button'
                  onClick={props.onOpenModelPicker}
                >
                  <Plus size={11} aria-hidden='true' />{' '}
                  {t('workspace.catalog.manageMineShort')}
                </button>
              </div>
            ) : null}

            <div
              ref={modelListRef}
              className='model-list'
              role='listbox'
              aria-label={t('workspace.catalog.modelsAria')}
              onMouseLeave={hideSpotlight}
              onScroll={(event) => {
                hideSpotlight()
                const el = event.currentTarget
                if (
                  el.scrollHeight - el.scrollTop - el.clientHeight < 64 &&
                  visibleCount < filteredModels.length
                ) {
                  setVisibleCount((c) => c + 20)
                }
              }}
            >
              <div
                ref={activeLayerRef}
                className='boli-fuceng boli-fuceng-active'
                aria-hidden='true'
              />
              <div
                ref={spotlightRef}
                className='boli-fuceng boli-fuceng-xuanfu'
                aria-hidden='true'
              />

              {filteredModels.length === 0 ? (
                <div className='empty-block'>
                  <div className='empty-icon'>
                    <Search size={18} aria-hidden='true' />
                  </div>
                  <div className='empty-title'>
                    {props.categoryTab === 'mine'
                      ? t('workspace.catalog.emptyMineTitle')
                      : t('workspace.catalog.emptyCatalogTitle')}
                  </div>
                  {props.categoryTab === 'mine' ? (
                    <button
                      type='button'
                      className='secondary-button'
                      onClick={props.onOpenModelPicker}
                    >
                      <Plus size={12} aria-hidden='true' />{' '}
                      {t('workspace.catalog.manageMineShort')}
                    </button>
                  ) : null}
                </div>
              ) : (
                visibleModels.map((item) => {
                  const isActive = props.activeModelName === item.model_name
                  const isPinned = props.pinnedModels.includes(item.model_name)
                  const pinLabel = isPinned
                    ? t('workspace.catalog.unpinAction')
                    : t('workspace.catalog.pinAction')
                  return (
                    <div
                      key={item.model_name}
                      role='option'
                      aria-selected={isActive}
                      tabIndex={0}
                      className='model-row'
                      data-active={isActive}
                      onMouseEnter={(event) => {
                        updateSpotlight(
                          event.currentTarget,
                          event.clientX,
                          event.clientY,
                          isActive
                        )
                        showModelFlyout(item, event.currentTarget)
                      }}
                      onMouseMove={(event) => {
                        updateSpotlight(
                          event.currentTarget,
                          event.clientX,
                          event.clientY,
                          isActive
                        )
                      }}
                      onClick={() => {
                        props.onSelectModel(item.model_name)
                        props.onCloseMobile()
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault()
                          props.onSelectModel(item.model_name)
                          props.onCloseMobile()
                        }
                      }}
                    >
                      <span
                        className={`model-icon-wrap${item.is_new ? ' has-new-badge' : ''}`}
                      >
                        <ModelAvatar
                          iconUrl={item.icon_url}
                          displayName={item.display_name}
                          modelName={item.model_name}
                          vendor={item.vendor}
                        />
                        {isActive ? (
                          <span
                            className='model-indicator'
                            aria-hidden='true'
                          />
                        ) : null}
                        {item.is_new ? (
                          <span className='model-new-badge'>NEW</span>
                        ) : null}
                        <button
                          type='button'
                          className='pin-button'
                          data-pinned={isPinned}
                          aria-pressed={isPinned}
                          data-tip={pinLabel}
                          aria-label={pinLabel}
                          onClick={(event) => {
                            event.stopPropagation()
                            props.onTogglePinModel(item.model_name)
                          }}
                        >
                          <Pin size={9} aria-hidden='true' />
                        </button>
                      </span>

                      <div className='model-row-body'>
                        <div className='model-row-top'>
                          <span className='model-row-name'>
                            {item.display_name}
                          </span>
                          {props.categoryTab === 'all' ||
                          props.categoryTab === 'mine' ? (
                            <span
                              className='model-category'
                              data-cat={item.category}
                            >
                              {t(WORKSPACE_CATEGORY_BADGE_KEYS[item.category])}
                            </span>
                          ) : null}
                          {props.categoryTab !== 'all' &&
                          props.categoryTab !== 'mine' &&
                          item.success_rate !== null ? (
                            <span className='success-rate-tag'>
                              {formatNumber(item.success_rate, locale)}%
                            </span>
                          ) : null}
                        </div>
                        <div className='model-row-desc'>{item.summary}</div>
                      </div>
                    </div>
                  )
                })
              )}

              {filteredModels.length > visibleModels.length ? (
                <button
                  type='button'
                  className='model-load-more'
                  onClick={() => setVisibleCount((c) => c + 20)}
                >
                  {t('workspace.catalog.loadMore', {
                    remaining: formatNumber(
                      filteredModels.length - visibleModels.length,
                      locale
                    ),
                  })}
                </button>
              ) : null}

              {filteredModels.length > 0 &&
              visibleModels.length === filteredModels.length ? (
                <div className='model-all-loaded' role='status'>
                  {t('workspace.catalog.allLoaded')}
                </div>
              ) : null}
            </div>
          </>
        ) : null}

        {/* Secondary Directory: Agents (46 visible items) */}
        {sidebarMode === 'agents' ? (
          <div className='flex min-h-0 flex-1 flex-col px-3 pt-1'>
            <div className='mb-2 flex flex-wrap gap-1'>
              {AGENT_FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type='button'
                  className='chip'
                  aria-pressed={agentCat === tab.id}
                  onClick={() => setAgentCat(tab.id)}
                >
                  {t(tab.labelKey)}
                </button>
              ))}
            </div>
            <label className='model-search mb-2'>
              <Search size={13} aria-hidden='true' />
              <input
                value={agentSearch}
                onChange={(e) => setAgentSearch(e.target.value)}
                placeholder={t('workspace.agents.searchPlaceholder')}
                aria-label={t('workspace.agents.searchPlaceholder')}
              />
              {agentSearch ? (
                <button
                  type='button'
                  className='search-clear'
                  aria-label={t('workspace.catalog.clearSearch')}
                  onClick={() => setAgentSearch('')}
                >
                  <X size={11} aria-hidden='true' />
                </button>
              ) : null}
            </label>
            <div
              ref={agentListRef}
              className='model-list'
              data-testid='workspace-agent-directory'
            >
              {filteredAgents.map((agent) => {
                const copy = getLocalizedAgentCopy(agent, uiLang)
                const active = props.activeAgentId === agent.id
                return (
                  <button
                    key={agent.id}
                    type='button'
                    data-agent-id={agent.id}
                    data-active={active}
                    className='model-row w-full text-left'
                    onClick={() => {
                      props.onSelectAgent(agent.id)
                      props.onCloseMobile()
                    }}
                  >
                    <span className='model-icon-wrap'>
                      <span
                        className='model-icon inline-flex items-center justify-center font-bold'
                        style={{
                          background:
                            'linear-gradient(135deg, rgba(139,92,246,0.28), rgba(6,182,212,0.2))',
                          color: 'var(--color-primary, var(--text-primary))',
                        }}
                      >
                        {copy.name.slice(0, 1)}
                      </span>
                    </span>
                    <div className='model-row-body'>
                      <div className='model-row-top'>
                        <span className='model-row-name'>{copy.name}</span>
                      </div>
                      <div className='model-row-desc'>{copy.description}</div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}

        {/* Secondary Directory: Inspiration Gallery Categories */}
        {sidebarMode === 'inspiration' ? (
          <div
            data-testid='workspace-inspiration-categories'
            className='flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2'
          >
            <Suspense
              fallback={
                <div className='flex flex-1 items-center justify-center py-8'>
                  <LoadingState />
                </div>
              }
            >
              <LazyDemoCategoriesSidebarBridge onSelect={props.onCloseMobile} />
            </Suspense>
          </div>
        ) : null}

        {/* Footer User Chip — exact prototype card, strictly NO DemoControl & NO Recharge button */}
        <div className='sidebar-footer'>
          <div className='sidebar-footer-row'>
            <button
              type='button'
              className={`user-chip${props.privacyMode ? ' is-privacy' : ''}`}
              data-privacy={props.privacyMode ? 'true' : 'false'}
              style={{ flex: 1 }}
              onClick={() => {
                props.onOpenProfile?.()
                props.onCloseMobile()
              }}
            >
              {props.privacyMode ? (
                <span
                  className='user-avatar user-avatar-privacy'
                  aria-hidden='true'
                >
                  🔒
                </span>
              ) : (
                <img
                  className='user-avatar'
                  src='/images/mowan/mowan-icon-64.png'
                  alt=''
                />
              )}
              <div className='user-info'>
                <div className='user-name'>
                  {props.privacyMode ? '🔒••••' : props.userDisplayName}
                </div>
                <div className='user-meta'>
                  {props.privacyMode
                    ? '⚡ 🔒••••'
                    : `⚡ ${formatQuotaWithCurrency(props.userQuota, { locale })}`}
                </div>
              </div>
              <ChevronRight
                size={15}
                className='user-chip-chevron shrink-0 opacity-60'
                aria-hidden='true'
              />
            </button>
          </div>
        </div>

        {/* Prototype Right-Side Model Hover Tooltip */}
        {flyout &&
        !props.collapsed &&
        sidebarMode === 'models' &&
        typeof document !== 'undefined'
          ? createPortal(
              <div
                className='model-hover-tooltip'
                role='tooltip'
                style={{ top: flyout.top, left: flyout.left }}
              >
                <div className='model-hover-tooltip-head'>
                  <ModelAvatar
                    iconUrl={flyout.model.icon_url}
                    displayName={flyout.model.display_name}
                    modelName={flyout.model.model_name}
                    vendor={flyout.model.vendor}
                    size='small'
                  />
                  <div className='model-hover-tooltip-title'>
                    <strong>{flyout.model.display_name}</strong>
                    <span>{flyout.model.vendor}</span>
                  </div>
                  <span
                    className='model-category'
                    data-cat={flyout.model.category}
                  >
                    {t(WORKSPACE_CATEGORY_BADGE_KEYS[flyout.model.category])}
                  </span>
                </div>
                <p className='model-hover-tooltip-desc'>
                  {flyout.model.summary}
                </p>
              </div>,
              document.body
            )
          : null}
      </aside>
    </>
  )
}
