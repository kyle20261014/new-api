import {
  ArrowUp,
  CircleHelp,
  ChevronDown,
  ChevronRight,
  FileText,
  Heart,
  History,
  Image,
  Layers,
  Plus,
  Search,
  Settings,
  Shuffle,
  Eye,
  Film,
  Flame,
  LayoutGrid,
  PanelLeftOpen,
  Grid2X2,
  Gift,
  CircleDollarSign,
  Compass,
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { toIntlLocale } from '@/i18n/languages'

import { FIXTURES } from '../data/artifacts'
import { MODELS } from '../data/catalog'
import { isSourceDesktopAgentId } from '../data/source-desktop-pages'
import { isSourceImageAgentId } from '../data/source-image-registry'
import { isSourceIndependentAgentId } from '../data/source-independent-state'
import { isSourceTextAgentId } from '../data/source-text-forms'
import {
  AGENTS,
  AGENT_STAGE_BRIEFS,
  GALLERY_CATEGORIES,
  INSPIRATIONS,
  agentText,
  agentStages,
  type InspirationSample,
} from '../data/workspaces'
import type { MessageKey } from '../i18n/messages'
import {
  attachmentFromAsset,
  REUSE_ASSET_EVENT,
  makeAttachment,
} from '../lib/asset-use'
import { formatNumber, newId } from '../lib/format'
import { SourceGalleryIcon } from '../lib/source-gallery-icons'
import { layoutSourceMasonry } from '../lib/source-masonry'
import { SourcePptIcon } from '../lib/source-ppt-icons'
import { deleteAgentRunWithTasks as deleteRun } from '../lib/task-engine'
import { useDemoStore, type AgentRun } from '../store'
import type { AssetRecord, AttachmentRef } from '../types'
import { useT } from './common'
import { Dialog } from './dialog'
import { SourceDesktopWorkspace } from './source-desktop/SourceDesktopWorkspace'
import { SourceImageWorkspace } from './source-image/SourceImageWorkspace'
import { SourceIndependentWorkspace } from './source-independent/SourceIndependentWorkspace'
import { SourceReportRuntime } from './source-report/SourceReportRuntime'
import { SourceTextWorkspace } from './source-text/SourceTextWorkspace'
import { SourceReportHistory } from './SourceReportHistory'
import { SourceReportStart, SourceReportScene } from './SourceReportStart'

import '../workspace-source.css'
import '../workspaces.css'
import '../ppt-estimate-source.css'
import '../gallery-sidebar-source.css'

const CATEGORY_TEXT: Record<string, MessageKey> = {
  all: 'common.all',
  document: 'agents.document',
  multimodal: 'agents.tools',
  image: 'nav.image',
  video: 'nav.video',
  canvas: 'gallery.canvas',
}
const qi = { 'data-v-f9658b7b': '' }
const taskScope = { 'data-v-a56c973d': '' }
const estimateScope = { 'data-v-219e1097': '' }
const dir = { 'data-v-334df167': '' }
const gallery = { 'data-v-3c0e292b': '' }
const menu = { 'data-v-bb49dd6d': '' }
const homeScope = { 'data-v-a000cfeb': '' }
const SORT_METRICS = {
  most: 'uses',
  views: 'views',
  revenue: 'revenue',
} as const
const PPT_FEATURE_DESCRIPTIONS = [
  'ppt.desc0',
  'ppt.desc1',
  'ppt.desc2',
  'ppt.desc3',
] as const
const PPT_FEATURE_TAGS = [
  ['ppt.tag.goal', 'ppt.tag.audience', 'ppt.tag.material', 'ppt.tag.tone'],
  [
    'ppt.tag.chapter',
    'ppt.tag.logic',
    'ppt.tag.pageCount',
    'ppt.tag.keyMessage',
  ],
  [
    'ppt.tag.titlePolish',
    'ppt.tag.speakerNotes',
    'ppt.tag.dataStory',
    'ppt.tag.rewrite',
  ],
  [
    'ppt.tag.fullSlideImage',
    'ppt.tag.versionSwitch',
    'ppt.tag.notesTxt',
    'ppt.tag.export',
  ],
] as const
const TEMPLATE_KEYS: Record<string, MessageKey[]> = {
  baogaoyandu: [
    'agents.financial',
    'agents.industry',
    'agents.competitor',
    'agents.tender',
    'agents.policy',
    'agents.general',
  ],
  shipincehuas2: [
    'agents.projectFilm',
    'agents.brandTvc',
    'agents.documentary',
    'agents.shortDrama',
    'agents.account',
    'agents.show',
  ],
  gushis2: [
    'agents.equity',
    'agents.industry',
    'agents.financialReading',
    'agents.portfolio',
    'agents.education',
  ],
}

export function AgentDirectory({ onSelect }: { onSelect: () => void }) {
  const { t, language } = useT()
  const active = useDemoStore((state) => state.activeAgentId)
  const select = useDemoStore((state) => state.setActiveAgent)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const items = AGENTS.filter(
    (agent) =>
      (category === 'all' || agent.tags.includes(category)) &&
      `${agentText(agent, language).name} ${agentText(agent, language).description}`
        .toLowerCase()
        .includes(query.toLowerCase())
  )
  return (
    <div className='agent-list source-agent-directory' {...dir}>
      <div className='secondary-selector'>
        <div className='secondary-track'>
          {(['all', 'image', 'video', 'document', 'multimodal'] as const).map(
            (value) => (
              <button
                key={value}
                type='button'
                data-active={category === value}
                onClick={() => setCategory(value)}
              >
                {t(CATEGORY_TEXT[value])}
              </button>
            )
          )}
        </div>
      </div>
      <div className='model-search-sticky'>
        <div className='model-search'>
          <Search size={13} />
          <input
            aria-label={t('agents.search')}
            placeholder={t('agents.search')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query ? (
            <button
              type='button'
              aria-label={t('common.clear')}
              onClick={() => setQuery('')}
            >
              <X size={12} />
            </button>
          ) : null}
        </div>
      </div>
      <div className='agent-directory-scroll'>
        {items.map((agent) => {
          const text = agentText(agent, language)
          return (
            <button
              type='button'
              key={agent.id}
              className={`agent-item ${active === agent.id ? 'agent-item-active' : ''}`}
              {...dir}
              onClick={() => {
                select(agent.id)
                onSelect()
              }}
            >
              <div className='agent-icon-wrapper' {...dir}>
                <img className='agent-icon' {...dir} src={agent.icon} alt='' />
              </div>
              <div className='agent-info' {...dir}>
                <div className='agent-name-row' {...dir}>
                  <span className='agent-name' {...dir}>
                    {text.name}
                  </span>
                  <span className='agent-tags' {...dir}>
                    {agent.tags
                      .filter((tag) =>
                        ['image', 'video', 'document', 'multimodal'].includes(
                          tag
                        )
                      )
                      .map((tag) => (
                        <span
                          key={tag}
                          className={`agent-tag agent-tag-${tag}`}
                          {...dir}
                        >
                          {t(CATEGORY_TEXT[tag])}
                        </span>
                      ))}
                  </span>
                </div>
                <span className='agent-description' {...dir}>
                  {text.description}
                </span>
              </div>
            </button>
          )
        })}
        {!items.length ? (
          <p className='agent-empty'>{t('gallery.empty')}</p>
        ) : null}
      </div>
    </div>
  )
}

export function GalleryCategories(_props: { onSelect: () => void }) {
  const { t } = useT()
  const current = useDemoStore((state) => state.galleryCategory)
  const selected = Array.isArray(current) ? current : [current].filter(Boolean)
  const select = useDemoStore((state) => state.setGalleryCategory)
  const search = useDemoStore((state) => state.gallerySearch)
  const setSearch = useDemoStore((state) => state.setGallerySearch)
  const [query, setQuery] = useState(search)
  useEffect(() => setQuery(search), [search])
  const toggle = (value: string) =>
    select(
      selected.includes(value)
        ? selected.filter((item) => item !== value)
        : [...selected, value]
    )
  return (
    <div className='linggan-fenlei-panel inspiration-workspace' {...homeScope}>
      <div className='fenlei-section' {...homeScope}>
        <div className='fenlei-section-header' {...homeScope}>
          <span className='fenlei-section-title' {...homeScope}>
            {t('gallery.categoryFilters')}
          </span>
        </div>
        <div className='fenlei-search' {...homeScope}>
          <input
            className='fenlei-search-input'
            {...homeScope}
            aria-label={t('gallery.search')}
            placeholder={t('gallery.search')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                setSearch(query.trim())
              }
            }}
          />
          <button
            type='button'
            className='fenlei-search-btn'
            {...homeScope}
            onClick={() => setSearch(query.trim())}
          >
            {t('gallery.confirm')}
          </button>
          {search ? (
            <button
              type='button'
              className='fenlei-search-clear'
              {...homeScope}
              onClick={() => {
                setQuery('')
                setSearch('')
              }}
            >
              {t('common.clear')}
            </button>
          ) : null}
        </div>
        <nav
          className='leimu-caidan gallery-category-list'
          {...menu}
          aria-label={t('gallery.categoryFilters')}
        >
          {selected.length ? (
            <div className='leimu-yixuan' {...menu}>
              <div className='leimu-yixuan-biaoti' {...menu}>
                <span>{t('gallery.selected', { count: selected.length })}</span>
                <button
                  type='button'
                  className='leimu-qingkong'
                  {...menu}
                  onClick={() => select([])}
                >
                  {t('common.clear')}
                </button>
              </div>
              <div className='leimu-yixuan-liebiao' {...menu}>
                {selected.map((value) => (
                  <button
                    type='button'
                    key={value}
                    className='leimu-yixuan-xiang'
                    {...menu}
                    onClick={() => toggle(value)}
                  >
                    {t(GALLERY_CATEGORIES[Number(value)])}
                    <X size={12} />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {GALLERY_CATEGORIES.map((key, index) => (
            <div className='leimu-yiji-hang' {...menu} key={key}>
              <button
                type='button'
                {...menu}
                aria-pressed={selected.includes(String(index))}
                className={`leimu-yiji ${selected.includes(String(index)) ? 'is-xuan' : ''}`}
                onClick={() => toggle(String(index))}
              >
                <span className='leimu-yiji-tubiao' {...menu}>
                  <SourceGalleryIcon index={index} />
                </span>
                <span className='leimu-yiji-ming' {...menu}>
                  {t(key)}
                </span>
                <ChevronRight
                  className='leimu-yiji-jiantou'
                  size={12}
                  {...menu}
                />
              </button>
            </div>
          ))}
        </nav>
      </div>
    </div>
  )
}

export function AgentsWorkspace({
  onOpenAssets,
}: {
  onOpenAssets: () => void
}) {
  const activeAgentId = useDemoStore((state) => state.activeAgentId)
  let workspace = <PptResearchWorkspace onOpenAssets={onOpenAssets} />
  if (isSourceDesktopAgentId(activeAgentId)) {
    workspace = <SourceDesktopWorkspace agentId={activeAgentId} />
  } else if (isSourceImageAgentId(activeAgentId)) {
    workspace = (
      <SourceImageWorkspace
        agentId={activeAgentId}
        onOpenAssets={onOpenAssets}
      />
    )
  } else if (isSourceIndependentAgentId(activeAgentId)) {
    workspace = (
      <SourceIndependentWorkspace
        agentId={activeAgentId}
        onOpenAssets={onOpenAssets}
      />
    )
  } else if (isSourceTextAgentId(activeAgentId)) {
    workspace = (
      <SourceTextWorkspace
        agentId={activeAgentId}
        onOpenAssets={onOpenAssets}
      />
    )
  }
  return <div className='source-agent-host'>{workspace}</div>
}

function PptResearchWorkspace({ onOpenAssets }: { onOpenAssets: () => void }) {
  const { t, language } = useT()
  const activeAgentId = useDemoStore((state) => state.activeAgentId)
  const runs = useDemoStore((state) => state.agentRuns)
  const addRun = useDemoStore((state) => state.addAgentRun)
  const updateRun = useDemoStore((state) => state.updateAgentRun)
  const [input, setInput] = useState('')
  const selectedId = useDemoStore((state) => state.activeAgentRunId)
  const reportEpoch = useDemoStore((state) => state.epoch)
  const setSelectedId = (activeAgentRunId: string | null) =>
    useDemoStore.setState({ activeAgentRunId })
  const [historyOpen, setHistoryOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [automatic, setAutomatic] = useState(false)
  const [pages, setPages] = useState(10)
  const [resolution, setResolution] = useState('4K')
  const [activeFeature, setActiveFeature] = useState(0)
  const [outputLanguage, setOutputLanguage] = useState('中文')
  const [layout, setLayout] = useState('balanced')
  const [model, setModel] = useState('chat-002')
  const [template, setTemplate] = useState('')
  const [subject, setSubject] = useState('')
  const [focus, setFocus] = useState('')
  const [extent, setExtent] = useState('agents.standard')
  const [ocr, setOcr] = useState(false)
  const [web, setWeb] = useState(true)
  const [materials, setMaterials] = useState<AttachmentRef[]>([])
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [reportCollapsed, setReportCollapsed] = useState(false)
  const [reportMobileOpen, setReportMobileOpen] = useState(false)
  const [reportMobile, setReportMobile] = useState(
    () => window.matchMedia?.('(max-width: 900px)').matches ?? false
  )
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 900px)')
    if (!query) return
    const changed = () => {
      setReportMobile(query.matches)
      setReportMobileOpen(false)
    }
    query.addEventListener?.('change', changed)
    return () => query.removeEventListener?.('change', changed)
  }, [])
  const fileRef = useRef<HTMLInputElement>(null)
  const uploadGeneration = useRef(0)
  const agent =
    AGENTS.find((item) => item.id === activeAgentId) ??
    AGENTS.find((item) => item.id === 'ppt') ??
    AGENTS[0]
  const text = agentText(agent, language)
  const run = runs.find(
    (item) => item.id === selectedId && item.agentId === activeAgentId
  )
  const questions = run?.settings?.questions ?? run?.input ?? ''
  const metrics = run?.settings?.metrics ?? ''
  const freshReportRun = () => {
    const current = useDemoStore.getState()
    if (
      !run ||
      current.epoch !== reportEpoch ||
      current.activeAgentId !== 'baogaoyandu' ||
      current.activeAgentRunId !== run.id
    ) {
      return
    }
    return current.agentRuns.find(
      (item) => item.id === run.id && item.agentId === 'baogaoyandu'
    )
  }
  const updateReportSettings = (
    changes: Partial<NonNullable<AgentRun['settings']>>
  ) => {
    const latest = freshReportRun()
    if (!latest) return
    updateRun(latest.id, {
      settings: {
        modelId: model,
        outputLanguage,
        layout,
        ...latest.settings,
        ...changes,
        form: { ...latest.settings?.form, ...changes.form },
      },
    })
  }
  const updatePlanning = (changes: {
    questions?: string
    metrics?: string
  }) => {
    if (activeAgentId === 'baogaoyandu') {
      const latest = freshReportRun()
      if (latest?.status === 'pending' && latest.stage === 1) {
        updateReportSettings(changes)
      }
      return
    }
    if (run) {
      updateRun(run.id, {
        settings: {
          modelId: model,
          outputLanguage,
          layout,
          ...run.settings,
          ...changes,
        },
      })
    }
  }
  const currentRuns = runs.filter((item) => item.agentId === activeAgentId)
  const title = activeAgentId === 'ppt' ? t('agents.ppt') : text.name
  const stages = agentStages(activeAgentId)
  const stageBrief = (index: number) =>
    activeAgentId === 'ppt' ? t(AGENT_STAGE_BRIEFS[index]) : text.description
  useEffect(() => {
    if (
      activeAgentId !== 'ppt' ||
      run ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }
    const timer = window.setTimeout(
      () => setActiveFeature((current) => (current + 1) % 4),
      3600
    )
    return () => window.clearTimeout(timer)
  }, [activeAgentId, run, activeFeature])
  const newTask = () => {
    uploadGeneration.current++
    setUploading(false)
    setSelectedId(null)
    setInput('')
    setMaterials([])
    setError('')
  }

  useEffect(() => {
    uploadGeneration.current++
    setUploading(false)
    setInput('')
    setMaterials([])
    setError('')
    return () => {
      // oxlint-disable-next-line react-hooks/exhaustive-deps -- This is an async generation counter, not a DOM node.
      uploadGeneration.current++
    }
  }, [activeAgentId, selectedId])
  useEffect(() => {
    const reuse = (event: Event) => {
      const asset = (event as CustomEvent<AssetRecord>).detail
      if (!asset || !['image', 'document', 'text'].includes(asset.kind)) return
      if (activeAgentId === 'baogaoyandu') {
        if (
          asset.kind === 'image' ||
          !/\.(pdf|xlsx|docx|pptx|csv|txt|md)$/i.test(asset.name) ||
          (asset.size ?? 0) > 50 * 1024 * 1024
        ) {
          return
        }
        setMaterials((items) => {
          if (
            items.length >= 10 ||
            items.some(
              (item) =>
                item.assetId === asset.id ||
                (item.name === asset.name && item.size === asset.size)
            )
          ) {
            return items
          }
          return [...items, attachmentFromAsset(asset)]
        })
        return
      }
      setMaterials((items) => {
        const limit = asset.kind === 'image' ? 9 : 5
        if (
          items.some((item) => item.assetId === asset.id) ||
          items.length >= 12 ||
          items.filter(
            (item) => (item.kind === 'image') === (asset.kind === 'image')
          ).length >= limit
        ) {
          return items
        }
        return [...items, attachmentFromAsset(asset)]
      })
    }
    window.addEventListener(REUSE_ASSET_EVENT, reuse)
    return () => window.removeEventListener(REUSE_ASSET_EVENT, reuse)
  }, [activeAgentId])
  const advance = (task: AgentRun) => {
    const latest = useDemoStore
      .getState()
      .agentRuns.find((item) => item.id === task.id)
    if (!latest || latest.status !== 'pending') return
    if (latest.agentId === 'baogaoyandu' && latest.stage === 1) {
      const questions = latest.settings?.questions ?? latest.input
      const metrics = latest.settings?.metrics ?? ''
      const questionLines = questions.trim().split('\n').filter(Boolean)
      const metricLines = metrics.trim().split('\n').filter(Boolean)
      if (
        (!questions.trim() && !metrics.trim()) ||
        questionLines.length > 8 ||
        metricLines.length > 40
      ) {
        setError(t('agents.questions'))
        return
      }
      updateRun(task.id, {
        settings: {
          modelId: model,
          outputLanguage,
          layout,
          ...latest.settings,
          questions,
          metrics,
        },
      })
    }
    if (useDemoStore.getState().flags.failNextTask) {
      useDemoStore.getState().setFlag('failNextTask', false)
      updateRun(task.id, { status: 'error' })
      return
    }
    const count = agentStages(latest.agentId).length
    updateRun(task.id, {
      stage: Math.min(count, latest.stage + 1),
      status: latest.stage >= count - 1 ? 'complete' : 'pending',
    })
  }
  useEffect(() => {
    if (!run?.automatic || run.status !== 'pending') return
    const timer = window.setTimeout(() => advance(run), 650)
    return () => window.clearTimeout(timer)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- advance uses the latest persisted task at execution time
  }, [run?.id, run?.stage, run?.automatic, run?.status])
  const start = () => {
    const report = activeAgentId === 'baogaoyandu'
    if (uploading || (report ? materials.length === 0 : !input.trim())) {
      setError(
        t(
          report
            ? 'agent.baoGaoYanDu.qiShi.qingShangChuan'
            : 'agents.placeholder'
        )
      )
      return
    }
    const id = newId('agent-run')
    const referenceText = materials.length
      ? `\n\n${t('agents.references')}: ${materials.map((item) => item.name).join(', ')}`
      : ''
    addRun({
      id,
      agentId: activeAgentId,
      input: input.trim() + referenceText,
      stage: 0,
      status: 'pending',
      automatic,
      createdAt: Date.now(),
      pages: report ? 0 : Math.round(pages),
      settings: {
        modelId: model,
        resolution: activeAgentId === 'ppt' && downgrade ? '2K' : resolution,
        outputLanguage,
        layout: activeAgentId === 'ppt' ? layout : '',
        template:
          template || (report ? '财报分析' : TEMPLATE_KEYS[activeAgentId]?.[0]),
        subject,
        focus,
        extent,
        ocr,
        web,
      },
      materialIds: materials.flatMap((item) =>
        item.assetId ? [item.assetId] : []
      ),
    })
    setSelectedId(id)
    setError('')
  }
  const formatSettingsSummary = (settings?: Record<string, unknown>) =>
    Object.entries(settings ?? {})
      .filter(
        ([, value]) =>
          value !== '' &&
          value !== null &&
          value !== undefined &&
          typeof value !== 'boolean' &&
          typeof value !== 'object'
      )
      .map(([key, value]) => {
        if (key === 'modelId' && typeof value === 'string') {
          return MODELS.find((item) => item.id === value)?.name ?? value
        }
        if (key === 'layout' && typeof value === 'string') {
          if (value === 'compact') return t('agents.compact')
          if (value === 'balanced') return t('agents.balanced')
          if (value === 'relaxed') return t('agents.relaxed')
        }
        if (
          value === 'agents.concise' ||
          value === 'agents.standard' ||
          value === 'agents.detailed'
        ) {
          return t(value)
        }
        if (typeof value === 'string' && value.startsWith('agents.')) {
          return t(value as MessageKey)
        }
        return String(value)
      })
      .join(' · ')
  const script = run
    ? `${title}\n\n${run.input}\n\n${formatSettingsSummary(run.settings)}\n\n${stages.map((key, index) => `${index + 1}. ${t(key)}\n${run.input}\n${stageBrief(index)}`).join('\n\n')}\n\n${t('agents.local')}`
    : ''
  // Fixed local quote fixture only; it never calls Source pricing or bills a request.
  const demoBalance = 15
  const unitPrice = resolution === '4K' ? 2.4 : 1.2
  const estimate = pages * unitPrice
  const downgrade =
    resolution === '4K' && estimate > demoBalance && pages * 1.2 <= demoBalance
  const insufficient = estimate > demoBalance && !downgrade
  const money = (value: number) =>
    formatNumber(Number(value.toFixed(2)), toIntlLocale(language) ?? 'en')
  const uploadReportFiles = async (files: File[]) => {
    if (uploading || !files.length) return
    const seen = new Set(materials.map((item) => `${item.name}\0${item.size}`))
    const accepted: File[] = []
    let error = ''
    for (const file of files) {
      const identity = `${file.name}\0${file.size}`
      if (seen.has(identity)) continue
      if (!/\.(pdf|xlsx|docx|pptx|csv|txt|md)$/i.test(file.name)) {
        error = t('agent.baoGaoYanDu.shangChuan.buZhiChi', { name: file.name })
        continue
      }
      if (file.size > 50 * 1024 * 1024) {
        error = t('agent.baoGaoYanDu.shangChuan.taiDa', {
          name: file.name,
          mb: 50,
        })
        continue
      }
      if (materials.length + accepted.length >= 10) {
        error = t('agent.baoGaoYanDu.shangChuan.chaoShu', { n: 10 })
        break
      }
      seen.add(identity)
      accepted.push(file)
    }
    setError(error)
    if (!accepted.length) return
    setUploading(true)
    const generation = ++uploadGeneration.current
    try {
      const added = await Promise.all(
        accepted.map((file) => makeAttachment(file))
      )
      if (
        generation !== uploadGeneration.current ||
        activeAgentId !== useDemoStore.getState().activeAgentId ||
        selectedId !== useDemoStore.getState().activeAgentRunId
      ) {
        return
      }
      setMaterials((current) => [...current, ...added].slice(0, 10))
    } catch (cause) {
      if (cause instanceof Error && cause.name === 'AbortError') return
      if (generation === uploadGeneration.current) {
        setError(t('agent.baoGaoYanDu.shangChuan.shiBai'))
      }
    } finally {
      if (generation === uploadGeneration.current) setUploading(false)
    }
  }

  return (
    <section
      className={`agents-workspace ${activeAgentId === 'baogaoyandu' ? `source-report-page bgyd ${reportCollapsed ? 'ce-shou' : ''} ${reportMobileOpen ? 'ce-kai' : ''}` : 'ppt-agent-page'}`}
      data-v-9199925e=''
      data-v-fa8234c7=''
    >
      <div
        className='agent-task-tools renwu-panel'
        hidden={activeAgentId === 'baogaoyandu'}
        {...taskScope}
      >
        <button
          type='button'
          className='new-task-btn'
          {...taskScope}
          onClick={newTask}
        >
          <Plus size={14} />
          {t('agents.new')}
        </button>
        <div
          className={`history-trigger ${historyOpen ? 'expanded' : ''}`}
          {...taskScope}
        >
          <button
            type='button'
            className='trigger-bar'
            {...taskScope}
            aria-expanded={historyOpen}
            onClick={() => setHistoryOpen(!historyOpen)}
          >
            <History size={14} />
            {t('agents.history')}
            <ChevronDown
              size={14}
              className='trigger-arrow'
              {...taskScope}
              aria-hidden='true'
            />
          </button>
          {historyOpen ? (
            <div className='source-run-history dropdown-panel' {...taskScope}>
              {currentRuns.length ? (
                currentRuns.map((item) => (
                  <div key={item.id}>
                    <button
                      type='button'
                      onClick={() => {
                        setSelectedId(item.id)
                        setHistoryOpen(false)
                      }}
                    >
                      {item.input.slice(0, 70)} ·{' '}
                      {t(
                        item.status === 'complete'
                          ? 'agents.complete'
                          : 'agents.ready'
                      )}
                    </button>
                    <button
                      type='button'
                      aria-label={t('common.delete')}
                      onClick={() => {
                        deleteRun(item.id)
                        if (selectedId === item.id) setSelectedId(null)
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              ) : (
                <p>{t('agents.empty')}</p>
              )}
            </div>
          ) : null}
        </div>
      </div>
      {activeAgentId === 'baogaoyandu' ? (
        <>
          <SourceReportHistory
            runs={currentRuns}
            selectedId={selectedId}
            onCreate={() => {
              newTask()
              setReportMobileOpen(false)
            }}
            onSelect={(id) => {
              setSelectedId(id)
              setReportMobileOpen(false)
            }}
            closed={reportMobile ? !reportMobileOpen : reportCollapsed}
            onClose={() => {
              if (reportMobile) setReportMobileOpen(false)
              else setReportCollapsed(true)
            }}
          />
          {reportMobileOpen ? (
            <button
              type='button'
              className='bgyd-zhe'
              data-v-fa8234c7=''
              aria-label={t('common.close')}
              onClick={() => setReportMobileOpen(false)}
            />
          ) : null}
          {reportCollapsed ? (
            <button
              type='button'
              className='bgyd-zhan'
              data-v-fa8234c7=''
              aria-label={t('agent.baoGaoYanDu.ceLan.daKai')}
              onClick={() => setReportCollapsed(false)}
            >
              <PanelLeftOpen size={16} strokeWidth={1.5} absoluteStrokeWidth />
            </button>
          ) : null}
        </>
      ) : null}
      <div
        className={`agent-scroll-content ${activeAgentId === 'baogaoyandu' ? 'bgyd-zhu' : ''}`}
        data-v-fa8234c7=''
      >
        {activeAgentId === 'baogaoyandu' ? (
          <div className='bgyd-fu' data-v-fa8234c7=''>
            <button
              type='button'
              className='secondary-button'
              onClick={() => setHelpOpen(true)}
            >
              {t('agent.baoGaoYanDu.wanFa.anNiu')}
            </button>
          </div>
        ) : null}
        {activeAgentId === 'baogaoyandu' && !run ? (
          <SourceReportStart
            goal={input}
            onGoal={setInput}
            template={template}
            onTemplate={setTemplate}
            materials={materials}
            onRemove={(id) =>
              setMaterials((current) =>
                current.filter((item) => item.id !== id)
              )
            }
            onFiles={uploadReportFiles}
            onConfigure={() => setSettingsOpen(true)}
            onStart={start}
            busy={uploading}
            error={error}
          />
        ) : null}
        {!run && activeAgentId !== 'baogaoyandu' ? (
          <div className='ppt-qishiye' {...qi}>
            <div className='content-wrapper' {...qi}>
              <section className='hero-section' {...qi}>
                <div className='hero-top' {...qi}>
                  <div className='logo-container' {...qi}>
                    <div className='logo-orbit' {...qi}>
                      <div className='orbit-dot dot-1' {...qi} />
                      <div className='orbit-dot dot-2' {...qi} />
                      <div className='orbit-dot dot-3' {...qi} />
                    </div>
                    <div className='logo-glow' {...qi} />
                    <div className='logo-core' {...qi}>
                      <img {...qi} src={agent.icon} alt='' />
                    </div>
                  </div>
                  <div className='title-area' {...qi}>
                    {activeAgentId === 'ppt' ? (
                      <div className='title-badge' {...qi}>
                        <span className='badge-dot' {...qi} />
                        <span>{t('ppt.badge')}</span>
                      </div>
                    ) : null}
                    <h1 className='hero-title' {...qi}>
                      {title}
                    </h1>
                  </div>
                </div>
                <div className='hero-tagline' {...qi}>
                  {(
                    [
                      'agents.tag1',
                      'agents.tag2',
                      'agents.tag3',
                      'agents.tag4',
                    ] as const
                  ).map((key, index) => (
                    <span key={key} className='tag-item' {...qi}>
                      {activeAgentId === 'ppt' ? (
                        <span className='tag-icon' {...qi} aria-hidden='true'>
                          <SourcePptIcon variant='tag' index={index} />
                        </span>
                      ) : null}
                      {t(key)}
                    </span>
                  ))}
                </div>
                {activeAgentId === 'ppt' ? (
                  <div
                    className={`qishi-feiyong ${downgrade ? 'is-jiang' : ''} ${insufficient ? 'is-buzu' : ''}`}
                    {...estimateScope}
                    aria-label={t('ppt.estimateLabel')}
                    title={t('ppt.fixture')}
                  >
                    <Zap
                      size={15}
                      strokeWidth={2.2}
                      className='qf-icon'
                      {...estimateScope}
                      aria-hidden='true'
                    />
                    <div className='qf-body' {...estimateScope}>
                      <div className='qf-main' {...estimateScope}>
                        <span className='qf-label' {...estimateScope}>
                          {t('ppt.estimateLabel')}
                        </span>
                        <span className='qf-total' {...estimateScope}>
                          {t('ppt.estimateTotal', {
                            total: money(estimate),
                            count: formatNumber(
                              pages,
                              toIntlLocale(language) ?? 'en'
                            ),
                            size: resolution,
                          })}
                        </span>
                        <span className='qf-sub' {...estimateScope}>
                          {t('ppt.estimateRange', {
                            min: money(unitPrice),
                            max: money(unitPrice + 0.3),
                          })}
                        </span>
                      </div>
                      {downgrade || insufficient ? (
                        <p className='qf-hint' {...estimateScope}>
                          {t(
                            downgrade
                              ? 'ppt.estimateDowngrade'
                              : 'ppt.estimateLow',
                            { balance: money(demoBalance), size: resolution }
                          )}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type='button'
                      className='qf-setting'
                      {...estimateScope}
                      onClick={() => setSettingsOpen(true)}
                    >
                      <Settings
                        size={14}
                        strokeWidth={2.2}
                        aria-hidden='true'
                      />
                      <span>{t('ppt.estimateSettings')}</span>
                    </button>
                  </div>
                ) : null}
              </section>
              <section className='capabilities-section' {...qi}>
                <div className='capabilities-inner' {...qi}>
                  <div className='ability-grid' {...qi}>
                    {stages.map((key, index) => (
                      <button
                        type='button'
                        key={key}
                        className={`ability-card color-${index} ${index === activeFeature ? 'active-card' : ''}`}
                        aria-pressed={index === activeFeature}
                        onMouseEnter={() => setActiveFeature(index)}
                        onFocus={() => setActiveFeature(index)}
                        onClick={() => setActiveFeature(index)}
                        {...qi}
                      >
                        <div
                          className={`ability-border border-${index}`}
                          {...qi}
                        />
                        <div className='ability-icon-wrap' {...qi}>
                          <div
                            className={`ability-icon-bg bg-${index}`}
                            {...qi}
                          />
                          <div className={`ability-icon icon-${index}`} {...qi}>
                            {activeAgentId === 'ppt' ? (
                              <span aria-hidden='true'>
                                <SourcePptIcon variant='stage' index={index} />
                              </span>
                            ) : (
                              <FileText size={22} />
                            )}
                          </div>
                        </div>
                        <div className='ability-text' {...qi}>
                          <div className='ability-title' {...qi}>
                            {t(key)}
                          </div>
                          <div className='ability-brief' {...qi}>
                            {stageBrief(index)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                  <div className='showcase-area' {...qi}>
                    <div className='showcase-card showing' {...qi}>
                      <div
                        className={`card-glow glow-${activeFeature}`}
                        {...qi}
                      />
                      <div
                        className={`card-border-line border-${activeFeature}`}
                        {...qi}
                      />
                      <div className='card-top-bar' {...qi}>
                        <span
                          className={`card-step-badge badge-${activeFeature}`}
                          {...qi}
                        >
                          {String(activeFeature + 1).padStart(2, '0')}
                        </span>
                        <span className='card-mode-tag' {...qi}>
                          <span className='mode-dot' {...qi} />{' '}
                          {t('ppt.aiDriven')}
                        </span>
                      </div>
                      <div className='showcase-inner' {...qi}>
                        <div
                          className={`feature-icon-area area-${activeFeature}`}
                          {...qi}
                        >
                          <div
                            className={`icon-bg bg-${activeFeature}`}
                            {...qi}
                          />
                          <div
                            className={`feature-icon icon-${activeFeature}`}
                            {...qi}
                            aria-hidden='true'
                          >
                            <SourcePptIcon
                              variant='stage'
                              index={activeFeature}
                            />
                          </div>
                        </div>
                        <div className='feature-info' {...qi}>
                          <h3 {...qi}>
                            {t(stages[activeFeature] ?? stages[0])}
                          </h3>
                          <p className='feature-desc' {...qi}>
                            <span className='typing-desc' {...qi}>
                              {activeAgentId === 'ppt'
                                ? t(
                                    PPT_FEATURE_DESCRIPTIONS[activeFeature] ??
                                      PPT_FEATURE_DESCRIPTIONS[0]
                                  )
                                : text.description}
                            </span>
                          </p>
                          {activeAgentId === 'ppt' ? (
                            <div className='feature-tags' {...qi}>
                              {PPT_FEATURE_TAGS[activeFeature]?.map((key) => (
                                <span
                                  className={`f-tag tag-${activeFeature}`}
                                  key={key}
                                  {...qi}
                                >
                                  {t(key)}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </div>
                      <div className='progress-dots' {...qi}>
                        {stages.map((key, index) => (
                          <div
                            key={key}
                            className={`p-dot dot-color-${index} ${index === activeFeature ? 'active' : ''} ${index < activeFeature ? 'passed' : ''}`}
                            {...qi}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        ) : null}
        {run && activeAgentId === 'baogaoyandu' ? (
          <SourceReportRuntime
            key={run.id}
            run={run}
            onAdvance={() => {
              const latest = freshReportRun()
              if (latest?.status === 'pending') advance(latest)
            }}
            onRetry={() => {
              const latest = freshReportRun()
              if (latest?.status === 'error') {
                updateRun(latest.id, { status: 'pending' })
              }
            }}
            onPlanningChange={updatePlanning}
            onSettingsChange={updateReportSettings}
            onConfigure={() => {
              if (freshReportRun()) setSettingsOpen(true)
            }}
            onOpenMenu={
              reportMobile ? () => setReportMobileOpen(true) : undefined
            }
            onRollback={(stage) => {
              const latest = freshReportRun()
              if (latest && stage === 1) {
                updateRun(latest.id, { stage, status: 'pending' })
              }
            }}
            scene={
              <SourceReportScene
                state={{
                  jieDuan:
                    run.status === 'complete'
                      ? '完成'
                      : (['解析', '规划', '抽取', '核验', '撰写'] as const)[
                          Math.min(4, Math.max(0, run.stage))
                        ],
                  zhuangTai: run.status === 'error' ? '失败' : '待确认',
                  wenDang: [],
                  kuai: [],
                  zhengJu: 0,
                  chongTu: 0,
                  zhuanXie: run.status === 'complete' ? 1 : 0,
                  tick: 0,
                }}
              />
            }
          />
        ) : null}
        {run && activeAgentId !== 'baogaoyandu' ? (
          <main className='ppt-content-area task-area source-agent-run'>
            {activeAgentId === 'baogaoyandu' && reportMobile ? (
              <button
                type='button'
                className='icon-button'
                aria-label={t('agent.baoGaoYanDu.ceLan.daKai')}
                onClick={() => setReportMobileOpen(true)}
              >
                <PanelLeftOpen size={16} />
              </button>
            ) : null}
            <div className='user-input-area'>
              <div className='user-bubble'>{run.input}</div>
            </div>
            {stages
              .slice(0, Math.min(run.stage + 1, stages.length))
              .map((key, index) => (
                <section
                  key={key}
                  className='node-data-shell'
                  data-v-08cefd47=''
                >
                  <header className='node-head' data-v-08cefd47=''>
                    <strong>
                      {index + 1}. {t(key)}
                    </strong>
                    <span>
                      {t(
                        index < run.stage ? 'agents.complete' : 'agents.ready'
                      )}
                    </span>
                  </header>
                  <div className='tab-panel' data-v-08cefd47=''>
                    <p>{stageBrief(index)}</p>
                    <p>{run.input}</p>
                    <small>{formatSettingsSummary(run.settings)}</small>
                    {index > 0 ? (
                      <ol>
                        {Array.from({ length: run.pages }, (_, page) => (
                          <li key={page}>
                            {page + 1}. {run.input.split('\n')[0]} —{' '}
                            {stageBrief(index)}
                          </li>
                        ))}
                      </ol>
                    ) : null}
                  </div>
                  {activeAgentId === 'baogaoyandu' &&
                  index === 1 &&
                  run.stage === 1 ? (
                    <div className='agent-settings-fields'>
                      <label>
                        {t('agents.questions')}
                        <textarea
                          aria-label={t('agents.questions')}
                          value={questions}
                          onChange={(event) =>
                            updatePlanning({ questions: event.target.value })
                          }
                        />
                      </label>
                      <label>
                        {t('agents.metrics')}
                        <textarea
                          aria-label={t('agents.metrics')}
                          value={metrics}
                          onChange={(event) =>
                            updatePlanning({ metrics: event.target.value })
                          }
                        />
                      </label>
                    </div>
                  ) : null}
                  {index === run.stage && run.status === 'pending' ? (
                    <button
                      type='button'
                      className='primary-button'
                      onClick={() => advance(run)}
                    >
                      {t('agents.continue')}
                    </button>
                  ) : null}
                </section>
              ))}
            {run.status === 'error' ? (
              <div role='alert'>
                {t('agents.error')}
                <button
                  type='button'
                  onClick={() => updateRun(run.id, { status: 'pending' })}
                >
                  {t('agents.retry')}
                </button>
              </div>
            ) : null}
            {run.status === 'complete' ? (
              <section className='source-run-results'>
                <h2>{t('agents.complete')}</h2>
                <p>{t('agents.local')}</p>
                {activeAgentId === 'ppt' ? (
                  <a
                    className='primary-button'
                    download='sample.pptx'
                    href={FIXTURES.find((item) => item.id === 'doc-pptx')?.url}
                  >
                    {t('agents.download')}
                  </a>
                ) : null}
                <a
                  className='secondary-button'
                  download={`${activeAgentId}-script.txt`}
                  href={`data:text/plain;charset=utf-8,${encodeURIComponent(script)}`}
                >
                  {t('agents.script')}
                </a>
              </section>
            ) : null}
          </main>
        ) : null}
      </div>
      <div
        className='agent-composer-dock'
        hidden={activeAgentId === 'baogaoyandu'}
      >
        <div className='agent-composer'>
          <div className='agent-composer-top'>
            <button
              type='button'
              className='agent-reference-card'
              onClick={() => fileRef.current?.click()}
              aria-label={t('agents.references')}
            >
              <Plus size={18} />
              <span>{t('agents.references')}</span>
            </button>
            <textarea
              aria-label={t('agents.input')}
              placeholder={
                activeAgentId === 'ppt'
                  ? t('agents.placeholder')
                  : text.description
              }
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing
                ) {
                  event.preventDefault()
                  start()
                }
              }}
            />
            <button
              type='button'
              aria-label={t('asset.title')}
              className='icon-button'
              onClick={onOpenAssets}
            >
              <Layers size={16} />
            </button>
          </div>
          {materials.length ? (
            <div className='agent-reference-files'>
              {materials.map((item) => (
                <button
                  key={item.id}
                  type='button'
                  onClick={() =>
                    setMaterials(
                      materials.filter((value) => value.id !== item.id)
                    )
                  }
                >
                  {item.name}
                  <X size={11} />
                </button>
              ))}
            </div>
          ) : null}
          <div className='agent-composer-bottom'>
            <button
              type='button'
              aria-label={t('agents.help')}
              onClick={() => setHelpOpen(true)}
            >
              <CircleHelp size={14} />
            </button>
            <button
              type='button'
              aria-label={t(
                activeAgentId === 'ppt' ? 'ppt.configTitle' : 'agents.settings'
              )}
              onClick={() => setSettingsOpen(true)}
            >
              <Settings size={14} />
            </button>
            <button
              type='button'
              aria-pressed={!automatic}
              onClick={() => setAutomatic(false)}
            >
              {t('agents.manual')}
            </button>
            <button
              type='button'
              aria-pressed={automatic}
              onClick={() => setAutomatic(true)}
            >
              {t('agents.automatic')}
            </button>
            <span className='agent-composer-spacer' />
            <button
              type='button'
              className='send-button'
              disabled={uploading || !input.trim()}
              aria-label={t('agents.run')}
              onClick={start}
            >
              <ArrowUp size={17} />
            </button>
          </div>
          {error ? (
            <div role='alert' className='composer-error'>
              {error}
            </div>
          ) : null}
        </div>
        <p className='workspace-local-note'>{t('agents.local')}</p>
      </div>
      <input
        ref={fileRef}
        type='file'
        hidden
        multiple
        accept='image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.md,.txt,.csv,.json'
        onChange={async (event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ''
          if (
            materials.length + files.length > 12 ||
            materials.filter((item) => item.kind === 'image').length +
              files.filter((file) => file.type.startsWith('image/')).length >
              9 ||
            materials.filter((item) => item.kind !== 'image').length +
              files.filter((file) => !file.type.startsWith('image/')).length >
              5 ||
            files.some(
              (file) =>
                file.size > 30 * 1024 * 1024 ||
                (!file.type.startsWith('image/') &&
                  !/\.(pdf|docx?|xlsx?|pptx?|md|txt|csv|json)$/i.test(
                    file.name
                  ))
            )
          ) {
            setError(t('agents.references'))
            return
          }
          setUploading(true)
          const generation = ++uploadGeneration.current
          try {
            const added = await Promise.all(
              files.map((file) => makeAttachment(file))
            )
            if (
              generation !== uploadGeneration.current ||
              activeAgentId !== useDemoStore.getState().activeAgentId ||
              selectedId !== useDemoStore.getState().activeAgentRunId
            ) {
              return
            }
            setMaterials((current) => [...current, ...added].slice(0, 12))
            setError('')
          } catch (cause) {
            if (cause instanceof Error && cause.name === 'AbortError') return
            if (generation === uploadGeneration.current) {
              setError(t('common.storageFailed'))
            }
          } finally {
            if (generation === uploadGeneration.current) setUploading(false)
          }
        }}
      />
      <Dialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        title={t(
          activeAgentId === 'ppt' ? 'ppt.configTitle' : 'agents.settings'
        )}
      >
        <div className='agent-settings-fields'>
          {TEMPLATE_KEYS[activeAgentId] ? (
            <>
              <label>
                {t('agents.template')}
                <select
                  value={template || TEMPLATE_KEYS[activeAgentId][0]}
                  onChange={(event) => setTemplate(event.target.value)}
                >
                  {TEMPLATE_KEYS[activeAgentId].map((key) => (
                    <option key={key} value={key}>
                      {t(key)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('agents.subject')}
                <input
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                />
              </label>
              <label>
                {t('agents.focus')}
                <input
                  value={focus}
                  onChange={(event) => setFocus(event.target.value)}
                />
              </label>
              <label>
                {t('agents.extent')}
                <select
                  value={extent}
                  onChange={(event) => setExtent(event.target.value)}
                >
                  {(
                    [
                      'agents.concise',
                      'agents.standard',
                      'agents.detailed',
                    ] as const
                  ).map((key) => (
                    <option key={key} value={key}>
                      {t(key)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type='checkbox'
                  checked={activeAgentId === 'baogaoyandu' ? ocr : web}
                  onChange={(event) =>
                    activeAgentId === 'baogaoyandu'
                      ? setOcr(event.target.checked)
                      : setWeb(event.target.checked)
                  }
                />
                {t(
                  activeAgentId === 'baogaoyandu' ? 'agents.ocr' : 'agents.web'
                )}
              </label>
            </>
          ) : null}
          {activeAgentId === 'ppt' ? (
            <label>
              {t('agents.pages')}
              <input
                type='number'
                min={1}
                max={50}
                value={pages}
                onChange={(event) =>
                  setPages(
                    Math.max(
                      1,
                      Math.min(50, Math.round(Number(event.target.value)) || 1)
                    )
                  )
                }
              />
            </label>
          ) : null}
          <label>
            {t('nav.models')}
            <select
              value={model}
              onChange={(event) => setModel(event.target.value)}
            >
              {MODELS.filter((item) => item.category === 'chat').map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('agents.language')}
            <input
              value={outputLanguage}
              maxLength={30}
              onChange={(event) => setOutputLanguage(event.target.value)}
            />
          </label>
          {activeAgentId === 'ppt' ? (
            <>
              <label>
                {t('agents.layout')}
                <select
                  value={layout}
                  onChange={(event) => setLayout(event.target.value)}
                >
                  <option value='compact'>{t('agents.compact')}</option>
                  <option value='balanced'>{t('agents.balanced')}</option>
                  <option value='relaxed'>{t('agents.relaxed')}</option>
                </select>
              </label>
              <label>
                {t('params.resolution')}
                <select
                  value={resolution}
                  onChange={(event) => setResolution(event.target.value)}
                >
                  <option value='2K'>2K</option>
                  <option value='4K'>4K</option>
                </select>
              </label>
            </>
          ) : null}
        </div>
      </Dialog>
      <Dialog
        open={helpOpen}
        onOpenChange={setHelpOpen}
        title={t(
          activeAgentId === 'baogaoyandu'
            ? 'agent.baoGaoYanDu.wanFa.biaoTi'
            : 'agents.help'
        )}
      >
        {activeAgentId === 'baogaoyandu' ? (
          <div className='wf' data-v-fa8234c7=''>
            <h3 data-v-fa8234c7=''>{t('agent.baoGaoYanDu.wanFa.biaoTi')}</h3>
            <p data-v-fa8234c7=''>{t('agent.baoGaoYanDu.wanFa.yin')}</p>
            <ol data-v-fa8234c7=''>
              {(
                ['jieXi', 'guiHua', 'chouQu', 'heYan', 'zhuanXie'] as const
              ).map((key) => (
                <li key={key} data-v-fa8234c7=''>
                  <b data-v-fa8234c7=''>
                    {t(`agent.baoGaoYanDu.jieDian.${key}.biaoTi`)}
                  </b>
                  <span data-v-fa8234c7=''>
                    {t(`agent.baoGaoYanDu.wanFa.buZhou.${key}`)}
                  </span>
                </li>
              ))}
            </ol>
            <h4 data-v-fa8234c7=''>
              {t('agent.baoGaoYanDu.wanFa.jiQiaoBiaoTi')}
            </h4>
            <ul data-v-fa8234c7=''>
              {([1, 2, 3, 4, 5] as const).map((index) => (
                <li key={index} data-v-fa8234c7=''>
                  {t(`agent.baoGaoYanDu.wanFa.jiQiao${index}`)}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {activeAgentId === 'ppt' ? (
          <>
            <h3>{t('ppt.guideTitle')}</h3>
            <p>{t('ppt.guideDescription')}</p>
          </>
        ) : null}
        <p>{t('agents.local')}</p>
      </Dialog>
    </section>
  )
}

export function InspirationWorkspace() {
  const { t, language } = useT()
  const favorites = useDemoStore((state) => state.favoriteInspirationIds)
  const history = useDemoStore((state) => state.inspirationHistory)
  const metrics = useDemoStore((state) => state.inspirationMetrics)
  const noteView = useDemoStore((state) => state.noteInspirationView)
  const rawCategory = useDemoStore((state) => state.galleryCategory)
  const category = Array.isArray(rawCategory)
    ? rawCategory
    : [rawCategory].filter(Boolean)
  const tasks = useDemoStore((state) => state.tasks)
  const favorite = useDemoStore((state) => state.toggleInspirationFavorite)
  const view = useDemoStore((state) => state.galleryView)
  const setView = useDemoStore((state) => state.setGalleryView)
  const [type, setType] = useState('all')
  const [fee, setFee] = useState('all')
  const search = useDemoStore((state) => state.gallerySearch)
  const setSearch = useDemoStore((state) => state.setGallerySearch)
  const [portfolioSort, setPortfolioSort] = useState<
    'publish' | keyof typeof SORT_METRICS
  >('publish')
  const [most, setMost] = useState(false)
  const [offset, setOffset] = useState(0)
  const [cooldown, setCooldown] = useState(false)
  const [detail, setDetail] = useState<InspirationSample | null>(null)
  const [imageError, setImageError] = useState<string[]>([])
  const [imageLoaded, setImageLoaded] = useState<string[]>([])
  const [imageRatios, setImageRatios] = useState<Record<string, number>>({})
  const masonryRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  useLayoutEffect(() => {
    const element = masonryRef.current
    if (!element) return
    const update = () => setContainerWidth(element.clientWidth)
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const mine: InspirationSample[] = tasks
    .filter(
      (item) =>
        (item.category === 'image' || item.category === 'video') &&
        item.status === 'succeeded' &&
        item.artifact?.url
    )
    .map((item) => ({
      id: item.id,
      title: item.prompt,
      prompt: item.prompt,
      tags: [],
      category: 13,
      type: item.category === 'video' ? 'video' : 'image',
      cover:
        item.category === 'video'
          ? '/llm-demo/fixtures/result-landscape.png'
          : (item.artifact?.url ?? ''),
      modelId: item.modelId,
      mediaUrl: item.artifact?.url,
      params: item.params,
      paid: false,
    }))
  const available =
    view === 'square' ? INSPIRATIONS : [...INSPIRATIONS, ...mine]
  let items = (view === 'mine' ? mine : available).filter(
    (item) =>
      (view !== 'favorites' || favorites.includes(item.id)) &&
      (view !== 'history' || history.includes(item.id)) &&
      (view !== 'square' || type === 'all' || item.type === type) &&
      (!category.length ||
        category.some((value) => item.category === Number(value))) &&
      (view !== 'square' || fee === 'all' || item.paid === (fee === 'paid')) &&
      `${item.title} ${item.prompt} ${item.tags.join(' ')}`
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  )
  const sortValue = (item: InspirationSample) =>
    portfolioSort === 'publish'
      ? (tasks.find((task) => task.id === item.id)?.createdAt ?? 0)
      : (metrics[item.id]?.[SORT_METRICS[portfolioSort]] ?? 0)
  if (view === 'mine') {
    items = [...items].sort((a, b) => sortValue(b) - sortValue(a))
  }
  if (view === 'history') {
    items = [...items].sort(
      (a, b) => history.indexOf(a.id) - history.indexOf(b.id)
    )
  }
  if (view === 'square' && most) {
    items = [...items].sort(
      (a, b) => (metrics[b.id]?.uses ?? 0) - (metrics[a.id]?.uses ?? 0)
    )
  }
  if (view === 'square' && offset && items.length) {
    items = [
      ...items.slice(offset % items.length),
      ...items.slice(0, offset % items.length),
    ]
  }
  useEffect(() => {
    if (!cooldown) return
    const timer = window.setTimeout(() => setCooldown(false), 1500)
    return () => window.clearTimeout(timer)
  }, [cooldown])
  const masonry = layoutSourceMasonry(
    items.map((item) => item.imageRatio ?? imageRatios[item.id] ?? 1.2),
    containerWidth
  )
  const useWork = () => {
    if (!detail) return
    const state = useDemoStore.getState()
    state.noteInspirationUse(detail.id)
    state.setActiveModel(detail.modelId)
    useDemoStore.setState({
      inspirationDraft: {
        modelId: detail.modelId,
        prompt: detail.prompt,
        params: detail.params,
      },
    })
    state.setWorkspaceView('models')
    setDetail(null)
  }
  return (
    <section className='inspiration-workspace linggan-guangchang' {...gallery}>
      <div className='filter-bar' {...gallery}>
        {view === 'mine' ? (
          <select
            aria-label={t('gallery.sort')}
            value={portfolioSort}
            onChange={(event) =>
              setPortfolioSort(event.target.value as typeof portfolioSort)
            }
          >
            {(['publish', 'most', 'views', 'revenue'] as const).map((key) => (
              <option key={key} value={key}>
                {t(`gallery.${key}`)}
              </option>
            ))}
          </select>
        ) : null}
        <div className='view-tabs' {...gallery}>
          {(['square', 'mine', 'favorites', 'history'] as const).map((key) => (
            <button
              key={key}
              type='button'
              {...gallery}
              className={`filter-tab ${view === key ? 'active' : ''}`}
              aria-pressed={view === key}
              onClick={() => setView(key)}
            >
              {key === 'square' ? <Compass size={16} /> : null}
              {key === 'mine' ? <LayoutGrid size={16} /> : null}
              {key === 'favorites' ? <Heart size={16} /> : null}
              {key === 'history' ? <History size={16} /> : null}
              {t(`gallery.${key}`)}
            </button>
          ))}
        </div>
        {view === 'square' ? (
          <div className='filter-tabs type-tabs' {...gallery}>
            {(['all', 'image', 'video', 'canvas'] as const).map((key) => (
              <button
                key={key}
                type='button'
                {...gallery}
                className={`filter-tab ${type === key ? 'active' : ''}`}
                aria-pressed={type === key}
                onClick={() => setType(key)}
              >
                {key === 'all' ? <Grid2X2 size={14} /> : null}
                {key === 'image' ? <Image size={14} /> : null}
                {key === 'video' ? <Film size={14} /> : null}
                {key === 'canvas' ? <Layers size={14} /> : null}
                {t(CATEGORY_TEXT[key])}
              </button>
            ))}
          </div>
        ) : null}
        {view === 'square' ? (
          <div className='filter-tabs' {...gallery}>
            {(['free', 'paid'] as const).map((key) => (
              <button
                key={key}
                type='button'
                {...gallery}
                className={`filter-tab ${fee === key ? 'active' : ''}`}
                aria-pressed={fee === key}
                onClick={() => setFee(fee === key ? 'all' : key)}
              >
                {key === 'free' ? (
                  <Gift size={14} />
                ) : (
                  <CircleDollarSign size={14} />
                )}
                {t(`gallery.${key}`)}
              </button>
            ))}
            <button
              type='button'
              {...gallery}
              className={`filter-tab ${most ? 'active' : ''}`}
              aria-pressed={most}
              onClick={() => setMost(!most)}
            >
              <Flame size={14} />
              {t('gallery.most')}
            </button>
          </div>
        ) : null}
        {view === 'square' ? (
          <button
            type='button'
            {...gallery}
            className={`huan-yi-pi-btn ${cooldown ? 'huan-yi-pi-disabled' : ''}`}
            disabled={cooldown}
            onClick={() => {
              setOffset(offset + 1)
              setCooldown(true)
            }}
          >
            <Shuffle size={14} />
            {t('gallery.shuffle')}
          </button>
        ) : null}
      </div>
      <div ref={masonryRef} className='masonry-container' {...gallery}>
        <div
          className='masonry-content'
          {...gallery}
          style={{ height: masonry.height }}
        >
          {items.map((item, index) => {
            const position = masonry.positions[index]
            const name = item.title || item.id
            const open = () => {
              noteView(item.id)
              setDetail(item)
            }
            const failed = imageError.includes(item.id)
            return (
              <article
                className='masonry-item'
                key={item.id}
                {...gallery}
                style={{
                  left: position.left,
                  top: position.top,
                  width: position.width,
                  height: position.height,
                }}
              >
                <div className='item-card' {...gallery}>
                  <div
                    className='item-cover'
                    {...gallery}
                    style={{ height: position.imageHeight }}
                  >
                    <button
                      type='button'
                      className='gallery-card-open'
                      aria-label={t('gallery.view', { name })}
                      onClick={open}
                    >
                      {!failed && !imageLoaded.includes(item.id) ? (
                        <div className='cover-skeleton' {...gallery}>
                          <div className='skeleton-shimmer' {...gallery} />
                        </div>
                      ) : null}
                      {failed ? (
                        <Image size={20} />
                      ) : (
                        <img
                          className={`cover-img ${imageLoaded.includes(item.id) ? 'loaded' : ''}`}
                          {...gallery}
                          src={item.cover}
                          alt={item.title}
                          loading='lazy'
                          onLoad={(event) => {
                            const { naturalHeight, naturalWidth } =
                              event.currentTarget
                            setImageLoaded((current) =>
                              current.includes(item.id)
                                ? current
                                : [...current, item.id]
                            )
                            if (
                              !item.imageRatio &&
                              naturalWidth &&
                              naturalHeight
                            ) {
                              setImageRatios((current) => ({
                                ...current,
                                [item.id]: naturalHeight / naturalWidth,
                              }))
                            }
                          }}
                          onError={() =>
                            setImageError((current) => [...current, item.id])
                          }
                        />
                      )}
                      <div className='hover-overlay' {...gallery}>
                        <div className='overlay-stats' {...gallery}>
                          <span className='stat' {...gallery}>
                            <Eye size={12} />
                            {formatNumber(
                              metrics[item.id]?.views ?? 0,
                              toIntlLocale(language) ?? 'en'
                            )}
                          </span>
                          <span className='stat' {...gallery}>
                            <Zap size={12} />
                            {formatNumber(
                              metrics[item.id]?.uses ?? 0,
                              toIntlLocale(language) ?? 'en'
                            )}
                          </span>
                        </div>
                      </div>
                    </button>
                    <button
                      type='button'
                      {...gallery}
                      className={`card-favorite-btn ${favorites.includes(item.id) ? 'active' : ''}`}
                      aria-pressed={favorites.includes(item.id)}
                      aria-label={t('gallery.favorite', { name })}
                      onClick={() => favorite(item.id)}
                    >
                      <Heart
                        size={14}
                        fill={
                          favorites.includes(item.id) ? 'currentColor' : 'none'
                        }
                      />
                    </button>
                    {item.type === 'canvas' ? (
                      <span className='canvas-badge' {...gallery}>
                        <Layers size={12} />
                      </span>
                    ) : null}
                  </div>
                  <button
                    type='button'
                    className='item-info gallery-card-info'
                    {...gallery}
                    onClick={open}
                    aria-label={t('gallery.detail', { name })}
                  >
                    {item.title ? (
                      <div className='item-title' {...gallery}>
                        {item.title}
                      </div>
                    ) : null}
                    <div className='item-tags' {...gallery}>
                      {item.tags.slice(0, 3).map((tag) => (
                        <span className='tag' {...gallery} key={tag}>
                          {tag}
                        </span>
                      ))}
                    </div>
                  </button>
                </div>
              </article>
            )
          })}
        </div>
        {!items.length ? (
          <div className='workspace-empty'>
            <p>{t('gallery.empty')}</p>
            <button
              type='button'
              className='secondary-button'
              onClick={() => {
                setView('square')
                setType('all')
                setFee('all')
                setSearch('')
                useDemoStore.getState().setGalleryCategory('')
              }}
            >
              {t('common.clear')}
            </button>
          </div>
        ) : null}
        {items.length ? (
          <div className='no-more-tip' {...gallery}>
            <div className='no-more-line' {...gallery} />
            <span>{t('gallery.noMore')}</span>
            <div className='no-more-line' {...gallery} />
          </div>
        ) : null}
        <p className='workspace-local-note'>{t('gallery.local')}</p>
      </div>
      <Dialog
        open={detail !== null}
        onOpenChange={(open) => {
          if (!open) setDetail(null)
        }}
        title={detail?.title ?? t('nav.inspiration')}
        contentClassName='source-gallery-detail inspiration-workspace'
        footer={
          <>
            <button
              type='button'
              className='secondary-button'
              aria-pressed={detail ? favorites.includes(detail.id) : false}
              onClick={() => detail && favorite(detail.id)}
            >
              <Heart size={14} />
              {t('gallery.favorites')}
            </button>
            <button type='button' className='primary-button' onClick={useWork}>
              {t('gallery.use')}
            </button>
          </>
        }
      >
        {detail ? (
          <div className='source-gallery-detail-grid'>
            <div>
              {detail.type === 'video' ? (
                <video controls src={detail.mediaUrl} poster={detail.cover} />
              ) : (
                <img src={detail.cover} alt={detail.title} />
              )}
            </div>
            <div>
              <p>{detail.tags.join(' · ')}</p>
              <h3>{t('gallery.prompt')}</h3>
              <p className='gallery-prompt'>{detail.prompt}</p>
              {detail.localPrompt ? (
                <p className='workspace-local-note'>
                  {t('gallery.localPrompt')}
                </p>
              ) : null}
              <p>{MODELS.find((model) => model.id === detail.modelId)?.name}</p>
              <p>{Object.values(detail.params).join(' · ')}</p>
              <p>
                {t('gallery.localMetrics', {
                  views: formatNumber(
                    metrics[detail.id]?.views ?? 0,
                    toIntlLocale(language) ?? 'en'
                  ),
                  uses: formatNumber(
                    metrics[detail.id]?.uses ?? 0,
                    toIntlLocale(language) ?? 'en'
                  ),
                  revenue: formatNumber(
                    metrics[detail.id]?.revenue ?? 0,
                    toIntlLocale(language) ?? 'en'
                  ),
                })}
              </p>
              <p className='workspace-local-note'>{t('gallery.local')}</p>
            </div>
          </div>
        ) : null}
      </Dialog>
    </section>
  )
}
