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
  Crown,
  DollarSign,
  Flag,
  Lock,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  Wand2,
  Wrench,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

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

function skillCardBorderClass(
  isResident: boolean,
  isOnDemand: boolean
): string {
  if (isResident) return 'border-amber-500/70 bg-amber-500/5'
  if (isOnDemand) return 'border-sky-500/70 bg-sky-500/5'
  return 'border-border'
}

/**
 * Full Skills Plaza Dialog (A19):
 * - 4 sources (All / Official / Mine / Community), 10 category chips, search, 3 community sorts
 * - Instant 1 Resident (<=30k chars) + up to 30 On-Demand (<=50k chars) activation (no Save button!)
 * - Free vs Paid ($) tool dependency split:
 *   - Only free tools missing -> 1-click "Enable & Activate" dialog
 *   - Any `$` paid model-billed tool missing -> warns & redirects to Advanced Settings (NEVER auto-enables!)
 * - Create/Edit Skill with AI Polish + 1-Click Undo (`撤销润色`), `.md/.txt/.zip` drag/click import
 *   with Overwrite/Append modal & truncation warning, Public/`仅可勾选` (`check_only`), and Abuse Reporting!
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

  // Dependency split prompts
  const [freeDepPrompt, setFreeDepPrompt] = useState<{
    skill: WorkspaceSkillItem
    mode: 'resident' | 'on_demand'
    missingFree: string[]
  } | null>(null)
  const [paidDepPrompt, setPaidDepPrompt] = useState<{
    skill: WorkspaceSkillItem
    missingPaid: string[]
  } | null>(null)

  // Create / Edit form dialog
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

  // AI Polish + 1-Click Undo snapshot
  const [polishing, setPolishing] = useState(false)
  const [prePolishContent, setPrePolishContent] = useState<string | null>(null)

  // Import overwrite/append modal
  const [pendingImport, setPendingImport] = useState<SkillImportParsed | null>(
    null
  )
  const importInputRef = useRef<HTMLInputElement>(null)

  // Abuse report modal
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
      // Paid ($) tools NEVER auto-enable silently -> direct user to Advanced Settings!
      if (res.requires_paid_settings && res.missing_paid_tools.length > 0) {
        setPaidDepPrompt({
          skill,
          missingPaid: res.missing_paid_tools,
        })
        return
      }
      // Free tools missing -> offer 1-click auto-enable confirmation!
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
        // Editor already has text -> pop Overwrite / Append dialog!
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
      <Dialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title={
          <div className='flex flex-wrap items-center justify-between gap-2 pr-6'>
            <span className='inline-flex items-center gap-2'>
              <Sparkles className='size-4 text-sky-500' aria-hidden='true' />
              <span>{t('workspace.skills.dialogTitle')}</span>
              <Badge variant='secondary' className='text-[10px]'>
                {t('workspace.skills.activeSummaryBadge', {
                  resident: activeSummary.resident ? 1 : 0,
                  onDemand: formatNumber(activeSummary.on_demand_count, locale),
                  maxOnDemand: formatNumber(
                    activeSummary.max_on_demand,
                    locale
                  ),
                })}
              </Badge>
            </span>
            <Button
              type='button'
              size='sm'
              data-testid='skills-create-btn'
              onClick={openCreateEditor}
              className='h-7 gap-1 rounded-full px-3 text-xs'
            >
              <Plus className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.skills.createBtn')}</span>
            </Button>
          </div>
        }
        description={t('workspace.skills.dialogDesc')}
        contentClassName='sm:max-w-4xl'
        contentHeight='72vh'
      >
        <div className='space-y-3 text-xs'>
          {/* Source Tabs (4 sources) + Search + Community Sort (3 sorts) */}
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='flex flex-wrap items-center gap-1'>
              {(['all', 'official', 'mine', 'community'] as const).map(
                (src) => (
                  <Button
                    key={src}
                    type='button'
                    size='sm'
                    variant={source === src ? 'default' : 'outline'}
                    data-testid={`skills-source-${src}`}
                    onClick={() => setSource(src)}
                    className='h-7 rounded-full px-3 text-xs'
                  >
                    {t(`workspace.skills.sources.${src}`)}
                  </Button>
                )
              )}
            </div>

            <div className='flex flex-wrap items-center gap-2'>
              <div className='relative w-48'>
                <Search
                  className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2'
                  aria-hidden='true'
                />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('workspace.skills.searchPlaceholder')}
                  className='h-7 pl-8 text-xs'
                />
              </div>

              <div className='flex items-center gap-1'>
                {(['composite', 'latest', 'most_installed'] as const).map(
                  (order) => (
                    <button
                      key={order}
                      type='button'
                      data-testid={`skills-sort-${order}`}
                      onClick={() => setSortBy(order)}
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[11px] transition-colors',
                        sortBy === order
                          ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                          : 'border-border text-muted-foreground hover:bg-accent'
                      )}
                    >
                      {t(`workspace.skills.sort.${order}`)}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>

          {/* 10 Category Chips */}
          <div className='flex flex-wrap gap-1.5'>
            <button
              type='button'
              onClick={() => setCategory('all')}
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-[11px] transition-colors',
                category === 'all'
                  ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                  : 'border-border text-muted-foreground hover:bg-accent'
              )}
            >
              {t('workspace.skills.categories.all')}
            </button>
            {SKILL_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type='button'
                data-testid={`skills-cat-${cat}`}
                onClick={() => setCategory(cat)}
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[11px] transition-colors',
                  category === cat
                    ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                    : 'border-border text-muted-foreground hover:bg-accent'
                )}
              >
                {t(`workspace.skills.categories.${cat}`)}
              </button>
            ))}
          </div>

          {/* Skills Grid */}
          {loading && skills.length === 0 && (
            <div className='text-muted-foreground py-8 text-center'>
              {t('workspace.skills.loading')}
            </div>
          )}
          {(!loading || skills.length > 0) && skills.length === 0 && (
            <div className='border-border text-muted-foreground rounded-xl border border-dashed p-8 text-center'>
              {t('workspace.skills.emptyState')}
            </div>
          )}
          {skills.length > 0 && (
            <div className='grid grid-cols-1 gap-2.5 md:grid-cols-2'>
              {skills.map((skill) => {
                const isResident = skill.active_mode === 'resident'
                const isOnDemand = skill.active_mode === 'on_demand'
                return (
                  <article
                    key={skill.id}
                    data-testid={`skill-card-${skill.id}`}
                    className={cn(
                      'bg-card flex flex-col justify-between gap-2.5 rounded-2xl border p-3.5 transition-colors',
                      skillCardBorderClass(isResident, isOnDemand)
                    )}
                  >
                    <div className='space-y-2'>
                      <div className='flex items-start justify-between gap-2'>
                        <div className='flex min-w-0 items-center gap-2'>
                          <span className='bg-muted flex size-8 shrink-0 items-center justify-center rounded-xl text-base'>
                            {skill.avatar || '✨'}
                          </span>
                          <div className='min-w-0'>
                            <div className='flex flex-wrap items-center gap-1.5'>
                              <h3 className='truncate font-semibold'>
                                {skill.name}
                              </h3>
                              <Badge
                                variant='secondary'
                                className='px-1.5 py-0 text-[10px]'
                              >
                                {t(
                                  `workspace.skills.categories.${skill.category}`
                                )}
                              </Badge>
                              {skill.check_only ? (
                                <Badge
                                  variant='outline'
                                  data-testid={`skill-check-only-${skill.id}`}
                                  className='gap-0.5 px-1.5 py-0 text-[10px]'
                                >
                                  <Lock
                                    className='size-2.5'
                                    aria-hidden='true'
                                  />
                                  <span>
                                    {t('workspace.skills.checkOnlyBadge')}
                                  </span>
                                </Badge>
                              ) : null}
                            </div>
                            <div className='text-muted-foreground text-[11px]'>
                              {skill.author_name ||
                                t(
                                  `workspace.skills.sources.${skill.source}`
                                )}{' '}
                              ·{' '}
                              {t('workspace.skills.installCountLabel', {
                                count: formatNumber(
                                  skill.install_count,
                                  locale
                                ),
                              })}
                            </div>
                          </div>
                        </div>

                        <div className='flex shrink-0 items-center gap-1'>
                          {skill.is_owner && (
                            <>
                              <Button
                                type='button'
                                size='icon'
                                variant='ghost'
                                className='size-6'
                                aria-label={t('workspace.skills.editAria')}
                                onClick={() => openEditEditor(skill)}
                              >
                                <Pencil className='size-3' aria-hidden='true' />
                              </Button>
                              <Button
                                type='button'
                                size='icon'
                                variant='ghost'
                                className='text-muted-foreground hover:text-destructive size-6'
                                aria-label={t('workspace.skills.deleteAria')}
                                onClick={() =>
                                  void deleteWorkspaceSkill(skill.id).then(
                                    () => void loadSkills()
                                  )
                                }
                              >
                                <Trash2 className='size-3' aria-hidden='true' />
                              </Button>
                            </>
                          )}
                          {!skill.is_owner && skill.source !== 'official' && (
                            <Button
                              type='button'
                              size='icon'
                              variant='ghost'
                              className='text-muted-foreground hover:text-destructive size-6'
                              data-testid={`skill-report-btn-${skill.id}`}
                              aria-label={t('workspace.skills.reportAria')}
                              onClick={() => setReportTarget(skill)}
                            >
                              <Flag className='size-3' aria-hidden='true' />
                            </Button>
                          )}
                        </div>
                      </div>

                      <p className='text-muted-foreground line-clamp-2 leading-relaxed'>
                        {skill.description}
                      </p>

                      {skill.content_hidden ? (
                        <p
                          data-testid={`skill-content-hidden-${skill.id}`}
                          className='text-muted-foreground bg-muted/40 rounded-lg px-2 py-1 text-[11px] italic'
                        >
                          {t('workspace.skills.checkOnlyHiddenNotice')}
                        </p>
                      ) : null}

                      {/* Required tool chips (free vs $ paid marker) */}
                      {skill.required_tools.length > 0 ? (
                        <div className='flex flex-wrap gap-1'>
                          {skill.required_tools.map((tk) => {
                            const isPaid = (
                              PAID_SKILL_TOOL_KEYS as readonly string[]
                            ).includes(tk)
                            return (
                              <Badge
                                key={tk}
                                variant={isPaid ? 'outline' : 'secondary'}
                                className={cn(
                                  'gap-0.5 px-1.5 py-0 text-[10px]',
                                  isPaid &&
                                    'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                )}
                              >
                                {isPaid ? (
                                  <DollarSign
                                    className='size-2.5'
                                    aria-hidden='true'
                                  />
                                ) : null}
                                <span>
                                  {t(
                                    `workspace.advancedSettings.items.${tk}.label`
                                  )}
                                </span>
                              </Badge>
                            )
                          })}
                        </div>
                      ) : null}
                    </div>

                    {/* Instant Resident / On-Demand Toggle Actions (no Save button!) */}
                    <div className='border-border/50 flex flex-wrap items-center justify-end gap-1.5 border-t pt-2'>
                      <Button
                        type='button'
                        size='sm'
                        variant={isOnDemand ? 'default' : 'outline'}
                        data-testid={`skill-ondemand-btn-${skill.id}`}
                        onClick={() =>
                          isOnDemand
                            ? void handleDeactivate(skill)
                            : void handleActivate(skill, 'on_demand')
                        }
                        className='h-7 gap-1 rounded-full px-2.5 text-[11px]'
                      >
                        {isOnDemand ? (
                          <Check className='size-3' aria-hidden='true' />
                        ) : null}
                        <span>
                          {isOnDemand
                            ? t('workspace.skills.onDemandActiveBtn')
                            : t('workspace.skills.enableOnDemandBtn')}
                        </span>
                      </Button>

                      <Button
                        type='button'
                        size='sm'
                        variant={isResident ? 'default' : 'outline'}
                        data-testid={`skill-resident-btn-${skill.id}`}
                        onClick={() =>
                          isResident
                            ? void handleDeactivate(skill)
                            : void handleActivate(skill, 'resident')
                        }
                        className='h-7 gap-1 rounded-full px-2.5 text-[11px]'
                      >
                        <Crown
                          className='size-3 text-amber-500'
                          aria-hidden='true'
                        />
                        <span>
                          {isResident
                            ? t('workspace.skills.residentActiveBtn')
                            : t('workspace.skills.setResidentBtn')}
                        </span>
                      </Button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </Dialog>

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

      {/* Paid ($) Model-Billed Tools Missing -> Redirect to Advanced Settings (NEVER auto-enable!) */}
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

      {/* Create / Edit Skill Modal (with AI Polish + Undo & .md/.txt/.zip Drag/Click Import) */}
      <Dialog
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
          <div className='flex items-center justify-end gap-2'>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={() => setEditorOpen(false)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              size='sm'
              data-testid='skill-editor-save-btn'
              disabled={savingSkill || !formName.trim() || !formContent.trim()}
              onClick={() => void handleSaveSkill()}
            >
              {t('workspace.skills.saveSkillBtn')}
            </Button>
          </div>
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
          {/* Import Dropzone (.md / .txt / .zip) */}
          <div className='border-border bg-muted/30 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-3 py-2'>
            <span className='text-muted-foreground text-[11px]'>
              {t('workspace.skills.importDropHint')}
            </span>
            <div>
              <input
                ref={importInputRef}
                data-testid='skill-import-file-input'
                type='file'
                accept='.md,.txt,.zip'
                className='hidden'
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handleImportFile(file)
                  e.target.value = ''
                }}
              />
              <Button
                type='button'
                size='sm'
                variant='outline'
                onClick={() => importInputRef.current?.click()}
                className='h-7 gap-1 text-[11px]'
              >
                <Upload className='size-3' aria-hidden='true' />
                <span>{t('workspace.skills.importFileBtn')}</span>
              </Button>
            </div>
          </div>

          <div className='grid grid-cols-1 gap-2 sm:grid-cols-4'>
            <Input
              data-testid='skill-editor-avatar'
              value={formAvatar}
              onChange={(e) => setFormAvatar(e.target.value)}
              placeholder='✨'
              className='h-8 text-center text-sm'
            />
            <Input
              data-testid='skill-editor-name'
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder={t('workspace.skills.namePlaceholder')}
              className='h-8 text-xs sm:col-span-3'
            />
          </div>

          <div className='flex flex-wrap gap-1'>
            {SKILL_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type='button'
                onClick={() => setFormCategory(cat)}
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[11px]',
                  formCategory === cat
                    ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                    : 'border-border text-muted-foreground'
                )}
              >
                {t(`workspace.skills.categories.${cat}`)}
              </button>
            ))}
          </div>

          <Input
            data-testid='skill-editor-desc'
            value={formDesc}
            onChange={(e) => setFormDesc(e.target.value)}
            placeholder={t('workspace.skills.descPlaceholder')}
            className='h-8 text-xs'
          />

          {/* Skill Prompt Content + AI Polish + 1-Click Undo */}
          <div className='space-y-1.5'>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <span className='font-medium'>
                {t('workspace.skills.contentLabel')} (
                {formatNumber(formContent.length, locale)} /{' '}
                {formatNumber(50_000, locale)})
              </span>
              <div className='flex items-center gap-1.5'>
                {prePolishContent !== null ? (
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    data-testid='skill-polish-undo-btn'
                    onClick={handleUndoPolish}
                    className='h-7 gap-1 text-[11px]'
                  >
                    <Undo2 className='size-3' aria-hidden='true' />
                    <span>{t('workspace.skills.undoPolishBtn')}</span>
                  </Button>
                ) : null}
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  data-testid='skill-polish-btn'
                  disabled={polishing || !formContent.trim()}
                  onClick={() => void handlePolish()}
                  className='h-7 gap-1 text-[11px]'
                >
                  <Wand2
                    className='size-3 text-purple-500'
                    aria-hidden='true'
                  />
                  <span>{t('workspace.skills.aiPolishBtn')}</span>
                </Button>
              </div>
            </div>
            <Textarea
              data-testid='skill-editor-content'
              value={formContent}
              onChange={(e) => setFormContent(e.target.value)}
              placeholder={t('workspace.skills.contentPlaceholder')}
              className='min-h-[160px] font-mono text-xs'
            />
          </div>

          {/* Required Tools Selection */}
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
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px]',
                      selected
                        ? 'border-sky-500 bg-sky-500/15 font-medium text-sky-600 dark:text-sky-300'
                        : 'border-border text-muted-foreground'
                    )}
                  >
                    {opt.paid ? (
                      <DollarSign
                        className='size-2.5 text-amber-500'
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

          {/* Public Sharing & Check-Only (`仅可勾选`) Toggles */}
          <div className='border-border/60 space-y-2 rounded-xl border p-3'>
            <div className='flex items-center justify-between gap-2'>
              <div>
                <div className='font-medium'>
                  {t('workspace.skills.publicShareLabel')}
                </div>
                <div className='text-muted-foreground text-[11px]'>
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
                  <div className='text-muted-foreground text-[11px]'>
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
      </Dialog>

      {/* Import Overwrite vs Append Confirmation Modal */}
      <Dialog
        open={pendingImport !== null}
        onOpenChange={(next) => {
          if (!next) setPendingImport(null)
        }}
        title={t('workspace.skills.importConflictTitle')}
        description={t('workspace.skills.importConflictDesc')}
        contentClassName='sm:max-w-md'
        footer={
          <div className='flex items-center justify-end gap-2'>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={() => setPendingImport(null)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              variant='outline'
              size='sm'
              data-testid='skill-import-append-btn'
              onClick={() => {
                if (pendingImport) applyParsedImport(pendingImport, 'append')
              }}
            >
              {t('workspace.skills.importAppendBtn')}
            </Button>
            <Button
              type='button'
              size='sm'
              data-testid='skill-import-overwrite-btn'
              onClick={() => {
                if (pendingImport) applyParsedImport(pendingImport, 'overwrite')
              }}
            >
              {t('workspace.skills.importOverwriteBtn')}
            </Button>
          </div>
        }
      >
        <div
          data-testid='skill-import-conflict-preview'
          className='bg-muted/40 max-h-40 overflow-y-auto rounded-lg p-2.5 font-mono text-[11px] whitespace-pre-wrap'
        >
          {pendingImport?.content.slice(0, 500)}
        </div>
      </Dialog>

      {/* Community Skill Report Modal */}
      <Dialog
        open={reportTarget !== null}
        onOpenChange={(next) => {
          if (!next) setReportTarget(null)
        }}
        title={t('workspace.skills.reportDialogTitle')}
        description={reportTarget?.name}
        contentClassName='sm:max-w-md'
        footer={
          <div className='flex items-center justify-end gap-2'>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={() => setReportTarget(null)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              variant='destructive'
              size='sm'
              data-testid='skill-report-submit-btn'
              disabled={submittingReport}
              onClick={() => void handleSubmitReport()}
            >
              {t('workspace.skills.reportSubmitBtn')}
            </Button>
          </div>
        }
      >
        <div className='space-y-3 text-xs'>
          <div className='flex flex-wrap gap-1.5'>
            {(['spam', 'harmful', 'copyright', 'other'] as const).map((r) => (
              <button
                key={r}
                type='button'
                onClick={() => setReportReason(r)}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-xs',
                  reportReason === r
                    ? 'border-destructive bg-destructive/10 text-destructive font-medium'
                    : 'border-border text-muted-foreground'
                )}
              >
                {t(`workspace.skills.reportReasons.${r}`)}
              </button>
            ))}
          </div>
          <Textarea
            value={reportDetail}
            onChange={(e) => setReportDetail(e.target.value)}
            placeholder={t('workspace.skills.reportDetailPlaceholder')}
            className='min-h-[80px] text-xs'
          />
        </div>
      </Dialog>
    </>
  )
}
