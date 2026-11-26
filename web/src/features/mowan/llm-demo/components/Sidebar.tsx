import {
  ChevronDown,
  Lightbulb,
  Pin,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'

import { MODELS, VENDORS } from '../data/catalog'
import { useDemoStore, type CategoryFilter } from '../store'
import type { DemoPanel } from '../types'
import { EmptyBlock, ModelIcon, useT } from './common'
import { DemoControl } from './DemoControl'
import { AgentDirectory, GalleryCategories } from './SourceWorkspaces'

type CatalogModel = (typeof MODELS)[number]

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
}

function vendorDotColor(vendor: string): string {
  if (VENDOR_DOT_COLORS[vendor]) return VENDOR_DOT_COLORS[vendor]
  let hash = 0
  for (let index = 0; index < vendor.length; index += 1) {
    hash = (hash * 31 + vendor.charCodeAt(index)) % 360
  }
  return `hsl(${hash}, 62%, 55%)`
}

const CATEGORY_KEYS = [
  { value: 'all', key: 'common.all' },
  { value: 'chat', key: 'nav.chat' },
  { value: 'image', key: 'nav.image' },
  { value: 'video', key: 'nav.video' },
  { value: 'audio', key: 'nav.audio' },
  { value: 'mine', key: 'nav.mine' },
] as const

const CATEGORY_LABELS = {
  chat: 'category.chat',
  image: 'nav.image',
  video: 'nav.video',
  audio: 'nav.audio',
} as const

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
          fill='url(#quickApiFlame)'
          d='M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67z'
        />
        <path
          fill='#fef08a'
          d='M11.71 19c-1.78 0-3.22-1.4-3.22-3.14 0-1.62 1.05-2.76 2.81-3.12 1.77-.36 3.6-1.21 4.62-2.58.39 1.29.59 2.65.59 4.04 0 2.65-2.15 4.8-4.8 4.8z'
        />
        <defs>
          <linearGradient id='quickApiFlame' x1='0' y1='1' x2='0' y2='0'>
            <stop offset='0%' stopColor='#ef4444' />
            <stop offset='40%' stopColor='#f97316' />
            <stop offset='100%' stopColor='#fbbf24' />
          </linearGradient>
        </defs>
      </svg>
    </span>
  )
}

export function Sidebar({
  compact,
  onToggleCompact,
  onCloseMobile,
  onOpenPanel,
  onOpenModelPicker,
}: {
  compact: boolean
  onToggleCompact: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
  onOpenPanel: (panel: DemoPanel) => void
  onOpenModelPicker: () => void
}) {
  const { t } = useT()
  const [vendor, setVendor] = useState('all')
  const [vendorOpen, setVendorOpen] = useState(false)
  const [vendorMenuPos, setVendorMenuPos] = useState({ top: 0, left: 0 })
  const vendorRootRef = useRef<HTMLDivElement>(null)
  const vendorBtnRef = useRef<HTMLButtonElement>(null)
  const vendorMenuRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [visibleCount, setVisibleCount] = useState(20)
  const modelListRef = useRef<HTMLDivElement>(null)
  const activeLayerRef = useRef<HTMLDivElement>(null)
  const spotlightRef = useRef<HTMLDivElement>(null)
  const [hoveredModel, setHoveredModel] = useState<{
    model: CatalogModel
    top: number
    left: number
  } | null>(null)
  const category = useDemoStore((state) => state.category)
  const workspaceView = useDemoStore((state) => state.workspaceView)
  const setWorkspaceView = useDemoStore((state) => state.setWorkspaceView)
  const activeModelId = useDemoStore((state) => state.activeModelId)
  const activeModelRef = useRef(activeModelId)
  const pinnedModelIds = useDemoStore((state) => state.pinnedModelIds)
  const myModelIds = useDemoStore((state) => state.myModelIds)
  const privacyMode = useDemoStore((state) => state.privacyMode)
  const userNickname = useDemoStore((state) => state.userNickname)
  const setCategory = useDemoStore((state) => state.setCategory)
  const setActiveModel = useDemoStore((state) => state.setActiveModel)
  const togglePinnedModel = useDemoStore((state) => state.togglePinnedModel)

  const models = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    const filtered = MODELS.filter((model) => {
      if (category === 'mine') {
        if (!myModelIds.includes(model.id)) return false
      } else if (category !== 'all' && model.category !== category) {
        return false
      }
      if (vendor !== 'all' && model.vendor !== vendor) return false
      if (!normalized) return true
      return (
        model.name.toLowerCase().includes(normalized) ||
        model.description.toLowerCase().includes(normalized) ||
        model.vendor.toLowerCase().includes(normalized)
      )
    })
    return filtered.sort((left, right) => {
      const leftPinned = pinnedModelIds.includes(left.id) ? 0 : 1
      const rightPinned = pinnedModelIds.includes(right.id) ? 0 : 1
      return leftPinned - rightPinned
    })
  }, [category, query, vendor, pinnedModelIds, myModelIds])

  useEffect(() => {
    if (workspaceView !== 'models') return
    const explicitlySelected = activeModelRef.current !== activeModelId
    activeModelRef.current = activeModelId
    if (models.some((model) => model.id === activeModelId)) return
    if (explicitlySelected) {
      setVendor('all')
      setQuery('')
      return
    }
    if (models.length) setActiveModel(models[0].id)
  }, [activeModelId, models, setActiveModel, workspaceView])
  const vendorCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const model of MODELS) {
      counts.set(model.vendor, (counts.get(model.vendor) ?? 0) + 1)
    }
    return counts
  }, [])
  const categoryIndex = Math.max(
    0,
    CATEGORY_KEYS.findIndex((item) => item.value === category)
  )
  const visibleModels = models.slice(0, visibleCount)

  const selectModel = (modelId: string) => {
    setActiveModel(modelId)
    onCloseMobile()
  }

  const selectCategory = (value: CategoryFilter) => {
    setCategory(value)
    setVisibleCount(20)
    setHoveredModel(null)
  }

  const syncActiveLayer = useCallback(() => {
    const list = modelListRef.current
    const layer = activeLayerRef.current
    if (!list || !layer) return
    if (compact || workspaceView !== 'models') {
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
  }, [compact, workspaceView])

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
    activeModelId,
    category,
    query,
    vendor,
    visibleCount,
    pinnedModelIds,
    myModelIds,
  ])

  useLayoutEffect(() => {
    if (!vendorOpen) return
    const updatePosition = () => {
      const rect = vendorBtnRef.current?.getBoundingClientRect()
      if (!rect) return
      const menuWidth = 160
      setVendorMenuPos({
        top: Math.min(rect.bottom + 6, Math.max(8, window.innerHeight - 270)),
        left: Math.max(
          8,
          Math.min(rect.left, window.innerWidth - menuWidth - 8)
        ),
      })
    }
    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [vendorOpen])

  useEffect(() => {
    if (!vendorOpen) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (
        !vendorRootRef.current?.contains(target) &&
        !vendorMenuRef.current?.contains(target)
      ) {
        setVendorOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setVendorOpen(false)
        vendorBtnRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [vendorOpen])

  const updateSpotlight = (
    row: HTMLElement,
    clientX: number,
    clientY: number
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
    layer.classList.add('boli-fuceng-xianshi')
  }

  const hideSpotlight = () => {
    spotlightRef.current?.classList.remove('boli-fuceng-xianshi')
    setHoveredModel(null)
  }

  const showModelTooltip = (model: CatalogModel, row: HTMLElement) => {
    if (window.innerWidth <= 760) return
    const rect = row.getBoundingClientRect()
    const tooltipHeight = 148
    const top = Math.max(
      12,
      Math.min(rect.top, window.innerHeight - tooltipHeight - 12)
    )
    setHoveredModel({
      model,
      top,
      left: rect.right + 12,
    })
  }

  return (
    <aside
      className={`sidebar sidebar--${workspaceView}`}
      data-open={!compact}
      inert={compact}
      aria-hidden={compact}
      data-v-dcd5d147=''
      aria-label={t('nav.models')}
    >
      <div className='brand-row'>
        <span className='logo-glow' aria-hidden='true' />
        <span className='brand-logo-wrap'>
          <img
            className='brand-logo'
            src='/images/mowan/mowan-icon.png'
            alt={t('brand.name')}
          />
        </span>

        <div>
          <div className='brand-name'>{t('brand.name')}</div>
          <div className='brand-sub'>{t('brand.sub')}</div>
        </div>

        <button
          type='button'
          className='logo-collapse-btn'
          data-v-8762b927=''
          aria-label={t('nav.models')}
          title={t('nav.models')}
          onClick={onToggleCompact}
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
            <path d='m15 18-6-6 6-6' />
          </svg>
        </button>
      </div>

      <div className='quick-tiles'>
        <button
          type='button'
          className='quick-tile'
          data-nav='llm'
          data-active={workspaceView === 'models'}
          onClick={() => {
            setWorkspaceView('models')
            selectCategory('all')
          }}
        >
          <span className='quick-tile-icon'>
            <Sparkles size={16} />
          </span>
          {t('nav.llm')}
          <span className='quick-tile-indicator' aria-hidden='true' />
        </button>
        <button
          type='button'
          className='quick-tile'
          data-nav='agents'
          data-active={workspaceView === 'agents'}
          onClick={() => {
            setWorkspaceView('agents')
            setHoveredModel(null)
            onCloseMobile()
          }}
        >
          <span className='quick-tile-icon'>
            <AgentGlyph />
          </span>
          {t('nav.agents')}
          <span className='quick-tile-indicator' aria-hidden='true' />
        </button>
        <button
          type='button'
          className='quick-tile'
          data-nav='inspiration'
          data-entry='inspiration'
          data-active={workspaceView === 'inspiration'}
          onClick={() => {
            setWorkspaceView('inspiration')
            setHoveredModel(null)
            onCloseMobile()
          }}
        >
          <span className='quick-tile-icon'>
            <Lightbulb size={16} />
          </span>
          {t('nav.inspiration')}
          <span className='quick-tile-indicator' aria-hidden='true' />
        </button>
        <button
          type='button'
          className='quick-tile'
          data-nav='openapi'
          onClick={() => onOpenPanel('openapi')}
        >
          <span className='quick-tile-icon'>
            <OpenApiGlyph />
          </span>
          {t('nav.openApi')}
          <span className='quick-tile-indicator' aria-hidden='true' />
        </button>
      </div>

      {workspaceView === 'models' ? (
        <>
          <div className='sidebar-secondary-band'>
            <div
              className='category-tabs'
              role='tablist'
              aria-label={t('nav.models')}
            >
              <span
                className='category-slider'
                style={{
                  left: `calc(3px + ${categoryIndex} * ((100% - 6px) / 6))`,
                }}
                aria-hidden='true'
              />
              {CATEGORY_KEYS.map((item) => (
                <button
                  key={item.value}
                  type='button'
                  role='tab'
                  aria-selected={category === item.value}
                  className='category-tab'
                  onClick={() => selectCategory(item.value)}
                >
                  {t(item.value === 'mine' ? 'nav.mineTab' : item.key)}
                </button>
              ))}
            </div>
          </div>

          <div className='sidebar-filters'>
            <div ref={vendorRootRef} className='vendor-filter'>
              <button
                ref={vendorBtnRef}
                type='button'
                className={`vendor-filter-btn${vendor !== 'all' ? ' vendor-filter-btn-on' : ''}${vendorOpen ? ' vendor-filter-btn-open' : ''}`}
                aria-haspopup='menu'
                aria-expanded={vendorOpen}
                title={t('nav.vendors')}
                onClick={() => setVendorOpen((open) => !open)}
              >
                <span className='vendor-filter-label'>
                  {vendor === 'all' ? t('nav.vendors') : vendor}
                </span>
                <ChevronDown className='vendor-filter-arrow' size={12} />
              </button>
              {vendorOpen
                ? createPortal(
                    <div
                      ref={vendorMenuRef}
                      className='vendor-menu'
                      role='menu'
                      aria-label={t('nav.vendors')}
                      style={{
                        position: 'fixed',
                        top: vendorMenuPos.top,
                        left: vendorMenuPos.left,
                      }}
                    >
                      <button
                        type='button'
                        role='menuitemradio'
                        aria-checked={vendor === 'all'}
                        className={`vendor-menu-item${vendor === 'all' ? ' active' : ''}`}
                        onClick={() => {
                          setVendor('all')
                          setVisibleCount(20)
                          setVendorOpen(false)
                        }}
                      >
                        <span className='vendor-menu-name'>
                          {t('nav.vendors')}
                        </span>
                      </button>
                      {VENDORS.map((item) => (
                        <button
                          key={item}
                          type='button'
                          role='menuitemradio'
                          aria-checked={vendor === item}
                          className={`vendor-menu-item${vendor === item ? ' active' : ''}`}
                          onClick={() => {
                            setVendor(item)
                            setVisibleCount(20)
                            setVendorOpen(false)
                          }}
                        >
                          <span
                            className='vendor-dot'
                            style={{ background: vendorDotColor(item) }}
                            aria-hidden='true'
                          />
                          <span className='vendor-menu-name'>{item}</span>
                          <span className='vendor-menu-count'>
                            {vendorCounts.get(item) ?? 0}
                          </span>
                        </button>
                      ))}
                    </div>,
                    document.body
                  )
                : null}
            </div>
            <label className='model-search'>
              <Search size={13} />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setVisibleCount(20)
                }}
                placeholder={t('nav.searchPlaceholder')}
                aria-label={t('nav.searchPlaceholder')}
              />
              {query ? (
                <button
                  type='button'
                  className='search-clear'
                  aria-label={t('nav.clearSearch')}
                  onClick={() => setQuery('')}
                >
                  <X size={11} />
                </button>
              ) : null}
            </label>
          </div>

          <div
            ref={modelListRef}
            className='model-list'
            role='listbox'
            aria-label={t('nav.models')}
            onMouseLeave={hideSpotlight}
            onScroll={hideSpotlight}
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
            {models.length === 0 ? (
              <EmptyBlock
                icon={<Search size={18} />}
                title={
                  category === 'mine' ? t('nav.myModels') : t('nav.emptyModels')
                }
                description={
                  category === 'mine'
                    ? t('chat.compareHint')
                    : t('nav.searchPlaceholder')
                }
                action={
                  category === 'mine' ? (
                    <button
                      type='button'
                      className='secondary-button'
                      onClick={onOpenModelPicker}
                    >
                      <Plus size={12} /> {t('common.add')}
                    </button>
                  ) : null
                }
              />
            ) : (
              visibleModels.map((model) => (
                <div
                  key={model.id}
                  role='option'
                  aria-selected={activeModelId === model.id}
                  tabIndex={0}
                  className='model-row'
                  data-active={activeModelId === model.id}
                  onMouseEnter={(event) => {
                    if (activeModelId === model.id) {
                      spotlightRef.current?.classList.remove(
                        'boli-fuceng-xianshi'
                      )
                    } else {
                      updateSpotlight(
                        event.currentTarget,
                        event.clientX,
                        event.clientY
                      )
                    }
                    showModelTooltip(model, event.currentTarget)
                  }}
                  onMouseMove={(event) => {
                    if (activeModelId === model.id) {
                      spotlightRef.current?.classList.remove(
                        'boli-fuceng-xianshi'
                      )
                    } else {
                      updateSpotlight(
                        event.currentTarget,
                        event.clientX,
                        event.clientY
                      )
                    }
                  }}
                  onClick={() => selectModel(model.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      selectModel(model.id)
                    }
                  }}
                >
                  <span
                    className={`model-icon-wrap${model.badge ? ' has-new-badge' : ''}`}
                  >
                    <ModelIcon modelId={model.id} />
                    {activeModelId === model.id ? (
                      <span className='model-indicator' aria-hidden='true' />
                    ) : null}
                    {model.badge ? (
                      <span className='model-new-badge'>{model.badge}</span>
                    ) : null}

                    <button
                      type='button'
                      className='pin-button'
                      data-pinned={pinnedModelIds.includes(model.id)}
                      data-tip={t('nav.pinned')}
                      aria-label={t('nav.pinned')}
                      onClick={(event) => {
                        event.stopPropagation()
                        togglePinnedModel(model.id)
                      }}
                    >
                      <Pin size={9} />
                    </button>
                  </span>

                  <div className='model-row-body'>
                    <div className='model-row-top'>
                      <span className='model-row-name'>{model.name}</span>
                      {category === 'all' || category === 'mine' ? (
                        <span
                          className='model-category'
                          data-cat={model.category}
                        >
                          {t(CATEGORY_LABELS[model.category])}
                        </span>
                      ) : (
                        model.rating !== null && (
                          <span className='success-rate-tag'>
                            {model.rating}%
                          </span>
                        )
                      )}
                    </div>
                    <div className='model-row-desc'>{model.description}</div>
                  </div>
                </div>
              ))
            )}
            {models.length > visibleModels.length ? (
              <button
                type='button'
                className='model-load-more'
                onClick={() => setVisibleCount((count) => count + 20)}
              >
                {t('nav.loadMore', {
                  count: models.length - visibleModels.length,
                })}
              </button>
            ) : null}
            {models.length > 0 && visibleModels.length === models.length ? (
              <div className='model-all-loaded' role='status'>
                {t('nav.allLoaded')}
              </div>
            ) : null}
          </div>
        </>
      ) : null}
      {workspaceView === 'agents' ? (
        <AgentDirectory onSelect={onCloseMobile} />
      ) : null}
      {workspaceView === 'inspiration' ? (
        <GalleryCategories onSelect={onCloseMobile} />
      ) : null}
      <div className='sidebar-footer'>
        <div className='sidebar-footer-row'>
          <div
            className={`user-chip${privacyMode ? ' is-privacy' : ''}`}
            data-privacy={privacyMode ? 'true' : 'false'}
          >
            {privacyMode ? (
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
                {privacyMode ? '🔒••••' : userNickname || t('nav.localUser')}
              </div>
              <div className='user-meta'>
                {privacyMode ? '⚡ 🔒••••' : '⚡ 10.24'}
              </div>
            </div>
          </div>
          <DemoControl onOpenPanel={onOpenPanel} />
        </div>
      </div>
      {hoveredModel && !compact && workspaceView === 'models'
        ? createPortal(
            <div
              className='model-hover-tooltip'
              role='tooltip'
              style={{ top: hoveredModel.top, left: hoveredModel.left }}
            >
              <div className='model-hover-tooltip-head'>
                <ModelIcon modelId={hoveredModel.model.id} size='small' />
                <div className='model-hover-tooltip-title'>
                  <strong>{hoveredModel.model.name}</strong>
                  <span>{hoveredModel.model.vendor}</span>
                </div>
                <span
                  className='model-category'
                  data-cat={hoveredModel.model.category}
                >
                  {t(CATEGORY_LABELS[hoveredModel.model.category])}
                </span>
              </div>
              <p className='model-hover-tooltip-desc'>
                {hoveredModel.model.description}
              </p>
            </div>,
            document.body
          )
        : null}
    </aside>
  )
}
