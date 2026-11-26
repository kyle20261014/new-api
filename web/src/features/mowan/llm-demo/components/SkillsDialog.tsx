import {
  ArrowUpDown,
  Check,
  Download,
  Flag,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { SKILLS } from '../data/skills'
import type { MessageKey } from '../i18n/messages'
import { readSkillFile } from '../lib/skill-import'
import { useDemoStore } from '../store'
import type { SettingsState, SkillDefinition, SkillDraft } from '../types'
import { useT } from './common'
import { Dialog } from './dialog'

import '../skills-portal-source.css'
import '../skills-portal-adapter.css'

const CATEGORIES = [
  '全部',
  '写作创作',
  '营销电商',
  '办公效率',
  '编程开发',
  '数据分析',
  '学习学术',
  '生活实用',
  '角色陪伴',
  '绘画视频创作',
]
const TOOLS = [
  '联网搜索',
  '网页阅读',
  '生成图片',
  '生成视频',
  '生成音频',
  '生成文档',
  '音视频处理',
  '思维导图',
  '图表',
  '网页生成',
]
const CATEGORY_LABEL_KEYS: Record<string, MessageKey> = {
  全部: 'skills.allCategories',
  写作创作: 'skills.categoryWriting',
  营销电商: 'skills.categoryMarketing',
  办公效率: 'skills.categoryOffice',
  编程开发: 'skills.categoryCoding',
  数据分析: 'skills.categoryData',
  学习学术: 'skills.categoryStudy',
  生活实用: 'skills.categoryLife',
  角色陪伴: 'skills.categoryRoleplay',
  绘画视频创作: 'skills.categoryMedia',
}
const TOOL_LABEL_KEYS: Record<string, MessageKey> = {
  联网搜索: 'settings.webSearch',
  网页阅读: 'settings.pageRead',
  生成图片: 'settings.imageGen',
  生成视频: 'settings.videoGen',
  生成音频: 'settings.audioGen',
  生成文档: 'settings.docGen',
  音视频处理: 'settings.mediaProcess',
  思维导图: 'settings.mindmap',
  图表: 'settings.chart',
  网页生成: 'settings.webGen',
}
const TOOL_FLAG_KEYS: Record<string, keyof SettingsState> = {
  联网搜索: 'webSearch',
  网页阅读: 'pageRead',
  生成图片: 'imageGen',
  生成视频: 'videoGen',
  生成音频: 'audioGen',
  生成文档: 'docGen',
  音视频处理: 'mediaProcess',
  思维导图: 'mindmap',
  图表: 'chart',
  网页生成: 'webGen',
}

type SourceTab = 'all' | 'official' | 'mine' | 'community'
type SortMode = 'hot' | 'uses' | 'name'
const SORT_ORDER: SortMode[] = ['hot', 'uses', 'name']
const SOURCE_LABEL: Record<SkillDefinition['source'], MessageKey> = {
  official: 'skills.official',
  mine: 'skills.mine',
  community: 'skills.community',
}

const EMPTY_DRAFT: SkillDraft = {
  name: '',
  trigger: '',
  content: '',
  category: '写作创作',
  tools: [],
  mode: 'ondemand',
}

export function SkillsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, language } = useT()
  const selectedSkillIds = useDemoStore((state) => state.selectedSkillIds)
  const residentSkillId = useDemoStore((state) => state.residentSkillId)
  const installedSkillIds = useDemoStore((state) => state.installedSkillIds)
  const customSkills = useDemoStore((state) => state.customSkills)
  const settings = useDemoStore((state) => state.settings)
  const toggleSkill = useDemoStore((state) => state.toggleSkill)
  const setResidentSkill = useDemoStore((state) => state.setResidentSkill)
  const installSkill = useDemoStore((state) => state.installSkill)
  const createSkill = useDemoStore((state) => state.createSkill)
  const updateSkill = useDemoStore((state) => state.updateSkill)
  const deleteCustomSkill = useDemoStore((state) => state.deleteCustomSkill)
  const [source, setSource] = useState<SourceTab>('all')
  const [category, setCategory] = useState('全部')
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState<SortMode>('hot')
  const [visibleCount, setVisibleCount] = useState(20)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [editing, setEditing] = useState<SkillDefinition | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [draft, setDraft] = useState<SkillDraft>({ ...EMPTY_DRAFT })
  const [error, setError] = useState('')
  const [importing, setImporting] = useState(false)
  const [readingAvatar, setReadingAvatar] = useState(false)
  const avatarInput = useRef<HTMLInputElement>(null)
  const importSeq = useRef(0)
  const avatarSeq = useRef(0)
  const editorSession = useRef(0)

  const closeEditor = () => {
    editorSession.current += 1
    importSeq.current += 1
    avatarSeq.current += 1
    setEditorOpen(false)
    setImporting(false)
    setReadingAvatar(false)
    setError('')
  }
  useEffect(() => {
    if (!open) {
      editorSession.current += 1
      importSeq.current += 1
      avatarSeq.current += 1
      setEditorOpen(false)
      setImporting(false)
      setReadingAvatar(false)
    }
    return () => {
      // These refs are operation tickets, not DOM nodes retained for cleanup.
      editorSession.current += 1
      importSeq.current += 1
      avatarSeq.current += 1
    }
  }, [open])

  const allSkills = [...SKILLS, ...customSkills]
  const normalizedQuery = query.trim().toLowerCase()
  const filtered = allSkills.filter((skill) => {
    if (source !== 'all' && skill.source !== source) return false
    if (category !== '全部' && skill.category !== category) return false
    if (!normalizedQuery) return true
    return (
      skill.name.toLowerCase().includes(normalizedQuery) ||
      skill.description.toLowerCase().includes(normalizedQuery)
    )
  })
  const sorted = [...filtered].sort((left, right) => {
    if (sortBy === 'uses') return (right.uses ?? 0) - (left.uses ?? 0)
    if (sortBy === 'name') {
      return left.name.localeCompare(right.name, 'zh-Hans-CN')
    }
    return 0
  })
  const shownSkills = sorted.slice(0, visibleCount)
  const detail = allSkills.find((skill) => skill.id === detailId)
  const residentSkillName =
    allSkills.find((skill) => skill.id === residentSkillId)?.name ?? ''
  const disabledDetailTools = detail
    ? detail.tools.filter((tool) => {
        const key = TOOL_FLAG_KEYS[tool]
        return key ? !settings[key] : false
      })
    : []
  const sortLabels: Record<SortMode, MessageKey> = {
    hot: 'skills.sortHot',
    uses: 'skills.sortUses',
    name: 'skills.sortName',
  }
  const cycleSort = () => {
    setSortBy(
      (current) =>
        SORT_ORDER[(SORT_ORDER.indexOf(current) + 1) % SORT_ORDER.length]
    )
  }

  const openCreate = () => {
    closeEditor()
    setEditing(null)
    setDraft({ ...EMPTY_DRAFT })
    setError('')
    setEditorOpen(true)
  }

  const openEdit = (skill: SkillDefinition) => {
    closeEditor()
    setEditing(skill)
    setDraft({
      name: skill.name,
      trigger: skill.trigger,
      content: skill.content,
      category: skill.category,
      tools: skill.tools,
      mode: skill.modeLimit,
      avatar: skill.avatar,
    })
    setError('')
    setEditorOpen(true)
  }

  const save = () => {
    if (importing || readingAvatar) return
    if (!draft.name.trim()) {
      setError(t('skills.nameRequired'))
      return
    }
    if (!draft.content.trim()) {
      setError(t('skills.contentRequired'))
      return
    }
    const limit = draft.mode === 'resident' ? 30_000 : 50_000
    if (draft.content.length > limit) {
      setError(
        t(
          draft.mode === 'resident'
            ? 'skills.contentLimitResident'
            : 'skills.contentLimit'
        )
      )
      return
    }
    if (editing) updateSkill(editing.id, draft)
    else createSkill(draft)
    closeEditor()
  }

  const importFile = async (file: File) => {
    const session = editorSession.current
    const seq = importSeq.current + 1
    importSeq.current = seq
    setImporting(true)
    setError('')
    try {
      const imported = await readSkillFile(file)
      if (seq !== importSeq.current || session !== editorSession.current) return
      setDraft((current) => ({
        ...current,
        name: current.name || imported.name,
        content: imported.content,
      }))
    } catch (cause) {
      if (seq !== importSeq.current || session !== editorSession.current) return
      setError(cause instanceof Error ? cause.message : t('skills.importError'))
    } finally {
      if (seq === importSeq.current && session === editorSession.current) {
        setImporting(false)
      }
    }
  }

  const readAvatar = (file: File) => {
    if (!file.type.startsWith('image/')) return
    const session = editorSession.current
    const seq = ++avatarSeq.current
    setReadingAvatar(true)
    const reader = new FileReader()
    reader.addEventListener(
      'load',
      () => {
        if (session !== editorSession.current || seq !== avatarSeq.current) {
          return
        }
        setDraft((current) => ({ ...current, avatar: String(reader.result) }))
        setReadingAvatar(false)
      },
      { once: true }
    )
    reader.addEventListener(
      'error',
      () => {
        if (session !== editorSession.current || seq !== avatarSeq.current) {
          return
        }
        setError(t('skills.importError'))
        setReadingAvatar(false)
      },
      { once: true }
    )
    reader.readAsDataURL(file)
  }

  const polish = () => {
    if (!draft.content.trim()) return
    const cleaned = draft.content.trim()
    setDraft((current) => ({
      ...current,
      content: `# ${current.name || '技能说明'}\n\n## 目标\n把零散输入整理为清晰、可复用的输出。\n\n## 触发条件\n${current.trigger || '当用户需要结构化整理或二次创作时使用。'}\n\n## 执行步骤\n1. 识别目标、受众与约束。\n2. 按输入类型选择结构。\n3. 输出结果并列出下一步。\n\n## 原始说明\n${cleaned}`,
    }))
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) closeEditor()
        onOpenChange(next)
      }}
      title={t('skills.title')}
      description={t('skills.subtitle')}
      headerIcon={
        <span className='jngc-header-icon'>
          <Sparkles size={19} strokeWidth={1.7} />
        </span>
      }
      headingClassName='jngc-title-group'
      headerActions={
        <button type='button' className='jngc-create-btn' onClick={openCreate}>
          <Plus size={13} strokeWidth={2.4} /> {t('skills.create')}
        </button>
      }
      titleClassName='jngc-title'
      headerClassName='jngc-header'
      closeClassName='jngc-close'
      contentClassName='source-skills-portal jngc-panel'
      bodyClassName='skills-body'
    >
      {detail ? (
        <div>
          <div className='stack-row'>
            <button
              type='button'
              className='text-button'
              onClick={() => setDetailId(null)}
            >
              ← {t('common.back')}
            </button>
            <span className='section-label'>{detail.category}</span>
          </div>
          <div className='skill-detail-head'>
            <div className='skill-avatar'>
              {detail.avatar ? (
                <img src={detail.avatar} alt='' />
              ) : (
                detail.name.slice(0, 1)
              )}
            </div>
            <div className='grow'>
              <div className='skill-name'>{detail.name}</div>
              <div className='skill-tags'>
                <span className='skill-tag'>
                  {t(SOURCE_LABEL[detail.source])}
                </span>
                <span className='skill-tag'>{detail.category}</span>
                {detail.installs !== null ? (
                  <span className='skill-tag'>
                    {t('skills.installs', { count: detail.installs })}
                  </span>
                ) : null}
              </div>
            </div>
            <button
              type='button'
              className='secondary-button'
              disabled={detail.content.length > 30000}
              onClick={() => {
                setResidentSkill(
                  residentSkillId === detail.id ? null : detail.id
                )
              }}
            >
              <Star size={12} /> {t('skills.resident')}
            </button>
          </div>
          <p className='settings-footer-note'>{detail.description}</p>
          {detail.tools.length > 0 ? (
            <div className='skill-deps'>
              {detail.tools.map((tool) => (
                <span className='skill-tag' key={tool}>
                  {t(TOOL_LABEL_KEYS[tool] ?? 'settings.chart')}
                </span>
              ))}
            </div>
          ) : null}
          {disabledDetailTools.length > 0 ? (
            <p className='skill-dep-warning' role='status'>
              {t('skills.toolDependencyOff', {
                tool: disabledDetailTools
                  .map((tool) => t(TOOL_LABEL_KEYS[tool] ?? 'settings.chart'))
                  .join(
                    language === 'zhCN' || language === 'zhTW' ? '、' : ', '
                  ),
              })}
            </p>
          ) : null}
          <pre className='skill-detail-content'>{detail.content}</pre>
          <div className='stack-row' style={{ marginTop: 10 }}>
            <button
              type='button'
              className='primary-button'
              onClick={() => {
                toggleSkill(detail.id)
                setDetailId(null)
              }}
            >
              <Check size={12} /> {t('skills.select')}
            </button>
            {detail.canInstall ? (
              <button
                type='button'
                className='secondary-button'
                onClick={() => installSkill(detail.id)}
              >
                <Download size={12} />{' '}
                {installedSkillIds.includes(detail.id)
                  ? t('skills.installed')
                  : t('skills.install')}
              </button>
            ) : null}
            {detail.source === 'mine' ? (
              <>
                <button
                  type='button'
                  className='secondary-button'
                  onClick={() => openEdit(detail)}
                >
                  <Pencil size={12} /> {t('common.edit')}
                </button>
                <button
                  type='button'
                  className='secondary-button danger-button'
                  onClick={() => {
                    deleteCustomSkill(detail.id)
                    setDetailId(null)
                  }}
                >
                  <Trash2 size={12} /> {t('common.delete')}
                </button>
              </>
            ) : null}
            <button
              type='button'
              className='text-button'
              style={{ marginLeft: 'auto' }}
              onClick={() =>
                useDemoStore.getState().setToast({
                  id: `report-${Date.now()}`,
                  title: t('skills.report'),
                  description: t('skills.reportDone'),
                  variant: 'success',
                })
              }
            >
              <Flag size={11} /> {t('skills.report')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className='jngc-explain'>
            <div className='jngc-explain-item'>
              <span className='jngc-explain-badge is-resident'>
                <Pin size={10} strokeWidth={2.4} />
              </span>
              <div>
                <strong>{t('skills.resident')}</strong>
                <em>{t('skills.residentDesc')}</em>
              </div>
            </div>
            <div className='jngc-explain-divider' aria-hidden='true' />
            <div className='jngc-explain-item'>
              <span className='jngc-explain-badge is-check'>
                <Check size={10} strokeWidth={3} />
              </span>
              <div>
                <strong>{t('skills.ondemand')}</strong>
                <em>{t('skills.ondemandDesc')}</em>
              </div>
            </div>
          </div>
          <div className='jngc-status'>
            <div className='jngc-status-left'>
              {residentSkillId ? (
                <span className='jngc-status-chip is-resident'>
                  <Pin size={10} />
                  {residentSkillName}
                  <button
                    type='button'
                    className='jngc-chip-x'
                    aria-label={t('skills.residentOn')}
                    onClick={() => setResidentSkill(null)}
                  >
                    <X size={10} />
                  </button>
                </span>
              ) : (
                <span className='jngc-status-empty'>
                  {t('skills.unsetResident')}
                </span>
              )}
            </div>
            <div className='jngc-status-right'>
              <span
                className={`jngc-status-count ${selectedSkillIds.length >= 30 ? 'is-full' : ''}`}
              >
                {t('skills.selectedCount', {
                  count: selectedSkillIds.length,
                  max: 30,
                })}
              </span>
              <span className='jngc-status-auto'>{t('skills.instant')}</span>
            </div>
          </div>
          <div className='jngc-toolbar'>
            <label className='jngc-search'>
              <Search size={13} strokeWidth={2} />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setVisibleCount(20)
                }}
                placeholder={t('skills.searchPlaceholder')}
                aria-label={t('skills.searchPlaceholder')}
              />
              {query ? (
                <button
                  type='button'
                  className='jngc-search-clear'
                  aria-label={t('common.clear')}
                  onClick={() => setQuery('')}
                >
                  <X size={11} />
                </button>
              ) : null}
            </label>
            <div
              className='jngc-segment'
              role='tablist'
              aria-label={t('common.source')}
            >
              {(['all', 'official', 'mine', 'community'] as const).map(
                (value) => (
                  <button
                    key={value}
                    type='button'
                    role='tab'
                    aria-selected={source === value}
                    className={`jngc-segment-btn ${source === value ? 'active' : ''}`}
                    onClick={() => {
                      setSource(value)
                      setVisibleCount(20)
                    }}
                  >
                    {value === 'all' ? t('common.all') : t(SOURCE_LABEL[value])}
                  </button>
                )
              )}
            </div>
          </div>
          <div className='jngc-cats'>
            {CATEGORIES.map((item) => (
              <button
                key={item}
                type='button'
                className={`jngc-cat ${category === item ? 'active' : ''}`}
                aria-pressed={category === item}
                onClick={() => {
                  setCategory(item)
                  setVisibleCount(20)
                }}
              >
                {t(CATEGORY_LABEL_KEYS[item] ?? 'skills.allCategories')}
              </button>
            ))}
            <button
              type='button'
              className='jngc-sort-control'
              onClick={cycleSort}
              aria-label={`${t('skills.sort')}: ${t(sortLabels[sortBy])}`}
              title={`${t('skills.sort')}: ${t(sortLabels[sortBy])}`}
            >
              <ArrowUpDown size={11} />
              <span>{t(sortLabels[sortBy])}</span>
            </button>
          </div>
          <div
            className='jngc-body'
            onScroll={(event) => {
              const element = event.currentTarget
              if (
                element.scrollTop + element.clientHeight >=
                element.scrollHeight - 200
              ) {
                setVisibleCount((count) => Math.min(count + 20, sorted.length))
              }
            }}
          >
            <div className='jngc-grid'>
              {shownSkills.map((skill) => {
                const selected = selectedSkillIds.includes(skill.id)
                const resident = residentSkillId === skill.id
                let markClass = selected ? 'is-check' : 'is-empty'
                if (resident) markClass = 'is-resident'
                const toolCount =
                  skill.observedToolCount === undefined
                    ? skill.tools.length
                    : skill.observedToolCount
                return (
                  <article
                    className={`jngc-card ${selected ? 'checked' : ''} ${resident ? 'resident' : ''}`}
                    key={skill.id}
                  >
                    <button
                      type='button'
                      role='checkbox'
                      aria-checked={selected || resident}
                      className='jngc-card-select'
                      aria-label={`${t('skills.select')} ${skill.name}`}
                      onClick={() =>
                        resident
                          ? setResidentSkill(null)
                          : toggleSkill(skill.id)
                      }
                    />
                    <div className='jngc-card-top'>
                      <span className='jngc-card-avatar'>
                        {skill.avatar ? (
                          <img src={skill.avatar} loading='lazy' alt='' />
                        ) : (
                          <span className='jngc-card-letter'>
                            {skill.name.slice(0, 1)}
                          </span>
                        )}
                      </span>
                      <div className='jngc-card-head'>
                        <button
                          type='button'
                          className='jngc-card-name'
                          onClick={() => setDetailId(skill.id)}
                          title={skill.name}
                        >
                          {skill.name}
                        </button>
                        <div className='jngc-card-tags'>
                          <span className={`jngc-tag tag-${skill.source}`}>
                            {t(SOURCE_LABEL[skill.source])}
                          </span>
                          <span className='jngc-tag tag-cat'>
                            {t(
                              CATEGORY_LABEL_KEYS[skill.category] ??
                                'skills.category'
                            )}
                          </span>
                          {toolCount ? (
                            <span
                              className='jngc-tag tag-tool'
                              title={t('skills.dependencies')}
                            >
                              <Wrench size={9} />
                              {toolCount}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <span
                        className={`jngc-mark ${markClass}`}
                        aria-hidden='true'
                      >
                        {resident ? <Pin size={11} /> : null}
                        {!resident && selected ? (
                          <Check size={12} strokeWidth={3} />
                        ) : null}
                      </span>
                    </div>
                    <p className='jngc-card-desc' title={skill.description}>
                      {skill.description}
                    </p>
                    <footer className='jngc-card-foot'>
                      <span className='jngc-card-use'>
                        {skill.uses !== null
                          ? t('skills.uses', { count: skill.uses })
                          : null}
                      </span>
                      <span className='jngc-card-actions'>
                        <button
                          type='button'
                          className={`jngc-mini-btn ${resident ? 'on' : ''}`}
                          disabled={skill.content.length > 30000}
                          onClick={() =>
                            setResidentSkill(resident ? null : skill.id)
                          }
                        >
                          <Pin size={10} />
                          {resident
                            ? t('skills.residentOn')
                            : t('skills.setResident')}
                        </button>
                        {skill.source === 'mine' ? (
                          <>
                            <button
                              type='button'
                              className='jngc-mini-btn icon-only'
                              aria-label={t('common.edit')}
                              onClick={() => openEdit(skill)}
                            >
                              <Pencil size={11} />
                            </button>
                            <button
                              type='button'
                              className='jngc-mini-btn icon-only danger'
                              aria-label={t('common.delete')}
                              onClick={() => deleteCustomSkill(skill.id)}
                            >
                              <Trash2 size={11} />
                            </button>
                          </>
                        ) : null}
                      </span>
                    </footer>
                  </article>
                )
              })}
            </div>
            {sorted.length > shownSkills.length ? (
              <button
                type='button'
                className='jngc-load-more'
                onClick={() => setVisibleCount((count) => count + 20)}
              >
                {t('skills.loadMore', {
                  count: sorted.length - shownSkills.length,
                })}
              </button>
            ) : null}
            {filtered.length === 0 ? (
              <div className='jngc-empty'>{t('common.noResults')}</div>
            ) : null}
          </div>
        </>
      )}
      {editorOpen ? (
        <Dialog
          open={editorOpen}
          onOpenChange={(next) => {
            if (!next) closeEditor()
          }}
          title={editing ? t('skills.edit') : t('skills.create')}
          description={t('skills.editorHint')}
          contentClassName='skill-editor-fullscreen skill-editor-panel translate-x-0 translate-y-0'
          headerClassName='skill-editor-head'
          bodyClassName='skill-editor-body'
          showCloseButton={false}
          headerActions={
            <button
              type='button'
              className='icon-button'
              aria-label={t('common.save')}
              onClick={save}
              disabled={importing || readingAvatar}
            >
              <X size={16} />
            </button>
          }
        >
          <div
            className='skill-editor-shortcuts'
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault()
                save()
              }
            }}
          >
            <div className='skill-editor-main'>
              <div className='stack-row'>
                <input
                  className='form-input grow'
                  value={draft.name}
                  onChange={(event) =>
                    setDraft({ ...draft, name: event.target.value })
                  }
                  placeholder={t('skills.name')}
                  aria-label={t('skills.name')}
                />
                <button
                  type='button'
                  className='secondary-button'
                  onClick={() => avatarInput.current?.click()}
                >
                  <Upload size={12} />{' '}
                  {readingAvatar ? t('common.loading') : t('skills.avatar')}
                </button>
                <input
                  ref={avatarInput}
                  type='file'
                  accept='image/*'
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) readAvatar(file)
                    event.target.value = ''
                  }}
                />
              </div>
              {draft.avatar ? (
                <img
                  src={draft.avatar}
                  alt=''
                  className='skill-avatar-preview'
                />
              ) : null}
              <input
                className='form-input'
                value={draft.trigger}
                onChange={(event) =>
                  setDraft({ ...draft, trigger: event.target.value })
                }
                placeholder={t('skills.trigger')}
                aria-label={t('skills.trigger')}
              />
              <div className='stack-row'>
                <button
                  type='button'
                  className='secondary-button'
                  onClick={() =>
                    document
                      .querySelector<HTMLInputElement>('#skill-import-input')
                      ?.click()
                  }
                >
                  <Upload size={12} />{' '}
                  {importing ? t('common.loading') : t('skills.import')}
                </button>
                <input
                  id='skill-import-input'
                  type='file'
                  accept='.md,.txt,.zip'
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) void importFile(file)
                  }}
                />
                <button
                  type='button'
                  className='secondary-button'
                  onClick={polish}
                  disabled={!draft.content.trim()}
                >
                  <Sparkles size={12} /> {t('skills.polish')}
                </button>
                <span className='settings-footer-note'>
                  {draft.content.length} / 50000
                </span>
              </div>
              <div
                className='skill-dropzone'
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  const file = event.dataTransfer.files[0]
                  if (file) void importFile(file)
                }}
              >
                <textarea
                  className='form-textarea skill-content-input'
                  value={draft.content}
                  onChange={(event) =>
                    setDraft({ ...draft, content: event.target.value })
                  }
                  placeholder={t('skills.contentPlaceholder')}
                  aria-label={t('skills.content')}
                />
                <span>{t('skills.dropHint')}</span>
              </div>
              <div className='skill-mode-grid'>
                <button
                  type='button'
                  className='skill-mode-card'
                  data-active={draft.mode === 'ondemand'}
                  onClick={() => setDraft({ ...draft, mode: 'ondemand' })}
                >
                  <div className='skill-mode-title'>
                    {t('skills.ondemand')} · 50k
                  </div>
                  <div className='skill-mode-desc'>
                    {t('skills.ondemandDesc')}
                  </div>
                </button>
                <button
                  type='button'
                  className='skill-mode-card'
                  data-active={draft.mode === 'resident'}
                  onClick={() => setDraft({ ...draft, mode: 'resident' })}
                >
                  <div className='skill-mode-title'>
                    {t('skills.resident')} · 30k
                  </div>
                  <div className='skill-mode-desc'>
                    {t('skills.residentDesc')}
                  </div>
                </button>
              </div>
              <div className='section-label'>{t('skills.category')}</div>
              <div className='skill-categories'>
                {CATEGORIES.filter((item) => item !== '全部').map((item) => (
                  <button
                    key={item}
                    type='button'
                    className='chip'
                    aria-pressed={draft.category === item}
                    onClick={() => setDraft({ ...draft, category: item })}
                  >
                    {t(CATEGORY_LABEL_KEYS[item] ?? 'skills.allCategories')}
                  </button>
                ))}
              </div>
              <div className='section-label'>{t('skills.dependencies')}</div>
              <div className='skill-categories'>
                {TOOLS.map((tool) => (
                  <button
                    key={tool}
                    type='button'
                    className='chip'
                    aria-pressed={draft.tools.includes(tool)}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        tools: draft.tools.includes(tool)
                          ? draft.tools.filter((item) => item !== tool)
                          : [...draft.tools, tool],
                      })
                    }
                  >
                    {t(TOOL_LABEL_KEYS[tool] ?? 'settings.chart')}
                  </button>
                ))}
              </div>
              {error ? (
                <div className='error-card' role='alert'>
                  {error}
                </div>
              ) : null}
              <div className='stack-row' style={{ justifyContent: 'flex-end' }}>
                <button
                  type='button'
                  className='secondary-button'
                  onClick={closeEditor}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type='button'
                  className='primary-button'
                  onClick={save}
                  disabled={importing || readingAvatar}
                >
                  {t('common.save')}
                </button>
              </div>
            </div>
          </div>
        </Dialog>
      ) : null}
    </Dialog>
  )
}
