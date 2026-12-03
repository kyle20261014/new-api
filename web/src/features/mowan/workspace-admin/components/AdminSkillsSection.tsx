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
  CheckCircle2,
  CopyPlus,
  Download,
  EyeOff,
  Globe,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react'
import { useId, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog } from '@/components/dialog'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { ComboboxInput } from '@/components/ui/combobox-input'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  adminBatchUpdateSkills,
  adminCreateOfficialSkill,
  adminDeleteSkill,
  adminGetSkillReports,
  adminGetSkills,
  adminReviewSkillReport,
  adminUpdateSkill,
} from '@/features/mowan/workspace/api'
import type {
  AdminSkillReportRecord,
  AdminWorkspaceSkillRecord,
} from '@/features/mowan/workspace/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { AdminImageUploadField } from './AdminImageUploadField'
import {
  AdminListSkeleton,
  AdminMarkdownField,
  AdminMultiSelectChips,
  AdminPresetPills,
  AdminQuickTemplates,
  AdminSearchInput,
  AdminSegmentedFilter,
  AdminSelectField,
  AdminStatStrip,
  AdminStatusPill,
  AdminSwitchCard,
  AdminToolbar,
  type StatusPillTone,
} from './AdminShared'
import {
  ALL_SKILL_TOOL_KEYS,
  isAssetImageUrl,
  PAID_SKILL_TOOL_SET,
  REPORT_QUICK_NOTE_KEYS,
  REPORT_STATUS_LABEL_KEYS,
  SKILL_AUTHOR_PRESETS,
  SKILL_AVATAR_PRESETS,
  SKILL_CATEGORIES,
  SKILL_CATEGORY_LABEL_KEYS,
  SKILL_REPORT_REASON_KEYS,
  SKILL_SCORE_PRESETS,
} from './constants'

type ReportStatus = 'pending' | 'resolved' | 'dismissed'

const EMPTY_SKILLS: AdminWorkspaceSkillRecord[] = []
const EMPTY_REPORTS: AdminSkillReportRecord[] = []

function getReportTone(status: ReportStatus): StatusPillTone {
  if (status === 'pending') return 'warning'
  if (status === 'resolved') return 'success'
  return 'neutral'
}

function renderSkillIcon(
  value: string,
  sizeClassName: string,
  textClassName = 'text-base'
) {
  if (isAssetImageUrl(value)) {
    return (
      <span
        className={cn(
          'bg-muted border-border/60 flex shrink-0 items-center justify-center overflow-hidden rounded-lg border',
          sizeClassName
        )}
      >
        <img
          src={value}
          alt=''
          loading='lazy'
          className='size-full object-cover'
        />
      </span>
    )
  }
  return (
    <span
      aria-hidden='true'
      className={cn(
        'bg-muted flex shrink-0 items-center justify-center rounded-lg',
        sizeClassName,
        textClassName
      )}
    >
      {value.trim() || '✨'}
    </span>
  )
}

export function AdminSkillsSection() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const queryClient = useQueryClient()

  const [sourceFilter, setSourceFilter] = useState<
    'official' | 'all' | 'community'
  >('official')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [reportFilter, setReportFilter] = useState<'all' | ReportStatus>(
    'pending'
  )

  const [selectedIds, setSelectedIds] = useState<string[]>([])

  const [editing, setEditing] = useState<
    AdminWorkspaceSkillRecord | 'new' | null
  >(null)
  const [deleteTarget, setDeleteTarget] =
    useState<AdminWorkspaceSkillRecord | null>(null)

  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState('✨')
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState('')
  const [category, setCategory] = useState('writing')
  const [authorName, setAuthorName] = useState('魔丸官方')
  const [description, setDescription] = useState('')
  const [content, setContent] = useState('')
  const [requiredTools, setRequiredTools] = useState<string[]>([])
  const [score, setScore] = useState(90)
  const [status, setStatus] = useState<'active' | 'hidden'>('active')
  const [isPublic, setIsPublic] = useState(true)
  const [checkOnly, setCheckOnly] = useState(true)
  const [recommendResident, setRecommendResident] = useState(false)

  const [reportDrafts, setReportDrafts] = useState<
    Record<
      number,
      {
        status: ReportStatus
        admin_note: string
        hide_skill: boolean
      }
    >
  >({})

  const formIdPrefix = useId()

  const skillsQuery = useQuery({
    queryKey: ['workspace-admin', 'skills', sourceFilter, searchQuery],
    queryFn: ({ signal }) =>
      adminGetSkills({ source: sourceFilter, q: searchQuery.trim() }, signal),
  })

  const reportsQuery = useQuery({
    queryKey: ['workspace-admin', 'skill-reports', reportFilter],
    queryFn: ({ signal }) => adminGetSkillReports(reportFilter, signal),
  })

  const openNewSkill = () => {
    setEditing('new')
    setName('')
    setAvatar('✨')
    setAvatarPreviewUrl('')
    setCategory('writing')
    setAuthorName('魔丸官方')
    setDescription('')
    setContent('')
    setRequiredTools([])
    setScore(90)
    setStatus('active')
    setIsPublic(true)
    setCheckOnly(true)
    setRecommendResident(false)
  }

  const openEditSkill = (item: AdminWorkspaceSkillRecord) => {
    setEditing(item)
    setName(item.name)
    setAvatar(item.avatar || '✨')
    setAvatarPreviewUrl(item.avatar || '')
    setCategory(item.category || 'writing')
    setAuthorName(item.author_name || '')
    setDescription(item.description || '')
    setContent(item.content || '')
    setRequiredTools(item.required_tools ?? [])
    setScore(item.score ?? 90)
    setStatus(item.status === 'hidden' ? 'hidden' : 'active')
    setIsPublic(item.is_public)
    setCheckOnly(item.check_only)
    setRecommendResident(Boolean(item.recommend_resident))
  }

  const openDuplicateSkill = (item: AdminWorkspaceSkillRecord) => {
    setEditing('new')
    setName(`${item.name} (${t('workspace.admin.copySuffix')})`)
    setAvatar(item.avatar || '✨')
    setAvatarPreviewUrl(item.avatar || '')
    setCategory(item.category || 'writing')
    setAuthorName(item.author_name || '魔丸官方')
    setDescription(item.description || '')
    setContent(item.content || '')
    setRequiredTools(item.required_tools ?? [])
    setScore(item.score ?? 90)
    setStatus(item.status === 'hidden' ? 'hidden' : 'active')
    setIsPublic(item.is_public)
    setCheckOnly(item.check_only)
    setRecommendResident(Boolean(item.recommend_resident))
  }

  const saveSkillMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        avatar: avatar.trim() || '✨',
        category,
        author_name: authorName.trim(),
        description: description.trim(),
        content: content.trim(),
        required_tools: requiredTools,
        score,
        status,
        is_public: isPublic,
        check_only: checkOnly,
        recommend_resident: recommendResident,
      }
      if (editing === 'new') {
        return adminCreateOfficialSkill(payload)
      }
      if (editing) {
        return adminUpdateSkill(editing.id, payload)
      }
      throw new Error('Invalid state')
    },
    onSuccess: () => {
      setEditing(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'skills'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const deleteSkillMutation = useMutation({
    mutationFn: (id: string) => adminDeleteSkill(id),
    onSuccess: () => {
      setDeleteTarget(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'skills'],
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'skill-reports'],
      })
      toast.success(t('workspace.admin.deletedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const batchSkillsMutation = useMutation({
    mutationFn: (payload: {
      ids: string[]
      status?: 'active' | 'hidden'
      check_only?: boolean
      recommend_resident?: boolean
    }) => adminBatchUpdateSkills(payload),
    onSuccess: (res) => {
      setSelectedIds([])
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'skills'],
      })
      toast.success(
        t('workspace.admin.batchUpdatedToast', {
          count: formatNumber(res.updated, locale),
        })
      )
    },
    onError: (err) => handleServerError(err),
  })

  const reviewReportMutation = useMutation({
    mutationFn: (rep: AdminSkillReportRecord) => {
      const draft = reportDrafts[rep.id] ?? {
        status: 'resolved' as const,
        admin_note: rep.admin_note || '',
        hide_skill: false,
      }
      return adminReviewSkillReport(rep.id, draft)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'skill-reports'],
      })
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'skills'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const skills = skillsQuery.data ?? EMPTY_SKILLS
  const reports = reportsQuery.data ?? EMPTY_REPORTS

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: skills.length }
    for (const cat of SKILL_CATEGORIES) {
      counts[cat] = 0
    }
    for (const s of skills) {
      if (s.category && Object.hasOwn(counts, s.category)) {
        counts[s.category] += 1
      }
    }
    return counts
  }, [skills])

  const filteredSkills = useMemo(() => {
    if (categoryFilter === 'all') return skills
    return skills.filter((s) => s.category === categoryFilter)
  }, [skills, categoryFilter])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const visibleSelectedCount = useMemo(
    () => filteredSkills.filter((s) => selectedSet.has(s.id)).length,
    [filteredSkills, selectedSet]
  )
  const allVisibleSelected =
    filteredSkills.length > 0 && visibleSelectedCount === filteredSkills.length

  const toggleSelectOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      if (!checked) return prev.filter((item) => item !== id)
      return prev.includes(id) ? prev : [...prev, id]
    })
  }

  const toggleSelectAllVisible = (checked: boolean) => {
    if (checked) {
      setSelectedIds(filteredSkills.map((s) => s.id))
    } else {
      const visibleIds = new Set(filteredSkills.map((s) => s.id))
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.has(id)))
    }
  }

  const stats = useMemo(() => {
    let officialCount = 0
    let communityCount = 0
    let totalInstalls = 0
    for (const s of skills) {
      if (s.source === 'official') officialCount += 1
      else communityCount += 1
      totalInstalls += s.install_count ?? 0
    }
    const pendingReports = reports.filter((r) => r.status === 'pending').length
    return {
      skillsCount: skills.length,
      officialCount,
      communityCount,
      totalInstalls,
      pendingReports,
    }
  }, [skills, reports])

  const sourceOptions = useMemo(
    () => [
      {
        value: 'official' as const,
        label: t('workspace.admin.skillsSourceOfficial'),
      },
      { value: 'all' as const, label: t('workspace.admin.skillsSourceAll') },
      {
        value: 'community' as const,
        label: t('workspace.admin.skillsSourceCommunity'),
      },
    ],
    [t]
  )

  const skillCategoryOptions = useMemo(() => {
    const base = SKILL_CATEGORIES.map((cat) => ({
      value: cat as string,
      label: t(SKILL_CATEGORY_LABEL_KEYS[cat] ?? cat),
    }))
    if (category && !base.some((opt) => opt.value === category)) {
      base.push({
        value: category,
        label: t(SKILL_CATEGORY_LABEL_KEYS[category] ?? category),
      })
    }
    return base
  }, [category, t])

  const authorOptions = useMemo(() => {
    const seen = new Set<string>()
    const list: { value: string; label: string }[] = []
    for (const preset of SKILL_AUTHOR_PRESETS) {
      if (!seen.has(preset)) {
        seen.add(preset)
        list.push({ value: preset, label: preset })
      }
    }
    for (const skill of skills) {
      const trimmed = skill.author_name?.trim()
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed)
        list.push({ value: trimmed, label: trimmed })
      }
    }
    return list
  }, [skills])

  const skillToolOptions = useMemo(
    () =>
      ALL_SKILL_TOOL_KEYS.map((toolKey) => {
        const isPaid = PAID_SKILL_TOOL_SET.has(toolKey)
        return {
          value: toolKey,
          label: t(`workspace.advancedSettings.items.${toolKey}.label`),
          code: toolKey,
          badge: isPaid ? '$' : undefined,
          badgeTone: isPaid ? ('warning' as const) : undefined,
        }
      }),
    [t]
  )

  const scorePresetOptions = useMemo(
    () =>
      SKILL_SCORE_PRESETS.map((val) => ({
        value: val,
        label: formatNumber(val, locale),
      })),
    [locale]
  )

  const reportQuickTemplates = useMemo(
    () =>
      REPORT_QUICK_NOTE_KEYS.map((tpl) => ({
        id: tpl.id,
        label: t(tpl.labelKey),
        text: t(tpl.textKey),
      })),
    [t]
  )

  const skillStatusOptions = useMemo(
    () => [
      { value: 'active' as const, label: t('workspace.admin.statusActive') },
      { value: 'hidden' as const, label: t('workspace.admin.statusHidden') },
    ],
    [t]
  )

  const reportFilterOptions = useMemo(
    () => [
      {
        value: 'pending' as const,
        label: t('workspace.admin.reportStatusPending'),
      },
      { value: 'all' as const, label: t('workspace.admin.reportStatusAll') },
      {
        value: 'resolved' as const,
        label: t('workspace.admin.reportStatusResolved'),
      },
      {
        value: 'dismissed' as const,
        label: t('workspace.admin.reportStatusDismissed'),
      },
    ],
    [t]
  )

  const reportActionStatusOptions = useMemo(
    () => [
      {
        value: 'resolved' as const,
        label: t('workspace.admin.reportStatusResolved'),
      },
      {
        value: 'dismissed' as const,
        label: t('workspace.admin.reportStatusDismissed'),
      },
      {
        value: 'pending' as const,
        label: t('workspace.admin.reportStatusPending'),
      },
    ],
    [t]
  )

  let skillsCatalogContent: ReactNode
  if (skillsQuery.isError && !skillsQuery.data) {
    skillsCatalogContent = (
      <ErrorState
        title={t('workspace.admin.loadFailed')}
        onRetry={() => void skillsQuery.refetch()}
      />
    )
  } else if (skillsQuery.isLoading) {
    skillsCatalogContent = <AdminListSkeleton count={3} />
  } else if (filteredSkills.length === 0) {
    skillsCatalogContent = (
      <EmptyState
        bordered
        icon={Sparkles}
        title={t('workspace.admin.skillsEmpty')}
        className='min-h-[200px]'
        action={
          categoryFilter !== 'all' || searchQuery ? (
            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={() => {
                setCategoryFilter('all')
                setSearchQuery('')
              }}
            >
              {t('workspace.admin.resetFiltersBtn')}
            </Button>
          ) : undefined
        }
      />
    )
  } else {
    skillsCatalogContent = (
      <div className='grid gap-3 xl:grid-cols-2'>
        {filteredSkills.map((skill) => {
          const isHidden = skill.status === 'hidden'
          const isSelected = selectedSet.has(skill.id)
          const catLabelKey = SKILL_CATEGORY_LABEL_KEYS[skill.category]
          const sourceLabel =
            skill.source === 'official'
              ? t('workspace.admin.skillsSourceOfficial')
              : t('workspace.admin.skillsSourceCommunity')

          return (
            <article
              key={skill.id}
              data-testid={`admin-skill-row-${skill.id}`}
              className={cn(
                'border-border/80 bg-background/60 hover:border-primary/35 flex flex-col justify-between gap-3 rounded-xl border p-4 transition-all duration-150',
                isSelected && 'border-primary/70 ring-primary/25 ring-2',
                isHidden && 'opacity-75'
              )}
            >
              <div className='space-y-2.5'>
                <div className='flex items-start justify-between gap-2.5'>
                  <div className='flex min-w-0 items-center gap-2.5'>
                    <Checkbox
                      data-testid={`admin-skill-select-${skill.id}`}
                      checked={isSelected}
                      aria-label={t('workspace.admin.selectItemAria', {
                        name: skill.name,
                      })}
                      onCheckedChange={(v) =>
                        toggleSelectOne(skill.id, Boolean(v))
                      }
                    />
                    {renderSkillIcon(
                      skill.avatar || '✨',
                      'size-10',
                      'text-lg'
                    )}
                    <div className='min-w-0'>
                      <h3 className='text-foreground truncate text-sm font-semibold'>
                        {skill.name}
                      </h3>
                      <div className='text-muted-foreground flex flex-wrap items-center gap-2 text-xs'>
                        <span className='inline-flex items-center gap-1'>
                          {isAssetImageUrl(skill.author_avatar) &&
                          skill.author_avatar ? (
                            <img
                              src={skill.author_avatar}
                              alt=''
                              loading='lazy'
                              className='size-3.5 rounded-full object-cover'
                            />
                          ) : null}
                          <span>{skill.author_name}</span>
                        </span>
                        <span className='inline-flex items-center gap-0.5 tabular-nums'>
                          <Star
                            className='text-warning size-3 fill-current'
                            aria-hidden='true'
                          />
                          {formatNumber(skill.score, locale)}
                        </span>
                        <span className='inline-flex items-center gap-0.5 tabular-nums'>
                          <Download className='size-3' aria-hidden='true' />
                          {formatNumber(skill.install_count, locale)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <AdminStatusPill
                    tone={isHidden ? 'destructive' : 'success'}
                    icon={isHidden ? EyeOff : undefined}
                    label={
                      isHidden
                        ? t('workspace.admin.statusHidden')
                        : t('workspace.admin.statusActive')
                    }
                  />
                </div>

                <div className='flex flex-wrap items-center gap-1.5'>
                  <Badge variant='secondary' className='text-[11px]'>
                    {sourceLabel}
                  </Badge>
                  <Badge variant='outline' className='text-[11px]'>
                    {catLabelKey ? t(catLabelKey) : skill.category}
                  </Badge>
                  {skill.recommend_resident ? (
                    <Badge
                      variant='secondary'
                      data-testid={`admin-skill-recommend-${skill.id}`}
                      className='border-primary/30 bg-primary/10 text-primary gap-1 border text-[11px]'
                    >
                      <Sparkles className='size-2.5' aria-hidden='true' />
                      <span>
                        {t('workspace.skills.recommendResidentBadge')}
                      </span>
                    </Badge>
                  ) : null}
                  {skill.is_public ? (
                    <Badge
                      variant='outline'
                      className='text-muted-foreground gap-1 text-[11px]'
                    >
                      <Globe className='size-2.5' aria-hidden='true' />
                      <span>{t('workspace.admin.fieldIsPublic')}</span>
                    </Badge>
                  ) : null}
                  {skill.check_only ? (
                    <Badge
                      variant='outline'
                      className='text-muted-foreground gap-1 text-[11px]'
                    >
                      <Lock className='size-2.5' aria-hidden='true' />
                      <span>{t('workspace.admin.badgeCheckOnly')}</span>
                    </Badge>
                  ) : null}
                </div>

                {skill.description ? (
                  <p className='text-muted-foreground line-clamp-2 text-xs leading-relaxed'>
                    {skill.description}
                  </p>
                ) : null}

                {(skill.required_tools ?? []).length > 0 ? (
                  <div className='flex flex-wrap items-center gap-1'>
                    <Wrench
                      className='text-muted-foreground mr-0.5 size-3'
                      aria-hidden='true'
                    />
                    {skill.required_tools.map((tool) => {
                      const isKnown = (
                        ALL_SKILL_TOOL_KEYS as ReadonlyArray<string>
                      ).includes(tool)
                      const isPaid = PAID_SKILL_TOOL_SET.has(tool)
                      const toolLabel = isKnown
                        ? t(`workspace.advancedSettings.items.${tool}.label`)
                        : tool
                      return (
                        <Badge
                          key={tool}
                          variant='outline'
                          className={cn(
                            'text-[10px]',
                            isPaid && 'border-warning/40 text-warning'
                          )}
                        >
                          {toolLabel}
                        </Badge>
                      )
                    })}
                  </div>
                ) : null}
              </div>

              <footer className='border-border/60 flex items-center justify-end gap-1.5 border-t pt-2.5'>
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  data-testid={`admin-skill-duplicate-${skill.id}`}
                  onClick={() => openDuplicateSkill(skill)}
                  className='h-7 gap-1 text-xs'
                >
                  <CopyPlus className='size-3' aria-hidden='true' />
                  <span>{t('workspace.admin.duplicateBtn')}</span>
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  onClick={() => openEditSkill(skill)}
                  className='h-7 gap-1 text-xs'
                >
                  <Pencil className='size-3' aria-hidden='true' />
                  <span>{t('workspace.admin.editBtn')}</span>
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='destructive'
                  onClick={() => setDeleteTarget(skill)}
                  aria-label={`${t('workspace.common.delete')} ${skill.name}`}
                  className='h-7 px-2'
                >
                  <Trash2 className='size-3.5' aria-hidden='true' />
                </Button>
              </footer>
            </article>
          )
        })}
      </div>
    )
  }

  let skillReportsContent: ReactNode
  if (reportsQuery.isError && !reportsQuery.data) {
    skillReportsContent = (
      <ErrorState
        title={t('workspace.admin.loadFailed')}
        onRetry={() => void reportsQuery.refetch()}
      />
    )
  } else if (reportsQuery.isLoading) {
    skillReportsContent = <AdminListSkeleton count={2} />
  } else if (reports.length === 0) {
    skillReportsContent = (
      <EmptyState
        bordered
        icon={ShieldAlert}
        title={t('workspace.admin.skillReportsEmpty')}
        className='min-h-[180px]'
      />
    )
  } else {
    skillReportsContent = (
      <div className='space-y-3'>
        {reports.map((rep) => {
          const draft = reportDrafts[rep.id] ?? {
            status:
              rep.status === 'pending'
                ? ('resolved' as const)
                : (rep.status as ReportStatus),
            admin_note: rep.admin_note || '',
            hide_skill: false,
          }
          const reasonKey = SKILL_REPORT_REASON_KEYS[rep.reason]
          const statusKey = REPORT_STATUS_LABEL_KEYS[rep.status]
          const hideSwitchId = `${formIdPrefix}-hide-skill-${rep.id}`

          return (
            <article
              key={rep.id}
              data-testid={`admin-skill-report-${rep.id}`}
              className={cn(
                'border-border/80 bg-background/60 space-y-3 rounded-xl border border-l-4 p-4',
                rep.status === 'pending' && 'border-l-warning',
                rep.status === 'resolved' && 'border-l-success',
                rep.status === 'dismissed' && 'border-l-muted-foreground/40'
              )}
            >
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <div className='flex flex-wrap items-center gap-2'>
                  <h3 className='text-foreground text-sm font-semibold'>
                    {rep.skill_name || rep.skill_id}
                  </h3>
                  <Badge variant='outline' className='text-[11px]'>
                    {reasonKey ? t(reasonKey) : rep.reason}
                  </Badge>
                  <AdminStatusPill
                    tone={getReportTone(rep.status)}
                    label={statusKey ? t(statusKey) : rep.status}
                  />
                </div>
                <span className='text-muted-foreground text-xs tabular-nums'>
                  {t('workspace.admin.userIdTag', {
                    id: rep.reporter_user_id,
                  })}{' '}
                  · {formatTimestampToDate(rep.created_at)}
                </span>
              </div>

              {rep.detail ? (
                <div className='border-border/60 bg-muted/35 text-muted-foreground rounded-lg border px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap'>
                  {rep.detail}
                </div>
              ) : null}

              <div className='border-border/60 flex flex-wrap items-center gap-2.5 border-t pt-3'>
                <div className='w-32 shrink-0'>
                  <AdminSelectField
                    size='sm'
                    value={draft.status}
                    onValueChange={(nextStatus) =>
                      setReportDrafts((prev) => ({
                        ...prev,
                        [rep.id]: {
                          ...draft,
                          status: nextStatus,
                        },
                      }))
                    }
                    options={reportActionStatusOptions}
                    ariaLabel={t('workspace.admin.fieldStatus')}
                  />
                </div>
                <Input
                  value={draft.admin_note}
                  onChange={(e) =>
                    setReportDrafts((prev) => ({
                      ...prev,
                      [rep.id]: {
                        ...draft,
                        admin_note: e.target.value,
                      },
                    }))
                  }
                  placeholder={t('workspace.admin.reportAdminNotePlaceholder')}
                  className='h-8 min-w-[200px] flex-1 text-xs'
                />
                <div className='flex items-center gap-2'>
                  <Switch
                    id={hideSwitchId}
                    checked={draft.hide_skill}
                    onCheckedChange={(v) =>
                      setReportDrafts((prev) => ({
                        ...prev,
                        [rep.id]: {
                          ...draft,
                          hide_skill: Boolean(v),
                        },
                      }))
                    }
                  />
                  <Label
                    htmlFor={hideSwitchId}
                    className='cursor-pointer text-xs font-normal'
                  >
                    {t('workspace.admin.reportHideSkillLabel')}
                  </Label>
                </div>
                <Button
                  type='button'
                  size='sm'
                  data-testid={`admin-review-report-${rep.id}`}
                  disabled={reviewReportMutation.isPending}
                  onClick={() => reviewReportMutation.mutate(rep)}
                  className='h-8 text-xs'
                >
                  {t('workspace.admin.reportSubmitBtn')}
                </Button>
              </div>

              <AdminQuickTemplates
                label={t('workspace.admin.quickTemplatesLabel')}
                templates={reportQuickTemplates}
                onApply={(noteText) =>
                  setReportDrafts((prev) => ({
                    ...prev,
                    [rep.id]: {
                      ...draft,
                      admin_note: noteText,
                    },
                  }))
                }
              />
            </article>
          )
        })}
      </div>
    )
  }

  const activeAvatarPreview = avatarPreviewUrl || avatar

  return (
    <div data-testid='admin-skills-section' className='space-y-5'>
      <AdminStatStrip
        items={[
          {
            id: 'skills-total',
            label: t('workspace.admin.skillsOfficialTitle'),
            value: stats.skillsCount,
            icon: Sparkles,
            tone: 'primary',
          },
          {
            id: 'installs',
            label: t('workspace.admin.statSkillsInstalls'),
            value: stats.totalInstalls,
            icon: Download,
            tone: 'info',
          },
          {
            id: 'community',
            label: t('workspace.admin.skillsSourceCommunity'),
            value: stats.communityCount,
            icon: Users,
            tone: 'chart-2',
          },
          {
            id: 'reports',
            label: t('workspace.admin.statPendingReports'),
            value: stats.pendingReports,
            icon: ShieldAlert,
            tone: stats.pendingReports > 0 ? 'warning' : 'success',
            emphasize: stats.pendingReports > 0,
          },
        ]}
      />

      {/* Official & Community Skills Management */}
      <Card>
        <CardHeader className='border-b'>
          <div className='flex items-center gap-2.5'>
            <IconBadge tone='primary' size='md'>
              <Sparkles className='size-4' aria-hidden='true' />
            </IconBadge>
            <div>
              <CardTitle>{t('workspace.admin.skillsOfficialTitle')}</CardTitle>
              <CardDescription className='text-xs'>
                {t('workspace.admin.skillsCatalogSubtitle')}
              </CardDescription>
            </div>
          </div>
          <CardAction>
            <Button
              type='button'
              size='sm'
              data-testid='admin-new-skill-btn'
              onClick={openNewSkill}
              className='gap-1.5 text-xs'
            >
              <Plus className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.admin.newSkillBtn')}</span>
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent className='space-y-3.5'>
          <AdminToolbar
            ariaLabel={t('workspace.admin.skillsOfficialTitle')}
            className='bg-muted/25'
          >
            <AdminSegmentedFilter
              value={sourceFilter}
              onChange={(next) => {
                setSourceFilter(next)
                setSelectedIds([])
              }}
              options={sourceOptions}
              ariaLabel={t('workspace.admin.skillsOfficialTitle')}
            />
            <AdminSearchInput
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder={t('workspace.admin.skillsSearchPlaceholder')}
              className='sm:w-56'
            />
          </AdminToolbar>

          {/* 9 Standard Skill Category Filter Pills with Counts */}
          <div
            role='group'
            aria-label={t('workspace.admin.fieldCategory')}
            data-testid='admin-skills-category-pills'
            className='flex flex-wrap items-center gap-1.5'
          >
            <button
              type='button'
              aria-pressed={categoryFilter === 'all'}
              data-testid='admin-skills-cat-all'
              onClick={() => setCategoryFilter('all')}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                categoryFilter === 'all'
                  ? 'border-primary/50 bg-primary/10 text-primary'
                  : 'border-border/70 bg-background text-muted-foreground hover:text-foreground'
              )}
            >
              <span>{t('workspace.admin.filterAllCategories')}</span>
              <span className='text-[11px] tabular-nums opacity-75'>
                {formatNumber(categoryCounts.all ?? 0, locale)}
              </span>
            </button>
            {SKILL_CATEGORIES.map((cat) => {
              const active = categoryFilter === cat
              return (
                <button
                  key={cat}
                  type='button'
                  aria-pressed={active}
                  data-testid={`admin-skills-cat-${cat}`}
                  onClick={() => setCategoryFilter(cat)}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                    active
                      ? 'border-primary/50 bg-primary/10 text-primary'
                      : 'border-border/70 bg-background text-muted-foreground hover:text-foreground'
                  )}
                >
                  <span>{t(SKILL_CATEGORY_LABEL_KEYS[cat] ?? cat)}</span>
                  <span className='text-[11px] tabular-nums opacity-75'>
                    {formatNumber(categoryCounts[cat] ?? 0, locale)}
                  </span>
                </button>
              )
            })}
          </div>

          {/* Multi-Select & Batch Action Bar */}
          {filteredSkills.length > 0 ? (
            <div
              data-testid='admin-skills-batch-bar'
              className='border-border/70 bg-muted/25 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs'
            >
              <label className='inline-flex cursor-pointer items-center gap-2 font-medium'>
                <Checkbox
                  data-testid='admin-skills-select-all'
                  checked={allVisibleSelected}
                  onCheckedChange={(v) => toggleSelectAllVisible(Boolean(v))}
                />
                <span>{t('workspace.admin.selectAllFiltered')}</span>
                {selectedIds.length > 0 ? (
                  <Badge
                    variant='secondary'
                    className='text-[11px] tabular-nums'
                  >
                    {t('workspace.admin.selectedCountTag', {
                      count: formatNumber(selectedIds.length, locale),
                    })}
                  </Badge>
                ) : null}
              </label>
              {selectedIds.length > 0 ? (
                <div className='flex flex-wrap items-center gap-1.5'>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    data-testid='admin-skills-batch-enable'
                    disabled={batchSkillsMutation.isPending}
                    onClick={() =>
                      batchSkillsMutation.mutate({
                        ids: selectedIds,
                        status: 'active',
                      })
                    }
                    className='h-7 gap-1 text-xs'
                  >
                    <CheckCircle2 className='size-3' aria-hidden='true' />
                    <span>{t('workspace.admin.batchEnableBtn')}</span>
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    data-testid='admin-skills-batch-disable'
                    disabled={batchSkillsMutation.isPending}
                    onClick={() =>
                      batchSkillsMutation.mutate({
                        ids: selectedIds,
                        status: 'hidden',
                      })
                    }
                    className='h-7 gap-1 text-xs'
                  >
                    <EyeOff className='size-3' aria-hidden='true' />
                    <span>{t('workspace.admin.batchDisableBtn')}</span>
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    data-testid='admin-skills-batch-checkonly-on'
                    disabled={batchSkillsMutation.isPending}
                    onClick={() =>
                      batchSkillsMutation.mutate({
                        ids: selectedIds,
                        check_only: true,
                      })
                    }
                    className='h-7 gap-1 text-xs'
                  >
                    <Lock className='size-3' aria-hidden='true' />
                    <span>{t('workspace.admin.batchCheckOnlyOnBtn')}</span>
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    data-testid='admin-skills-batch-checkonly-off'
                    disabled={batchSkillsMutation.isPending}
                    onClick={() =>
                      batchSkillsMutation.mutate({
                        ids: selectedIds,
                        check_only: false,
                      })
                    }
                    className='h-7 gap-1 text-xs'
                  >
                    <LockOpen className='size-3' aria-hidden='true' />
                    <span>{t('workspace.admin.batchCheckOnlyOffBtn')}</span>
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='ghost'
                    onClick={() => setSelectedIds([])}
                    className='h-7 text-xs'
                  >
                    {t('workspace.common.clear')}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {skillsCatalogContent}
        </CardContent>
      </Card>

      {/* Community Abuse Reports Moderation */}
      <Card>
        <CardHeader className='border-b'>
          <div className='flex items-center gap-2.5'>
            <IconBadge tone='warning' size='md'>
              <ShieldAlert className='size-4' aria-hidden='true' />
            </IconBadge>
            <div>
              <CardTitle>{t('workspace.admin.skillReportsTitle')}</CardTitle>
              <CardDescription className='text-xs'>
                {t('workspace.admin.skillReportsSubtitle')}
              </CardDescription>
            </div>
          </div>
          <CardAction>
            <AdminSegmentedFilter
              value={reportFilter}
              onChange={setReportFilter}
              options={reportFilterOptions}
              ariaLabel={t('workspace.admin.skillReportsTitle')}
            />
          </CardAction>
        </CardHeader>

        <CardContent>{skillReportsContent}</CardContent>
      </Card>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        title={
          editing === 'new'
            ? t('workspace.admin.newSkillBtn')
            : t('workspace.admin.editSkillTitle')
        }
        description={t('workspace.admin.skillsOfficialTitle')}
        contentClassName='sm:max-w-3xl max-h-[88vh]'
        footer={
          <>
            <Button
              type='button'
              variant='outline'
              onClick={() => setEditing(null)}
            >
              {t('workspace.common.cancel')}
            </Button>
            <Button
              type='button'
              disabled={
                !name.trim() || !content.trim() || saveSkillMutation.isPending
              }
              onClick={() => saveSkillMutation.mutate()}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
        <div className='space-y-4'>
          {/* WYSIWYG Skill Card Preview */}
          <div className='border-border/70 bg-muted/30 flex items-center gap-3 rounded-xl border p-3.5'>
            {renderSkillIcon(activeAvatarPreview || '✨', 'size-11', 'text-lg')}
            <div className='min-w-0 flex-1'>
              <div className='flex flex-wrap items-center gap-1.5'>
                <span className='text-foreground truncate text-sm font-semibold'>
                  {name.trim() || t('workspace.admin.fieldName')}
                </span>
                <Badge variant='secondary' className='text-[11px]'>
                  {t(SKILL_CATEGORY_LABEL_KEYS[category] ?? category)}
                </Badge>
                {recommendResident ? (
                  <Badge
                    variant='secondary'
                    className='border-primary/30 bg-primary/10 text-primary gap-0.5 border text-[10px]'
                  >
                    <Sparkles className='size-2.5' aria-hidden='true' />
                    <span>{t('workspace.skills.recommendResidentBadge')}</span>
                  </Badge>
                ) : null}
                {checkOnly ? (
                  <Badge variant='outline' className='gap-0.5 text-[10px]'>
                    <Lock className='size-2.5' aria-hidden='true' />
                    <span>{t('workspace.admin.badgeCheckOnly')}</span>
                  </Badge>
                ) : null}
              </div>
              <p className='text-muted-foreground truncate text-xs'>
                {authorName.trim() || '魔丸官方'} ·{' '}
                {description.trim() || t('workspace.admin.fieldDescription')}
              </p>
            </div>
          </div>

          <div className='grid gap-4 sm:grid-cols-2'>
            <div className='space-y-1.5'>
              <div className='flex items-center gap-1'>
                <Label htmlFor={`${formIdPrefix}-skill-name`}>
                  {t('workspace.admin.fieldName')}
                </Label>
                <span aria-hidden='true' className='text-destructive text-xs'>
                  *
                </span>
              </div>
              <Input
                id={`${formIdPrefix}-skill-name`}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-skill-category`}>
                {t('workspace.admin.fieldCategory')}
              </Label>
              <AdminSelectField
                id={`${formIdPrefix}-skill-category`}
                value={category}
                onValueChange={setCategory}
                options={skillCategoryOptions}
              />
            </div>

            <div className='sm:col-span-2'>
              <AdminImageUploadField
                id={`${formIdPrefix}-skill-avatar`}
                label={t('workspace.admin.fieldAvatar')}
                value={avatar}
                onChange={setAvatar}
                previewUrl={avatarPreviewUrl}
                onPreviewUrlChange={setAvatarPreviewUrl}
                aspect='square'
                placeholder='/images/mowan/workspace/skills/... or ✨'
                uploadTestId='admin-skill-avatar-upload'
              >
                <div
                  role='group'
                  aria-label={`${t('workspace.admin.fieldAvatar')} (${t('workspace.admin.quickTemplatesLabel').replaceAll(/[:：]\s*$/g, '')})`}
                  className='flex flex-wrap gap-1'
                >
                  {SKILL_AVATAR_PRESETS.map((emoji) => {
                    const active = avatar.trim() === emoji
                    return (
                      <button
                        key={emoji}
                        type='button'
                        aria-pressed={active}
                        onClick={() => {
                          setAvatar(emoji)
                          setAvatarPreviewUrl(emoji)
                        }}
                        className={cn(
                          'focus-visible:ring-ring/50 flex size-7 cursor-pointer items-center justify-center rounded-md border text-sm transition-all outline-none focus-visible:ring-2',
                          active
                            ? 'border-primary bg-primary/12 shadow-2xs'
                            : 'border-border/70 bg-background hover:border-border hover:bg-muted/50'
                        )}
                      >
                        {emoji}
                      </button>
                    )
                  })}
                </div>
              </AdminImageUploadField>
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-skill-author`}>
                {t('workspace.admin.fieldAuthorName')}
              </Label>
              <ComboboxInput
                id={`${formIdPrefix}-skill-author`}
                options={authorOptions}
                value={authorName}
                onValueChange={setAuthorName}
                allowCustomValue
                placeholder={t('workspace.admin.fieldAuthorName')}
              />
            </div>

            <div className='space-y-1.5'>
              <Label htmlFor={`${formIdPrefix}-skill-status`}>
                {t('workspace.admin.fieldStatus')}
              </Label>
              <AdminSelectField
                id={`${formIdPrefix}-skill-status`}
                value={status}
                onValueChange={setStatus}
                options={skillStatusOptions}
              />
            </div>

            <div className='space-y-1.5 sm:col-span-2'>
              <Label htmlFor={`${formIdPrefix}-skill-score`}>
                {t('workspace.admin.fieldScore')}
              </Label>
              <div className='flex flex-wrap items-center gap-2'>
                <Input
                  id={`${formIdPrefix}-skill-score`}
                  type='number'
                  step='0.5'
                  value={score}
                  onChange={(e) => setScore(Number(e.target.value) || 0)}
                  className='w-24 tabular-nums'
                />
                <AdminPresetPills
                  value={score}
                  onSelect={setScore}
                  options={scorePresetOptions}
                  ariaLabel={t('workspace.admin.fieldScore')}
                />
              </div>
            </div>

            <div className='space-y-1.5 sm:col-span-2'>
              <Label htmlFor={`${formIdPrefix}-skill-desc`}>
                {t('workspace.admin.fieldDescription')}
              </Label>
              <Input
                id={`${formIdPrefix}-skill-desc`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className='space-y-2 sm:col-span-2'>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <Label>{t('workspace.skills.requiredToolsLabel')}</Label>
                {requiredTools.length > 0 ? (
                  <Button
                    type='button'
                    size='xs'
                    variant='ghost'
                    onClick={() => setRequiredTools([])}
                    className='text-muted-foreground h-6 px-1.5 text-[11px]'
                  >
                    {t('workspace.common.clear')}
                  </Button>
                ) : null}
              </div>
              <AdminMultiSelectChips
                selected={requiredTools}
                onChange={setRequiredTools}
                options={skillToolOptions}
                ariaLabel={t('workspace.skills.requiredToolsLabel')}
                showCode
              />
              <p className='text-muted-foreground text-xs'>
                {t('workspace.skills.requiredToolsHint')}
              </p>
            </div>

            <div className='sm:col-span-2'>
              <AdminMarkdownField
                id={`${formIdPrefix}-skill-content`}
                label={t('workspace.admin.fieldSkillContent')}
                required
                value={content}
                onChange={setContent}
                minHeightClassName='min-h-[140px]'
              />
            </div>

            <div className='grid gap-2.5 sm:col-span-2 sm:grid-cols-3'>
              <AdminSwitchCard
                id={`${formIdPrefix}-skill-public`}
                checked={isPublic}
                onCheckedChange={setIsPublic}
                label={t('workspace.admin.fieldIsPublic')}
              />
              <AdminSwitchCard
                id={`${formIdPrefix}-skill-check-only`}
                checked={checkOnly}
                onCheckedChange={setCheckOnly}
                label={t('workspace.admin.fieldCheckOnly')}
              />
              <AdminSwitchCard
                id={`${formIdPrefix}-skill-recommend-resident`}
                checked={recommendResident}
                onCheckedChange={setRecommendResident}
                label={t('workspace.admin.fieldRecommendResident')}
              />
            </div>
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title={t('workspace.admin.deleteConfirmTitle')}
        desc={t('workspace.admin.deleteItemConfirmDesc', {
          name: deleteTarget?.name ?? '',
        })}
        confirmText={t('workspace.common.delete')}
        destructive
        isLoading={deleteSkillMutation.isPending}
        handleConfirm={() => {
          if (deleteTarget) deleteSkillMutation.mutate(deleteTarget.id)
        }}
      />
    </div>
  )
}
