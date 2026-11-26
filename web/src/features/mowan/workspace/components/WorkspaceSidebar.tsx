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
  Bot,
  ChevronDown,
  ChevronLeft,
  Code2,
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
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import {
  normalizeInterfaceLanguage,
  toIntlLocale,
  type InterfaceLanguageCode,
} from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { WORKSPACE_CATEGORY_TABS } from '../constants'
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

export interface WorkspaceSidebarProps {
  collapsed: boolean
  mobileOpen: boolean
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

  useEffect(() => {
    if (!vendorMenuOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (!vendorRootRef.current?.contains(event.target as Node)) {
        setVendorMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [vendorMenuOpen])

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
      if (vendorFilter !== 'all' && item.vendor !== vendorFilter) {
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
    props.categoryTab,
    props.mineModels,
    props.models,
    props.pinnedModels,
    searchQuery,
    vendorFilter,
  ])

  const visibleModels = filteredModels.slice(0, visibleCount)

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

  const handleCardPointerMove = (event: ReactMouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    event.currentTarget.style.setProperty(
      '--spot-x',
      `${Math.round(event.clientX - rect.left)}px`
    )
    event.currentTarget.style.setProperty(
      '--spot-y',
      `${Math.round(event.clientY - rect.top)}px`
    )
  }

  const showModelFlyout = (model: WorkspaceModelItem, element: HTMLElement) => {
    if (typeof window === 'undefined' || window.innerWidth < 1024) return
    const rect = element.getBoundingClientRect()
    const top = Math.max(12, Math.min(rect.top, window.innerHeight - 210))
    setFlyout({ model, top, left: rect.right + 10 })
  }

  const sidebarContent = (
    <aside
      aria-label={t('workspace.shell.sidebarAria')}
      className={cn(
        'mowan-workspace-sidebar flex h-full w-[300px] shrink-0 flex-col border-r select-none',
        props.collapsed && 'lg:hidden'
      )}
    >
      {/* Brand Row */}
      <div className='flex items-center justify-between gap-2 px-3.5 pt-3.5 pb-2.5'>
        <div className='flex min-w-0 items-center gap-2.5'>
          <img
            src='/images/mowan/mowan-icon.png'
            alt={t('workspace.brand.name')}
            className='size-8 shrink-0 rounded-lg object-contain'
          />
          <div className='min-w-0'>
            <div className='truncate text-sm font-bold tracking-tight'>
              {t('workspace.brand.name')}
            </div>
            <div className='mowan-workspace-muted truncate text-[11px]'>
              {t('workspace.brand.subtitle')}
            </div>
          </div>
        </div>
        <button
          type='button'
          aria-label={t('workspace.shell.collapseSidebar')}
          onClick={() => {
            if (props.mobileOpen) {
              props.onCloseMobile()
            } else {
              props.onToggleCollapse()
            }
          }}
          className='border-border/60 text-muted-foreground hover:bg-accent hover:text-foreground inline-flex size-7 items-center justify-center rounded-lg border transition-colors'
        >
          <ChevronLeft className='size-4' aria-hidden='true' />
        </button>
      </div>

      {/* Top 4-Tile Navigation */}
      <div
        className='grid grid-cols-2 gap-1.5 px-3 pb-2.5'
        role='navigation'
        aria-label={t('workspace.shell.topTilesAria')}
      >
        <button
          type='button'
          data-tile='llm'
          aria-current={props.mainView === 'llm' ? 'page' : undefined}
          onClick={() => props.onSelectMainView('llm')}
          className={cn(
            'flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors',
            props.mainView === 'llm'
              ? 'border-sky-500/50 bg-sky-500/12 text-sky-500'
              : 'border-border/60 bg-card/40 hover:bg-accent/50'
          )}
        >
          <Sparkles className='size-3.5 shrink-0' aria-hidden='true' />
          <span className='truncate'>{t('workspace.tiles.llm')}</span>
        </button>

        <button
          type='button'
          data-tile='agents'
          aria-current={props.mainView === 'agents' ? 'page' : undefined}
          onClick={() => {
            props.onSelectMainView('agents')
            setFlyout(null)
          }}
          className={cn(
            'flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors',
            props.mainView === 'agents'
              ? 'border-purple-500/50 bg-purple-500/12 text-purple-400'
              : 'border-border/60 bg-card/40 hover:bg-accent/50'
          )}
        >
          <Bot className='size-3.5 shrink-0' aria-hidden='true' />
          <span className='truncate'>{t('workspace.tiles.agents')}</span>
        </button>

        <button
          type='button'
          data-tile='inspiration'
          aria-current={props.mainView === 'inspiration' ? 'page' : undefined}
          onClick={() => {
            props.onSelectMainView('inspiration')
            setFlyout(null)
          }}
          className={cn(
            'flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors',
            props.mainView === 'inspiration'
              ? 'border-amber-500/50 bg-amber-500/12 text-amber-500'
              : 'border-border/60 bg-card/40 hover:bg-accent/50'
          )}
        >
          <Lightbulb className='size-3.5 shrink-0' aria-hidden='true' />
          <span className='truncate'>{t('workspace.tiles.inspiration')}</span>
        </button>

        <button
          type='button'
          data-tile='openapi'
          onClick={props.onOpenOpenApi}
          className='border-border/60 bg-card/40 hover:bg-accent/50 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors'
        >
          <Code2
            className='size-3.5 shrink-0 text-emerald-500'
            aria-hidden='true'
          />
          <span className='truncate'>{t('workspace.tiles.openApi')}</span>
        </button>
      </div>

      {/* Secondary Directory Area */}
      {props.mainView === 'agents' ? (
        <div className='flex min-h-0 flex-1 flex-col px-3'>
          <div className='border-border/60 bg-muted/30 mb-2 flex flex-wrap gap-1 rounded-xl border p-1'>
            {AGENT_FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type='button'
                onClick={() => setAgentCat(tab.id)}
                className={cn(
                  'rounded-lg px-2 py-1 text-[11px] font-medium transition-colors',
                  agentCat === tab.id
                    ? 'bg-sky-500 text-white'
                    : 'mowan-workspace-muted hover:text-foreground'
                )}
              >
                {t(tab.labelKey)}
              </button>
            ))}
          </div>
          <label className='border-border/70 bg-background/50 mb-2 flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs'>
            <Search className='text-muted-foreground size-3.5 shrink-0' />
            <input
              value={agentSearch}
              onChange={(e) => setAgentSearch(e.target.value)}
              placeholder={t('workspace.agents.searchPlaceholder')}
              aria-label={t('workspace.agents.searchPlaceholder')}
              className='w-full bg-transparent text-xs outline-none'
            />
            {agentSearch ? (
              <button
                type='button'
                aria-label={t('workspace.catalog.clearSearch')}
                onClick={() => setAgentSearch('')}
              >
                <X className='text-muted-foreground size-3' />
              </button>
            ) : null}
          </label>
          <div
            className='min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5 pb-2'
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
                  onClick={() => {
                    props.onSelectAgent(agent.id)
                    props.onCloseMobile()
                  }}
                  className={cn(
                    'flex w-full items-start gap-2.5 rounded-xl border p-2.5 text-left transition-colors',
                    active
                      ? 'border-purple-500/50 bg-purple-500/10'
                      : 'border-transparent hover:bg-accent/40'
                  )}
                >
                  <div className='flex size-8 shrink-0 items-center justify-center rounded-lg bg-purple-500/12 text-xs font-bold text-purple-400'>
                    {copy.name.slice(0, 1)}
                  </div>
                  <div className='min-w-0 flex-1'>
                    <div className='truncate text-xs font-semibold'>
                      {copy.name}
                    </div>
                    <div className='mowan-workspace-muted mt-0.5 line-clamp-1 text-[11px]'>
                      {copy.description}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      {props.mainView === 'inspiration' ? (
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

      {props.mainView !== 'agents' && props.mainView !== 'inspiration' ? (
        <div className='flex min-h-0 flex-1 flex-col px-3'>
          {/* 6-Category Capsule Slider */}
          <div
            role='tablist'
            aria-label={t('workspace.catalog.categoriesAria')}
            className='border-border/60 bg-muted/30 grid grid-cols-6 gap-0.5 rounded-full border p-1'
          >
            {WORKSPACE_CATEGORY_TABS.map((tab) => {
              const selected = props.categoryTab === tab.id
              return (
                <button
                  key={tab.id}
                  type='button'
                  role='tab'
                  aria-selected={selected}
                  onClick={() => {
                    props.onSelectCategoryTab(tab.id)
                    setVisibleCount(20)
                    setFlyout(null)
                  }}
                  className={cn(
                    'truncate rounded-full py-1 text-center text-[11px] font-medium transition-colors',
                    selected
                      ? 'bg-sky-500 text-white shadow-xs'
                      : 'mowan-workspace-muted hover:text-foreground'
                  )}
                >
                  {t(tab.labelKey)}
                </button>
              )
            })}
          </div>

          {/* Vendor Filter + Keyword Search */}
          <div className='mt-2 flex items-center gap-1.5'>
            <div ref={vendorRootRef} className='relative shrink-0'>
              <button
                type='button'
                aria-haspopup='menu'
                aria-expanded={vendorMenuOpen}
                onClick={() => setVendorMenuOpen((v) => !v)}
                className='border-border/70 bg-background/50 inline-flex h-8 max-w-[108px] items-center gap-1 rounded-lg border px-2 text-xs'
              >
                <span className='truncate'>
                  {vendorFilter === 'all'
                    ? t('workspace.catalog.allVendors')
                    : vendorFilter}
                </span>
                <ChevronDown className='size-3 shrink-0' aria-hidden='true' />
              </button>
              {vendorMenuOpen ? (
                <div
                  role='menu'
                  className='border-border bg-popover text-popover-foreground absolute top-9 left-0 z-50 max-h-64 w-48 overflow-y-auto rounded-xl border p-1 shadow-xl'
                >
                  <button
                    type='button'
                    role='menuitemradio'
                    aria-checked={vendorFilter === 'all'}
                    onClick={() => {
                      setVendorFilter('all')
                      setVisibleCount(20)
                      setVendorMenuOpen(false)
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs',
                      vendorFilter === 'all'
                        ? 'bg-accent font-medium'
                        : 'hover:bg-accent/60'
                    )}
                  >
                    <span>{t('workspace.catalog.allVendors')}</span>
                    <span className='text-muted-foreground text-[11px]'>
                      {formatNumber(props.models.length, locale)}
                    </span>
                  </button>
                  {props.vendors.map((v) => (
                    <button
                      key={v.vendor}
                      type='button'
                      role='menuitemradio'
                      aria-checked={vendorFilter === v.vendor}
                      onClick={() => {
                        setVendorFilter(v.vendor)
                        setVisibleCount(20)
                        setVendorMenuOpen(false)
                      }}
                      className={cn(
                        'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs',
                        vendorFilter === v.vendor
                          ? 'bg-accent font-medium'
                          : 'hover:bg-accent/60'
                      )}
                    >
                      <span className='truncate'>{v.vendor}</span>
                      <span className='text-muted-foreground text-[11px]'>
                        {formatNumber(v.count, locale)}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <label className='border-border/70 bg-background/50 flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg border px-2 text-xs'>
              <Search
                className='text-muted-foreground size-3.5 shrink-0'
                aria-hidden='true'
              />
              <input
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value)
                  setVisibleCount(20)
                }}
                placeholder={t('workspace.catalog.searchPlaceholder')}
                aria-label={t('workspace.catalog.searchPlaceholder')}
                className='w-full min-w-0 bg-transparent text-xs outline-none'
              />
              {searchQuery ? (
                <button
                  type='button'
                  aria-label={t('workspace.catalog.clearSearch')}
                  onClick={() => setSearchQuery('')}
                >
                  <X className='text-muted-foreground hover:text-foreground size-3' />
                </button>
              ) : null}
            </label>
          </div>

          {props.categoryTab === 'mine' ? (
            <div className='mowan-workspace-muted mt-2 flex items-center justify-between px-0.5 text-[11px]'>
              <span>
                {t('workspace.catalog.mineCountHint', {
                  count: formatNumber(props.mineModels.length, locale),
                })}
              </span>
              <button
                type='button'
                onClick={props.onOpenModelPicker}
                className='inline-flex items-center gap-0.5 font-medium text-sky-500 hover:underline'
              >
                <Plus className='size-3' aria-hidden='true' />
                <span>{t('workspace.catalog.manageMineShort')}</span>
              </button>
            </div>
          ) : null}

          {/* Model List (20-per-batch lazy scroll + Honeycomb Spotlight) */}
          <div
            role='listbox'
            aria-label={t('workspace.catalog.modelsAria')}
            onMouseLeave={() => setFlyout(null)}
            onScroll={(event) => {
              setFlyout(null)
              const el = event.currentTarget
              if (
                el.scrollHeight - el.scrollTop - el.clientHeight < 64 &&
                visibleCount < filteredModels.length
              ) {
                setVisibleCount((c) => c + 20)
              }
            }}
            className='mt-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5 pb-2'
          >
            {filteredModels.length === 0 ? (
              <div className='border-border/70 mowan-workspace-muted rounded-xl border border-dashed px-3 py-8 text-center text-xs'>
                <div>
                  {props.categoryTab === 'mine'
                    ? t('workspace.catalog.emptyMineTitle')
                    : t('workspace.catalog.emptyCatalogTitle')}
                </div>
                {props.categoryTab === 'mine' ? (
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    onClick={props.onOpenModelPicker}
                    className='mt-3 h-7 gap-1 text-xs'
                  >
                    <Plus className='size-3' />
                    {t('workspace.catalog.manageMineShort')}
                  </Button>
                ) : null}
              </div>
            ) : (
              visibleModels.map((item) => {
                const isActive = props.activeModelName === item.model_name
                const isPinned = props.pinnedModels.includes(item.model_name)
                return (
                  <div
                    key={item.model_name}
                    role='option'
                    aria-selected={isActive}
                    tabIndex={0}
                    data-active={isActive}
                    onMouseMove={handleCardPointerMove}
                    onMouseEnter={(e) => showModelFlyout(item, e.currentTarget)}
                    onClick={() => {
                      props.onSelectModel(item.model_name)
                      props.onCloseMobile()
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        props.onSelectModel(item.model_name)
                        props.onCloseMobile()
                      }
                    }}
                    className='ws-model-card mowan-workspace-card group cursor-pointer rounded-xl p-2.5'
                  >
                    <div className='relative z-10 flex items-start gap-2.5'>
                      <ModelAvatar
                        iconUrl={item.icon_url}
                        displayName={item.display_name}
                        badgeNew={item.is_new}
                      />

                      <div className='min-w-0 flex-1'>
                        <div className='flex items-center justify-between gap-1.5'>
                          <span className='truncate text-xs font-semibold'>
                            {item.display_name}
                          </span>
                          <div className='flex shrink-0 items-center gap-1'>
                            {item.success_rate !== null ? (
                              <span className='rounded bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-medium text-emerald-500'>
                                {formatNumber(item.success_rate, locale)}%
                              </span>
                            ) : null}
                            <button
                              type='button'
                              aria-label={t('workspace.catalog.pinAction')}
                              aria-pressed={isPinned}
                              onClick={(e) => {
                                e.stopPropagation()
                                props.onTogglePinModel(item.model_name)
                              }}
                              className={cn(
                                'inline-flex size-5 items-center justify-center rounded-md transition-opacity',
                                isPinned
                                  ? 'text-amber-500 opacity-100'
                                  : 'text-muted-foreground opacity-60 hover:opacity-100'
                              )}
                            >
                              <Pin className='size-3' aria-hidden='true' />
                            </button>
                          </div>
                        </div>
                        <div className='mowan-workspace-muted mt-0.5 line-clamp-1 text-[11px]'>
                          {item.summary}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })
            )}

            {filteredModels.length > visibleModels.length ? (
              <button
                type='button'
                onClick={() => setVisibleCount((c) => c + 20)}
                className='border-border/60 mowan-workspace-muted hover:text-foreground w-full rounded-lg border py-1.5 text-center text-xs'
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
              <div
                role='status'
                className='mowan-workspace-muted py-1.5 text-center text-[11px]'
              >
                {t('workspace.catalog.allLoaded')}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Bottom User Bar (Strictly NO recharge button, NO desktop pet, NO debug bar) */}
      <div className='border-border/60 border-t px-3.5 py-3'>
        <div
          className='flex items-center gap-2.5'
          data-privacy={props.privacyMode ? 'true' : 'false'}
        >
          <div className='flex size-8 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-xs font-bold text-sky-500'>
            {props.privacyMode
              ? '🔒'
              : (props.userDisplayName.trim()[0] ?? 'M').toUpperCase()}
          </div>
          <div className='min-w-0 flex-1'>
            <div className='truncate text-xs font-semibold'>
              {props.privacyMode ? '🔒••••' : props.userDisplayName}
            </div>
            <div className='mowan-workspace-muted truncate text-[11px]'>
              ⚡{' '}
              {props.privacyMode
                ? '🔒••••'
                : formatQuotaWithCurrency(props.userQuota, { locale })}
            </div>
          </div>
        </div>
      </div>

      {/* Right-Side Model Detail Flyout */}
      {flyout && !props.collapsed && typeof document !== 'undefined'
        ? createPortal(
            <div
              role='tooltip'
              style={
                {
                  position: 'fixed',
                  top: flyout.top,
                  left: flyout.left,
                  width: 268,
                  zIndex: 70,
                } satisfies CSSProperties
              }
              className='border-border bg-popover text-popover-foreground pointer-events-none rounded-xl border p-3.5 text-xs shadow-xl'
            >
              <div className='text-foreground font-semibold'>
                {flyout.model.display_name}
              </div>
              <div className='text-muted-foreground mt-0.5 text-[11px]'>
                {flyout.model.vendor} · {flyout.model.category}
              </div>
              <p className='text-muted-foreground mt-2 leading-relaxed'>
                {flyout.model.summary}
              </p>
              <div className='border-border/60 text-muted-foreground mt-2.5 flex items-center justify-between border-t pt-2 text-[11px]'>
                <span>
                  {t('workspace.catalog.successRateLabel')}:{' '}
                  {flyout.model.success_rate !== null
                    ? `${formatNumber(flyout.model.success_rate, locale)}%`
                    : t('workspace.routing.noData')}
                </span>
                <span>
                  {flyout.model.latency_ms !== null
                    ? `${formatNumber(Math.round(flyout.model.latency_ms), locale)} ms`
                    : t('workspace.routing.noData')}
                </span>
              </div>
            </div>,
            document.body
          )
        : null}
    </aside>
  )

  return (
    <>
      <div className='hidden h-full lg:block'>{sidebarContent}</div>
      {props.mobileOpen ? (
        <div className='fixed inset-0 z-50 flex lg:hidden'>
          <div
            className='fixed inset-0 bg-black/50'
            onClick={props.onCloseMobile}
            aria-hidden='true'
          />
          <div className='relative z-10 h-full max-w-[88vw]'>
            {sidebarContent}
          </div>
        </div>
      ) : null}
    </>
  )
}
