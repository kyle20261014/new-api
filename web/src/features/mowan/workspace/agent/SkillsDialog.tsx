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
import { QueryClientContext } from '@tanstack/react-query'
import {
  ArrowLeft,
  Check,
  Copy,
  DollarSign,
  Download,
  FileDown,
  Flag,
  ImagePlus,
  Loader2,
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
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { getWorkspaceModels, uploadWorkspaceCatalogAsset } from '../api'
import { PrototypeDialog } from '../components/shared'
import type { WorkspaceBootstrapData, WorkspaceModelItem } from '../types'
import {
  activateWorkspaceSkill,
  createWorkspaceSkill,
  deactivateWorkspaceSkill,
  deleteWorkspaceSkill,
  dispatchOpenAdvancedSettings,
  installWorkspaceSkill,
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
  chatModels?: WorkspaceModelItem[]
  onActiveSkillsChanged?: (summary: ActiveSkillsSummary) => void
}

function buildSkillMarkdownExport(skill: WorkspaceSkillItem): string {
  const escapeYaml = (raw: string) =>
    `"${raw.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll(/\r?\n/g, ' ')}"`
  const lines = [
    '---',
    `name: ${escapeYaml(skill.name)}`,
    `category: ${escapeYaml(skill.category || 'writing')}`,
  ]
  if (skill.description?.trim()) {
    lines.push(`description: ${escapeYaml(skill.description.trim())}`)
  }
  if ((skill.required_tools ?? []).length > 0) {
    lines.push(
      `required_tools: [${skill.required_tools.map((tool) => escapeYaml(tool)).join(', ')}]`
    )
  }
  lines.push('---', '', skill.content.trim(), '')
  return lines.join('\n')
}

function sanitizeExportFilename(name: string): string {
  const cleaned = name
    .trim()
    .replaceAll(/[\\/:*?"<>|]/g, '-')
    .replaceAll(/\s+/g, '-')
    .slice(0, 64)
  return `${cleaned || 'skill'}.md`
}

type SkillsPanelView = 'list' | 'editor'
type SkillTargetMode = 'on_demand' | 'resident'

function resolveSkillMarkClass(
  isResident: boolean,
  isOnDemand: boolean
): string {
  if (isResident) return 'is-resident'
  if (isOnDemand) return 'is-check'
  return 'is-empty'
}

function isAvatarImageUrl(value: string | undefined): boolean {
  if (!value) return false
  const trimmed = value.trim()
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  )
}

function normalizeSkillSourceTag(
  source: WorkspaceSkillItem['source']
): 'official' | 'mine' | 'community' {
  if (source === 'official') return 'official'
  if (source === 'community') return 'community'
  return 'mine'
}

/**
 * Prototype-exact Skills Plaza Dialog (`.source-skills-portal.jngc-panel` with in-place
 * list / create-edit `.jngc-form` / detail `.jngc-content-view` views) matching 雪狼AI
 * `JiNengGuangChang.vue`, while preserving 100% of real backend skill activation,
 * free vs `$` paid dependency split, AI Polish + 1-click Undo, `.md/.txt/.zip` import
 * with conflict resolution, avatar upload, `check_only` protection, and reporting (A19).
 */
export function SkillsDialog(props: SkillsDialogProps) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useContext(QueryClientContext)

  const [panelView, setPanelView] = useState<SkillsPanelView>('list')
  const [detailSkillId, setDetailSkillId] = useState<string | null>(null)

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

  const [editingSkillId, setEditingSkillId] = useState<string | null>(null)
  const [formName, setFormName] = useState('')
  const [formAvatar, setFormAvatar] = useState('')
  const [formTargetMode, setFormTargetMode] =
    useState<SkillTargetMode>('on_demand')
  const [formCategory, setFormCategory] = useState('writing')
  const [formDesc, setFormDesc] = useState('')
  const [formContent, setFormContent] = useState('')
  const [formTools, setFormTools] = useState<string[]>([])
  const [formIsPublic, setFormIsPublic] = useState(false)
  const [formCheckOnly, setFormCheckOnly] = useState(false)
  const [savingSkill, setSavingSkill] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [dragActive, setDragActive] = useState(false)

  const [polishing, setPolishing] = useState(false)
  const [prePolishContent, setPrePolishContent] = useState<string | null>(null)
  const [polishModel, setPolishModel] = useState(props.activeModelName ?? '')
  const [fetchedChatModels, setFetchedChatModels] = useState<
    WorkspaceModelItem[]
  >([])
  const [failedAuthorAvatars, setFailedAuthorAvatars] = useState<
    Record<string, boolean>
  >({})

  const [pendingImport, setPendingImport] = useState<SkillImportParsed | null>(
    null
  )
  const importInputRef = useRef<HTMLInputElement>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  const [deleteTarget, setDeleteTarget] = useState<WorkspaceSkillItem | null>(
    null
  )
  const [deletingSkill, setDeletingSkill] = useState(false)
  const [installingId, setInstallingId] = useState<string | null>(null)

  const [reportTarget, setReportTarget] = useState<WorkspaceSkillItem | null>(
    null
  )
  const [reportReason, setReportReason] = useState('spam')
  const [reportDetail, setReportDetail] = useState('')
  const [submittingReport, setSubmittingReport] = useState(false)

  const syncActiveSkillsCache = useCallback(
    (summary?: ActiveSkillsSummary) => {
      if (summary) {
        queryClient?.setQueryData(
          ['workspace', 'agent', 'active-skills'],
          summary
        )
      }
      void queryClient?.invalidateQueries({
        queryKey: ['workspace', 'agent', 'active-skills'],
      })
    },
    [queryClient]
  )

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
            sort: source === 'community' ? sortBy : undefined,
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
    if (!props.open) {
      setPanelView('list')
      setDetailSkillId(null)
      setPendingImport(null)
      setDeleteTarget(null)
      setReportTarget(null)
      setDragActive(false)
      return
    }
    const controller = new AbortController()
    void loadSkills(controller.signal)
    return () => controller.abort()
  }, [props.open, loadSkills])

  const cachedChatModels = useMemo(() => {
    if (props.chatModels && props.chatModels.length > 0) {
      return props.chatModels.filter((m) => m.category === 'chat')
    }
    const bootstrap = queryClient?.getQueryData<WorkspaceBootstrapData>([
      'workspace',
      'bootstrap',
    ])
    if (bootstrap?.models?.length) {
      return bootstrap.models.filter((m) => m.category === 'chat')
    }
    return []
  }, [props.chatModels, queryClient])

  useEffect(() => {
    if (
      !props.open ||
      panelView !== 'editor' ||
      cachedChatModels.length > 0 ||
      fetchedChatModels.length > 0
    ) {
      return
    }
    const controller = new AbortController()
    void getWorkspaceModels(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return
        const chats = (res.items ?? []).filter((m) => m.category === 'chat')
        if (chats.length > 0) {
          setFetchedChatModels(chats)
        }
      })
      .catch(() => {
        // Fallback silently to activeModelName if model catalog is unavailable.
      })
    return () => controller.abort()
  }, [props.open, panelView, cachedChatModels.length, fetchedChatModels.length])

  const polishModelOptions = useMemo(() => {
    const sourceModels =
      cachedChatModels.length > 0 ? cachedChatModels : fetchedChatModels
    const opts: Array<{ model_name: string; label: string }> = []
    const seen = new Set<string>()
    for (const m of sourceModels) {
      if (!m.model_name || seen.has(m.model_name)) continue
      seen.add(m.model_name)
      opts.push({
        model_name: m.model_name,
        label: m.display_name || m.model_name,
      })
    }
    if (props.activeModelName && !seen.has(props.activeModelName)) {
      opts.unshift({
        model_name: props.activeModelName,
        label: props.activeModelName,
      })
    }
    return opts
  }, [cachedChatModels, fetchedChatModels, props.activeModelName])

  const detailSkill = useMemo(
    () =>
      detailSkillId
        ? (skills.find((item) => item.id === detailSkillId) ?? null)
        : null,
    [skills, detailSkillId]
  )

  const residentLimit = activeSummary.resident_limit || 30_000
  const isOverResidentLimit = (skill: WorkspaceSkillItem) =>
    !skill.content_hidden && [...(skill.content || '')].length > residentLimit

  const contentLimit =
    formTargetMode === 'resident'
      ? residentLimit
      : activeSummary.on_demand_max_len || 50_000
  const contentOverLimit = formContent.length > contentLimit

  const handleActivate = async (
    skill: WorkspaceSkillItem,
    mode: 'resident' | 'on_demand',
    autoEnableFree = false
  ) => {
    if (mode === 'resident' && isOverResidentLimit(skill)) {
      toast.warning(
        t('workspace.skills.residentOverLimitTitle', {
          max: formatNumber(residentLimit, locale),
        })
      )
      return
    }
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
        syncActiveSkillsCache(res.active)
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
      syncActiveSkillsCache(active)
      toast.success(
        t('workspace.skills.deactivatedToast', { name: skill.name })
      )
      void loadSkills()
    } catch (err) {
      handleServerError(err)
    }
  }

  const handleConfirmDeleteSkill = async () => {
    if (!deleteTarget || deletingSkill) return
    setDeletingSkill(true)
    try {
      await deleteWorkspaceSkill(deleteTarget.id)
      toast.success(t('workspace.skills.deletedToast'))
      if (detailSkillId === deleteTarget.id) {
        setDetailSkillId(null)
      }
      setDeleteTarget(null)
      syncActiveSkillsCache()
      void loadSkills()
    } catch (err) {
      handleServerError(err)
    } finally {
      setDeletingSkill(false)
    }
  }

  const handleInstallSkill = async (skill: WorkspaceSkillItem) => {
    if (installingId || skill.check_only || skill.is_owner) return
    setInstallingId(skill.id)
    try {
      await installWorkspaceSkill(skill.id)
      toast.success(t('workspace.skills.installedToast', { name: skill.name }))
      syncActiveSkillsCache()
      void loadSkills()
    } catch (err) {
      handleServerError(err)
    } finally {
      setInstallingId(null)
    }
  }

  const openCreateEditor = () => {
    setDetailSkillId(null)
    setEditingSkillId(null)
    setFormName('')
    setFormAvatar('')
    setFormTargetMode('on_demand')
    setFormCategory('writing')
    setFormDesc('')
    setFormContent('')
    setFormTools([])
    setFormIsPublic(false)
    setFormCheckOnly(false)
    setPrePolishContent(null)
    setPolishModel(
      props.activeModelName || polishModelOptions[0]?.model_name || ''
    )
    setDragActive(false)
    setPanelView('editor')
  }

  const openEditEditor = (skill: WorkspaceSkillItem) => {
    setDetailSkillId(null)
    setEditingSkillId(skill.id)
    setFormName(skill.name)
    setFormAvatar(skill.avatar === '✨' ? '' : skill.avatar || '')
    setFormTargetMode(
      skill.active_mode === 'resident' ? 'resident' : 'on_demand'
    )
    setFormCategory(skill.category || 'writing')
    setFormDesc(skill.description || '')
    setFormContent(skill.content || '')
    setFormTools(skill.required_tools ?? [])
    setFormIsPublic(skill.is_public)
    setFormCheckOnly(skill.check_only)
    setPrePolishContent(null)
    setPolishModel(
      props.activeModelName || polishModelOptions[0]?.model_name || ''
    )
    setDragActive(false)
    setPanelView('editor')
  }

  const closeEditor = () => {
    setPendingImport(null)
    setDragActive(false)
    setPanelView('list')
  }

  const openDetail = (skill: WorkspaceSkillItem) => {
    setDetailSkillId(skill.id)
  }

  const closeDetail = () => {
    setDetailSkillId(null)
  }

  const handleAvatarUpload = async (file: File) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
    if (!file.type || !allowed.includes(file.type.toLowerCase())) {
      toast.error(t('workspace.skills.avatarInvalidTypeToast'))
      return
    }
    setUploadingAvatar(true)
    try {
      const uploaded = await uploadWorkspaceCatalogAsset(file)
      setFormAvatar(uploaded.preview_url || uploaded.url)
      toast.success(t('workspace.skills.avatarUploadSuccessToast'))
    } catch (err) {
      handleServerError(err)
    } finally {
      setUploadingAvatar(false)
    }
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
    if (parsed.avatar && parsed.avatar !== '✨') {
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
    const exceededAppendLimit = combined.length > contentLimit
    setFormContent(
      exceededAppendLimit ? combined.slice(0, contentLimit) : combined
    )
    if (exceededAppendLimit) {
      toast.warning(
        t('workspace.skills.importTruncatedToast', {
          max: formatNumber(contentLimit, locale),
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
        target_mode: formTargetMode,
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
        model_name: polishModel || props.activeModelName,
        content: snapshotBefore,
        target_mode: formTargetMode,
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

  const handleCopyDetailContent = (skill: WorkspaceSkillItem) => {
    if (skill.content_hidden || (skill.check_only && !skill.is_owner)) return
    void navigator.clipboard?.writeText(skill.content)
    toast.success(t('workspace.skills.copiedContentToast'))
  }

  const handleExportDetailMarkdown = (skill: WorkspaceSkillItem) => {
    if (skill.content_hidden || (skill.check_only && !skill.is_owner)) return
    const md = buildSkillMarkdownExport(skill)
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = sanitizeExportFilename(skill.name)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    toast.success(t('workspace.skills.exportedMdToast'))
  }

  const handleUndoPolish = () => {
    if (prePolishContent === null) return
    setFormContent(prePolishContent)
    setPrePolishContent(null)
    toast.info(t('workspace.skills.polishUndoneToast'))
  }

  const handleSaveSkill = async () => {
    if (
      savingSkill ||
      uploadingAvatar ||
      !formName.trim() ||
      !formContent.trim() ||
      contentOverLimit
    ) {
      return
    }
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
      setPanelView('list')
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

  const activeView: SkillsPanelView = panelView

  let dialogTitle = t('workspace.skills.dialogTitle')
  if (activeView === 'editor') {
    dialogTitle = editingSkillId
      ? t('workspace.skills.editDialogTitle')
      : t('workspace.skills.createDialogTitle')
  }

  let dialogDescription = t('workspace.skills.dialogDesc')
  if (activeView === 'editor') {
    dialogDescription = t('workspace.skills.editorSubtitle')
  }

  const dialogHeaderLeading: React.ReactNode =
    activeView === 'editor' ? (
      <button
        type='button'
        className='jngc-back'
        data-testid='skill-editor-back-btn'
        aria-label={t('workspace.skills.backToPlaza')}
        onClick={closeEditor}
      >
        <ArrowLeft size={15} strokeWidth={2.2} aria-hidden='true' />
      </button>
    ) : undefined

  const dialogHeaderIcon =
    activeView === 'list' ? (
      <span className='jngc-header-icon'>
        <Sparkles size={19} strokeWidth={1.7} aria-hidden='true' />
      </span>
    ) : undefined

  const dialogHeaderActions =
    activeView === 'list' ? (
      <button
        type='button'
        className='jngc-create-btn'
        data-testid='skills-create-btn'
        onClick={openCreateEditor}
      >
        <Plus size={13} strokeWidth={2.4} aria-hidden='true' />{' '}
        {t('workspace.skills.createBtn')}
      </button>
    ) : undefined

  const editorHasAvatarImage = isAvatarImageUrl(formAvatar)

  const renderEditorAvatarPreview = () => {
    if (editorHasAvatarImage) {
      return (
        <>
          <img src={formAvatar} alt='' />
          <span
            className={cn('jngc-avatar-mask', uploadingAvatar && 'is-visible')}
          >
            {uploadingAvatar ? (
              <span className='jngc-spinner small' />
            ) : (
              <Upload size={16} aria-hidden='true' />
            )}
          </span>
        </>
      )
    }
    if (uploadingAvatar) {
      return <span className='jngc-spinner small' />
    }
    if (formAvatar.trim()) {
      return <span className='jngc-avatar-emoji'>{formAvatar.trim()}</span>
    }
    return <ImagePlus size={22} strokeWidth={1.6} aria-hidden='true' />
  }

  return (
    <>
      <PrototypeDialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        closeOnOutsideClick={false}
        title={dialogTitle}
        description={dialogDescription}
        headerLeading={dialogHeaderLeading}
        headerIcon={dialogHeaderIcon}
        headingClassName='jngc-title-group'
        headerActions={dialogHeaderActions}
        titleClassName='jngc-title'
        headerClassName='jngc-header'
        closeClassName='jngc-close'
        contentClassName='source-skills-portal jngc-panel'
        bodyClassName='skills-body'
      >
        {activeView === 'editor' ? (
          <>
            <div className='jngc-body'>
              <div
                data-testid='skill-editor-form'
                className={cn('jngc-form', dragActive && 'is-drag-over')}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (!dragActive) setDragActive(true)
                }}
                onDragLeave={(e) => {
                  if (
                    e.currentTarget.contains(e.relatedTarget as Node | null)
                  ) {
                    return
                  }
                  setDragActive(false)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                  const file = e.dataTransfer.files?.[0]
                  if (file) void handleImportFile(file)
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault()
                    void handleSaveSkill()
                  }
                }}
              >
                {/* Row 1: Left 72x72 Avatar Upload Box + Right Name & Summary/Trigger */}
                <div className='jngc-form-row'>
                  <div className='jngc-avatar-upload'>
                    <input
                      ref={avatarInputRef}
                      data-testid='skill-editor-avatar-input'
                      type='file'
                      accept='image/*'
                      hidden
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) void handleAvatarUpload(file)
                        e.target.value = ''
                      }}
                    />
                    <button
                      type='button'
                      className='jngc-avatar-box'
                      data-testid='skill-editor-avatar-upload'
                      aria-label={t('workspace.skills.avatarUploadAria')}
                      disabled={uploadingAvatar}
                      onClick={() => avatarInputRef.current?.click()}
                    >
                      {renderEditorAvatarPreview()}
                    </button>
                    {formAvatar.trim() ? (
                      <button
                        type='button'
                        className='jngc-avatar-remove'
                        onClick={() => setFormAvatar('')}
                      >
                        {t('workspace.skills.removeAvatarBtn')}
                      </button>
                    ) : (
                      <span className='jngc-field-hint jngc-avatar-hint'>
                        {t('workspace.skills.avatarUploadHint')}
                      </span>
                    )}
                  </div>

                  <div className='jngc-field jngc-field-grow'>
                    <label
                      className='jngc-field-label'
                      htmlFor='ws-skill-editor-name'
                    >
                      {t('workspace.skills.nameLabel')}
                      <i className='jngc-req'>*</i>
                    </label>
                    <input
                      id='ws-skill-editor-name'
                      data-testid='skill-editor-name'
                      maxLength={80}
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder={t('workspace.skills.namePlaceholder')}
                    />
                    <label
                      className='jngc-field-label jngc-mt'
                      htmlFor='ws-skill-editor-desc'
                    >
                      {t('workspace.skills.descLabel')}
                    </label>
                    <input
                      id='ws-skill-editor-desc'
                      data-testid='skill-editor-desc'
                      maxLength={300}
                      value={formDesc}
                      onChange={(e) => setFormDesc(e.target.value)}
                      placeholder={t('workspace.skills.descPlaceholder')}
                    />
                    <span className='jngc-field-hint'>
                      {t('workspace.skills.descHint')}
                    </span>
                  </div>
                </div>

                {/* Row 2: Two-Card Target Mode Selector (On-Demand 50k vs Resident 30k) */}
                <div className='jngc-field'>
                  <span className='jngc-field-label'>
                    {t('workspace.skills.targetModeLabel')}
                  </span>
                  <div className='jngc-mode-row'>
                    <button
                      type='button'
                      data-testid='skill-mode-on-demand'
                      aria-pressed={formTargetMode === 'on_demand'}
                      className={cn(
                        'jngc-mode-btn',
                        formTargetMode === 'on_demand' && 'active'
                      )}
                      onClick={() => setFormTargetMode('on_demand')}
                    >
                      <span className='jngc-mode-icon' aria-hidden='true'>
                        <Check size={10} strokeWidth={3} />
                      </span>
                      <strong>{t('workspace.skills.modeOnDemandTitle')}</strong>
                      <em>{t('workspace.skills.modeOnDemandDesc')}</em>
                    </button>

                    <button
                      type='button'
                      data-testid='skill-mode-resident'
                      aria-pressed={formTargetMode === 'resident'}
                      className={cn(
                        'jngc-mode-btn',
                        formTargetMode === 'resident' && 'active'
                      )}
                      onClick={() => setFormTargetMode('resident')}
                    >
                      <span
                        className='jngc-mode-icon is-resident'
                        aria-hidden='true'
                      >
                        <Pin size={10} strokeWidth={2.4} />
                      </span>
                      <strong>{t('workspace.skills.modeResidentTitle')}</strong>
                      <em>{t('workspace.skills.modeResidentDesc')}</em>
                    </button>
                  </div>
                </div>

                {/* Row 3: Skill Category Pills */}
                <div className='jngc-field'>
                  <span className='jngc-field-label'>
                    {t('workspace.skills.categoryLabel')}
                  </span>
                  <div className='jngc-cats !mb-0'>
                    {SKILL_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type='button'
                        aria-pressed={formCategory === cat}
                        onClick={() => setFormCategory(cat)}
                        className={`jngc-cat ${formCategory === cat ? 'active' : ''}`}
                      >
                        {t(`workspace.skills.categories.${cat}`)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Row 4: Skill Prompt Content + Inline Import / Undo / AI Polish Toolbar */}
                <div className='jngc-field'>
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <label
                      className='jngc-field-label'
                      htmlFor='ws-skill-editor-content'
                    >
                      {t('workspace.skills.contentLabel')}
                      <i className='jngc-req'>*</i>
                      <span
                        data-testid='skill-editor-char-count'
                        className={cn(
                          'ml-1.5 font-normal opacity-75',
                          contentOverLimit &&
                            '!text-red-600 !opacity-100 dark:!text-red-400'
                        )}
                      >
                        ({formatNumber(formContent.length, locale)} /{' '}
                        {formatNumber(contentLimit, locale)})
                      </span>
                    </label>
                    <div className='flex flex-wrap items-center gap-1.5'>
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
                        className='jngc-mini-btn'
                        onClick={() => importInputRef.current?.click()}
                      >
                        <Upload size={11} aria-hidden='true' />
                        <span>{t('workspace.skills.importFileBtn')}</span>
                      </button>
                      {prePolishContent !== null ? (
                        <button
                          type='button'
                          className='jngc-mini-btn'
                          data-testid='skill-polish-undo-btn'
                          onClick={handleUndoPolish}
                        >
                          <Undo2 size={11} aria-hidden='true' />
                          <span>{t('workspace.skills.undoPolishBtn')}</span>
                        </button>
                      ) : null}
                      {polishModelOptions.length > 0 ? (
                        <select
                          data-testid='skill-polish-model-select'
                          aria-label={t('workspace.skills.polishModelLabel')}
                          value={
                            polishModel ||
                            polishModelOptions[0]?.model_name ||
                            ''
                          }
                          onChange={(e) => setPolishModel(e.target.value)}
                          className='jngc-polish-model-select ws-native-select max-w-[165px] truncate'
                        >
                          {polishModelOptions.map((opt) => (
                            <option key={opt.model_name} value={opt.model_name}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      <button
                        type='button'
                        className='jngc-mini-btn accent'
                        data-testid='skill-polish-btn'
                        disabled={polishing || !formContent.trim()}
                        onClick={() => void handlePolish()}
                      >
                        {polishing ? (
                          <Loader2
                            size={11}
                            className='animate-spin'
                            aria-hidden='true'
                          />
                        ) : (
                          <Wand2 size={11} aria-hidden='true' />
                        )}
                        <span>
                          {polishing
                            ? t('workspace.skills.polishingBtn')
                            : t('workspace.skills.aiPolishBtn')}
                        </span>
                      </button>
                    </div>
                  </div>

                  <textarea
                    id='ws-skill-editor-content'
                    data-testid='skill-editor-content'
                    rows={8}
                    value={formContent}
                    onChange={(e) => setFormContent(e.target.value)}
                    placeholder={t('workspace.skills.contentPlaceholder')}
                  />
                  {contentOverLimit ? (
                    <span className='jngc-field-hint !text-red-600 dark:!text-red-400'>
                      {t('workspace.skills.contentOverLimitHint', {
                        max: formatNumber(contentLimit, locale),
                      })}
                    </span>
                  ) : (
                    <span className='jngc-field-hint'>
                      {t('workspace.skills.importDropHint')}
                    </span>
                  )}
                </div>

                {/* Row 5: Required Tools (Paid tools show orange .jngc-cat-fee $) */}
                <div className='jngc-field'>
                  <span className='jngc-field-label'>
                    {t('workspace.skills.requiredToolsLabel')}
                  </span>
                  <div className='jngc-cats !mb-0'>
                    {allToolOptions.map((opt) => {
                      const selected = formTools.includes(opt.key)
                      return (
                        <button
                          key={opt.key}
                          type='button'
                          aria-pressed={selected}
                          onClick={() =>
                            setFormTools((prev) =>
                              prev.includes(opt.key)
                                ? prev.filter((k) => k !== opt.key)
                                : [...prev, opt.key]
                            )
                          }
                          className={`jngc-cat ${selected ? 'active' : ''}`}
                        >
                          <span>
                            {t(
                              `workspace.advancedSettings.items.${opt.key}.label`
                            )}
                          </span>
                          {opt.paid ? (
                            <span className='jngc-cat-fee'>$</span>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                  <span className='jngc-field-hint'>
                    {t('workspace.skills.requiredToolsHint')}
                  </span>
                </div>

                {/* Row 6: Public Share & Check-Only Prototype Switch Rows */}
                <div className='jngc-switch-stack'>
                  <div className='jngc-switch-row'>
                    <div className='min-w-0 flex-1'>
                      <strong>{t('workspace.skills.publicShareLabel')}</strong>
                      <em>{t('workspace.skills.publicShareDesc')}</em>
                    </div>
                    <button
                      type='button'
                      role='switch'
                      aria-checked={formIsPublic}
                      aria-label={t('workspace.skills.publicShareLabel')}
                      data-testid='skill-editor-public'
                      className={cn('jngc-switch', formIsPublic && 'on')}
                      onClick={() => {
                        const next = !formIsPublic
                        setFormIsPublic(next)
                        if (!next) setFormCheckOnly(false)
                      }}
                    />
                  </div>

                  {formIsPublic ? (
                    <div className='jngc-switch-row'>
                      <div className='min-w-0 flex-1'>
                        <strong>{t('workspace.skills.checkOnlyLabel')}</strong>
                        <em>{t('workspace.skills.checkOnlyDesc')}</em>
                      </div>
                      <button
                        type='button'
                        role='switch'
                        aria-checked={formCheckOnly}
                        aria-label={t('workspace.skills.checkOnlyLabel')}
                        data-testid='skill-editor-check-only'
                        className={cn('jngc-switch', formCheckOnly && 'on')}
                        onClick={() => setFormCheckOnly((prev) => !prev)}
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Prototype 30% Cancel + 70% Cyan-Purple Gradient Save Footer */}
            <div className='jngc-footer'>
              <button
                type='button'
                className='jngc-cancel'
                onClick={closeEditor}
              >
                {t('workspace.common.cancel')}
              </button>
              <button
                type='button'
                className='jngc-save'
                data-testid='skill-editor-save-btn'
                disabled={
                  savingSkill ||
                  uploadingAvatar ||
                  !formName.trim() ||
                  !formContent.trim() ||
                  contentOverLimit
                }
                onClick={() => void handleSaveSkill()}
              >
                {savingSkill
                  ? t('workspace.skills.savingSkillBtn')
                  : t('workspace.skills.saveSkillBtn')}
              </button>
            </div>
          </>
        ) : null}

        {activeView === 'list' ? (
          <>
            {/* Prototype Resident vs On-Demand Mode Explain Banner */}
            <div className='jngc-explain'>
              <div className='jngc-explain-item'>
                <span className='jngc-explain-badge is-resident'>
                  <Pin size={10} strokeWidth={2.4} aria-hidden='true' />
                </span>
                <div>
                  <strong>{t('workspace.skills.residentExplainTitle')}</strong>
                  <em>{t('workspace.skills.residentExplainDesc')}</em>
                </div>
              </div>
              <div className='jngc-explain-divider' aria-hidden='true' />
              <div className='jngc-explain-item'>
                <span className='jngc-explain-badge is-check'>
                  <Check size={10} strokeWidth={3} aria-hidden='true' />
                </span>
                <div>
                  <strong>{t('workspace.skills.onDemandExplainTitle')}</strong>
                  <em>{t('workspace.skills.onDemandExplainDesc')}</em>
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
                    {t('workspace.skills.unsetResidentHint')}
                  </span>
                )}
              </div>
              <div className='jngc-status-right'>
                <span
                  className={`jngc-status-count ${activeSummary.on_demand_count >= activeSummary.max_on_demand ? 'is-full' : ''}`}
                >
                  {t('workspace.skills.selectedCountLabel', {
                    count: formatNumber(activeSummary.on_demand_count, locale),
                    max: formatNumber(activeSummary.max_on_demand, locale),
                  })}
                </span>
                <span className='jngc-status-auto'>
                  {t('workspace.skills.instantBadge')}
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
                {(['all', 'official', 'mine', 'community'] as const).map(
                  (src) => (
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
                  )
                )}
              </div>
            </div>

            {/* Community-Only Sort Bar & Free Check-Use Hint */}
            {source === 'community' ? (
              <div
                className='mb-2 flex flex-wrap items-center justify-between gap-2'
                data-testid='skills-community-bar'
              >
                <div className='flex items-center gap-1'>
                  {(['composite', 'latest', 'most_installed'] as const).map(
                    (order) => (
                      <button
                        key={order}
                        type='button'
                        data-testid={`skills-sort-${order}`}
                        className={cn(
                          'jngc-sort-control !ml-0',
                          sortBy === order && 'is-active'
                        )}
                        onClick={() => setSortBy(order)}
                      >
                        {t(`workspace.skills.sort.${order}`)}
                      </button>
                    )
                  )}
                </div>
                <span className='jngc-status-auto'>
                  {t('workspace.skills.communityFreeUseHint')}
                </span>
              </div>
            ) : null}

            {/* Prototype Category Chips (10 total: All + 9 categories) */}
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
            </div>

            {/* Prototype 3-Column Scrollable Skills Grid */}
            <div className='jngc-body'>
              {loading && skills.length === 0 ? (
                <div className='jngc-empty'>
                  <span className='jngc-spinner' aria-hidden='true' />
                  <span>{t('workspace.skills.loading')}</span>
                </div>
              ) : null}
              {!loading && skills.length === 0 ? (
                <div className='jngc-empty'>
                  {t('workspace.skills.emptyState')}
                </div>
              ) : null}
              {skills.length > 0 ? (
                <div className='jngc-grid'>
                  {skills.map((skill) => {
                    const isResident = skill.active_mode === 'resident'
                    const isOnDemand = skill.active_mode === 'on_demand'
                    const overResidentLimit =
                      !isResident && isOverResidentLimit(skill)
                    const markClass = resolveSkillMarkClass(
                      isResident,
                      isOnDemand
                    )
                    const isAvatarUrl = isAvatarImageUrl(skill.avatar)
                    const sourceTag = normalizeSkillSourceTag(skill.source)
                    const isOfficial = skill.source === 'official'
                    const hasAuthorAvatar =
                      !isOfficial &&
                      isAvatarImageUrl(skill.author_avatar) &&
                      !failedAuthorAvatars[skill.id]
                    const hasPaidTool = skill.required_tools.some((tk) =>
                      (PAID_SKILL_TOOL_KEYS as readonly string[]).includes(tk)
                    )

                    return (
                      <article
                        key={skill.id}
                        data-testid={`skill-card-${skill.id}`}
                        data-source={skill.source}
                        className={`jngc-card ${isOnDemand ? 'checked' : ''} ${isResident ? 'resident' : ''} ${isOfficial ? 'is-official' : 'is-community'}`}
                      >
                        <button
                          type='button'
                          role='checkbox'
                          aria-checked={isOnDemand || isResident}
                          className='jngc-card-select'
                          data-testid={`skill-card-select-${skill.id}`}
                          aria-label={`${t('workspace.skills.enableOnDemandBtn')} ${skill.name}`}
                          onClick={() => {
                            if (isResident || isOnDemand) {
                              void handleDeactivate(skill)
                            } else {
                              void handleActivate(skill, 'on_demand')
                            }
                          }}
                        />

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
                            <button
                              type='button'
                              className='jngc-card-name'
                              data-testid={`skill-detail-btn-${skill.id}`}
                              title={skill.name}
                              onClick={() => openDetail(skill)}
                            >
                              {skill.name}
                            </button>
                            <div className='jngc-card-tags'>
                              <span className={`jngc-tag tag-${sourceTag}`}>
                                {t(`workspace.skills.sources.${sourceTag}`)}
                              </span>
                              <span className='jngc-tag tag-cat'>
                                {t(
                                  `workspace.skills.categories.${skill.category}`
                                )}
                              </span>
                              {skill.recommend_resident ? (
                                <span
                                  data-testid={`skill-recommend-resident-${skill.id}`}
                                  className='jngc-tag tag-resident inline-flex items-center gap-0.5'
                                >
                                  <Sparkles size={9} aria-hidden='true' />
                                  {t('workspace.skills.recommendResidentBadge')}
                                </span>
                              ) : null}
                              {skill.required_tools.length > 0 ? (
                                <span className='jngc-tag tag-tool inline-flex items-center gap-0.5'>
                                  <Wrench size={9} aria-hidden='true' />
                                  {skill.required_tools.length}
                                  {hasPaidTool ? (
                                    <DollarSign size={8} aria-hidden='true' />
                                  ) : null}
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

                        {!isOfficial && skill.author_name ? (
                          <div
                            data-testid={`skill-community-author-${skill.id}`}
                            className='jngc-card-author pointer-events-none relative z-[2]'
                          >
                            {hasAuthorAvatar && skill.author_avatar ? (
                              <img
                                src={skill.author_avatar}
                                alt=''
                                loading='lazy'
                                onError={() =>
                                  setFailedAuthorAvatars((prev) => ({
                                    ...prev,
                                    [skill.id]: true,
                                  }))
                                }
                              />
                            ) : (
                              <span
                                className='jngc-author-letter'
                                aria-hidden='true'
                              >
                                {skill.author_name.slice(0, 1).toUpperCase()}
                              </span>
                            )}
                            <span>
                              {t('workspace.skills.sharedByAuthor', {
                                author: skill.author_name,
                              })}
                            </span>
                          </div>
                        ) : null}

                        {skill.content_hidden ? (
                          <p
                            data-testid={`skill-content-hidden-${skill.id}`}
                            className='bg-muted/60 text-muted-foreground border-border/50 pointer-events-none relative z-[2] rounded-md border px-2 py-1 text-[10px] italic'
                          >
                            {t('workspace.skills.checkOnlyHiddenNotice')}
                          </p>
                        ) : null}

                        <footer className='jngc-card-foot'>
                          <span className='jngc-card-use'>
                            {t('workspace.skills.installCountLabel', {
                              count: formatNumber(skill.install_count, locale),
                            })}
                            {typeof skill.use_count === 'number' ? (
                              <>
                                {' · '}
                                {t('workspace.skills.useCountLabel', {
                                  count: formatNumber(skill.use_count, locale),
                                })}
                              </>
                            ) : null}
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
                              disabled={overResidentLimit}
                              title={
                                overResidentLimit
                                  ? t(
                                      'workspace.skills.residentOverLimitTitle',
                                      {
                                        max: formatNumber(
                                          residentLimit,
                                          locale
                                        ),
                                      }
                                    )
                                  : undefined
                              }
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

                            {!skill.is_owner && !skill.check_only ? (
                              <button
                                type='button'
                                className='jngc-mini-btn'
                                data-testid={`skill-install-btn-${skill.id}`}
                                title={t('workspace.skills.installBtnTitle')}
                                disabled={installingId === skill.id}
                                onClick={() => void handleInstallSkill(skill)}
                              >
                                <Download size={10} aria-hidden='true' />
                                <span>
                                  {installingId === skill.id
                                    ? t('workspace.skills.installingBtn')
                                    : t('workspace.skills.installBtn')}
                                </span>
                              </button>
                            ) : null}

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
                                  data-testid={`skill-delete-btn-${skill.id}`}
                                  aria-label={t('workspace.skills.deleteAria')}
                                  onClick={() => setDeleteTarget(skill)}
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
          </>
        ) : null}
      </PrototypeDialog>

      {/* Read-Only Skill Detail Overlay Sub-Dialog (W-34 / W-36) */}
      {detailSkill
        ? (() => {
            const isResident = detailSkill.active_mode === 'resident'
            const isOnDemand = detailSkill.active_mode === 'on_demand'
            const overResidentLimit =
              !isResident && isOverResidentLimit(detailSkill)
            const sourceTag = normalizeSkillSourceTag(detailSkill.source)
            const hasAvatarImg = isAvatarImageUrl(detailSkill.avatar)
            return (
              <PrototypeDialog
                open={detailSkill !== null}
                onOpenChange={(next) => {
                  if (!next) closeDetail()
                }}
                nested
                title={detailSkill.name}
                description={
                  <>
                    {t('workspace.skills.detailAuthorMeta', {
                      author:
                        detailSkill.author_name ||
                        t('workspace.skills.sources.official'),
                      count: formatNumber(detailSkill.install_count, locale),
                    })}
                    {typeof detailSkill.use_count === 'number'
                      ? ` · ${t('workspace.skills.useCountLabel', {
                          count: formatNumber(detailSkill.use_count, locale),
                        })}`
                      : ''}
                  </>
                }
                contentClassName='source-skills-portal jngc-confirm-panel wide ws-nested-dialog sm:max-w-2xl'
                titleClassName='jngc-confirm-title'
                descriptionClassName='jngc-confirm-text'
                footerClassName='jngc-footer jngc-detail-footer !p-0 !m-0 !pt-3'
                footer={
                  <>
                    <button
                      type='button'
                      className='jngc-cancel'
                      data-testid='skill-detail-back-btn'
                      onClick={closeDetail}
                    >
                      {t('workspace.common.close')}
                    </button>
                    <button
                      type='button'
                      className={cn(
                        'jngc-mini-btn jngc-detail-action',
                        isResident && 'on'
                      )}
                      data-testid='skill-detail-resident-btn'
                      disabled={overResidentLimit}
                      title={
                        overResidentLimit
                          ? t('workspace.skills.residentOverLimitTitle', {
                              max: formatNumber(residentLimit, locale),
                            })
                          : undefined
                      }
                      onClick={() =>
                        isResident
                          ? void handleDeactivate(detailSkill)
                          : void handleActivate(detailSkill, 'resident')
                      }
                    >
                      <Pin size={12} aria-hidden='true' />
                      <span>
                        {isResident
                          ? t('workspace.skills.residentActiveBtn')
                          : t('workspace.skills.setResidentBtn')}
                      </span>
                    </button>
                    {!detailSkill.is_owner && !detailSkill.check_only ? (
                      <button
                        type='button'
                        className='jngc-mini-btn jngc-detail-action'
                        data-testid='skill-detail-install-btn'
                        title={t('workspace.skills.installBtnTitle')}
                        disabled={installingId === detailSkill.id}
                        onClick={() => void handleInstallSkill(detailSkill)}
                      >
                        <Download size={12} aria-hidden='true' />
                        <span>
                          {installingId === detailSkill.id
                            ? t('workspace.skills.installingBtn')
                            : t('workspace.skills.installToMineBtn')}
                        </span>
                      </button>
                    ) : null}
                    {detailSkill.is_owner ? (
                      <>
                        <button
                          type='button'
                          className='jngc-mini-btn jngc-detail-action'
                          onClick={() => openEditEditor(detailSkill)}
                        >
                          <Pencil size={12} aria-hidden='true' />
                          <span>{t('workspace.skills.editBtn')}</span>
                        </button>
                        <button
                          type='button'
                          className='jngc-mini-btn danger jngc-detail-action'
                          onClick={() => setDeleteTarget(detailSkill)}
                        >
                          <Trash2 size={12} aria-hidden='true' />
                          <span>{t('workspace.skills.deleteBtn')}</span>
                        </button>
                      </>
                    ) : null}
                    {!detailSkill.is_owner &&
                    detailSkill.source !== 'official' ? (
                      <button
                        type='button'
                        className='jngc-mini-btn danger jngc-detail-action'
                        onClick={() => setReportTarget(detailSkill)}
                      >
                        <Flag size={12} aria-hidden='true' />
                        <span>{t('workspace.skills.reportBtn')}</span>
                      </button>
                    ) : null}
                    <button
                      type='button'
                      className='jngc-save'
                      onClick={() =>
                        isOnDemand
                          ? void handleDeactivate(detailSkill)
                          : void handleActivate(detailSkill, 'on_demand')
                      }
                    >
                      {isOnDemand ? (
                        <Check size={14} className='mr-1' aria-hidden='true' />
                      ) : null}
                      <span>
                        {isOnDemand
                          ? t('workspace.skills.onDemandActiveBtn')
                          : t('workspace.skills.enableOnDemandBtn')}
                      </span>
                    </button>
                  </>
                }
              >
                <div
                  className='jngc-body max-h-[60vh]'
                  data-testid='skill-detail-view'
                >
                  <div className='jngc-detail-head'>
                    <span className='jngc-card-avatar jngc-detail-avatar'>
                      {hasAvatarImg ? (
                        <img src={detailSkill.avatar} alt='' />
                      ) : (
                        <span className='jngc-card-letter'>
                          {detailSkill.avatar || detailSkill.name.slice(0, 1)}
                        </span>
                      )}
                    </span>
                    <div className='min-w-0 flex-1'>
                      <div className='jngc-card-tags !mt-0'>
                        <span className={`jngc-tag tag-${sourceTag}`}>
                          {t(`workspace.skills.sources.${sourceTag}`)}
                        </span>
                        <span className='jngc-tag tag-cat'>
                          {t(
                            `workspace.skills.categories.${detailSkill.category}`
                          )}
                        </span>
                        {detailSkill.recommend_resident ? (
                          <span className='jngc-tag tag-resident inline-flex items-center gap-0.5'>
                            <Sparkles size={9} aria-hidden='true' />
                            {t('workspace.skills.recommendResidentBadge')}
                          </span>
                        ) : null}
                        {isResident ? (
                          <span className='jngc-tag tag-resident'>
                            <Pin size={9} aria-hidden='true' />
                            {t('workspace.skills.residentBadge')}
                          </span>
                        ) : null}
                        {detailSkill.check_only ? (
                          <span className='jngc-tag tag-cat'>
                            <Lock size={9} aria-hidden='true' />
                            {t('workspace.skills.checkOnlyBadge')}
                          </span>
                        ) : null}
                      </div>
                      {detailSkill.description ? (
                        <p className='jngc-detail-desc'>
                          {detailSkill.description}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {overResidentLimit ? (
                    <p className='mb-3 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300'>
                      {t('workspace.skills.residentOverLimitTitle', {
                        max: formatNumber(residentLimit, locale),
                      })}
                    </p>
                  ) : null}

                  {detailSkill.required_tools.length > 0 ? (
                    <div className='jngc-field mb-3'>
                      <span className='jngc-field-label'>
                        {t('workspace.skills.requiredToolsLabel')}
                      </span>
                      <div className='jngc-cats !mb-0'>
                        {detailSkill.required_tools.map((tk) => {
                          const isPaid = (
                            PAID_SKILL_TOOL_KEYS as readonly string[]
                          ).includes(tk)
                          return (
                            <span key={tk} className='jngc-cat active'>
                              <span>
                                {t(
                                  `workspace.advancedSettings.items.${tk}.label`
                                )}
                              </span>
                              {isPaid ? (
                                <span className='jngc-cat-fee'>$</span>
                              ) : null}
                            </span>
                          )
                        })}
                      </div>
                    </div>
                  ) : null}

                  <div className='jngc-field'>
                    <div className='mb-1.5 flex flex-wrap items-center justify-between gap-2'>
                      <span className='jngc-field-label !mb-0'>
                        {t('workspace.skills.detailContentLabel')}
                      </span>
                      {!detailSkill.content_hidden &&
                      (detailSkill.is_owner || !detailSkill.check_only) &&
                      Boolean(detailSkill.content?.trim()) ? (
                        <div className='flex items-center gap-1.5'>
                          <button
                            type='button'
                            className='jngc-mini-btn'
                            data-testid='skill-detail-copy-btn'
                            onClick={() => handleCopyDetailContent(detailSkill)}
                          >
                            <Copy size={11} aria-hidden='true' />
                            <span>{t('workspace.skills.copyContentBtn')}</span>
                          </button>
                          <button
                            type='button'
                            className='jngc-mini-btn'
                            data-testid='skill-detail-export-md-btn'
                            onClick={() =>
                              handleExportDetailMarkdown(detailSkill)
                            }
                          >
                            <FileDown size={11} aria-hidden='true' />
                            <span>{t('workspace.skills.exportMdBtn')}</span>
                          </button>
                        </div>
                      ) : null}
                    </div>
                    <div className='jngc-content-view'>
                      {detailSkill.content_hidden ||
                      (detailSkill.check_only && !detailSkill.is_owner) ? (
                        <span className='italic opacity-75'>
                          {t('workspace.skills.checkOnlyHiddenNotice')}
                        </span>
                      ) : (
                        detailSkill.content
                      )}
                    </div>
                  </div>
                </div>
              </PrototypeDialog>
            )
          })()
        : null}

      {/* Delete Skill Confirmation Modal (W-08 / W-36) */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(next) => {
          if (!next) setDeleteTarget(null)
        }}
        className='ws-nested-dialog'
        destructive
        title={t('workspace.skills.deleteConfirmTitle')}
        desc={t('workspace.skills.deleteConfirmDesc', {
          name: deleteTarget?.name ?? '',
        })}
        cancelBtnText={t('workspace.common.cancel')}
        confirmText={t('workspace.skills.deleteBtn')}
        isLoading={deletingSkill}
        handleConfirm={() => void handleConfirmDeleteSkill()}
      />

      {/* Free Tools Missing -> 1-Click Auto-Enable Dialog (A19) */}
      <ConfirmDialog
        open={freeDepPrompt !== null}
        onOpenChange={(next) => {
          if (!next) setFreeDepPrompt(null)
        }}
        className='ws-nested-dialog'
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
        className='ws-nested-dialog'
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

      {/* Import Overwrite vs Append Confirmation Modal */}
      <PrototypeDialog
        open={pendingImport !== null}
        onOpenChange={(next) => {
          if (!next) setPendingImport(null)
        }}
        nested
        title={t('workspace.skills.importConflictTitle')}
        description={t('workspace.skills.importConflictDesc')}
        contentClassName='jngc-confirm-panel wide ws-nested-dialog'
        titleClassName='jngc-confirm-title'
        descriptionClassName='jngc-confirm-text'
        footerClassName='jngc-confirm-actions !p-0 !m-0 !pt-3'
        footer={
          <>
            <button
              type='button'
              className='jngc-confirm-cancel'
              onClick={() => setPendingImport(null)}
            >
              {t('workspace.common.cancel')}
            </button>
            <button
              type='button'
              className='jngc-confirm-cancel'
              data-testid='skill-import-append-btn'
              onClick={() => {
                if (pendingImport) applyParsedImport(pendingImport, 'append')
              }}
            >
              {t('workspace.skills.importAppendBtn')}
            </button>
            <button
              type='button'
              className='jngc-confirm-ok'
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
          className='jngc-content-view !mb-0 max-h-44 font-mono text-[11px]'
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
        nested
        title={t('workspace.skills.reportDialogTitle')}
        description={reportTarget?.name}
        contentClassName='jngc-confirm-panel wide ws-nested-dialog'
        titleClassName='jngc-confirm-title'
        descriptionClassName='jngc-confirm-text'
        footerClassName='jngc-confirm-actions !p-0 !m-0 !pt-3'
        footer={
          <>
            <button
              type='button'
              className='jngc-confirm-cancel'
              onClick={() => setReportTarget(null)}
            >
              {t('workspace.common.cancel')}
            </button>
            <button
              type='button'
              className='jngc-confirm-ok danger'
              data-testid='skill-report-submit-btn'
              disabled={submittingReport}
              onClick={() => void handleSubmitReport()}
            >
              {t('workspace.skills.reportSubmitBtn')}
            </button>
          </>
        }
      >
        <div className='jngc-dialog-field !mb-0'>
          <div className='jngc-cats !mb-2'>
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
            rows={3}
            value={reportDetail}
            onChange={(e) => setReportDetail(e.target.value)}
            placeholder={t('workspace.skills.reportDetailPlaceholder')}
          />
        </div>
      </PrototypeDialog>
    </>
  )
}
