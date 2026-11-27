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
  Check,
  DollarSign,
  Flag,
  Lock,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  Wrench,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { PrototypeDialog } from '../components/shared'
import {
  activateWorkspaceSkill,
  createWorkspaceSkill,
  deactivateWorkspaceSkill,
  deleteWorkspaceSkill,
  dispatchOpenAdvancedSettings,
  listWorkspaceSkills,
  polishSkillPrompt,
  reportWorkspaceSkill,
  updateWorkspaceSkill,
  validateSkillImport,
} from './api'
import { extractSkillTextFromFile } from './skill-import'
import {
  FREE_SKILL_TOOL_KEYS,
  PAID_SKILL_TOOL_KEYS,
  SKILL_CATEGORIES,
  type ActiveSkillsSummary,
  type SkillImportParsed,
  type SkillSortOrder,
  type SkillSourceFilter,
  type WorkspaceSkillItem,
} from './types'

export interface SkillsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeModelName?: string
  onActiveSkillsChanged?: (summary: ActiveSkillsSummary) => void
}

function resolveSkillMarkClass(
  isResident: boolean,
  isOnDemand: boolean
): string {
  if (isResident) return 'is-resident'
  if (isOnDemand) return 'is-check'
  return 'is-empty'
}

/**
 * Prototype-exact Skills Plaza Dialog (`.source-skills-portal.jngc-panel` /
 * `.jngc-explain` / `.jngc-status` / `.jngc-toolbar` / `.jngc-cats` / 3-column `.jngc-grid`)
 * preserving 100% of real backend skill activation, free vs paid dependency split,
 * AI polish + 1-click undo, `.md/.txt/.zip` import, `check_only`, and reporting (A19).
 */
export function SkillsDialog(props: SkillsDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)

  const [source, setSource] = useState<SkillSourceFilter>('all')
  const [category, setCategory] = useState('all')
  const [sortBy, setSortBy] = useState<SkillSortOrder>('composite')
  const [query, setQuery] = useState('')

  const [skills, setSkills] = useState<WorkspaceSkillItem[]>([])
  const [activeSummary, setActiveSummary] = useState<ActiveSkillsSummary>({
    resident: null,
    on_demand: [],
    on_demand_count: 0,
    max_on_demand: 30,
    resident_limit: 30000,
    on_demand_max_len: 50000,
  })
  const [loading, setLoading] = useState(false)

  const [freeDepPrompt, setFreeDepPrompt] = useState<{
    skill: WorkspaceSkillItem
    mode: 'resident' | 'on_demand'
    missingFree: string[]
  } | null>(null)
  const [paidDepPrompt, setPaidDepPrompt] = useState<{
    skill: WorkspaceSkillItem
    missingPaid: string[]
  } | null>(null)

  const [editorOpen, setEditorOpen] = useState(false)
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null)
  const [formName, setFormName] = useState('')
  const [formAvatar, setFormAvatar] = useState('✨')
  const [formCategory, setFormCategory] = useState('writing')
  const [formDesc, setFormDesc] = useState('')
  const [formContent, setFormContent] = useState('')
  const [formTools, setFormTools] = useState<string[]>([])
  const [formIsPublic, setFormIsPublic] = useState(false)
  const [formCheckOnly, setFormCheckOnly] = useState(false)
  const [savingSkill, setSavingSkill] = useState(false)

  const [polishing, setPolishing] = useState(false)
  const [prePolishContent, setPrePolishContent] = useState<string | null>(null)

  const [pendingImport, setPendingImport] = useState<SkillImportParsed | null>(
    null
  )
  const importInputRef = useRef<HTMLInputElement>(null)

  const [reportTarget, setReportTarget] = useState<WorkspaceSkillItem | null>(
    null
  )
  const [reportReason, setReportReason] = useState('spam')
  const [reportDetail, setReportDetail] = useState('')
  const [submittingReport, setSubmittingReport] = useState(false)

  const onActiveSkillsChangedRef = useRef(props.onActiveSkillsChanged)
  useEffect(() => {
    onActiveSkillsChangedRef.current = props.onActiveSkillsChanged
  }, [props.onActiveSkillsChanged])

  const loadSkills = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true)
      try {
        const res = await listWorkspaceSkills(
          {
            source,
            category,
            q: query.trim() || undefined,
            sort: sortBy,
          },
          signal
        )
        if (signal?.aborted) return
        setSkills(res.items ?? [])
        setActiveSummary(res.active)
        onActiveSkillsChangedRef.current?.(res.active)
      } catch (err) {
        if (signal?.aborted) return
        handleServerError(err)
      } finally {
        if (!signal?.aborted) {
          setLoading(false)
        }
      }
    },
    [source, category, query, sortBy]
  )

  useEffect(() => {
    if (!props.open) return
    const controller = new AbortController()
    void loadSkills(controller.signal)
    return () => controller.abort()
  }, [props.open, loadSkills])

  const handleActivate = async (
    skill: WorkspaceSkillItem,
    mode: 'resident' | 'on_demand',
    autoEnableFree = false
  ) => {
    try {
      const res = await activateWorkspaceSkill(skill.id, {
        mode,
        auto_enable_free_tools: autoEnableFree,
      })
      if (res.requires_paid_settings && res.missing_paid_tools.length > 0) {
        setPaidDepPrompt({
          skill,
          missingPaid: res.missing_paid_tools,
        })
        return
      }
      if (res.requires_free_tools && res.missing_free_tools.length > 0) {
        setFreeDepPrompt({
          skill,
          mode,
          missingFree: res.missing_free_tools,
        })
        return
      }
      if (res.activated && res.active) {
        setActiveSummary(res.active)
        props.onActiveSkillsChanged?.(res.active)
        setFreeDepPrompt(null)
        toast.success(
          mode === 'resident'
            ? t('workspace.skills.residentActivatedToast', { name: skill.name })
            : t('workspace.skills.onDemandActivatedToast', { name: skill.name })
        )
        void loadSkills()
      }
    } catch (err) {
      handleServerError(err)
    }
  }

  const handleDeactivate = async (skill: WorkspaceSkillItem) => {
    try {
      const active = await deactivateWorkspaceSkill(skill.id)
      setActiveSummary(active)
      props.onActiveSkillsChanged?.(active)
      toast.success(
        t('workspace.skills.deactivatedToast', { name: skill.name })
      )
      void loadSkills()
    } catch (err) {
      handleServerError(err)
    }
  }

  const openCreateEditor = () => {
    setEditingSkillId(null)
    setFormName('')
    setFormAvatar('✨')
    setFormCategory('writing')
    setFormDesc('')
    setFormContent('')
    setFormTools([])
    setFormIsPublic(false)
    setFormCheckOnly(false)
    setPrePolishContent(null)
    setEditorOpen(true)
  }

  const openEditEditor = (skill: WorkspaceSkillItem) => {
    setEditingSkillId(skill.id)
    setFormName(skill.name)
    setFormAvatar(skill.avatar || '✨')
    setFormCategory(skill.category || 'writing')
    setFormDesc(skill.description || '')
    setFormContent(skill.content || '')
    setFormTools(skill.required_tools ?? [])
    setFormIsPublic(skill.is_public)
    setFormCheckOnly(skill.check_only)
    setPrePolishContent(null)
    setEditorOpen(true)
  }

  const applyParsedImport = (
    parsed: SkillImportParsed,
    mode: 'overwrite' | 'append'
  ) => {
    if (parsed.name && (mode === 'overwrite' || !formName.trim())) {
      setFormName(parsed.name)
    }
    if (parsed.description && (mode === 'overwrite' || !formDesc.trim())) {
      setFormDesc(parsed.description)
    }
    if (parsed.category) {
      setFormCategory(parsed.category)
    }
    if (parsed.avatar) {
      setFormAvatar(parsed.avatar)
    }
    if (parsed.required_tools.length > 0) {
      setFormTools((prev) => [
        ...new Set(
          mode === 'overwrite'
            ? parsed.required_tools
            : [...prev, ...parsed.required_tools]
        ),
      ])
    }
    const combined =
      mode === 'append' && formContent.trim()
        ? `${formContent.trim()}\n\n${parsed.content}`
        : parsed.content
    const exceededAppendLimit = combined.length > 50_000
    setFormContent(exceededAppendLimit ? combined.slice(0, 50_000) : combined)
    if (exceededAppendLimit) {
      toast.warning(
        t('workspace.skills.importTruncatedToast', {
          max: formatNumber(50_000, locale),
        })
      )
    } else if (parsed.truncated) {
      toast.warning(
        t('workspace.skills.importTruncatedToast', {
          max: formatNumber(parsed.max_runes, locale),
        })
      )
    } else {
      toast.success(t('workspace.skills.importSuccessToast'))
    }
    setPendingImport(null)
  }

  const handleImportFile = async (file: File) => {
    try {
      const { filename, rawText } = await extractSkillTextFromFile(file)
      const parsed = await validateSkillImport({
        filename,
        raw_text: rawText,
        target_mode: 'on_demand',
      })
      if (formContent.trim().length > 0) {
        setPendingImport(parsed)
      } else {
        applyParsedImport(parsed, 'overwrite')
      }
    } catch (err) {
      handleServerError(err, t('workspace.skills.importFailedToast'))
    }
  }

  const handlePolish = async () => {
    if (!formContent.trim() || polishing) return
    setPolishing(true)
    const snapshotBefore = formContent
    try {
      const res = await polishSkillPrompt({
        model_name: props.activeModelName,
        content: snapshotBefore,
        target_mode: 'on_demand',
      })
      setPrePolishContent(res.original_content || snapshotBefore)
      setFormContent(res.polished_content)
      toast.success(t('workspace.skills.polishSuccessToast'))
    } catch (err) {
      handleServerError(err)
    } finally {
      setPolishing(false)
    }
  }

  const handleUndoPolish = () => {
    if (prePolishContent === null) return
    setFormContent(prePolishContent)
    setPrePolishContent(null)
    toast.info(t('workspace.skills.polishUndoneToast'))
  }

  const handleSaveSkill = async () => {
    if (!formName.trim() || !formContent.trim()) return
    setSavingSkill(true)
    try {
      const payload = {
        name: formName.trim(),
        avatar: formAvatar.trim() || '✨',
        category: formCategory,
        description: formDesc.trim(),
        content: formContent.trim(),
        required_tools: formTools,
        is_public: formIsPublic,
        check_only: formIsPublic && formCheckOnly,
      }
      if (editingSkillId) {
        await updateWorkspaceSkill(editingSkillId, payload)
        toast.success(t('workspace.skills.updatedToast'))
      } else {
        await createWorkspaceSkill(payload)
        toast.success(t('workspace.skills.createdToast'))
      }
      setEditorOpen(false)
      void loadSkills()
    } catch (err) {
      handleServerError(err)
    } finally {
      setSavingSkill(false)
    }
  }

  const handleSubmitReport = async () => {
    if (!reportTarget) return
    setSubmittingReport(true)
    try {
      await reportWorkspaceSkill(reportTarget.id, {
        reason: reportReason,
        detail: reportDetail.trim(),
      })
      toast.success(t('workspace.skills.reportSubmittedToast'))
      setReportTarget(null)
      setReportDetail('')
    } catch (err) {
      handleServerError(err)
    } finally {
      setSubmittingReport(false)
    }
  }

  const allToolOptions = useMemo(
    () => [
      ...FREE_SKILL_TOOL_KEYS.map((k) => ({ key: k, paid: false })),
      ...PAID_SKILL_TOOL_KEYS.map((k) => ({ key: k, paid: true })),
    ],
    []
  )

  return (
    <>
      <PrototypeDialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title={t('workspace.skills.dialogTitle')}
        description={t('workspace.skills.dialogDesc')}
        headerIcon={
          <span className='jngc-header-icon'>
            <Sparkles size={19} strokeWidth={1.7} aria-hidden='true' />
          </span>
        }
        headingClassName='jngc-title-group'
        headerActions={
          <button
            type='button'
            className='jngc-create-btn'
            data-testid='skills-create-btn'
            onClick={openCreateEditor}
          >
            <Plus size={13} strokeWidth={2.4} aria-hidden='true' />{' '}
            {t('workspace.skills.createBtn')}
          </button>
        }
        titleClassName='jngc-title'
        headerClassName='jngc-header'
        closeClassName='jngc-close'
        contentClassName='source-skills-portal jngc-panel'
        bodyClassName='skills-body'
      >
        {/* Prototype Resident vs On-Demand Mode Explain Banner */}
        <div className='jngc-explain'>
          <div className='jngc-explain-item'>
            <span className='jngc-explain-badge is-resident'>
              <Pin size={10} strokeWidth={2.4} aria-hidden='true' />
            </span>
            <div>
              <strong>{t('workspace.skills.setResidentBtn')}</strong>
              <em>{t('workspace.skills.dialogDesc')}</em>
            </div>
          </div>
          <div className='jngc-explain-divider' aria-hidden='true' />
          <div className='jngc-explain-item'>
            <span className='jngc-explain-badge is-check'>
              <Check size={10} strokeWidth={3} aria-hidden='true' />
            </span>
            <div>
              <strong>{t('workspace.skills.enableOnDemandBtn')}</strong>
              <em>
                {t('workspace.skills.activeSummaryBadge', {
                  resident: activeSummary.resident ? 1 : 0,
                  onDemand: formatNumber(activeSummary.on_demand_count, locale),
                  maxOnDemand: formatNumber(
                    activeSummary.max_on_demand,
                    locale
                  ),
                })}
              </em>
            </div>
          </div>
        </div>

        {/* Prototype Status Bar */}
        <div className='jngc-status'>
          <div className='jngc-status-left'>
            {activeSummary.resident ? (
              <span className='jngc-status-chip is-resident'>
                <Pin size={10} aria-hidden='true' />
                <span>{activeSummary.resident.name}</span>
                <button
                  type='button'
                  className='jngc-chip-x'
                  aria-label={t('workspace.skills.residentActiveBtn')}
                  onClick={() => {
                    if (activeSummary.resident) {
                      void handleDeactivate(activeSummary.resident)
                    }
                  }}
                >
                  <X size={10} aria-hidden='true' />
                </button>
              </span>
            ) : (
              <span className='jngc-status-empty'>
                {t('workspace.skills.activeSummaryBadge', {
                  resident: 0,
                  onDemand: formatNumber(activeSummary.on_demand_count, locale),
                  maxOnDemand: formatNumber(
                    activeSummary.max_on_demand,
                    locale
                  ),
                })}
              </span>
            )}
          </div>
          <div className='jngc-status-right'>
            <span
              className={`jngc-status-count ${activeSummary.on_demand_count >= activeSummary.max_on_demand ? 'is-full' : ''}`}
            >
              {formatNumber(activeSummary.on_demand_count, locale)} /{' '}
              {formatNumber(activeSummary.max_on_demand, locale)}
            </span>
          </div>
        </div>

        {/* Prototype Search + Source Segment Toolbar */}
        <div className='jngc-toolbar'>
          <label className='jngc-search'>
            <Search size={13} strokeWidth={2} aria-hidden='true' />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('workspace.skills.searchPlaceholder')}
              aria-label={t('workspace.skills.searchPlaceholder')}
            />
            {query ? (
              <button
                type='button'
                className='jngc-search-clear'
                aria-label={t('workspace.common.close')}
                onClick={() => setQuery('')}
              >
                <X size={11} aria-hidden='true' />
              </button>
            ) : null}
          </label>

          <div
            className='jngc-segment'
            role='tablist'
            aria-label={t('workspace.skills.dialogTitle')}
          >
            {(['all', 'official', 'mine', 'community'] as const).map((src) => (
              <button
                key={src}
                type='button'
                role='tab'
                aria-selected={source === src}
                data-testid={`skills-source-${src}`}
                className={`jngc-segment-btn ${source === src ? 'active' : ''}`}
                onClick={() => setSource(src)}
              >
                {t(`workspace.skills.sources.${src}`)}
              </button>
            ))}
          </div>
        </div>

        {/* Prototype Category Chips + Sort Pills */}
        <div className='jngc-cats'>
          <button
            type='button'
            className={`jngc-cat ${category === 'all' ? 'active' : ''}`}
            aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}
          >
            {t('workspace.skills.categories.all')}
          </button>
          {SKILL_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type='button'
              data-testid={`skills-cat-${cat}`}
              className={`jngc-cat ${category === cat ? 'active' : ''}`}
              aria-pressed={category === cat}
              onClick={() => setCategory(cat)}
            >
              {t(`workspace.skills.categories.${cat}`)}
            </button>
          ))}
          <div className='ml-auto flex items-center gap-1'>
            {(['composite', 'latest', 'most_installed'] as const).map(
              (order) => (
                <button
                  key={order}
                  type='button'
                  data-testid={`skills-sort-${order}`}
                  className={`jngc-sort-control ${sortBy === order ? '!border-sky-500/50 !text-sky-400' : ''}`}
                  onClick={() => setSortBy(order)}
                >
                  {t(`workspace.skills.sort.${order}`)}
                </button>
              )
            )}
          </div>
        </div>

        {/* Prototype 3-Column Scrollable Skills Grid */}
        <div className='jngc-body'>
          {loading && skills.length === 0 ? (
            <div className='jngc-empty'>{t('workspace.skills.loading')}</div>
          ) : null}
          {!loading && skills.length === 0 ? (
            <div className='jngc-empty'>{t('workspace.skills.emptyState')}</div>
          ) : null}
          {skills.length > 0 ? (
            <div className='jngc-grid'>
              {skills.map((skill) => {
                const isResident = skill.active_mode === 'resident'
                const isOnDemand = skill.active_mode === 'on_demand'
                const markClass = resolveSkillMarkClass(isResident, isOnDemand)
                const isAvatarUrl = Boolean(
                  skill.avatar &&
                  (skill.avatar.startsWith('http://') ||
                    skill.avatar.startsWith('https://') ||
                    skill.avatar.startsWith('/'))
                )

                return (
                  <article
                    key={skill.id}
                    data-testid={`skill-card-${skill.id}`}
                    className={`jngc-card ${isOnDemand ? 'checked' : ''} ${isResident ? 'resident' : ''}`}
                  >
                    <div className='jngc-card-top'>
                      <span className='jngc-card-avatar'>
                        {isAvatarUrl ? (
                          <img src={skill.avatar} loading='lazy' alt='' />
                        ) : (
                          <span className='jngc-card-letter'>
                            {skill.avatar || skill.name.slice(0, 1)}
                          </span>
                        )}
                      </span>
                      <div className='jngc-card-head'>
                        <div className='jngc-card-name' title={skill.name}>
                          {skill.name}
                        </div>
                        <div className='jngc-card-tags'>
                          <span className={`jngc-tag tag-${skill.source}`}>
                            {t(`workspace.skills.sources.${skill.source}`)}
                          </span>
                          <span className='jngc-tag tag-cat'>
                            {t(
                              `workspace.skills.categories.${skill.category}`
                            )}
                          </span>
                          {skill.required_tools.length > 0 ? (
                            <span className='jngc-tag tag-tool'>
                              <Wrench size={9} aria-hidden='true' />
                              {skill.required_tools.length}
                            </span>
                          ) : null}
                          {skill.check_only ? (
                            <span
                              data-testid={`skill-check-only-${skill.id}`}
                              className='jngc-tag tag-cat inline-flex items-center gap-0.5'
                            >
                              <Lock size={9} aria-hidden='true' />
                              {t('workspace.skills.checkOnlyBadge')}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <span
                        className={`jngc-mark ${markClass}`}
                        aria-hidden='true'
                      >
                        {isResident ? <Pin size={11} /> : null}
                        {!isResident && isOnDemand ? (
                          <Check size={12} strokeWidth={3} />
                        ) : null}
                      </span>
                    </div>

                    <p className='jngc-card-desc' title={skill.description}>
                      {skill.description}
                    </p>

                    {skill.content_hidden ? (
                      <p
                        data-testid={`skill-content-hidden-${skill.id}`}
                        className='mowan-workspace-muted rounded-md bg-white/5 px-2 py-1 text-[10px] italic'
                      >
                        {t('workspace.skills.checkOnlyHiddenNotice')}
                      </p>
                    ) : null}

                    {skill.required_tools.length > 0 ? (
                      <div className='flex flex-wrap gap-1'>
                        {skill.required_tools.map((tk) => {
                          const isPaid = (
                            PAID_SKILL_TOOL_KEYS as readonly string[]
                          ).includes(tk)
                          return (
                            <span
                              key={tk}
                              className={cn(
                                'jngc-tag inline-flex items-center gap-0.5',
                                isPaid ? 'tag-mine' : 'tag-cat'
                              )}
                            >
                              {isPaid ? (
                                <DollarSign size={9} aria-hidden='true' />
                              ) : null}
                              <span>
                                {t(
                                  `workspace.advancedSettings.items.${tk}.label`
                                )}
                              </span>
                            </span>
                          )
                        })}
                      </div>
                    ) : null}

                    <footer className='jngc-card-foot'>
                      <span className='jngc-card-use'>
                        {t('workspace.skills.installCountLabel', {
                          count: formatNumber(skill.install_count, locale),
                        })}
                      </span>
                      <span className='jngc-card-actions'>
                        <button
                          type='button'
                          className={`jngc-mini-btn ${isOnDemand ? 'on' : ''}`}
                          data-testid={`skill-ondemand-btn-${skill.id}`}
                          onClick={() =>
                            isOnDemand
                              ? void handleDeactivate(skill)
                              : void handleActivate(skill, 'on_demand')
                          }
                        >
                          {isOnDemand ? (
                            <Check size={10} aria-hidden='true' />
                          ) : null}
                          <span>
                            {isOnDemand
                              ? t('workspace.skills.onDemandActiveBtn')
                              : t('workspace.skills.enableOnDemandBtn')}
                          </span>
                        </button>

                        <button
                          type='button'
                          className={`jngc-mini-btn ${isResident ? 'on' : ''}`}
                          data-testid={`skill-resident-btn-${skill.id}`}
                          onClick={() =>
                            isResident
                              ? void handleDeactivate(skill)
                              : void handleActivate(skill, 'resident')
                          }
                        >
                          <Pin size={10} aria-hidden='true' />
                          <span>
                            {isResident
                              ? t('workspace.skills.residentActiveBtn')
                              : t('workspace.skills.setResidentBtn')}
                          </span>
                        </button>

                        {skill.is_owner ? (
                          <>
                            <button
                              type='button'
                              className='jngc-mini-btn icon-only'
                              aria-label={t('workspace.skills.editAria')}
                              onClick={() => openEditEditor(skill)}
                            >
                              <Pencil size={11} aria-hidden='true' />
                            </button>
                            <button
                              type='button'
                              className='jngc-mini-btn icon-only danger'
                              aria-label={t('workspace.skills.deleteAria')}
                              onClick={() =>
                                void deleteWorkspaceSkill(skill.id).then(
                                  () => void loadSkills()
                                )
                              }
                            >
                              <Trash2 size={11} aria-hidden='true' />
                            </button>
                          </>
                        ) : null}

                        {!skill.is_owner && skill.source !== 'official' ? (
                          <button
                            type='button'
                            className='jngc-mini-btn icon-only danger'
                            data-testid={`skill-report-btn-${skill.id}`}
                            aria-label={t('workspace.skills.reportAria')}
                            onClick={() => setReportTarget(skill)}
                          >
                            <Flag size={11} aria-hidden='true' />
                          </button>
                        ) : null}
                      </span>
                    </footer>
                  </article>
                )
              })}
            </div>
          ) : null}
        </div>
      </PrototypeDialog>

      {/* Free Tools Missing -> 1-Click Auto-Enable Dialog (A19) */}
      <ConfirmDialog
        open={freeDepPrompt !== null}
        onOpenChange={(next) => {
          if (!next) setFreeDepPrompt(null)
        }}
        title={t('workspace.skills.freeToolDepTitle')}
        desc={
          <div
            data-testid='skill-free-dep-dialog'
            className='space-y-2 text-xs'
          >
            <p>{t('workspace.skills.freeToolDepDesc')}</p>
            <div className='flex flex-wrap gap-1'>
              {(freeDepPrompt?.missingFree ?? []).map((tk) => (
                <Badge key={tk} variant='secondary' className='text-[11px]'>
                  {t(`workspace.advancedSettings.items.${tk}.label`)}
                </Badge>
              ))}
            </div>
          </div>
        }
        cancelBtnText={t('workspace.common.cancel')}
        confirmText={t('workspace.skills.oneClickEnableFreeBtn')}
        handleConfirm={() => {
          if (freeDepPrompt) {
            void handleActivate(freeDepPrompt.skill, freeDepPrompt.mode, true)
          }
        }}
      />

      {/* Paid ($) Model-Billed Tools Missing -> Redirect to Advanced Settings */}
      <ConfirmDialog
        open={paidDepPrompt !== null}
        onOpenChange={(next) => {
          if (!next) setPaidDepPrompt(null)
        }}
        title={t('workspace.skills.paidToolDepTitle')}
        desc={
          <div
            data-testid='skill-paid-dep-dialog'
            className='space-y-2 text-xs'
          >
            <p>{t('workspace.skills.paidToolDepDesc')}</p>
            <div className='flex flex-wrap gap-1'>
              {(paidDepPrompt?.missingPaid ?? []).map((tk) => (
                <Badge
                  key={tk}
                  variant='outline'
                  className='gap-0.5 border-amber-500/50 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300'
                >
                  <DollarSign className='size-3' aria-hidden='true' />
                  <span>
                    {t(`workspace.advancedSettings.items.${tk}.label`)}
                  </span>
                </Badge>
              ))}
            </div>
          </div>
        }
        cancelBtnText={t('workspace.common.cancel')}
        confirmText={
          <span className='inline-flex items-center gap-1'>
            <Wrench className='size-3.5' aria-hidden='true' />
            <span>{t('workspace.skills.goToAdvancedSettingsBtn')}</span>
          </span>
        }
        handleConfirm={() => {
          const targetRow = paidDepPrompt?.missingPaid[0] ?? 'image_gen'
          setPaidDepPrompt(null)
          props.onOpenChange(false)
          dispatchOpenAdvancedSettings({ scrollToRow: targetRow })
        }}
      />

      {/* Create / Edit Skill Modal */}
      <PrototypeDialog
        open={editorOpen}
        onOpenChange={setEditorOpen}
        title={
          editingSkillId
            ? t('workspace.skills.editDialogTitle')
            : t('workspace.skills.createDialogTitle')
        }
        contentClassName='sm:max-w-2xl'
        contentHeight='72vh'
        footer={
          <>
            <button
              type='button'
              className='secondary-button'
              onClick={() => setEditorOpen(false)}
            >
              {t('workspace.common.cancel')}
            </button>
            <button
              type='button'
              className='primary-button'
              data-testid='skill-editor-save-btn'
              disabled={savingSkill || !formName.trim() || !formContent.trim()}
              onClick={() => void handleSaveSkill()}
            >
              {t('workspace.skills.saveSkillBtn')}
            </button>
          </>
        }
      >
        <div
          className='space-y-3 text-xs'
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const file = e.dataTransfer.files?.[0]
            if (file) void handleImportFile(file)
          }}
        >
          <div className='flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-white/15 bg-white/5 px-3 py-2'>
            <span className='mowan-workspace-muted text-[11px]'>
              {t('workspace.skills.importDropHint')}
            </span>
            <div>
              <input
                ref={importInputRef}
                data-testid='skill-import-file-input'
                type='file'
                accept='.md,.txt,.zip'
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handleImportFile(file)
                  e.target.value = ''
                }}
              />
              <button
                type='button'
                className='secondary-button !px-2.5 !py-1 !text-[11px]'
                onClick={() => importInputRef.current?.click()}
              >
                <Upload size={12} aria-hidden='true' />
                <span>{t('workspace.skills.importFileBtn')}</span>
              </button>
            </div>
          </div>

          <div className='grid grid-cols-1 gap-2 sm:grid-cols-4'>
            <input
              className='form-input text-center text-sm'
              data-testid='skill-editor-avatar'
              value={formAvatar}
              onChange={(e) => setFormAvatar(e.target.value)}
              placeholder='✨'
            />
            <input
              className='form-input sm:col-span-3'
              data-testid='skill-editor-name'
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder={t('workspace.skills.namePlaceholder')}
            />
          </div>

          <div className='flex flex-wrap gap-1.5'>
            {SKILL_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type='button'
                onClick={() => setFormCategory(cat)}
                className={`jngc-cat ${formCategory === cat ? 'active' : ''}`}
              >
                {t(`workspace.skills.categories.${cat}`)}
              </button>
            ))}
          </div>

          <input
            className='form-input w-full'
            data-testid='skill-editor-desc'
            value={formDesc}
            onChange={(e) => setFormDesc(e.target.value)}
            placeholder={t('workspace.skills.descPlaceholder')}
          />

          <div className='space-y-1.5'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <span className='font-medium'>
                {t('workspace.skills.contentLabel')} (
                {formatNumber(formContent.length, locale)} /{' '}
                {formatNumber(50_000, locale)})
              </span>
              <div className='flex items-center gap-1.5'>
                {prePolishContent !== null ? (
                  <button
                    type='button'
                    className='secondary-button !px-2.5 !py-1 !text-[11px]'
                    data-testid='skill-polish-undo-btn'
                    onClick={handleUndoPolish}
                  >
                    <Undo2 size={12} aria-hidden='true' />
                    <span>{t('workspace.skills.undoPolishBtn')}</span>
                  </button>
                ) : null}
                <button
                  type='button'
                  className='secondary-button !px-2.5 !py-1 !text-[11px]'
                  data-testid='skill-polish-btn'
                  disabled={polishing || !formContent.trim()}
                  onClick={() => void handlePolish()}
                >
                  <Wand2 size={12} className='text-purple-400' aria-hidden='true' />
                  <span>{t('workspace.skills.aiPolishBtn')}</span>
                </button>
              </div>
            </div>
            <textarea
              data-testid='skill-editor-content'
              className='form-textarea min-h-[160px] w-full font-mono text-xs'
              value={formContent}
              onChange={(e) => setFormContent(e.target.value)}
              placeholder={t('workspace.skills.contentPlaceholder')}
            />
          </div>

          <div className='space-y-1.5'>
            <span className='font-medium'>
              {t('workspace.skills.requiredToolsLabel')}
            </span>
            <div className='flex flex-wrap gap-1.5'>
              {allToolOptions.map((opt) => {
                const selected = formTools.includes(opt.key)
                return (
                  <button
                    key={opt.key}
                    type='button'
                    onClick={() =>
                      setFormTools((prev) =>
                        prev.includes(opt.key)
                          ? prev.filter((k) => k !== opt.key)
                          : [...prev, opt.key]
                      )
                    }
                    className={`jngc-cat inline-flex items-center gap-1 ${selected ? 'active' : ''}`}
                  >
                    {opt.paid ? (
                      <DollarSign
                        size={10}
                        className='text-amber-500'
                        aria-hidden='true'
                      />
                    ) : null}
                    <span>
                      {t(`workspace.advancedSettings.items.${opt.key}.label`)}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className='mowan-workspace-card space-y-2 rounded-xl border p-3'>
            <div className='flex items-center justify-between gap-2'>
              <div>
                <div className='font-medium'>
                  {t('workspace.skills.publicShareLabel')}
                </div>
                <div className='mowan-workspace-muted text-[11px]'>
                  {t('workspace.skills.publicShareDesc')}
                </div>
              </div>
              <Switch
                data-testid='skill-editor-public'
                checked={formIsPublic}
                onCheckedChange={(v) => {
                  setFormIsPublic(v)
                  if (!v) setFormCheckOnly(false)
                }}
              />
            </div>

            {formIsPublic ? (
              <div className='border-border/50 flex items-center justify-between gap-2 border-t pt-2'>
                <div>
                  <div className='font-medium'>
                    {t('workspace.skills.checkOnlyLabel')}
                  </div>
                  <div className='mowan-workspace-muted text-[11px]'>
                    {t('workspace.skills.checkOnlyDesc')}
                  </div>
                </div>
                <Switch
                  data-testid='skill-editor-check-only'
                  checked={formCheckOnly}
                  onCheckedChange={setFormCheckOnly}
                />
              </div>
            ) : null}
          </div>
        </div>
      </PrototypeDialog>

      {/* Import Overwrite vs Append Confirmation Modal */}
      <PrototypeDialog
        open={pendingImport !== null}
        onOpenChange={(next) => {
          if (!next) setPendingImport(null)
        }}
        title={t('workspace.skills.importConflictTitle')}
        description={t('workspace.skills.importConflictDesc')}
        contentClassName='sm:max-w-md'
        footer={
          <>
            <button
              type='button'
              className='secondary-button'
              onClick={() => setPendingImport(null)}
            >
              {t('workspace.common.cancel')}
            </button>
            <button
              type='button'
              className='secondary-button'
              data-testid='skill-import-append-btn'
              onClick={() => {
                if (pendingImport) applyParsedImport(pendingImport, 'append')
              }}
            >
              {t('workspace.skills.importAppendBtn')}
            </button>
            <button
              type='button'
              className='primary-button'
              data-testid='skill-import-overwrite-btn'
              onClick={() => {
                if (pendingImport) applyParsedImport(pendingImport, 'overwrite')
              }}
            >
              {t('workspace.skills.importOverwriteBtn')}
            </button>
          </>
        }
      >
        <div
          data-testid='skill-import-conflict-preview'
          className='bg-muted/40 max-h-40 overflow-y-auto rounded-lg p-2.5 font-mono text-[11px] whitespace-pre-wrap'
        >
          {pendingImport?.content.slice(0, 500)}
        </div>
      </PrototypeDialog>

      {/* Community Skill Report Modal */}
      <PrototypeDialog
        open={reportTarget !== null}
        onOpenChange={(next) => {
          if (!next) setReportTarget(null)
        }}
        title={t('workspace.skills.reportDialogTitle')}
        description={reportTarget?.name}
        contentClassName='sm:max-w-md'
        footer={
          <>
            <button
              type='button'
              className='secondary-button'
              onClick={() => setReportTarget(null)}
            >
              {t('workspace.common.cancel')}
            </button>
            <button
              type='button'
              className='primary-button danger-button'
              data-testid='skill-report-submit-btn'
              disabled={submittingReport}
              onClick={() => void handleSubmitReport()}
            >
              {t('workspace.skills.reportSubmitBtn')}
            </button>
          </>
        }
      >
        <div className='space-y-3 text-xs'>
          <div className='flex flex-wrap gap-1.5'>
            {(['spam', 'harmful', 'copyright', 'other'] as const).map((r) => (
              <button
                key={r}
                type='button'
                onClick={() => setReportReason(r)}
                className={`jngc-cat ${reportReason === r ? 'active' : ''}`}
              >
                {t(`workspace.skills.reportReasons.${r}`)}
              </button>
            ))}
          </div>
          <textarea
            className='form-textarea min-h-[80px] w-full text-xs'
            value={reportDetail}
            onChange={(e) => setReportDetail(e.target.value)}
            placeholder={t('workspace.skills.reportDetailPlaceholder')}
          />
        </div>
      </PrototypeDialog>
    </>
  )
}
