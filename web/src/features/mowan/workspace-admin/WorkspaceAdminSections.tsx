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
import { Plus, ShieldAlert, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  adminCreateOfficialSkill,
  adminCreatePromptExpert,
  adminDeletePromptExpert,
  adminDeleteSkill,
  adminGetPromptExperts,
  adminGetSkillReports,
  adminGetSkills,
  adminGetVoiceCloneFees,
  adminReviewSkillReport,
  adminUpdatePromptExpert,
  adminUpdateSkill,
  adminUpdateVoiceCloneFees,
} from '@/features/mowan/workspace/api'
import type {
  AdminPromptExpertRecord,
  AdminSkillReportRecord,
  AdminWorkspaceSkillRecord,
  PromptExpertKind,
} from '@/features/mowan/workspace/types'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber, formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'

const SKILL_CATEGORIES = [
  'writing',
  'coding',
  'analysis',
  'research',
  'design',
  'office',
  'education',
  'marketing',
  'translation',
  'life',
] as const

export function AdminPromptExpertsSection() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [kindFilter, setKindFilter] = useState<'all' | PromptExpertKind>('all')
  const [editing, setEditing] = useState<
    AdminPromptExpertRecord | 'new' | null
  >(null)

  const [kind, setKind] = useState<PromptExpertKind>('image')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [systemPrompt, setSystemPrompt] = useState('')
  const [requiresRef, setRequiresRef] = useState(false)
  const [minRefImages, setMinRefImages] = useState(0)
  const [requiredSlotsText, setRequiredSlotsText] = useState('')
  const [supportsCameraRec, setSupportsCameraRec] = useState(false)
  const [sortOrder, setSortOrder] = useState(10)
  const [enabled, setEnabled] = useState(true)

  const expertsQuery = useQuery({
    queryKey: ['workspace-admin', 'prompt-experts', kindFilter],
    queryFn: ({ signal }) => adminGetPromptExperts(kindFilter, signal),
  })

  const openNew = () => {
    setEditing('new')
    setKind(kindFilter === 'video' ? 'video' : 'image')
    setName('')
    setDescription('')
    setCategory('')
    setSystemPrompt('')
    setRequiresRef(false)
    setMinRefImages(0)
    setRequiredSlotsText('')
    setSupportsCameraRec(kindFilter === 'video')
    setSortOrder(10)
    setEnabled(true)
  }

  const openEdit = (item: AdminPromptExpertRecord) => {
    setEditing(item)
    setKind(item.kind)
    setName(item.name)
    setDescription(item.description)
    setCategory(item.category)
    setSystemPrompt(item.system_prompt)
    setRequiresRef(item.requires_ref)
    setMinRefImages(item.min_ref_images)
    setRequiredSlotsText((item.required_slots ?? []).join(', '))
    setSupportsCameraRec(item.supports_camera_rec)
    setSortOrder(item.sort_order)
    setEnabled(item.enabled)
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const requiredSlots = requiredSlotsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
      const payload = {
        kind,
        name: name.trim(),
        description: description.trim(),
        category: category.trim(),
        system_prompt: systemPrompt.trim(),
        requires_ref: requiresRef || minRefImages > 0,
        min_ref_images: minRefImages,
        required_slots: requiredSlots,
        supports_camera_rec: supportsCameraRec || kind === 'video',
        sort_order: sortOrder,
        enabled,
      }
      if (editing === 'new') {
        return adminCreatePromptExpert(payload)
      }
      if (editing) {
        return adminUpdatePromptExpert(editing.id, payload)
      }
      throw new Error('Invalid state')
    },
    onSuccess: () => {
      setEditing(null)
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'prompt-experts'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminDeletePromptExpert(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'prompt-experts'],
      })
      toast.success(t('workspace.admin.deletedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  const items = expertsQuery.data ?? []

  return (
    <div data-testid='admin-experts-section' className='space-y-3 text-xs'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-1.5'>
          <span className='font-semibold'>
            {t('workspace.admin.expertsTitle')}
          </span>
          <div className='ml-2 flex items-center gap-1'>
            <Button
              type='button'
              size='sm'
              variant={kindFilter === 'all' ? 'default' : 'outline'}
              onClick={() => setKindFilter('all')}
              className='h-7 text-xs'
            >
              {t('workspace.admin.expertsFilterAll')}
            </Button>
            <Button
              type='button'
              size='sm'
              variant={kindFilter === 'image' ? 'default' : 'outline'}
              onClick={() => setKindFilter('image')}
              className='h-7 text-xs'
            >
              {t('workspace.admin.expertsFilterImage')}
            </Button>
            <Button
              type='button'
              size='sm'
              variant={kindFilter === 'video' ? 'default' : 'outline'}
              onClick={() => setKindFilter('video')}
              className='h-7 text-xs'
            >
              {t('workspace.admin.expertsFilterVideo')}
            </Button>
          </div>
        </div>
        <Button
          type='button'
          size='sm'
          data-testid='admin-new-expert-btn'
          onClick={openNew}
          className='gap-1 text-xs'
        >
          <Plus className='size-3.5' aria-hidden='true' />
          <span>{t('workspace.admin.newExpertBtn')}</span>
        </Button>
      </div>

      {items.length === 0 ? (
        <div className='border-border text-muted-foreground rounded-xl border border-dashed p-6 text-center'>
          {t('workspace.admin.expertEmpty')}
        </div>
      ) : (
        <div className='space-y-2'>
          {items.map((item) => (
            <div
              key={item.id}
              data-testid={`admin-expert-row-${item.id}`}
              className='border-border bg-card flex items-start justify-between gap-3 rounded-xl border p-3.5'
            >
              <div className='min-w-0 space-y-1'>
                <div className='flex flex-wrap items-center gap-1.5'>
                  <span className='text-foreground font-semibold'>
                    {item.name}
                  </span>
                  <Badge variant='secondary' className='text-[10px]'>
                    {item.kind}
                  </Badge>
                  {item.category ? (
                    <Badge variant='outline' className='text-[10px]'>
                      {item.category}
                    </Badge>
                  ) : null}
                  <Badge
                    variant={item.enabled ? 'default' : 'secondary'}
                    className='text-[10px]'
                  >
                    {item.enabled
                      ? t('workspace.admin.statusActive')
                      : t('workspace.admin.statusHidden')}
                  </Badge>
                </div>
                {item.description ? (
                  <p className='text-muted-foreground line-clamp-2'>
                    {item.description}
                  </p>
                ) : null}
              </div>
              <div className='flex shrink-0 items-center gap-1.5'>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  onClick={() => openEdit(item)}
                  className='h-7 text-xs'
                >
                  {t('workspace.admin.editBtn')}
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='destructive'
                  onClick={() => deleteMutation.mutate(item.id)}
                  className='h-7 px-2'
                >
                  <Trash2 className='size-3.5' aria-hidden='true' />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        title={t('workspace.admin.expertsTitle')}
        contentClassName='sm:max-w-2xl'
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
                !name.trim() || !systemPrompt.trim() || saveMutation.isPending
              }
              onClick={() => saveMutation.mutate()}
            >
              {t('workspace.common.save')}
            </Button>
          </>
        }
      >
        <div className='grid gap-3 text-xs sm:grid-cols-2'>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldKind')}
            </span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as PromptExpertKind)}
              className='border-input bg-background flex h-9 w-full rounded-md border px-2.5 text-xs'
            >
              <option value='image'>image</option>
              <option value='video'>video</option>
            </select>
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldName')}
            </span>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldCategory')}
            </span>
            <Input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldSortOrder')}
            </span>
            <Input
              type='number'
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
            />
          </label>
          <label className='space-y-1 sm:col-span-2'>
            <span className='font-medium'>
              {t('workspace.admin.fieldDescription')}
            </span>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label className='space-y-1 sm:col-span-2'>
            <span className='font-medium'>
              {t('workspace.admin.fieldSystemPrompt')}
            </span>
            <Textarea
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className='min-h-[120px]'
            />
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldMinRefImages')}
            </span>
            <Input
              type='number'
              min={0}
              max={16}
              value={minRefImages}
              onChange={(e) => setMinRefImages(Number(e.target.value) || 0)}
            />
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldRequiredSlots')}
            </span>
            <Input
              value={requiredSlotsText}
              onChange={(e) => setRequiredSlotsText(e.target.value)}
              placeholder='firstFrame, lastFrame'
            />
          </label>
          <div className='flex flex-wrap items-center gap-4 sm:col-span-2'>
            <label className='inline-flex items-center gap-2'>
              <Switch
                checked={requiresRef}
                onCheckedChange={(v) => setRequiresRef(Boolean(v))}
              />
              <span>{t('workspace.admin.fieldRequiresRef')}</span>
            </label>
            <label className='inline-flex items-center gap-2'>
              <Switch
                checked={supportsCameraRec}
                onCheckedChange={(v) => setSupportsCameraRec(Boolean(v))}
              />
              <span>{t('workspace.admin.fieldSupportsCameraRec')}</span>
            </label>
            <label className='inline-flex items-center gap-2'>
              <Switch
                checked={enabled}
                onCheckedChange={(v) => setEnabled(Boolean(v))}
              />
              <span>{t('workspace.admin.fieldEnabled')}</span>
            </label>
          </div>
        </div>
      </Dialog>
    </div>
  )
}

export function AdminSkillsSection() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language)
  const queryClient = useQueryClient()

  const [sourceFilter, setSourceFilter] = useState<
    'official' | 'all' | 'community'
  >('official')
  const [searchQuery, setSearchQuery] = useState('')
  const [reportFilter, setReportFilter] = useState<
    'all' | 'pending' | 'resolved' | 'dismissed'
  >('pending')

  const [editing, setEditing] = useState<
    AdminWorkspaceSkillRecord | 'new' | null
  >(null)
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState('✨')
  const [category, setCategory] = useState('writing')
  const [authorName, setAuthorName] = useState('魔丸官方')
  const [description, setDescription] = useState('')
  const [content, setContent] = useState('')
  const [requiredToolsText, setRequiredToolsText] = useState('')
  const [score, setScore] = useState(90)
  const [status, setStatus] = useState<'active' | 'hidden'>('active')
  const [isPublic, setIsPublic] = useState(true)
  const [checkOnly, setCheckOnly] = useState(false)

  const [reportDrafts, setReportDrafts] = useState<
    Record<
      number,
      {
        status: 'pending' | 'resolved' | 'dismissed'
        admin_note: string
        hide_skill: boolean
      }
    >
  >({})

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
    setCategory('writing')
    setAuthorName('魔丸官方')
    setDescription('')
    setContent('')
    setRequiredToolsText('')
    setScore(90)
    setStatus('active')
    setIsPublic(true)
    setCheckOnly(false)
  }

  const openEditSkill = (item: AdminWorkspaceSkillRecord) => {
    setEditing(item)
    setName(item.name)
    setAvatar(item.avatar || '✨')
    setCategory(item.category || 'writing')
    setAuthorName(item.author_name || '')
    setDescription(item.description || '')
    setContent(item.content || '')
    setRequiredToolsText((item.required_tools ?? []).join(', '))
    setScore(item.score ?? 90)
    setStatus(item.status === 'hidden' ? 'hidden' : 'active')
    setIsPublic(item.is_public)
    setCheckOnly(item.check_only)
  }

  const saveSkillMutation = useMutation({
    mutationFn: () => {
      const requiredTools = requiredToolsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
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

  const skills = skillsQuery.data ?? []
  const reports = reportsQuery.data ?? []

  return (
    <div data-testid='admin-skills-section' className='space-y-6 text-xs'>
      {/* Official & Community Skills Management */}
      <div className='space-y-3'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex flex-wrap items-center gap-1.5'>
            <span className='font-semibold'>
              {t('workspace.admin.skillsOfficialTitle')}
            </span>
            <Button
              type='button'
              size='sm'
              variant={sourceFilter === 'official' ? 'default' : 'outline'}
              onClick={() => setSourceFilter('official')}
              className='h-7 text-xs'
            >
              {t('workspace.admin.skillsSourceOfficial')}
            </Button>
            <Button
              type='button'
              size='sm'
              variant={sourceFilter === 'all' ? 'default' : 'outline'}
              onClick={() => setSourceFilter('all')}
              className='h-7 text-xs'
            >
              {t('workspace.admin.skillsSourceAll')}
            </Button>
            <Button
              type='button'
              size='sm'
              variant={sourceFilter === 'community' ? 'default' : 'outline'}
              onClick={() => setSourceFilter('community')}
              className='h-7 text-xs'
            >
              {t('workspace.admin.skillsSourceCommunity')}
            </Button>
          </div>

          <div className='flex items-center gap-2'>
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('workspace.admin.skillsSearchPlaceholder')}
              className='h-8 w-44 text-xs'
            />
            <Button
              type='button'
              size='sm'
              data-testid='admin-new-skill-btn'
              onClick={openNewSkill}
              className='gap-1 text-xs'
            >
              <Plus className='size-3.5' aria-hidden='true' />
              <span>{t('workspace.admin.newSkillBtn')}</span>
            </Button>
          </div>
        </div>

        {skills.length === 0 ? (
          <div className='border-border text-muted-foreground rounded-xl border border-dashed p-5 text-center'>
            {t('workspace.admin.skillsEmpty')}
          </div>
        ) : (
          <div className='space-y-2'>
            {skills.map((skill) => (
              <div
                key={skill.id}
                data-testid={`admin-skill-row-${skill.id}`}
                className='border-border bg-card flex items-start justify-between gap-3 rounded-xl border p-3.5'
              >
                <div className='min-w-0 space-y-1'>
                  <div className='flex flex-wrap items-center gap-1.5'>
                    <span className='text-foreground font-semibold'>
                      {skill.avatar} {skill.name}
                    </span>
                    <Badge variant='secondary' className='text-[10px]'>
                      {skill.source}
                    </Badge>
                    <Badge variant='outline' className='text-[10px]'>
                      {skill.category}
                    </Badge>
                    <Badge
                      variant={
                        skill.status === 'hidden' ? 'destructive' : 'default'
                      }
                      className='text-[10px]'
                    >
                      {skill.status === 'hidden'
                        ? t('workspace.admin.statusHidden')
                        : t('workspace.admin.statusActive')}
                    </Badge>
                    <span className='text-muted-foreground text-[11px]'>
                      {skill.author_name} · ★{' '}
                      {formatNumber(skill.score, locale)} ·{' '}
                      {formatNumber(skill.install_count, locale)}
                    </span>
                  </div>
                  {skill.description ? (
                    <p className='text-muted-foreground line-clamp-2'>
                      {skill.description}
                    </p>
                  ) : null}
                </div>
                <div className='flex shrink-0 items-center gap-1.5'>
                  <Button
                    type='button'
                    size='sm'
                    variant='outline'
                    onClick={() => openEditSkill(skill)}
                    className='h-7 text-xs'
                  >
                    {t('workspace.admin.editBtn')}
                  </Button>
                  <Button
                    type='button'
                    size='sm'
                    variant='destructive'
                    onClick={() => deleteSkillMutation.mutate(skill.id)}
                    className='h-7 px-2'
                  >
                    <Trash2 className='size-3.5' aria-hidden='true' />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Community Abuse Reports Moderation */}
      <div className='space-y-3'>
        <div className='flex flex-wrap items-center justify-between gap-2'>
          <div className='flex items-center gap-1.5 font-semibold'>
            <ShieldAlert className='size-4 text-amber-500' aria-hidden='true' />
            <span>{t('workspace.admin.skillReportsTitle')}</span>
          </div>
          <div className='flex items-center gap-1'>
            {(
              [
                ['pending', 'workspace.admin.reportStatusPending'],
                ['all', 'workspace.admin.reportStatusAll'],
                ['resolved', 'workspace.admin.reportStatusResolved'],
                ['dismissed', 'workspace.admin.reportStatusDismissed'],
              ] as const
            ).map(([val, labelKey]) => (
              <Button
                key={val}
                type='button'
                size='sm'
                variant={reportFilter === val ? 'default' : 'outline'}
                onClick={() => setReportFilter(val)}
                className='h-7 text-xs'
              >
                {t(labelKey)}
              </Button>
            ))}
          </div>
        </div>

        {reports.length === 0 ? (
          <div className='border-border text-muted-foreground rounded-xl border border-dashed p-5 text-center'>
            {t('workspace.admin.skillReportsEmpty')}
          </div>
        ) : (
          <div className='space-y-2.5'>
            {reports.map((rep) => {
              const draft = reportDrafts[rep.id] ?? {
                status:
                  rep.status === 'pending'
                    ? ('resolved' as const)
                    : (rep.status as 'resolved' | 'dismissed' | 'pending'),
                admin_note: rep.admin_note || '',
                hide_skill: false,
              }
              return (
                <div
                  key={rep.id}
                  data-testid={`admin-skill-report-${rep.id}`}
                  className='border-border bg-card space-y-2.5 rounded-xl border p-3.5'
                >
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <div className='flex flex-wrap items-center gap-1.5'>
                      <span className='text-foreground font-semibold'>
                        {rep.skill_name || rep.skill_id}
                      </span>
                      <Badge variant='outline' className='text-[10px]'>
                        {rep.reason}
                      </Badge>
                      <Badge variant='secondary' className='text-[10px]'>
                        {rep.status}
                      </Badge>
                    </div>
                    <span className='text-muted-foreground text-[11px]'>
                      #{rep.reporter_user_id} ·{' '}
                      {formatTimestampToDate(rep.created_at)}
                    </span>
                  </div>
                  {rep.detail ? (
                    <p className='text-muted-foreground whitespace-pre-wrap'>
                      {rep.detail}
                    </p>
                  ) : null}
                  <div className='flex flex-wrap items-center gap-2'>
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setReportDrafts((prev) => ({
                          ...prev,
                          [rep.id]: {
                            ...draft,
                            status: e.target.value as
                              | 'pending'
                              | 'resolved'
                              | 'dismissed',
                          },
                        }))
                      }
                      className='border-input bg-background h-8 rounded-md border px-2 text-xs'
                    >
                      <option value='resolved'>resolved</option>
                      <option value='dismissed'>dismissed</option>
                      <option value='pending'>pending</option>
                    </select>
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
                      placeholder={t(
                        'workspace.admin.reportAdminNotePlaceholder'
                      )}
                      className='h-8 min-w-[180px] flex-1 text-xs'
                    />
                    <label className='inline-flex items-center gap-1.5'>
                      <Switch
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
                      <span>{t('workspace.admin.reportHideSkillLabel')}</span>
                    </label>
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
                </div>
              )
            })}
          </div>
        )}
      </div>

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        title={t('workspace.admin.skillsOfficialTitle')}
        contentClassName='sm:max-w-2xl'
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
        <div className='grid gap-3 text-xs sm:grid-cols-2'>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldName')}
            </span>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldAvatar')}
            </span>
            <Input value={avatar} onChange={(e) => setAvatar(e.target.value)} />
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldCategory')}
            </span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className='border-input bg-background flex h-9 w-full rounded-md border px-2.5 text-xs'
            >
              {SKILL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldAuthorName')}
            </span>
            <Input
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
            />
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldScore')}
            </span>
            <Input
              type='number'
              step='0.5'
              value={score}
              onChange={(e) => setScore(Number(e.target.value) || 0)}
            />
          </label>
          <label className='space-y-1'>
            <span className='font-medium'>
              {t('workspace.admin.fieldStatus')}
            </span>
            <select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value === 'hidden' ? 'hidden' : 'active')
              }
              className='border-input bg-background flex h-9 w-full rounded-md border px-2.5 text-xs'
            >
              <option value='active'>
                {t('workspace.admin.statusActive')}
              </option>
              <option value='hidden'>
                {t('workspace.admin.statusHidden')}
              </option>
            </select>
          </label>
          <label className='space-y-1 sm:col-span-2'>
            <span className='font-medium'>
              {t('workspace.admin.fieldDescription')}
            </span>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label className='space-y-1 sm:col-span-2'>
            <span className='font-medium'>
              {t('workspace.admin.fieldRequiredTools')}
            </span>
            <Input
              value={requiredToolsText}
              onChange={(e) => setRequiredToolsText(e.target.value)}
              placeholder='web_search, web_fetch, chart'
            />
          </label>
          <label className='space-y-1 sm:col-span-2'>
            <span className='font-medium'>
              {t('workspace.admin.fieldSkillContent')}
            </span>
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className='min-h-[120px]'
            />
          </label>
          <div className='flex flex-wrap items-center gap-4 sm:col-span-2'>
            <label className='inline-flex items-center gap-2'>
              <Switch
                checked={isPublic}
                onCheckedChange={(v) => setIsPublic(Boolean(v))}
              />
              <span>{t('workspace.admin.fieldIsPublic')}</span>
            </label>
            <label className='inline-flex items-center gap-2'>
              <Switch
                checked={checkOnly}
                onCheckedChange={(v) => setCheckOnly(Boolean(v))}
              />
              <span>{t('workspace.admin.fieldCheckOnly')}</span>
            </label>
          </div>
        </div>
      </Dialog>
    </div>
  )
}

export function AdminVoiceCloneFeesSection() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.language)
  const queryClient = useQueryClient()

  const feesQuery = useQuery({
    queryKey: ['workspace-admin', 'voice-clone-fees'],
    queryFn: ({ signal }) => adminGetVoiceCloneFees(signal),
  })

  const [creationUsd, setCreationUsd] = useState(0)
  const [activationUsd, setActivationUsd] = useState(0.5)
  const [expiryDays, setExpiryDays] = useState(7)

  useEffect(() => {
    if (feesQuery.data) {
      setCreationUsd(feesQuery.data.creation_usd)
      setActivationUsd(feesQuery.data.activation_usd)
      setExpiryDays(feesQuery.data.expiry_days)
    }
  }, [feesQuery.data])

  const saveMutation = useMutation({
    mutationFn: () =>
      adminUpdateVoiceCloneFees({
        creation_usd: creationUsd,
        activation_usd: activationUsd,
        expiry_days: expiryDays,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['workspace-admin', 'voice-clone-fees'],
      })
      toast.success(t('workspace.admin.savedToast'))
    },
    onError: (err) => handleServerError(err),
  })

  return (
    <div
      data-testid='admin-voice-fees-section'
      className='border-border bg-card max-w-2xl space-y-4 rounded-xl border p-4 text-xs'
    >
      <div>
        <h2 className='text-sm font-semibold'>
          {t('workspace.admin.voiceFeesTitle')}
        </h2>
        <p className='text-muted-foreground mt-0.5'>
          {t('workspace.admin.voiceFeesSubtitle')}
        </p>
      </div>

      <div className='grid gap-3 sm:grid-cols-3'>
        <label className='space-y-1'>
          <span className='font-medium'>
            {t('workspace.admin.voiceCreationUsd')}
          </span>
          <Input
            type='number'
            min={0}
            max={1000}
            step='0.01'
            data-testid='admin-voice-creation-usd'
            value={creationUsd}
            onChange={(e) => setCreationUsd(Number(e.target.value) || 0)}
          />
        </label>
        <label className='space-y-1'>
          <span className='font-medium'>
            {t('workspace.admin.voiceActivationUsd')}
          </span>
          <Input
            type='number'
            min={0}
            max={1000}
            step='0.01'
            data-testid='admin-voice-activation-usd'
            value={activationUsd}
            onChange={(e) => setActivationUsd(Number(e.target.value) || 0)}
          />
        </label>
        <label className='space-y-1'>
          <span className='font-medium'>
            {t('workspace.admin.voiceExpiryDays')}
          </span>
          <Input
            type='number'
            min={1}
            max={90}
            data-testid='admin-voice-expiry-days'
            value={expiryDays}
            onChange={(e) => setExpiryDays(Number(e.target.value) || 7)}
          />
        </label>
      </div>

      {feesQuery.data ? (
        <div className='bg-muted/40 text-muted-foreground rounded-lg px-3 py-2 text-[11px]'>
          {t('workspace.admin.voiceQuotaPreview', {
            creationQuota: formatNumber(feesQuery.data.creation_quota, locale),
            activationQuota: formatNumber(
              feesQuery.data.activation_quota,
              locale
            ),
          })}
        </div>
      ) : null}

      <div className='flex justify-end'>
        <Button
          type='button'
          data-testid='admin-voice-fees-save'
          disabled={saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
        >
          {t('workspace.common.save')}
        </Button>
      </div>
    </div>
  )
}
